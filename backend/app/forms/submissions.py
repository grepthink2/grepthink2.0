"""Business logic for a custom assignment: a student reads its form and submits it, once per place; the class
instructor reads who submitted what.

A **place** is where one submission goes. A form filled in by each student has one per team the student is on in
the class, about their teammates, and one with no team for a student on none. A form filled in one per team has
one per team, shared by its members and about all of them; a student on no team has none.

Who may, checked here because the service-role client bypasses RLS, in this order: the assignment exists (404),
is custom (400), is published (400); the caller is enrolled (403), is a student (403, to submit), is on the team
named (403); the window is open, last, so an outsider never learns its state. The instructor reads the form
whatever the assignment's status, and a class TA once it is published, both with no place. Only the instructor
reads the submissions.

What a student gets is built field by field from the published blocks (``READER_FIELDS``), and only their own
answers or their team's. Logs, events and exception messages carry ids only: never a name or an answer.
"""

from __future__ import annotations

from collections.abc import Iterable
from uuid import UUID

from fastapi import HTTPException

from app.assignments import deadlines
from app.assignments.controller import (
    ASSIGNMENT_NOT_FOUND,
    CUSTOM_NEEDS_PUBLISHED_FORM,
    CUSTOM_TYPE,
    _profiles_by_id,
    _require_window_open,
    class_students_and_teams,
    custom_form_counts,
    submission_window,
    teams_with_students,
)
from app.core import authz, events
from app.core.db import fan_out, get_client
from app.forms import answers
from app.forms.assignment_models import SubmissionAnswerIn, SubmitFormRequest
from app.forms.blocks import is_question
from app.forms.controller import FormVersionChanged, published_blocks
from app.forms.values import check_value, is_empty
from app.utils.profiles import PROFILE_SELECT, profile_display_name, profile_name

EACH_STUDENT = "each_student"
TEAM = "team"

#: 400: the assignment's questions are not a form.
NOT_CUSTOM = "Assignment is not a custom form"
#: 400: a draft, or (for anyone but the instructor) one whose form was never published.
NOT_PUBLISHED = "Assignment is not published"
#: 403: the instructor and the class's TAs read the form and submit nothing.
STUDENTS_ONLY = "Only students submit this"
#: 403: the team named is not one of the caller's in this class.
NOT_ON_THAT_TEAM = "You are not on that team"
#: 400: no team named by a caller who has one, or for a form filled in one per team.
CHOOSE_A_TEAM = "Choose the team this is for"
#: 400: an answer that does not fit the form.
UNKNOWN_QUESTION = "This form has no such question"
WRONG_SUBJECT = "An answer is about someone this question is not asked about"
ANSWERED_TWICE = "A question is answered twice"
#: 422, once per answer that is missing.
ANSWER_THIS = "Answer this question"

#: What a classmate with no name is called: never their email.
NAMELESS_CLASSMATE = "A teammate"

_ASSIGNMENT_COLUMNS = (
    "id, class_id, assignment_type, status, open_date, close_date, due_at, accept_until, "
    "classes(id, created_by, institution_id), "
    "forms!forms_assignment_id_fkey(id, title, filled_in_by, published_version)"
)
#: An answer with the person it is about, who may have left the team since.
_ANSWER_COLUMNS = (
    f"{answers.ANSWER_COLUMNS}, subject:profiles!form_answers_subject_id_fkey({PROFILE_SELECT})"
)

_QUESTION_FIELDS = ("question", "guidelines_md", "required", "asked")
#: The fields of each kind that whoever fills the form in may read. A kind that is not here is not shown.
READER_FIELDS: dict[str, tuple[str, ...]] = {
    "section": ("title", "intro_md"),
    "text": ("body_md",),
    "short_answer": (*_QUESTION_FIELDS, "placeholder"),
    "long_answer": (*_QUESTION_FIELDS, "placeholder"),
    "number": (*_QUESTION_FIELDS, "min", "max", "step", "unit"),
    "choice": (*_QUESTION_FIELDS, "options", "multiple"),
}


# ------------------------------------------------- shared by the routes ----


