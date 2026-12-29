"""A team's final review form in use: staff read it with its answers, and answer it.

Who may: the class instructor and any class TA read all of it. The instructor answers as any role, the team's
Meeting TA as ``meeting_ta``, its Review TA as ``review_ta``, another class TA as none. ``app.tas`` decides
who the caller is on the team (``review_context``), on every request.

A save names the version it was filled in under, and is checked whole before anything is written. An answer
from an earlier version, or about someone who has left the team, is shown beside the block as it was asked
and is never changed by reading.

No log, event or exception message here holds an answer, a question or a name.
"""

from __future__ import annotations

from uuid import UUID

from fastapi import HTTPException

from app.assignments import deadlines
from app.core.db import fan_out, get_client
from app.forms import answers, blocks, values
from app.forms.controller import FINAL_REVIEW, FormVersionChanged, published_blocks
from app.forms.review_models import ReviewAnswerIn, SaveReviewAnswersRequest
from app.tas.controller import review_context
from app.utils.profiles import PROFILE_SELECT, profile_display_name

#: ``app.tas``' names for a viewer of a team's review, as this API gives them.
ROLE_OF = {"instructor": "instructor", "home": "meeting_ta", "review": "review_ta", "ta": "ta"}

#: 409: there is nothing to answer.
NO_PUBLISHED_FORM = "This class has no published review form"
#: 400: what an answer is to.
NOT_IN_FORM = "That question is not in the form"
TAKES_NO_ANSWER = "That block takes no answer"
NOT_THE_BLOCKS_ROLE = "That role does not answer this question"
ONCE_FOR_THE_TEAM = "Answer this question once for the team"
FOR_A_MEMBER = "Answer this question for a member of the team"
EACH_ANSWER_ONCE = "Each answer once"
#: 403: the caller does not hold that role on this team.
NOT_YOUR_ROLE = "You cannot answer as that role on this team"

#: The form without its draft, which nobody but its author reads.
_FORM_IN_USE = "id, use, title, published_version"


# ------------------------------------------------------------------- reads ----


def _published_form(client, project_id) -> dict | None:
    """The review form of the project's class, once it is published. Found through the project, so that it
    can be read beside the caller's access."""
    rows = (
        client.table("projects")
        .select(f"classes(forms!forms_class_id_fkey({_FORM_IN_USE}))")
        .eq("id", str(project_id))
        .limit(1)
        .execute()
    ).data
    forms = ((rows[0]["classes"] or {}).get("forms") or []) if rows else []
    return next(
        (f for f in forms if f["use"] == FINAL_REVIEW and f["published_version"] is not None), None
    )


def _member_ids(client, project_id) -> set[str]:
    rows = (
        client.table("project_members")
        .select("user_id")
        .eq("project_id", str(project_id))
        .execute()
    ).data or []
    return {str(row["user_id"]) for row in rows if row["user_id"]}


def _context(client, user_id: str, project_id: UUID) -> dict:
    """Who the caller is on the team (404 and 403 as in ``review_context``), with the team's ``members``
    and the ``form`` in use."""
    context = review_context(
        client,
        user_id,
        project_id,
        also={
            "members": lambda: _member_ids(client, project_id),
            "form": lambda: _published_form(client, project_id),
        },
    )
    return {**context, **context["extra"]}


def _versions_of(client, form: dict, in_use: list[dict], rows: list[dict]) -> dict[int, list[dict]]:
    """The blocks of every version ``rows`` were given under. Only the ones besides ``in_use`` are read."""
    version = form["published_version"]
    older = answers.load_versions(client, form["id"], {row["version"] for row in rows} - {version})
    return {version: in_use, **older}


def _split(
    rows: list[dict], by_version: dict[int, list[dict]], in_use: list[dict], members: set[str]
) -> tuple[list[dict], list[dict]]:
    """``rows`` as the API gives them: the current answers, and the earlier ones with their block. One about
    someone who is no longer on the team is an earlier one."""
    kept, earlier = answers.split_earlier(rows, by_version, in_use)
    here = [r for r in kept if r["subject_id"] is None or str(r["subject_id"]) in members]
    left = [r for r in kept if r["subject_id"] is not None and str(r["subject_id"]) not in members]
    asked = {(v, block["id"]): block for v, found in by_version.items() for block in found}
    earlier += [{**r, "block": asked[r["version"], r["block_id"]]} for r in left]
    return (
        [answers.answer_out(r) for r in here],
        [{**answers.answer_out(r), "block": r["block"]} for r in earlier],
    )


def _people(client, members: set[str], rows: list[dict]) -> list[dict]:
    """The team's members by name, then anyone else an answer is about."""
    ids = members | {str(row["subject_id"]) for row in rows if row["subject_id"]}
    if not ids:
        return []
    profiles = (
        client.table("profiles").select(PROFILE_SELECT).in_("id", sorted(ids)).execute()
    ).data or []
    names = {str(profile["id"]): profile_display_name(profile) for profile in profiles}
    people = [
        {"user_id": user, "name": names.get(user, ""), "on_team": user in members} for user in ids
    ]
    return sorted(people, key=lambda p: (not p["on_team"], p["name"].lower(), p["user_id"]))


