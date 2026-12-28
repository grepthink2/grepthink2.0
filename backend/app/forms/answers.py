"""The answer store: the only code that reads or writes ``form_answers`` and ``form_submissions``.

One answer is one row, and its id is worked out from what it answers (``answer_id``), so an answer has one
possible row: writing it again replaces it, two people saving at once cannot make two of it, and an upsert
needs no unique key over columns that may be null.

An answer keeps the version of the form it was given under. ``split_earlier`` tells the ones that still belong
to the form as it is now from the ones given to a question that has changed since. Neither is ever altered by
an edit of the form.

These functions check nothing about the caller: who may read or write an answer is the controller's to decide.
"""

from __future__ import annotations

import uuid
from collections.abc import Iterable

from app.core.db import paged
from app.forms.blocks import ROLES, shape_key

#: What every derived id is made under. Changing it would orphan every stored answer.
FORMS_NAMESPACE = uuid.UUID("a2dc58a9-9d59-43b1-afa7-7c38d9dc9dfc")

#: "Whatever it is", for a filter whose ``None`` means "the ones with none".
ANY = object()

ANSWER_COLUMNS = (
    "id, form_id, block_id, version, project_id, respondent_role, respondent_id, subject_id, value, "
    "updated_by, updated_at"
)
#: What the counts need: no value, which can be 10,000 characters.
COUNT_COLUMNS = "id, block_id, project_id, respondent_id"
SUBMISSION_COLUMNS = (
    "id, form_id, project_id, respondent_id, version, submitted_at, updated_at, submitted_by"
)


def _derived(*parts) -> str:
    return str(uuid.uuid5(FORMS_NAMESPACE, "|".join(str(part or "") for part in parts)))


def answer_id(form_id, project_id, role, respondent_id, block_id, subject_id) -> str:
    return _derived(form_id, project_id, role, respondent_id, block_id, subject_id)


def submission_id(form_id, project_id, respondent_id) -> str:
    return _derived(form_id, project_id, respondent_id)


def _text_or_none(value) -> str | None:
    return str(value) if value else None


def answer_row(
    *,
    form_id,
    project_id,
    role: str,
    respondent_id,
    block_id: str,
    subject_id,
    value: object,
    version: int,
    updated_by,
    now,
) -> dict:
    """The ``form_answers`` row of one answer, with its derived id."""
    return {
        "id": answer_id(form_id, project_id, role, respondent_id, block_id, subject_id),
        "form_id": str(form_id),
        "block_id": block_id,
        "version": version,
        "project_id": _text_or_none(project_id),
        "respondent_role": role,
        "respondent_id": _text_or_none(respondent_id),
        "subject_id": _text_or_none(subject_id),
        "value": value,
        "updated_by": _text_or_none(updated_by),
        "updated_at": now,
    }


def _narrowed(query, column: str, wanted):
    if wanted is ANY:
        return query
    return query.is_(column, "null") if wanted is None else query.eq(column, str(wanted))


def _read(
    client, table: str, columns: str, form_id, project_id, respondent_id, roles
) -> list[dict]:
    def build(count: str | None):
        query = client.table(table).select(columns, count=count).eq("form_id", str(form_id))
        query = _narrowed(query, "project_id", project_id)
        query = _narrowed(query, "respondent_id", respondent_id)
        if roles is not None:
            query = query.in_("respondent_role", list(roles))
        return query.order("id")

    return paged(build)


def read_answers(
    client,
    form_id,
    *,
    project_id=ANY,
    respondent_id=ANY,
    roles: Iterable[str] | None = None,
    columns: str = ANSWER_COLUMNS,
) -> list[dict]:
    """A form's answers, all of them unless narrowed. ``project_id=None`` is the answers of no team."""
    return _read(client, "form_answers", columns, form_id, project_id, respondent_id, roles)


def write_answers(client, *, upserts: list[dict], delete_ids: list[str]) -> None:
    """Save ``upserts`` (rows of ``answer_row``) and delete the cleared ones: at most one delete and one
    upsert. Everything is checked before this: nothing here is."""
    if delete_ids:
        client.table("form_answers").delete().in_("id", list(delete_ids)).execute()
    if upserts:
        client.table("form_answers").upsert(upserts, on_conflict="id").execute()


def load_versions(client, form_id, versions: set[int]) -> dict[int, list[dict]]:
    """``{version: its blocks}`` for the versions asked for."""
    if not versions:
        return {}
    rows = (
        client.table("form_versions")
        .select("version, blocks")
        .eq("form_id", str(form_id))
        .in_("version", sorted(versions))
        .execute()
    ).data or []
    return {row["version"]: row["blocks"] for row in rows}


def split_earlier(
    rows: list[dict], by_version: dict[int, list[dict]], current: list[dict]
) -> tuple[list[dict], list[dict]]:
    """``rows`` as (the current ones, the ones from an earlier version).

    An answer is current while its block is in ``current``, the published blocks, and answers the same way as
    in the version it was given under (``shape_key``). An earlier one comes with ``block``, the block as it was
    asked. ``by_version`` holds every version the rows name (``load_versions``)."""
    now = {block["id"]: shape_key(block) for block in current}
    asked = {v: {block["id"]: block for block in blocks} for v, blocks in by_version.items()}
    kept: list[dict] = []
    earlier: list[dict] = []
    for row in rows:
        block = asked[row["version"]][row["block_id"]]
        if now.get(row["block_id"]) == shape_key(block):
            kept.append(row)
        else:
            earlier.append({**row, "block": block})
    return kept, earlier


def answer_out(row: dict) -> dict:
    """An answer as the API gives it. ``role`` is null on an assignment's answers, which the web client keys
    without one."""
    role = row["respondent_role"]
    return {
        "block_id": row["block_id"],
        "role": role if role in ROLES else None,
        "subject_id": row["subject_id"],
        "value": row["value"],
        "version": row["version"],
        "updated_by": row["updated_by"],
        "updated_at": row["updated_at"],
    }


def counts_by_block(rows: list[dict]) -> dict[str, int]:
    """How many answered each block: teams on a review or a team's assignment, students on their own. An
    answer for each member, or from two roles, is still one team's."""
    who: dict[str, set] = {}
    for row in rows:
        who.setdefault(row["block_id"], set()).add((row["project_id"], row["respondent_id"]))
    return {block_id: len(found) for block_id, found in who.items()}


def read_submissions(client, form_id, *, project_id=ANY, respondent_id=ANY) -> list[dict]:
    return _read(
        client, "form_submissions", SUBMISSION_COLUMNS, form_id, project_id, respondent_id, None
    )


def upsert_submission(
    client, *, form_id, project_id, respondent_id, version: int, submitted_by, now
) -> dict:
    """Record a hand-in and answer its row. ``submitted_at`` keeps the first time, which is what decides
    whether it was late."""
    row = {
        "id": submission_id(form_id, project_id, respondent_id),
        "form_id": str(form_id),
        "project_id": _text_or_none(project_id),
        "respondent_id": _text_or_none(respondent_id),
        "version": version,
        "submitted_at": now,
        "updated_at": now,
        "submitted_by": _text_or_none(submitted_by),
    }
    before = (
        client.table("form_submissions")
        .select("submitted_at")
        .eq("id", row["id"])
        .limit(1)
        .execute()
    ).data
    if before:
        row["submitted_at"] = before[0]["submitted_at"]
    client.table("form_submissions").upsert(row, on_conflict="id").execute()
    return row