def _reader_block(block: dict) -> dict:
    fields = ("id", "kind", *READER_FIELDS[block["kind"]])
    return {field: block[field] for field in fields if field in block}


def _form_out(form: dict, blocks: list[dict]) -> dict:
    return {
        "id": form["id"],
        "title": form["title"],
        "version": form["published_version"],
        "filled_in_by": form["filled_in_by"],
        "blocks": blocks,
    }


def _reader_form(form: dict, blocks: list[dict]) -> dict:
    return _form_out(form, [_reader_block(b) for b in blocks if b["kind"] in READER_FIELDS])


def _load_custom(client, assignment_id) -> tuple[dict, bool]:
    """The assignment with its class and its form (``forms``, None without one), and whether the form has a
    published version. 404 when there is no such assignment, 400 when it is not custom."""
    rows = (
        client.table("assignments")
        .select(_ASSIGNMENT_COLUMNS)
        .eq("id", str(assignment_id))
        .limit(1)
        .execute()
    ).data
    if not rows or not rows[0]["classes"]:
        raise HTTPException(status_code=404, detail=ASSIGNMENT_NOT_FOUND)
    assignment = rows[0]
    if assignment["assignment_type"] != CUSTOM_TYPE:
        raise HTTPException(status_code=400, detail=NOT_CUSTOM)
    form = assignment["forms"]
    return assignment, form is not None and form["published_version"] is not None


def _is_instructor(assignment: dict, user_id) -> bool:
    return str(assignment["classes"]["created_by"]) == str(user_id)


def _teams_of(client, user_id, class_id) -> list[dict]:
    """The caller's teams in the class, by name: ``{id, name, members: [{user_id, name}]}``."""
    rows = (
        client.table("project_members")
        .select(
            "project_id, projects(id, name, class_id, project_members(user_id, "
            f"profile:profiles!project_members_user_id_fkey({PROFILE_SELECT})))"
        )
        .eq("user_id", str(user_id))
        .execute()
    ).data or []
    # By id, both: nothing in the database stops a person from being on a team twice.
    teams = {
        str(team["id"]): {
            "id": str(team["id"]),
            "name": team["name"] or "",
            "members": _by_name(
                {"user_id": user, "name": _classmate(profile)}
                for user, profile in {
                    str(m["user_id"]): m["profile"] for m in team["project_members"]
                }.items()
            ),
        }
        for team in (row["projects"] for row in rows)
        if team and str(team["class_id"]) == str(class_id)
    }
    return sorted(teams.values(), key=lambda team: (team["name"].lower(), team["id"]))


def _classmate(profile: dict | None) -> str:
    return profile_name(profile) or NAMELESS_CLASSMATE


def _by_name(people: Iterable[dict]) -> list[dict]:
    return sorted(people, key=lambda person: (person["name"].lower(), person["user_id"]))


def _older_versions(client, form: dict, blocks: list[dict], rows: list[dict]) -> dict:
    """The blocks of every version ``rows`` were given under; a read only when one is not in use."""
    in_use = form["published_version"]
    older = {row["version"] for row in rows} - {in_use}
    return {in_use: blocks} | answers.load_versions(client, form["id"], older)


def _in_form_order(rows: list[dict], blocks: list[dict]) -> list[dict]:
    """Answers as the form asks them, those of a question it no longer has last. The store's own order is by
    derived id, which means nothing to a reader."""
    place = {block["id"]: at for at, block in enumerate(blocks)}
    return sorted(
        rows,
        key=lambda row: (
            place.get(row["block_id"], len(blocks)),
            row["block_id"],
            row["subject_id"] or "",
        ),
    )


# ----------------------------------------------------------------- places ----


def places_for(form: dict, user_id: str, teams: list[dict]) -> list[dict]:
    """The caller's places, with nothing submitted yet. ``teams`` are theirs in the class, each with its
    current members (``_teams_of``)."""

    def place(team: dict | None, people: list[dict]) -> dict:
        return {
            "project_id": team["id"] if team else None,
            "project_name": team["name"] if team else None,
            "people": people,
            "submitted_at": None,
            "updated_at": None,
            "submitted_by": None,
            "answers": [],
            "earlier": [],
        }

    if form["filled_in_by"] == TEAM:
        return [place(team, team["members"]) for team in teams]
    if not teams:
        return [place(None, [])]
    return [
        place(team, [p for p in team["members"] if p["user_id"] != str(user_id)]) for team in teams
    ]


