"""Business logic for forms: an instructor builds the class's final review form, a custom assignment's, or the
class's description template (what Create Project asks; nobody's answers to it are ever here).

Who may, for everything here: the class instructor (``classes.created_by``) and nobody else, a class TA
included (the service-role client bypasses RLS, so every check is here). A form that does not exist is 404,
one in somebody else's class 403.

A form's ``draft`` is what is being edited. Publishing validates it and freezes a copy as a row of
``form_versions``; ``published_version`` points at the version people use. Editing a published form changes
its draft only, until it is published again or the changes are discarded.

``draft_rev`` goes up with every write of the draft, and every such write names the rev it started from: two
tabs cannot overwrite each other, and what is published is what its publisher was looking at.

Logs, events and exception messages carry ids only: never a title, a question or an answer.
"""

from __future__ import annotations

import copy
from collections.abc import Iterable
from uuid import UUID

from fastapi import HTTPException

from app.analytics.controller import class_label
from app.assignments import deadlines
from app.core import authz, events
from app.core.db import fan_out, get_client, paged
from app.core.errors import AppError, DatabaseConflictError
from app.forms import answers, blocks
from app.forms.models import (
    TITLE_MAX,
    CreateFormRequest,
    DiscardRequest,
    FormStart,
    PatchFormRequest,
    PublishFormRequest,
    SaveDraftRequest,
)
from app.forms.templates import TEMPLATES

FINAL_REVIEW = "final_review"
ASSIGNMENT = "assignment"
PROJECT_DESCRIPTION = "project_description"
#: ``assignments.assignment_type`` of an assignment whose questions are a form.
CUSTOM_TYPE = "custom"

#: 404: no form by that id.
FORM_NOT_FOUND = "Form not found"
#: 404: a start that is not in the caller's list of them.
START_NOT_FOUND = "Starting point not found"
#: 404: no assignment by that id in this class.
ASSIGNMENT_NOT_FOUND = "Assignment not found"
#: 400: only a custom assignment has a form.
NOT_A_CUSTOM_ASSIGNMENT = "This assignment does not take a form"
#: 409: one review form and one description template per class, one form per assignment.
REVIEW_FORM_EXISTS = "This class already has a review form"
DESCRIPTION_TEMPLATE_EXISTS = "This class already has a description template"
ASSIGNMENT_FORM_EXISTS = "This assignment already has a form"
#: The uses a class has one form of: what refuses a second, and the title of one that has none of its own.
_ONE_PER_CLASS = {
    FINAL_REVIEW: (REVIEW_FORM_EXISTS, "Final review form"),
    PROJECT_DESCRIPTION: (DESCRIPTION_TEMPLATE_EXISTS, "Project description"),
}
#: 400: who fills in a form is an assignment's to say, and settled by its first publish.
FILLED_IN_BY_REVIEW = "Only an assignment's form says who fills it in"
FILLED_IN_BY_SETTLED = "Who fills in a form can't change once it is published"
#: 409: a published form stays.
PUBLISHED_FORM_STAYS = "A published form can't be deleted"
#: 409: there is no published form to go back to.
NEVER_PUBLISHED = "This form was never published"

FORM_COLUMNS = (
    "id, class_id, use, assignment_id, title, started_from, filled_in_by, team_page_on, draft, "
    "draft_rev, draft_saved_at, published_version, published_at, created_at, updated_at"
)
_VERSION_COLUMNS = "form_id, version, blocks, published_at"
#: A form asked for by its version takes 75 characters of the address, which cannot grow for ever.
_VERSIONS_A_READ = 40


class FormDraftStale(AppError):
    """The draft was written since the caller read it. Nothing of theirs was saved."""

    def __init__(self) -> None:
        super().__init__(
            409,
            "FORM_DRAFT_STALE",
            "This form was changed somewhere else. Reload it to go on.",
        )


class FormVersionChanged(AppError):
    """The form was published again since the caller opened it to answer it."""

    def __init__(self) -> None:
        super().__init__(409, "FORM_VERSION_CHANGED", "The form changed. Reload it to go on.")


# ------------------------------------------------------------------- reads ----


def _first(client, columns: str, **equal) -> dict | None:
    query = client.table("forms").select(columns)
    for column, value in equal.items():
        query = query.eq(column, str(value))
    rows = query.limit(1).execute().data
    return rows[0] if rows else None


def load_form(client, form_id, *, columns: str = FORM_COLUMNS) -> dict:
    """The ``forms`` row; 404 :data:`FORM_NOT_FOUND` when there is none. It checks nothing about the
    caller."""
    form = _first(client, columns, id=form_id)
    if form is None:
        raise HTTPException(status_code=404, detail=FORM_NOT_FOUND)
    return form


