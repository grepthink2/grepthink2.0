"""The ``custom`` assignment type in ``app/assignments``: an assignment whose questions are a form.

It is created as a draft, published only once its form is, and stays custom. The lists say how its form
stands and who has submitted. The class is ``tests/custom_forms_support.py``'s.
"""

from __future__ import annotations

import copy
from datetime import UTC, date, datetime

import pytest
from fastapi import HTTPException

from app.assignments import controller
from app.outbox import reminders
from app.search.controller import _assignments
from tests.conftest import header_for
from tests.custom_forms_support import (
    ALPHA,
    BETA,
    BLOCKS,
    CLASS,
    CUSTOM,
    DELTA,
    FORM,
    GAMMA,
    IN_TIME,
    INSTR,
    S1,
    S2,
    S3,
    S4,
    TA,
    TSR,
    assignment,
    custom_db,
    leave,
    seed_submission,
    the_assignment,
    the_form,
    unpublish_form,
)
from tests.forms_support import version_row

FORM_KEYS = {
    "form_status",
    "form_has_changes",
    "form_filled_in_by",
    "form_submitted",
    "form_total",
}
NEW = {
    "class_id": CLASS,
    "title": "Retrospective",
    "open_date": "2026-12-01",
    "close_date": "2026-12-10",
    "assignment_type": "custom",
}


@pytest.fixture
def db(monkeypatch, clock, fixed_school):
    clock(IN_TIME)
    fake = custom_db(fixed_school["id"])
    monkeypatch.setattr("app.core.db.service_client", fake, raising=False)
    return fake


def refused(call, status: int, detail: str) -> None:
    with pytest.raises(HTTPException) as caught:
        call()
    assert (caught.value.status_code, caught.value.detail) == (status, detail)


def update(assignment_id=CUSTOM, status=None, kind=None) -> dict:
    return controller.update_assignment(
        INSTR, assignment_id, None, None, None, status, assignment_type=kind
    )


def listed(user_id: str) -> dict:
    """The custom assignment as ``user_id``'s list has it."""
    rows = controller.get_assignments_for_class(user_id, CLASS)
    return next(row for row in rows if row["id"] == CUSTOM)


def form_state(row: dict) -> dict:
    return {key: value for key, value in row.items() if key.startswith("form_")}


# ------------------------------------------------- create, publish, delete ----


def test_a_custom_assignment_is_created_as_a_draft(db, client):
    res = client.post("/api/assignments", json=NEW, headers=header_for(sub=INSTR))

    assert res.status_code == 201
    row = res.json()
    assert "message" not in row
    assert row == next(a for a in db.rows("assignments") if a["id"] == row["id"])
    assert (row["assignment_type"], row["status"]) == ("custom", "draft")


def test_creating_one_published_is_refused(db, client):
    res = client.post(
        "/api/assignments", json=NEW | {"status": "publish"}, headers=header_for(sub=INSTR)
    )

    assert (res.status_code, res.json()["detail"]) == (
        400,
        "A custom form is published from its form",
    )
    assert db.writes() == []


def test_publishing_needs_a_published_form(db):
    the_assignment(db)["status"] = "draft"
    form = copy.deepcopy(the_form(db))

    db.rows("forms").clear()
    refused(lambda: update(status="publish"), 400, "Publish the form first")

    db.rows("forms").append(form | {"published_version": None})
    refused(lambda: update(status="publish"), 400, "Publish the form first")
    assert db.writes() == []

    the_form(db)["published_version"] = 1
    assert update(status="publish")["status"] == "publish"


def test_the_type_cannot_change_to_or_from_custom(db):
    db.rows("assignments").append(assignment(TSR, "tsr"))

    refused(lambda: update(kind="tsr"), 400, "A custom form cannot become another type")
    refused(lambda: update(TSR, kind="custom"), 400, "This assignment cannot become a custom form")
    assert db.writes() == []

    assert update(kind="custom")["assignment_type"] == "custom"
    assert update(TSR, kind="feedback")["assignment_type"] == "feedback"


def test_deleting_answers_204_with_no_body(db, client):
    res = client.delete(f"/api/assignments/{CUSTOM}", headers=header_for(sub=INSTR))

    assert (res.status_code, res.content) == (204, b"")
    assert db.rows("assignments") == []


# ------------------------------------------------------------- the lists ----


def test_the_instructors_list_carries_the_forms_state_and_counts(db):
    seed_submission(db, ALPHA, S1, S1)
    seed_submission(db, BETA, S1, S1)  # the same student, for their other team
    seed_submission(db, None, S4, S4)
    seed_submission(db, DELTA, TA, TA)  # became a TA after submitting: not counted

    assert form_state(listed(INSTR)) == {
        "form_status": "published",
        "form_has_changes": False,
        "form_filled_in_by": "each_student",
        "form_submitted": 2,
        "form_total": 5,
    }

    the_form(db)["filled_in_by"] = "team"
    db.rows("form_submissions").clear()
    seed_submission(db, ALPHA, None, S2)
    seed_submission(db, DELTA, None, TA)  # no student is on it
    row = listed(INSTR)
    assert (row["form_filled_in_by"], row["form_submitted"], row["form_total"]) == ("team", 1, 3)


def test_the_instructors_list_says_when_the_form_has_changes(db):
    the_form(db)["draft"][1]["question"] = "What did you ship?"
    # A publish that stopped before it moved the form on: the version in use is still 1.
    db.rows("form_versions").append(version_row(FORM, 2, copy.deepcopy(the_form(db)["draft"])))
    assert listed(INSTR)["form_has_changes"] is True

    the_form(db)["published_version"] = 2
    assert listed(INSTR)["form_has_changes"] is False