def _split(place: dict, rows: list[dict], by_version: dict, blocks: list[dict]) -> tuple:
    """``rows`` as (the place's current answers, the earlier ones). An answer about someone who is no longer
    one of the place's people is an earlier one too: the form does not ask about them now."""
    people = {None, *(person["user_id"] for person in place["people"])}
    current, earlier = answers.split_earlier(rows, by_version, blocks)
    asked = {block["id"]: block for block in blocks}
    gone = [row for row in current if row["subject_id"] not in people]
    earlier += [{**row, "block": asked[row["block_id"]]} for row in gone]
    return [row for row in current if row["subject_id"] in people], earlier


def _earlier_out(row: dict) -> dict:
    """An earlier answer: the block as it was asked, and the name of who it is about, who may have left."""
    return {
        **answers.answer_out(row),
        "block": _reader_block(row["block"]),
        "subject_name": _classmate(row["subject"]) if row["subject_id"] else None,
    }


def _filled(
    place: dict, submission: dict | None, current: list[dict], earlier: list[dict], names: dict
) -> dict:
    """The place with its submission and answers. ``names`` has whoever submitted it."""
    by = submission["submitted_by"] if submission else None
    return place | {
        "submitted_at": submission["submitted_at"] if submission else None,
        "updated_at": submission["updated_at"] if submission else None,
        "submitted_by": {"user_id": by, "name": names[by]} if by else None,
        "answers": [answers.answer_out(row) for row in current],
        "earlier": [_earlier_out(row) for row in earlier],
    }


def _submitter_names(client, teams: list[dict], ids: Iterable[str | None]) -> dict[str, str]:
    """``{id: name}`` of who submitted; a read only for someone who is on none of the caller's teams."""
    names = {person["user_id"]: person["name"] for team in teams for person in team["members"]}
    missing = {user_id for user_id in ids if user_id} - set(names)
    profiles = _profiles_by_id(client, missing)
    return names | {user_id: _classmate(profiles.get(user_id)) for user_id in missing}


def _stored(client, form: dict, user_id, project_id) -> dict:
    """The jobs that read what one place, or with ``answers.ANY`` every place of the caller, holds."""
    team_form = form["filled_in_by"] == TEAM
    respondent = None if team_form else str(user_id)
    role = "team" if team_form else "student"
    return {
        "answers": lambda: answers.read_answers(
            client,
            form["id"],
            project_id=project_id,
            respondent_id=respondent,
            roles=[role],
            columns=_ANSWER_COLUMNS,
        ),
        "submissions": lambda: answers.read_submissions(
            client, form["id"], project_id=project_id, respondent_id=respondent
        ),
    }


def _stored_for_teams(client, form: dict, user_id, teams: list[dict]) -> dict:
    """What the caller's teams hold of a form filled in one per team: read once the teams are known, so that
    no other team's answers are ever loaded."""
    reads = fan_out(
        {
            f"{what}|{team['id']}": job
            for team in teams
            for what, job in _stored(client, form, user_id, team["id"]).items()
        }
    )
    return {
        what: [row for key, rows in reads.items() if key.startswith(f"{what}|") for row in rows]
        for what in ("answers", "submissions")
    }