def _form_of_class(client, class_id, use: str) -> dict | None:
    return _first(client, FORM_COLUMNS, class_id=class_id, use=use)


def review_form_of(client, class_id) -> dict | None:
    """The class's final review form, published or not."""
    return _form_of_class(client, class_id, FINAL_REVIEW)


def description_template_of(client, class_id) -> dict | None:
    """The class's description template, published or not."""
    return _form_of_class(client, class_id, PROJECT_DESCRIPTION)


def form_of_assignment(client, assignment_id) -> dict | None:
    return _first(client, FORM_COLUMNS, assignment_id=assignment_id)


def published_blocks(client, form: dict) -> list[dict] | None:
    """The blocks of the version in use; ``None`` for a form that was never published. 404 when the form
    went, with its versions, since the caller read it."""
    version = form["published_version"]
    if version is None:
        return None
    found = answers.load_versions(client, form["id"], {version}).get(version)
    if found is None:
        raise HTTPException(status_code=404, detail=FORM_NOT_FOUND)
    return found


def _published_blocks_of(client, forms: Iterable[dict]) -> dict[str, list[dict]]:
    """``{form id: the blocks in use}`` of the published ones among ``forms``: one read for every
    ``_VERSIONS_A_READ`` of them, at once."""
    in_use = [
        f"and(form_id.eq.{form['id']},version.eq.{form['published_version']})"
        for form in forms
        if form["published_version"] is not None
    ]

    def read(wanted: list[str]) -> list[dict]:
        query = client.table("form_versions").select(_VERSION_COLUMNS).or_(",".join(wanted))
        return query.execute().data or []

    reads = fan_out(
        {
            str(at): lambda at=at: read(in_use[at : at + _VERSIONS_A_READ])
            for at in range(0, len(in_use), _VERSIONS_A_READ)
        }
    )
    return {str(row["form_id"]): row["blocks"] for rows in reads.values() for row in rows}


def _form_for_instructor(client, user_id, form_id) -> dict:
    """The form, once the caller is known to be its class's instructor."""
    form = load_form(client, form_id)
    authz.require_class_instructor(client, user_id, form["class_id"])
    return form


def _asked_of(client, form: dict) -> set[str]:
    """Who the form is for: the ids of the class's teams, or of its students."""
    if form["filled_in_by"] == "each_student":
        rows = paged(
            lambda count: (
                client.table("class_enrollments")
                .select("user_id", count=count)
                .eq("class_id", str(form["class_id"]))
                .eq("enrollment_role", authz.ROLE_STUDENT)
                .order("id")
            )
        )
        return {str(row["user_id"]) for row in rows}
    rows = paged(
        lambda count: (
            client.table("projects")
            .select("id", count=count)
            .eq("class_id", str(form["class_id"]))
            .order("id")
        )
    )
    return {str(row["id"]) for row in rows}


def form_out(client, form: dict) -> dict:
    """The form as its instructor's editor gets it, with how many answered.

    ``answers`` counts the teams (or the students) of the class as it is now, so someone who answered and
    left is not in it. ``answers_by_block`` counts every answer a block has, those given under an earlier
    version included. A description template has none to count: what is typed into it goes into a project's
    description, in the browser."""
    published = form["published_version"] is not None
    answerable = form["use"] != PROJECT_DESCRIPTION
    jobs = {}
    if answerable:
        jobs["asked"] = lambda: _asked_of(client, form)
    if published:
        jobs["blocks"] = lambda: published_blocks(client, form)
    if published and answerable:  # nobody can have answered a form that never was
        jobs["answers"] = lambda: answers.read_answers(
            client, form["id"], columns=answers.COUNT_COLUMNS
        )
    reads = fan_out(jobs)
    rows, asked = reads.get("answers", []), reads.get("asked", set())
    by_student = form["filled_in_by"] == "each_student"
    answered = {str(row["respondent_id" if by_student else "project_id"]) for row in rows}
    return {
        "id": form["id"],
        "class_id": form["class_id"],
        "use": form["use"],
        "assignment_id": form["assignment_id"],
        "title": form["title"],
        "started_from": form["started_from"],
        "filled_in_by": form["filled_in_by"],
        "team_page_on": form["team_page_on"],
        "status": "published" if published else "draft",
        "version": form["published_version"],
        "published_at": form["published_at"],
        "rev": form["draft_rev"],
        "saved_at": form["draft_saved_at"],
        "blocks": form["draft"],
        "published_blocks": reads.get("blocks"),
        "answers": {
            "answered": len(answered & asked),
            "total": len(asked),
            "unit": "students" if by_student else "teams" if answerable else "projects",
        },
        "answers_by_block": answers.counts_by_block(rows),
    }