def test_the_instructors_list_of_a_form_not_published_yet(db):
    the_assignment(db)["status"] = "draft"
    unpublish_form(db)
    row = listed(INSTR)
    assert (row["form_status"], row["form_has_changes"]) == ("draft", False)

    db.rows("forms").clear()
    assert form_state(listed(INSTR)) == {
        "form_status": "none",
        "form_has_changes": False,
        "form_filled_in_by": None,
        "form_submitted": 0,
        "form_total": 5,
    }


def test_a_class_with_no_custom_assignment_has_no_form_keys(db):
    db.store["assignments"] = [assignment(TSR, "interest_form")]

    for user in (INSTR, S1):
        (row,) = controller.get_assignments_for_class(user, CLASS)
        assert not FORM_KEYS & set(row)
    assert not [q for q in db.queries if q["table"] == "forms"]


def test_only_a_custom_assignment_has_form_keys(db):
    db.rows("assignments").append(assignment(TSR, "interest_form"))

    for user in (INSTR, S1):
        rows = {a["id"]: a for a in controller.get_assignments_for_class(user, CLASS)}
        assert not FORM_KEYS & set(rows[TSR])


@pytest.mark.parametrize("user", [S1, TA])
def test_a_student_gets_filled_in_by_and_no_counts(db, user):
    assert form_state(listed(user)) == {"form_filled_in_by": "each_student"}
    assert form_state(controller.get_assignment(user, CUSTOM)) == {
        "form_filled_in_by": "each_student"
    }


def test_the_instructor_opens_one_with_no_form_yet(db):
    db.rows("forms").clear()
    assert controller.get_assignment(INSTR, CUSTOM)["form_filled_in_by"] is None


def test_the_list_stays_within_its_budget(db):
    def cost(user: str) -> int:
        db.reset_counter()
        controller.get_assignments_for_class(user, CLASS)
        return db.executes

    with_custom = cost(INSTR), cost(S1)
    db.store["assignments"] = [assignment(TSR, "interest_form")]
    without = cost(INSTR), cost(S1)

    assert without == (3, 3)
    assert with_custom == (5, 4)


def test_a_student_never_sees_a_draft_custom_assignment(db):
    def unseen() -> None:
        for user in (S1, TA):
            assert controller.get_assignments_for_class(user, CLASS) == []
            refused(
                lambda u=user: controller.get_assignment(u, CUSTOM), 404, "Assignment not found"
            )

    the_assignment(db)["status"] = "draft"
    unseen()

    the_assignment(db)["status"] = "publish"
    unpublish_form(db)
    unseen()

    db.rows("forms").clear()
    unseen()


# --------------------------------------------------------- my submissions ----


def places(user: str) -> list[tuple]:
    found = controller.get_my_submissions(user, CLASS)["custom"]
    return [(row["assignment_id"], row["project_id"]) for row in found]


def test_my_submissions_lists_each_place_i_submitted(db):
    seed_submission(db, ALPHA, S1, S1)
    seed_submission(db, BETA, S1, S1)
    seed_submission(db, None, S4, S4)
    db.reset_counter()

    assert places(S1) == [(CUSTOM, ALPHA), (CUSTOM, BETA)]
    assert db.executes <= 5, db.trace()
    assert places(S4) == [(CUSTOM, None)]
    assert places(S2) == []  # a teammate's own form is not theirs

    the_form(db)["filled_in_by"] = "team"
    db.rows("form_submissions").clear()
    seed_submission(db, ALPHA, None, S2)
    assert places(S1) == places(S2) == [(CUSTOM, ALPHA)]
    assert places(S3) == []


def test_my_submissions_drops_a_place_i_no_longer_have(db):
    seed_submission(db, ALPHA, S1, S1)
    leave(db, S1, ALPHA)
    assert places(S1) == []

    seed_submission(db, None, S4, S4)
    db.rows("project_members").append({"id": "m", "project_id": GAMMA, "user_id": S4})
    assert places(S4) == []


def test_my_submissions_keeps_quiet_about_a_draft(db):
    seed_submission(db, ALPHA, S1, S1)
    the_assignment(db)["status"] = "draft"
    assert places(S1) == []


# ------------------------------------------------------ search, reminders ----


def test_search_labels_it_and_links_each_role():
    rows = [assignment(class_id=role) for role in ("owner", "ta", "student")]
    found = _assignments(rows, {role: role for role in ("owner", "ta", "student")})

    assert {item["subtitle"] for item in found} == {"Custom form · due Dec 10"}
    assert {item["class_id"]: item["href"] for item in found} == {
        "owner": f"/app/modules/custom/{CUSTOM}",
        "ta": f"/app/assignments/{CUSTOM}",  # to read, not the TSR review
        "student": f"/app/assignments/{CUSTOM}",
    }


def test_no_reminder_is_planned_for_a_custom_assignment():
    on_the_last_day = datetime(2026, 12, 10, 18, tzinfo=UTC)
    due = assignment(classes={"status": "active", "institution_id": None})

    assert reminders.windows_due(due | {"assignment_type": "tsr"}, on_the_last_day)
    assert reminders.windows_due(due, on_the_last_day) == []


def test_another_type_can_still_be_created_published(db):
    row = controller.create_assignment(
        INSTR, CLASS, "TSR 9", date(2026, 12, 1), date(2026, 12, 9), "publish", "tsr"
    )
    assert row["status"] == "publish"


def test_the_blocks_here_could_be_published():
    from app.forms import blocks

    assert blocks.publish_errors(blocks.parse_draft(BLOCKS, "assignment"), "assignment") == []
    assert blocks.normalise(BLOCKS, "assignment") == BLOCKS
