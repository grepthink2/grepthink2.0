"""What a FakeSupabase needs to hold forms: the four tables of 2026-12-28_forms.sql beside the class,
enrollment, project, member and assignment tables, the embeds ``app.forms`` reads, and row builders.

``FormsFake`` imitates what that file's tables do on an insert, which the plain fake does not: a new form gets
the columns' defaults, and a second row of a unique key is refused with 23505 (a class's review form or
description template, an assignment's form, a form's version). The CHECKs and the cascades are for a real database to prove.
"""

from __future__ import annotations

from postgrest.exceptions import APIError

from tests.fake_supabase import FakeSupabase

RELATIONS = {
    ("classes", "forms!forms_class_id_fkey"): ("id", "class_id", True),
    ("forms", "classes!forms_class_id_fkey"): ("class_id", "id", False),
}

AT = "2026-12-01T18:00:00+00:00"

_FORM_DEFAULTS = {
    "assignment_id": None,
    "filled_in_by": None,
    "team_page_on": True,
    "draft": [],
    "draft_rev": 0,
    "draft_saved_at": AT,
    "published_version": None,
    "published_at": None,
    "created_by": None,
    "created_at": AT,
    "updated_at": AT,
}


def _refuse_duplicate() -> None:
    raise APIError(
        {
            "code": "23505",
            "message": "duplicate key value violates unique constraint",
            "details": None,
            "hint": None,
        }
    )


def _form_inserted(db: FakeSupabase, row: dict) -> None:
    for column, default in _FORM_DEFAULTS.items():
        row.setdefault(column, default)
    for other in db.rows("forms"):
        one_per_class = (
            row["use"] == other["use"]
            and row["use"] in ("final_review", "project_description")
            and str(row["class_id"]) == str(other["class_id"])
        )
        same_assignment = row["assignment_id"] is not None and str(row["assignment_id"]) == str(
            other["assignment_id"]
        )
        if one_per_class or same_assignment:
            _refuse_duplicate()


def _version_inserted(db: FakeSupabase, row: dict) -> None:
    key = (str(row["form_id"]), row["version"])
    if any((str(v["form_id"]), v["version"]) == key for v in db.rows("form_versions")):
        _refuse_duplicate()


class FormsFake(FakeSupabase):
    def __init__(self, **tables: list[dict]):
        super().__init__(
            relations=RELATIONS,
            triggers={
                ("forms", "insert"): _form_inserted,
                ("form_versions", "insert"): _version_inserted,
            },
            **tables,
        )


def class_row(class_id: str, created_by: str, name: str = "CSE 115B", term: str = "Winter") -> dict:
    return {"id": class_id, "created_by": created_by, "name": name, "term": term}


def form_row(form_id: str, class_id: str, **columns) -> dict:
    """A ``forms`` row: a review form that was never published, unless ``columns`` say otherwise."""
    return {
        "id": form_id,
        "class_id": class_id,
        "use": "final_review",
        "title": "Final review form",
        "started_from": "blank",
        **_FORM_DEFAULTS,
        **columns,
    }


def version_row(form_id: str, version: int, blocks: list[dict]) -> dict:
    return {
        "form_id": form_id,
        "version": version,
        "blocks": blocks,
        "published_by": None,
        "published_at": AT,
    }
