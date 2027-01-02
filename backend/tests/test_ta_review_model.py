"""
Tests for the unified TA-review model:
  * TSR-overview visibility + TA Review targets now key off
    ``projects.assigned_ta_id`` (the single operational TA per team).
  * The end-of-quarter "additional reviewer" (``project_review_tas``):
    self-appoint (window-gated), instructor override, one-per-team cap,
    must-differ-from-main, owner-only release, and the demote cascade.

Runs the real controllers against the in-memory FakeSupabase.
"""

import pytest
from fastapi import HTTPException

import app.assignments.controller as assignments
import app.tas.controller as tas
from tests.fake_supabase import FakeSupabase
from tests.scrum_support import profile

INSTR = "instructor-1"
TA1 = "ta-1"  # assigned TA (main reviewer) of P1
TA2 = "ta-2"
TA3 = "ta-3"
S1 = "student-1"
CLASS = "class-1"
P1 = "proj-1"  # assigned_ta_id = TA1
P2 = "proj-2"  # no assigned TA


@pytest.fixture
def db(monkeypatch):
    fake = FakeSupabase(
        relations={
            ("projects", "classes"): ("class_id", "id", False),
            ("projects", "project_members"): ("id", "project_id", True),
            ("projects", "scrum_master_terms"): ("id", "project_id", True),
        },
        profiles=[
            profile(INSTR, "Ina"),
            profile(TA1, "Tara"),
            profile(TA2, "Tess"),
            profile(TA3, "Tom"),
            profile(S1, "Sam"),
        ],
        classes=[{"id": CLASS, "created_by": INSTR, "review_period_open": False}],
        class_enrollments=[
            {
                "id": f"enr-{u}",
                "class_id": CLASS,
                "user_id": u,
                "enrollment_role": ("ta" if u in (TA1, TA2, TA3) else "student"),
            }
            for u in (TA1, TA2, TA3, S1)
        ],
        projects=[
            # P1 has booked a review slot, so TAs may sign up to review it.
            {
                "id": P1,
                "class_id": CLASS,
                "name": "Alpha",
                "assigned_ta_id": TA1,
                "final_review_at": "2026-12-07T17:00:00+00:00",
            },
            {"id": P2, "class_id": CLASS, "name": "Beta", "assigned_ta_id": None},
        ],
        assignments=[
            {
                "id": "a1",
                "class_id": CLASS,
                "Title": "TSR 1",
                "assignment_type": "tsr",
                "open_date": "2026-07-01",
                "close_date": "2026-07-08",
                "status": "open",
            },
        ],
        project_review_tas=[],
    )
    monkeypatch.setattr("app.core.db.service_client", fake, raising=False)
    return fake


# --------------------------------------------------------------------------
# TSR-overview access + TA Review targets read projects.assigned_ta_id
# --------------------------------------------------------------------------


def test_tsr_access_instructor_unrestricted(db):
    projects = assignments.get_instructor_tsr_overview(INSTR, "a1")["projects"]
    assert {p["id"] for p in projects} == {P1, P2}


def test_tsr_access_ta_scoped_to_assigned(db):
    projects = assignments.get_instructor_tsr_overview(TA1, "a1")["projects"]
    assert [p["id"] for p in projects] == [P1]
    # TA2 is a class TA but isn't the assigned TA of any team -> empty scope.
    assert assignments.get_instructor_tsr_overview(TA2, "a1")["projects"] == []


def test_review_targets_read_scalar(db):
    out = tas.get_ta_review_targets(TA1, CLASS)
    assert {p["id"] for p in out["projects"]} == {P1}
    assert [a["id"] for a in out["assignments"]] == ["a1"]


def test_list_project_tas_reads_scalar(db):
    assigned = tas.list_project_tas(INSTR, P1)
    assert [t["user_id"] for t in assigned] == [TA1]
    assert tas.list_project_tas(INSTR, P2) == []


def test_an_assigned_ta_from_the_old_site_cannot_be_messaged(db):
    assert tas.list_project_tas(INSTR, P1)[0]["can_message"] is True
    assert tas.list_project_tas(TA1, P1)[0]["can_message"] is False  # themselves
    old = "01d01d01-0001-8000-8000-000000000007"
    next(p for p in db.rows("projects") if p["id"] == P1)["assigned_ta_id"] = old
    assert tas.list_project_tas(INSTR, P1)[0]["can_message"] is False


def test_demote_clears_assigned_and_review(db):
    db.rows("project_review_tas").append(
        {"id": "prt-x", "class_id": CLASS, "project_id": P2, "user_id": TA1}
    )
    tas.demote_ta(INSTR, CLASS, TA1)
    p1 = next(p for p in db.rows("projects") if p["id"] == P1)
    assert p1["assigned_ta_id"] is None
    assert not [r for r in db.rows("project_review_tas") if r["user_id"] == TA1]
    # TSR access is revoked too (TA1 is now a student).
    with pytest.raises(HTTPException):
        assignments.get_instructor_tsr_overview(TA1, "a1")


# --------------------------------------------------------------------------
# End-of-quarter additional-reviewer mechanics
# --------------------------------------------------------------------------


def test_self_appoint_when_window_open(db):
    tas.set_review_window(INSTR, CLASS, True)
    tas.set_review_ta(TA2, P1)
    rows = [r for r in db.rows("project_review_tas") if r["project_id"] == P1]
    assert [r["user_id"] for r in rows] == [TA2]


def test_additional_must_differ_from_main(db):
    tas.set_review_window(INSTR, CLASS, True)
    # TA1 is P1's assigned (main) TA -> cannot also be its additional reviewer.
    with pytest.raises(HTTPException) as exc:
        tas.set_review_ta(TA1, P1)
    assert exc.value.status_code == 400


def test_cap_one_additional_reviewer(db):
    tas.set_review_window(INSTR, CLASS, True)
    tas.set_review_ta(TA2, P1)
    with pytest.raises(HTTPException) as exc:
        tas.set_review_ta(TA3, P1)  # seat already taken
    assert exc.value.status_code == 409
    # Re-appointing the same TA is idempotent (no error, no duplicate row).
    tas.set_review_ta(TA2, P1)
    assert len([r for r in db.rows("project_review_tas") if r["project_id"] == P1]) == 1


def test_the_review_ta_releases_their_own_seat(db):
    tas.set_review_window(INSTR, CLASS, True)
    tas.set_review_ta(TA2, P1)
    tas.release_review_ta(TA2, P1, TA2)
    assert [r for r in db.rows("project_review_tas") if r["project_id"] == P1] == []


def test_instructor_override_bypasses_window_and_replaces(db):
    # Window closed; instructor appoints TA2 (override bypasses the window).
    tas.set_review_ta(INSTR, P1, TA2)
    assert [r["user_id"] for r in db.rows("project_review_tas") if r["project_id"] == P1] == [TA2]
    # Instructor replaces the additional reviewer with TA3.
    tas.set_review_ta(INSTR, P1, TA3)
    assert [r["user_id"] for r in db.rows("project_review_tas") if r["project_id"] == P1] == [TA3]
    # Instructor can release anyone.
    tas.release_review_ta(INSTR, P1, TA3)
    assert [r for r in db.rows("project_review_tas") if r["project_id"] == P1] == []


def test_instructor_cannot_appoint_non_ta(db):
    with pytest.raises(HTTPException) as exc:
        tas.set_review_ta(INSTR, P1, S1)  # S1 is a student, not a TA
    assert exc.value.status_code == 400