def get_assignment_form(user_id: str, assignment_id: UUID) -> dict:
    """The published form, the window, and the caller's places with what is submitted there.

    Who: anyone enrolled once it is published, whatever the window; the instructor always, once the form has
    a published version. Only a student has places. Round trips: the assignment, one wave, for a form filled in
    one per team another, and one read each for answers of an earlier version and for a submitter who left."""
    client = get_client()
    assignment, form_published = _load_custom(client, assignment_id)
    form = assignment["forms"]
    instructor = _is_instructor(assignment, user_id)
    if instructor and not form_published:
        raise HTTPException(status_code=400, detail=CUSTOM_NEEDS_PUBLISHED_FORM)
    if not instructor and (assignment["status"] != "publish" or not form_published):
        raise HTTPException(status_code=400, detail=NOT_PUBLISHED)

    class_id = assignment["class_id"]
    jobs = {"blocks": lambda: published_blocks(client, form)}
    if not instructor:
        jobs["role"] = lambda: authz.get_enrollment_role(client, class_id, user_id)
        jobs["teams"] = lambda: _teams_of(client, user_id, class_id)
        if form["filled_in_by"] == EACH_STUDENT:
            jobs |= _stored(client, form, user_id, answers.ANY)
    reads = fan_out(jobs)
    if not instructor and reads["role"] is None:
        raise HTTPException(status_code=403, detail=authz.NOT_ENROLLED)

    student = not instructor and reads["role"] == authz.ROLE_STUDENT
    out = {
        "form": _reader_form(form, reads["blocks"]),
        "window": submission_window(assignment),
        "can_submit": student,
        "places": [],
    }
    if not student:
        return out
    teams = reads["teams"]
    if form["filled_in_by"] == TEAM:
        reads |= _stored_for_teams(client, form, user_id, teams)
    by_version = _older_versions(client, form, reads["blocks"], reads["answers"])
    submitted = {row["project_id"]: row for row in reads["submissions"]}
    names = _submitter_names(client, teams, [row["submitted_by"] for row in submitted.values()])
    for place in places_for(form, user_id, teams):
        rows = [row for row in reads["answers"] if row["project_id"] == place["project_id"]]
        rows = _in_form_order(rows, reads["blocks"])
        current, earlier = _split(place, rows, by_version, reads["blocks"])
        out["places"].append(
            _filled(place, submitted.get(place["project_id"]), current, earlier, names)
        )
    return out


# ----------------------------------------------------------------- submit ----


def _place_named(places: list[dict], project_id: UUID | None) -> dict:
    """The place a submission is for: 403 for a team that is not the caller's, 400 when no team is named and
    one has to be."""
    wanted = str(project_id) if project_id else None
    place = next((place for place in places if place["project_id"] == wanted), None)
    if place is not None:
        return place
    if wanted is None:
        raise HTTPException(status_code=400, detail=CHOOSE_A_TEAM)
    raise HTTPException(status_code=403, detail=NOT_ON_THAT_TEAM)


def _asked_about(block: dict, place: dict) -> list[str | None]:
    """Who the question is asked about: nobody in particular, or each of the place's people."""
    if block["asked"] == "each_member":
        return [person["user_id"] for person in place["people"]]
    return [None]


def _checked_answers(
    blocks: list[dict], place: dict, given: list[SubmissionAnswerIn]
) -> dict[tuple[str, str | None], object]:
    """``{(block id, subject id): the value to store}`` of the answers that say something. 400 for one that does
    not fit the form, 422 naming every required question left empty."""
    questions = {block["id"]: block for block in blocks if is_question(block)}
    seen: set[tuple[str, str | None]] = set()
    values: dict[tuple[str, str | None], object] = {}
    for answer in given:
        block = questions.get(answer.block_id)
        if block is None:
            raise HTTPException(status_code=400, detail=UNKNOWN_QUESTION)
        key = (answer.block_id, str(answer.subject_id) if answer.subject_id else None)
        if key[1] not in _asked_about(block, place):
            raise HTTPException(status_code=400, detail=WRONG_SUBJECT)
        if key in seen:
            raise HTTPException(status_code=400, detail=ANSWERED_TWICE)
        seen.add(key)
        if is_empty(answer.value):
            continue
        try:
            values[key] = check_value(block, answer.value)
        except ValueError as exc:  # its message holds nothing of the answer
            raise HTTPException(status_code=400, detail=str(exc)) from None
    missing = [
        {"block_id": block["id"], "subject_id": subject, "message": ANSWER_THIS}
        for block in questions.values()
        if block["required"]
        for subject in _asked_about(block, place)
        if (block["id"], subject) not in values
    ]
    if missing:
        raise HTTPException(status_code=422, detail=missing)
    return values