def get_review_form(user_id: str, project_id: UUID) -> dict:
    """The team's review form as it is published, with every role's answers. ``form`` is None while the
    class has none in use."""
    client = get_client()
    context = _context(client, user_id, project_id)
    form, members = context["form"], context["members"]
    out = {"form": None, "viewer_role": ROLE_OF[context["viewer_role"]]}
    if form is None:
        return {**out, "people": _people(client, members, []), "answers": [], "earlier": []}
    reads = fan_out(
        {
            "blocks": lambda: published_blocks(client, form),
            "rows": lambda: answers.read_answers(client, form["id"], project_id=project_id),
        }
    )
    in_use, rows = reads["blocks"], reads["rows"]
    more = fan_out(
        {
            "versions": lambda: _versions_of(client, form, in_use, rows),
            "people": lambda: _people(client, members, rows),
        }
    )
    current, earlier = _split(rows, more["versions"], in_use, members)
    return {
        **out,
        "form": {
            "id": form["id"],
            "title": form["title"],
            "version": form["published_version"],
            "blocks": in_use,
        },
        "people": more["people"],
        "answers": current,
        "earlier": earlier,
    }


# ------------------------------------------------------------------ saving ----


def _writable_roles(context: dict, user_id: str) -> set[str]:
    """The roles the caller may answer as on this team. ``review_context`` has already refused anyone but
    the instructor and the class's TAs."""
    if context["is_instructor"]:
        return set(blocks.ROLES)
    holders = {
        "meeting_ta": context["project"].get("assigned_ta_id"),
        "review_ta": context["review_ta_id"],
    }
    return {role for role, holder in holders.items() if holder and str(holder) == str(user_id)}


def _checked(
    given: ReviewAnswerIn, by_id: dict[str, dict], roles: set[str], members: set[str]
) -> object:
    """The value to store, None to clear the answer; else the refusal. No I/O."""
    block = by_id.get(given.block_id)
    if block is None:
        raise HTTPException(status_code=400, detail=NOT_IN_FORM)
    if not blocks.is_question(block):
        raise HTTPException(status_code=400, detail=TAKES_NO_ANSWER)
    if given.role not in roles:
        raise HTTPException(status_code=403, detail=NOT_YOUR_ROLE)
    if given.role not in block["answered_by"]:
        raise HTTPException(status_code=400, detail=NOT_THE_BLOCKS_ROLE)
    if block["asked"] == "once":
        if given.subject_id is not None:
            raise HTTPException(status_code=400, detail=ONCE_FOR_THE_TEAM)
    elif str(given.subject_id) not in members:
        raise HTTPException(status_code=400, detail=FOR_A_MEMBER)
    if values.is_empty(given.value):
        return None
    try:
        return values.check_value(block, given.value)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from None


def save_review_answers(user_id: str, project_id: UUID, data: SaveReviewAnswersRequest) -> dict:
    """Save the answers sent and leave every other one as it is; an empty value clears its answer.

    All of them are checked before the first write, so one that is refused refuses the save. ``required`` is
    not enforced: a review is filled in as it happens. Answers the team's current answers, read after the
    write, so what someone else saved meanwhile is in them."""
    client = get_client()
    context = _context(client, user_id, project_id)
    form, members = context["form"], context["members"]
    if form is None:
        raise HTTPException(status_code=409, detail=NO_PUBLISHED_FORM)
    if data.version != form["published_version"]:
        raise FormVersionChanged()
    in_use = published_blocks(client, form)
    by_id = {block["id"]: block for block in in_use}
    roles = _writable_roles(context, user_id)
    now = deadlines.now_utc().isoformat()
    rows: dict[str, dict] = {}
    for given in data.answers:
        value = _checked(given, by_id, roles, members)
        row = answers.answer_row(
            form_id=form["id"],
            project_id=project_id,
            role=given.role,
            respondent_id=None,
            block_id=given.block_id,
            subject_id=given.subject_id,
            value=value,
            version=data.version,
            updated_by=user_id,
            now=now,
        )
        if row["id"] in rows:
            raise HTTPException(status_code=400, detail=EACH_ANSWER_ONCE)
        rows[row["id"]] = row
    answers.write_answers(
        client,
        upserts=[row for row in rows.values() if row["value"] is not None],
        delete_ids=[row["id"] for row in rows.values() if row["value"] is None],
    )
    saved = answers.read_answers(client, form["id"], project_id=project_id)
    current, _ = _split(saved, _versions_of(client, form, in_use, saved), in_use, members)
    return {"answers": current}