def list_forms(user_id: str, class_id: UUID) -> dict:
    """The class's forms, oldest first. Who: its instructor."""
    client = get_client()
    authz.require_class_instructor(client, user_id, class_id)
    forms = (
        client.table("forms")
        .select(FORM_COLUMNS)
        .eq("class_id", str(class_id))
        .order("created_at")
        .execute()
    ).data or []
    in_use = _published_blocks_of(client, forms)
    return {
        "forms": [
            {
                "id": form["id"],
                "use": form["use"],
                "title": form["title"],
                "status": "draft" if form["published_version"] is None else "published",
                "version": form["published_version"],
                "has_changes": str(form["id"]) in in_use
                and blocks.differs(in_use[str(form["id"])], form["draft"]),
                "assignment_id": form["assignment_id"],
                "saved_at": form["draft_saved_at"],
            }
            for form in forms
        ]
    }


def get_form(user_id: str, form_id: UUID) -> dict:
    client = get_client()
    return form_out(client, _form_for_instructor(client, user_id, form_id))


# --------------------------------------------------------- starting points ----


def _start_out(start_id, source, title, about, label, found: list[dict]) -> dict:
    return {
        "id": start_id,
        "from": source,
        "title": title,
        "about": about,
        "class_label": label,
        **blocks.counts(found),
        "section_names": blocks.section_names(found),
    }


def list_starts(user_id: str, class_id: UUID, use: str) -> dict:
    """What a new form for ``use`` can start from: GrepThink's templates, then the caller's own forms in any
    of their classes (the last edited first; one with no block is nothing to start from), then nothing.
    Who: the class instructor."""
    client = get_client()
    authz.require_class_instructor(client, user_id, class_id)
    classes = (
        client.table("classes")
        .select(f"id, name, term, forms!forms_class_id_fkey({FORM_COLUMNS})")
        .eq("created_by", str(user_id))
        .execute()
    ).data or []
    own = [(form, cls) for cls in classes for form in cls["forms"] if form["use"] == use]
    own.sort(key=lambda pair: pair[0]["updated_at"], reverse=True)
    in_use = _published_blocks_of(client, [form for form, _ in own])
    starts = [
        _start_out(t.key, "grepthink", t.title, t.about, None, t.blocks)
        for t in TEMPLATES.values()
        if t.use == use
    ]
    for form, cls in own:
        found = in_use.get(str(form["id"]), form["draft"])
        if found:
            starts.append(
                _start_out(form["id"], "own", form["title"], None, class_label(cls), found)
            )
    starts.append(_start_out("blank", "blank", "Blank", "Start with an empty form", None, []))
    return {"starts": starts}


def _own_form(client, user_id, form_id: str, use: str) -> dict:
    """The caller's form a new one is copied from. Anything that is not in their list of starts is 404."""
    try:
        form = _first(client, FORM_COLUMNS, id=UUID(form_id), use=use)
    except ValueError:
        form = None
    if form is None or not authz.is_class_instructor(client, user_id, form["class_id"]):
        raise HTTPException(status_code=404, detail=START_NOT_FOUND)
    return form


def _parsed(found: list, use: str) -> list[dict]:
    try:
        return blocks.parse_draft(found, use)
    except blocks.DraftError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from None


def _started(client, user_id, start: FormStart, use: str) -> tuple[list[dict], str, str | None]:
    """The blocks a new form begins with, its ``started_from`` and the title it copies, if any."""
    if start.source == "template":
        template = TEMPLATES.get(start.id or "")
        if template is None or template.use != use:
            raise HTTPException(status_code=404, detail=START_NOT_FOUND)
        return copy.deepcopy(template.blocks), f"template:{template.key}", None
    if start.source == "form":
        form = _own_form(client, user_id, start.id or "", use)
        found = published_blocks(client, form)
        return form["draft"] if found is None else found, f"form:{form['id']}", form["title"]
    if start.source == "outline":
        return _parsed(start.blocks or [], use), "outline", None
    return [], "blank", None


def _custom_assignment(client, class_id, assignment_id) -> dict:
    rows = (
        client.table("assignments")
        .select("id, class_id, assignment_type, Title")
        .eq("id", str(assignment_id))
        .eq("class_id", str(class_id))
        .limit(1)
        .execute()
    ).data
    if not rows:
        raise HTTPException(status_code=404, detail=ASSIGNMENT_NOT_FOUND)
    if rows[0]["assignment_type"] != CUSTOM_TYPE:
        raise HTTPException(status_code=400, detail=NOT_A_CUSTOM_ASSIGNMENT)
    return rows[0]