def submit_form(user_id: str, assignment_id: UUID, data: SubmitFormRequest) -> dict:
    """Submit one place, or submit it again; answers the place as ``get_assignment_form`` gives it.

    Who: a student of the class, for a team they are on, while the window is open (the order of checks is the
    module's). The body is the whole place: a current answer it leaves out, or sends empty, is deleted. An answer
    from an earlier version stays until its question is answered again. 409 ``FORM_VERSION_CHANGED`` when the form
    was published since the caller read it. Everything is checked before the first write; then at most one
    delete, one upsert of the answers and one of the submission, and the ``form_submitted`` event."""
    client = get_client()
    assignment, form_published = _load_custom(client, assignment_id)
    if assignment["status"] != "publish" or not form_published:
        raise HTTPException(status_code=400, detail=NOT_PUBLISHED)
    if _is_instructor(assignment, user_id):
        raise HTTPException(status_code=403, detail=STUDENTS_ONLY)
    form, class_id = assignment["forms"], assignment["class_id"]
    reads = fan_out(
        {
            "role": lambda: authz.get_enrollment_role(client, class_id, user_id),
            "teams": lambda: _teams_of(client, user_id, class_id),
            "blocks": lambda: published_blocks(client, form),
        }
    )
    if reads["role"] is None:
        raise HTTPException(status_code=403, detail=authz.NOT_ENROLLED)
    if reads["role"] != authz.ROLE_STUDENT:
        raise HTTPException(status_code=403, detail=STUDENTS_ONLY)
    place = _place_named(places_for(form, user_id, reads["teams"]), data.project_id)
    _require_window_open(assignment, assignment["classes"]["institution_id"])
    if data.version != form["published_version"]:
        raise FormVersionChanged()
    blocks = reads["blocks"]
    values = _checked_answers(blocks, place, data.answers)

    before = _in_form_order(
        _stored(client, form, user_id, place["project_id"])["answers"](), blocks
    )
    by_version = _older_versions(client, form, blocks, before)
    current, earlier = _split(place, before, by_version, blocks)

    team_form = form["filled_in_by"] == TEAM
    respondent = None if team_form else str(user_id)
    now = deadlines.now_utc().isoformat()
    upserts = [
        answers.answer_row(
            form_id=form["id"],
            project_id=place["project_id"],
            role="team" if team_form else "student",
            respondent_id=respondent,
            block_id=block_id,
            subject_id=subject,
            value=value,
            version=form["published_version"],
            updated_by=user_id,
            now=now,
        )
        for (block_id, subject), value in values.items()
    ]
    written = {row["id"] for row in upserts}
    answers.write_answers(
        client,
        upserts=upserts,
        delete_ids=[row["id"] for row in current if row["id"] not in written],
    )
    submission = answers.upsert_submission(
        client,
        form_id=form["id"],
        project_id=place["project_id"],
        respondent_id=respondent,
        version=form["published_version"],
        submitted_by=user_id,
        now=now,
    )
    events.record(
        "form_submitted",
        actor_id=user_id,
        class_id=class_id,
        project_id=place["project_id"],
        meta={"form_id": str(form["id"]), "assignment_id": str(assignment_id)},
    )
    names = _submitter_names(client, reads["teams"], [str(user_id)])
    kept = [row for row in earlier if row["id"] not in written]
    return _filled(place, submission, _in_form_order(upserts, blocks), kept, names)


# ---------------------------------------------------- the instructor's read ----


def _person(user_id, profile: dict | None) -> dict:
    return {"user_id": str(user_id), "name": profile_display_name(profile)}


def _not_submitted(form: dict, people: dict, submissions: list[dict]) -> list[dict]:
    """The places nobody has submitted: a student once per team of theirs, or once with no team; for a form
    filled in one per team, the teams with a student on them."""
    if form["filled_in_by"] == TEAM:
        done = {str(row["project_id"]) for row in submissions}
        missing = [
            {"project_id": team["id"], "project_name": team["name"] or ""}
            for team in teams_with_students(people)
            if str(team["id"]) not in done
        ]
        return sorted(missing, key=_in_order)
    done = {(row["project_id"], row["respondent_id"]) for row in submissions}
    teams_of: dict[str, list[dict]] = {student: [] for student in people["students"]}
    for team in people["teams"]:
        for user in {str(member["user_id"]) for member in team["project_members"]}:
            if user in teams_of:
                teams_of[user].append(team)
    missing = [
        {
            **_person(student, people["students"][student]),
            "project_id": team["id"] if team else None,
            "project_name": (team["name"] or "") if team else None,
        }
        for student, teams in teams_of.items()
        for team in teams or [None]
        if (team["id"] if team else None, student) not in done
    ]
    return sorted(missing, key=_in_order)


def _in_order(row: dict) -> tuple:
    """By team, those with none last, then by the student's name; ids settle a tie."""
    person = row.get("respondent") or row
    return (
        row["project_id"] is None,
        (row["project_name"] or "").lower(),
        str(row["project_id"]),
        (person.get("name") or "").lower(),
        str(person.get("user_id")),
    )


def _is_late(submitted_at: str, due_at: str | None) -> bool:
    """First submitted at or after the deadline, which is the first instant past the due day."""
    due = deadlines.parse_ts(due_at)
    return due is not None and deadlines.parse_ts(submitted_at) >= due


def list_submissions(user_id: str, assignment_id: UUID) -> dict:
    """Every submission with its answers, by team and then by name, and who has not submitted.

    Who: the class instructor. A submission stays when its author leaves the team or the class; the counts and
    ``not_submitted`` are about the class as it is now, its students only. While the assignment is a draft nobody
    is missing yet, and ``form`` is null until the form is published. Round trips: the assignment, one wave of
    four reads, then one read each for answers of an earlier version and for authors who left the class."""
    client = get_client()
    assignment, form_published = _load_custom(client, assignment_id)
    if not _is_instructor(assignment, user_id):
        raise HTTPException(status_code=403, detail=authz.NOT_CLASS_INSTRUCTOR)
    if not form_published:
        return {
            "form": None,
            "submissions": [],
            "not_submitted": [],
            "submitted_count": 0,
            "total_count": 0,
        }
    form = assignment["forms"]
    reads = fan_out(
        {
            "blocks": lambda: published_blocks(client, form),
            "people": lambda: class_students_and_teams(client, assignment["class_id"]),
            "answers": lambda: answers.read_answers(client, form["id"], columns=_ANSWER_COLUMNS),
            "submissions": lambda: answers.read_submissions(client, form["id"]),
        }
    )
    blocks, people, submissions = reads["blocks"], reads["people"], reads["submissions"]
    by_version = _older_versions(client, form, blocks, reads["answers"])
    authors = {row["respondent_id"] for row in submissions if row["respondent_id"]}
    profiles = people["students"] | _profiles_by_id(client, authors - set(people["students"]))
    team_names = {str(team["id"]): team["name"] or "" for team in people["teams"]}
    given: dict[tuple, list[dict]] = {}
    for row in reads["answers"]:
        given.setdefault((row["project_id"], row["respondent_id"]), []).append(row)

    def submission_out(row: dict) -> dict:
        author = row["respondent_id"]
        rows = _in_form_order(given.get((row["project_id"], author), []), blocks)
        current, earlier = answers.split_earlier(rows, by_version, blocks)
        subjects = {r["subject_id"]: r["subject"] for r in rows if r["subject_id"]}
        return {
            "project_id": row["project_id"],
            "project_name": team_names.get(row["project_id"]) if row["project_id"] else None,
            "respondent": _person(author, profiles.get(author)) if author else None,
            "people": _by_name(_person(subject, who) for subject, who in subjects.items()),
            "submitted_at": row["submitted_at"],
            "updated_at": row["updated_at"],
            "late": _is_late(row["submitted_at"], assignment["due_at"]),
            "version": row["version"],
            "answers": [answers.answer_out(r) for r in current],
            "earlier": [{**answers.answer_out(r), "block": r["block"]} for r in earlier],
        }

    submitted, total = custom_form_counts(form["filled_in_by"], people, submissions)
    asked_yet = assignment["status"] == "publish"
    return {
        "form": _form_out(form, blocks),
        "submissions": sorted((submission_out(row) for row in submissions), key=_in_order),
        "not_submitted": _not_submitted(form, people, submissions) if asked_yet else [],
        "submitted_count": submitted,
        "total_count": total,
    }