def create_form(user_id: str, class_id: UUID, data: CreateFormRequest) -> dict:
    """Start the class's review form or description template, or a custom assignment's form, from a copy of its
    start.

    Who: the class instructor. Without a title of its own, a form of the class takes the one of the form it is
    copied from, and an assignment's form the assignment's. An assignment's form begins as filled in by each
    student. 409 when the class has a form of that use, or the assignment a form."""
    client = get_client()
    authz.require_class_instructor(client, user_id, class_id)
    if data.use == ASSIGNMENT:
        assignment = _custom_assignment(client, class_id, data.assignment_id)
        taken = form_of_assignment(client, data.assignment_id)
        exists = ASSIGNMENT_FORM_EXISTS
        default_title = assignment["Title"] or "Untitled form"
    else:
        taken = _form_of_class(client, class_id, data.use)
        exists, default_title = _ONE_PER_CLASS[data.use]
    if taken is not None:
        raise HTTPException(status_code=409, detail=exists)
    found, started_from, copied_title = _started(client, user_id, data.start, data.use)
    if data.use != ASSIGNMENT and copied_title:
        default_title = copied_title
    now = deadlines.now_utc().isoformat()
    row = {
        "class_id": str(class_id),
        "use": data.use,
        "assignment_id": str(data.assignment_id) if data.assignment_id else None,
        "title": data.title or default_title[:TITLE_MAX],
        "started_from": started_from,
        "filled_in_by": "each_student" if data.use == ASSIGNMENT else None,
        "draft": found,
        "draft_saved_at": now,
        "created_by": str(user_id),
        "created_at": now,
        "updated_at": now,
    }
    try:
        created = client.table("forms").insert(row).execute().data[0]
    except DatabaseConflictError:  # another request made it between the check and the insert
        raise HTTPException(status_code=409, detail=exists) from None
    return form_out(client, created)


# --------------------------------------------------------------- the draft ----


def _write_draft(client, form: dict, rev: int, changes: dict) -> dict:
    """Update the form and move its rev on, only while the rev is still ``rev``; else
    :class:`FormDraftStale`, with nothing written. Answers the row."""
    rows = (
        client.table("forms")
        .update({**changes, "draft_rev": rev + 1})
        .eq("id", str(form["id"]))
        .eq("draft_rev", rev)
        .execute()
    ).data
    if not rows:
        raise FormDraftStale()
    return rows[0]


def save_draft(user_id: str, form_id: UUID, data: SaveDraftRequest) -> dict:
    """The editor's autosave. The title and who fills the form in are the form's own, not a version's: they
    act at once on a published form too, and the second can no longer change there."""
    client = get_client()
    form = _form_for_instructor(client, user_id, form_id)
    found = _parsed(data.blocks, form["use"])
    if data.filled_in_by is not None and form["use"] != ASSIGNMENT:
        raise HTTPException(status_code=400, detail=FILLED_IN_BY_REVIEW)
    if data.rev != form["draft_rev"]:
        raise FormDraftStale()
    filled_in_by = data.filled_in_by or form["filled_in_by"]
    if form["published_version"] is not None and filled_in_by != form["filled_in_by"]:
        raise HTTPException(status_code=400, detail=FILLED_IN_BY_SETTLED)
    now = deadlines.now_utc().isoformat()
    saved = _write_draft(
        client,
        form,
        data.rev,
        {
            "title": data.title,
            "draft": found,
            "filled_in_by": filled_in_by,
            "draft_saved_at": now,
            "updated_at": now,
        },
    )
    return {"rev": saved["draft_rev"], "saved_at": saved["draft_saved_at"]}


def patch_form(user_id: str, form_id: UUID, data: PatchFormRequest) -> dict:
    """Turn "Show to students" on or off. It is not part of the draft: it acts at once."""
    client = get_client()
    form = _form_for_instructor(client, user_id, form_id)
    rows = (
        client.table("forms")
        .update({"team_page_on": data.team_page_on, "updated_at": deadlines.now_utc().isoformat()})
        .eq("id", str(form["id"]))
        .execute()
    ).data
    if not rows:
        raise HTTPException(status_code=404, detail=FORM_NOT_FOUND)
    return form_out(client, rows[0])


def delete_form(user_id: str, form_id: UUID) -> None:
    """Delete a form nobody could have answered yet."""
    client = get_client()
    form = _form_for_instructor(client, user_id, form_id)
    if form["published_version"] is not None:
        raise HTTPException(status_code=409, detail=PUBLISHED_FORM_STAYS)
    gone = (
        client.table("forms")
        .delete()
        .eq("id", str(form["id"]))
        .is_("published_version", "null")
        .execute()
    ).data
    if not gone:  # published between the read and the delete
        raise HTTPException(status_code=409, detail=PUBLISHED_FORM_STAYS)


# ---------------------------------------------------- publish and discard ----


def _version_row(client, form_id, version: int) -> dict | None:
    rows = (
        client.table("form_versions")
        .select(_VERSION_COLUMNS)
        .eq("form_id", str(form_id))
        .eq("version", version)
        .limit(1)
        .execute()
    ).data
    return rows[0] if rows else None


def _freeze(client, form: dict, row: dict) -> None:
    """Write the version ``row``, without ever changing a version a form points at.

    The row is there already when an earlier publish stopped between its two writes, or when another one is
    going on right now. Either way it may be replaced only while the draft is still the one being published,
    and only as long as nobody else has replaced it meanwhile (``published_at`` is still what was read): a
    publisher that was overtaken gets :class:`FormDraftStale`. A row that already holds the same blocks is
    written all the same: its new ``published_at`` is what stops a slower publisher from replacing it."""
    try:
        client.table("form_versions").insert(row).execute()
        return
    except DatabaseConflictError:
        found = _version_row(client, form["id"], row["version"])
    # Read after the version: a form still at this rev has not been pointed at that row.
    if found is None or load_form(client, form["id"])["draft_rev"] != form["draft_rev"]:
        raise FormDraftStale()
    replaced = (
        client.table("form_versions")
        .update({key: row[key] for key in ("blocks", "published_by", "published_at")})
        .eq("form_id", str(form["id"]))
        .eq("version", row["version"])
        .eq("published_at", found["published_at"])
        .execute()
    ).data
    if not replaced:
        raise FormDraftStale()


def publish_form(user_id: str, form_id: UUID, data: PublishFormRequest) -> dict:
    """Make the draft what people use: 422 with every error of the draft (``blocks.publish_errors``) when it
    is not ready.

    Two writes, in this order: the version, then the form that points at it. One that stopped in between has
    changed nothing for anyone, and publishing again ends with one version. A draft with nothing to publish
    makes no version."""
    client = get_client()
    form = _form_for_instructor(client, user_id, form_id)
    if data.rev != form["draft_rev"]:
        raise FormDraftStale()
    errors = blocks.publish_errors(form["draft"], form["use"])
    if errors:
        raise HTTPException(status_code=422, detail=errors)
    ready = blocks.normalise(form["draft"], form["use"])
    in_use = published_blocks(client, form)
    now = deadlines.now_utc().isoformat()
    if in_use is not None and not blocks.differs(in_use, ready):
        if form["draft"] != ready:  # settings left from another kind: not a change to anyone
            form = _write_draft(client, form, data.rev, {"draft": ready, "updated_at": now})
        return form_out(client, form)
    version = (form["published_version"] or 0) + 1
    _freeze(
        client,
        form,
        {
            "form_id": str(form["id"]),
            "version": version,
            "blocks": ready,
            "published_by": str(user_id),
            "published_at": now,
        },
    )
    form = _write_draft(
        client,
        form,
        data.rev,
        {"draft": ready, "published_version": version, "published_at": now, "updated_at": now},
    )
    events.record(
        "form_published",
        actor_id=user_id,
        class_id=form["class_id"],
        meta={"form_id": str(form["id"]), "use": form["use"], "version": version},
    )
    return form_out(client, form)


def discard_changes(user_id: str, form_id: UUID, data: DiscardRequest | None = None) -> dict:
    """Copy the published blocks back into the draft. The title is not part of a version: it stays.

    With a ``rev``, only the draft the caller is looking at is thrown away: changes another tab has saved
    since are refused as stale."""
    client = get_client()
    form = _form_for_instructor(client, user_id, form_id)
    if data is not None and data.rev is not None and data.rev != form["draft_rev"]:
        raise FormDraftStale()
    in_use = published_blocks(client, form)
    if in_use is None:
        raise HTTPException(status_code=409, detail=NEVER_PUBLISHED)
    now = deadlines.now_utc().isoformat()
    form = _write_draft(
        client,
        form,
        form["draft_rev"],
        {"draft": in_use, "draft_saved_at": now, "updated_at": now},
    )
    return form_out(client, form)
