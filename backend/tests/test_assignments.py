"""Behaviour + round-trip budgets for app.assignments (previously untested).

Covers the class assignment list (instructor stats / student view), TSR entry
edits, the instructor/TA TSR overview, the feedback overview, and the new
``my-submissions`` read that replaces the per-assignment fan-outs on the
student Assignments page and dashboard.
"""

from __future__ import annotations

import datetime as dt
from unittest.mock import patch
from uuid import UUID

import pytest
from fastapi import HTTPException
from pydantic import ValidationError

from app.assignments import controller as assignments
from app.assignments import deadlines
from app.assignments.models import UpdateTSREntryRequest
from app.core import authz
from app.tsr import controller as tsr_controller
from app.tsr.models import CreateTSRRequest
from app.tsr.scrum_master import NOT_TSR_SCRUM_MASTER
from tests.conftest import ISTINYE_INSTITUTION, header_for
from tests.fake_supabase import FakeSupabase

INSTR, OTHER_INSTR = "00000000-0000-4000-8000-0000000000a1", "00000000-0000-4000-8000-0000000000a2"
TA1 = "00000000-0000-4000-8000-0000000000b1"
S1, S2, S3, OUTSIDER = (
    "00000000-0000-4000-8000-000000000001",
    "00000000-0000-4000-8000-000000000002",
    "00000000-0000-4000-8000-000000000003",
    "00000000-0000-4000-8000-000000000009",
)
CLASS = "00000000-0000-4000-8000-0000000000c1"
P1, P2, P3 = (
    "00000000-0000-4000-8000-0000000000d1",
    "00000000-0000-4000-8000-0000000000d2",
    "00000000-0000-4000-8000-0000000000d3",
)
A_TSR, A_DRAFT, A_FB, A_FORM = (
    "00000000-0000-4000-8000-0000000000e1",
    "00000000-0000-4000-8000-0000000000e2",
    "00000000-0000-4000-8000-0000000000e3",
    "00000000-0000-4000-8000-0000000000e4",
)


#: What ``tsr_submission_stats`` answers for each TSR; A_DRAFT has no row.
TSR_STATS = {
    A_TSR: {
        "teams_total": 2,
        "teams_complete": 1,
        "teams_partial": 0,
        "students_total": 3,
        "students_submitted": 2,
        "has_responses": True,
    },
}
STAT_KEYS = (
    "has_tsr_responses",
    "teams_total",
    "teams_complete",
    "teams_partial",
    "students_total",
    "students_submitted",
)


def _tsr_submission_stats(params: dict) -> list[dict]:
    """The SQL function's answer: one row per TSR id passed that ``TSR_STATS`` holds."""
    return [
        {"assignment_id": aid, **TSR_STATS[aid]}
        for aid in params["p_assignment_ids"]
        if aid in TSR_STATS
    ]


def _trace(db) -> list[str]:
    return [f"{q['table']}:{q['op']}" for q in db.queries]


def _profile(uid: str, first: str, role: str = "student") -> dict:
    return {
        "id": uid,
        "email": f"{uid}@ucsc.edu",
        "first_name": first,
        "last_name": "X",
        "role": role,
    }


@pytest.fixture
def db(monkeypatch, fixed_school):
    """P1 (TA1) = {S1, S2}; P2 = {S3}; P3 has no members. S1 submitted TSRs about
    S2 (twice: an old and a newer row) and a feedback response; S2 reviewed S1.
    S2 has been P1's scrum master since before TSR 1 opened.

    The class's school is on UTC-8 all year (``fixed_school``), so every day ends at
    08:00 UTC whatever the date's daylight-saving status in a real zone."""
    fake = FakeSupabase(
        profiles=[
            _profile(INSTR, "Ina", "instructor"),
            _profile(OTHER_INSTR, "Ivo", "instructor"),
            _profile(TA1, "Tara"),
            _profile(S1, "Sam"),
            _profile(S2, "Sara"),
            _profile(S3, "Sid"),
            _profile(OUTSIDER, "Oz"),
        ],
        classes=[{"id": CLASS, "created_by": INSTR, "institution_id": fixed_school["id"]}],
        class_enrollments=[
            {
                "id": f"e-{u}",
                "class_id": CLASS,
                "user_id": u,
                "enrollment_role": "ta" if u == TA1 else "student",
            }
            for u in (TA1, S1, S2, S3)
        ],
        projects=[
            {"id": P1, "class_id": CLASS, "name": "Alpha", "assigned_ta_id": TA1},
            {"id": P2, "class_id": CLASS, "name": "Beta", "assigned_ta_id": None},
            {"id": P3, "class_id": CLASS, "name": "Gamma", "assigned_ta_id": None},
        ],
        project_members=[
            {"project_id": P1, "user_id": S1, "role": "member"},
            {"project_id": P1, "user_id": S2, "role": "scrum master"},
            {"project_id": P2, "user_id": S3, "role": "member"},
        ],
        scrum_master_terms=[
            {
                "id": "term-s2",
                "project_id": P1,
                "user_id": S2,
                "started_at": "2025-12-01T00:00:00+00:00",
                "ended_at": None,
            },
        ],
        assignments=[
            {
                "id": A_TSR,
                "class_id": CLASS,
                "Title": "TSR 1",
                "assignment_type": "tsr",
                "status": "publish",
                "open_date": "2026-01-01",
                "close_date": "2026-01-08",
                "due_at": "2026-01-09T08:00:00+00:00",
                "created_at": "2026-01-01T00:00:00+00:00",
            },
            {
                "id": A_DRAFT,
                "class_id": CLASS,
                "Title": "TSR 2",
                "assignment_type": "tsr",
                "status": "draft",
                "open_date": "2026-02-01",
                "close_date": "2026-02-08",
                "due_at": "2026-02-09T08:00:00+00:00",
                "created_at": "2026-01-02T00:00:00+00:00",
            },
            {
                "id": A_FB,
                "class_id": CLASS,
                "Title": "Feedback",
                "assignment_type": "feedback",
                "status": "publish",
                "open_date": "2026-03-01",
                "close_date": "2026-03-08",
                "due_at": "2026-03-09T08:00:00+00:00",
                "created_at": "2026-01-03T00:00:00+00:00",
            },
            {
                "id": A_FORM,
                "class_id": CLASS,
                "Title": "Interest",
                "assignment_type": "interest_form",
                "status": "publish",
                "open_date": "2026-01-01",
                "close_date": "2026-01-02",
                "due_at": "2026-01-03T08:00:00+00:00",
                "created_at": "2026-01-04T00:00:00+00:00",
            },
        ],
        TSRs=[
            {
                "id": "t-old",
                "assignment_id": A_TSR,
                "project_id": P1,
                "evaluator_id": S1,
                "evaluatee_id": S2,
                "percent_contribution": 40,
                "positive_feedback": "old",
                "constructive_feedback": None,
                "scrum_master_tickets": None,
                "scrum_master_assessment": None,
                "scrum_master_notes": None,
                "created_at": "2026-01-02T00:00:00+00:00",
                "updated_at": "2026-01-02T00:00:00+00:00",
            },
            {
                "id": "t-new",
                "assignment_id": A_TSR,
                "project_id": P1,
                "evaluator_id": S1,
                "evaluatee_id": S2,
                "percent_contribution": 50,
                "positive_feedback": "new",
                "constructive_feedback": "c",
                "scrum_master_tickets": None,
                "scrum_master_assessment": None,
                "scrum_master_notes": None,
                "created_at": "2026-01-03T00:00:00+00:00",
                "updated_at": "2026-01-03T00:00:00+00:00",
            },
            {
                "id": "t-s2",
                "assignment_id": A_TSR,
                "project_id": P1,
                "evaluator_id": S2,
                "evaluatee_id": S1,
                "percent_contribution": 50,
                "positive_feedback": "p",
                "constructive_feedback": None,
                "scrum_master_tickets": "T-1",
                "scrum_master_assessment": None,
                "scrum_master_notes": None,
                "created_at": "2026-01-03T00:00:00+00:00",
            },
        ],
        feedback_submissions=[
            {
                "id": "f1",
                "assignment_id": A_FB,
                "student_id": S1,
                "q1_liked": "a",
                "q2_frustrating": "b",
                "q3_missing_feature": "c",
                "q4_bugs": "d",
                "q5_suggestions": "e",
                "created_at": "2026-03-02T00:00:00+00:00",
                "updated_at": "2026-03-02T00:00:00+00:00",
            },
        ],
        events=[],
        rpc={"tsr_submission_stats": _tsr_submission_stats},
        relations={
            ("projects", "classes"): ("class_id", "id", False),
            ("projects", "project_members"): ("id", "project_id", True),
            ("projects", "scrum_master_terms"): ("id", "project_id", True),
            ("TSRs", "projects"): ("project_id", "id", False),
            ("TSRs", "assignments"): ("assignment_id", "id", False),
            ("TSRs", "profiles!TSRs_evaluator_id_fkey"): ("evaluator_id", "id", False),
            ("TSRs", "profiles!TSRs_evaluatee_id_fkey"): ("evaluatee_id", "id", False),
            ("assignments", "classes"): ("class_id", "id", False),
        },
    )
    monkeypatch.setattr("app.core.db.service_client", fake, raising=False)
    return fake


def _rotate_p1_to_s1(db, at: str) -> None:
    """S2 hands P1's scrum master role to S1 at ``at``, as the trigger on project_members records it."""
    for member in db.rows("project_members"):
        if member["project_id"] == P1:
            member["role"] = "scrum master" if member["user_id"] == S1 else "member"
    db.rows("scrum_master_terms")[0]["ended_at"] = at
    db.rows("scrum_master_terms").append(
        {"id": "term-s1", "project_id": P1, "user_id": S1, "started_at": at, "ended_at": None}
    )


# ------------------------------------------------------- assignment list


def test_instructor_list_has_stats_and_is_bounded(db):
    out = {a["id"]: a for a in assignments.get_assignments_for_class(INSTR, CLASS)}
    assert set(out) == {A_TSR, A_DRAFT, A_FB, A_FORM}
    assert tuple(out[A_TSR][k] for k in STAT_KEYS) == (True, 2, 1, 0, 3, 2)
    # The function answered no row for A_DRAFT.
    assert tuple(out[A_DRAFT][k] for k in STAT_KEYS) == (False, 0, 0, 0, 0, 0)
    assert "teams_submitted" not in out[A_TSR] and "teams_submitted" not in out[A_DRAFT]
    assert (out[A_FB]["feedback_submitted"], out[A_FB]["feedback_total"]) == (1, 4)
    assert "teams_total" not in out[A_FB] and "feedback_total" not in out[A_TSR]
    assert "teams_total" not in out[A_FORM] and "feedback_total" not in out[A_FORM]
    assert [a["id"] for a in assignments.get_assignments_for_class(INSTR, CLASS)] == [
        A_FORM,
        A_FB,
        A_DRAFT,
        A_TSR,
    ]
    db.reset_counter()
    assignments.get_assignments_for_class(INSTR, CLASS)
    calls = [q for q in db.queries if q["table"] == "rpc:tsr_submission_stats"]
    assert len(calls) == 1
    assert set(calls[0]["filters"][0]["p_assignment_ids"]) == {A_TSR, A_DRAFT}
    assert not [q for q in db.queries if q["table"] in ("TSRs", "projects")], _trace(db)
    # the class, the enrollment and the assignments, then the stats function and the two
    # feedback reads
    assert db.executes <= 6, _trace(db)


def test_a_class_without_tsrs_calls_no_stats_function(db):
    db.rows("assignments")[:] = [
        a for a in db.rows("assignments") if a["assignment_type"] in ("feedback", "interest_form")
    ]
    db.reset_counter()
    assignments.get_assignments_for_class(INSTR, CLASS)
    assert not [q for q in db.queries if q["table"] == "rpc:tsr_submission_stats"], _trace(db)


def test_stat_keys_are_absent_when_a_type_has_no_assignments(db):
    db.rows("assignments")[:] = [a for a in db.rows("assignments") if a["assignment_type"] == "tsr"]
    out = assignments.get_assignments_for_class(INSTR, CLASS)
    assert all("feedback_total" not in a for a in out)
    assert all("teams_total" in a for a in out)


def test_student_list_is_published_only_and_bounded(db):
    out = assignments.get_assignments_for_class(S1, CLASS)
    assert [a["id"] for a in out] == [A_FORM, A_FB, A_TSR]
    assert all("teams_total" not in a and "feedback_total" not in a for a in out)
    assert db.executes <= 3, _trace(db)


def test_list_access_rules(db):
    # Another class's instructor is not enrolled here: the account role opens nothing.
    for caller in (OTHER_INSTR, OUTSIDER):
        with pytest.raises(HTTPException) as exc:
            assignments.get_assignments_for_class(caller, CLASS)
        assert (exc.value.status_code, exc.value.detail) == (
            403,
            "You are not enrolled in this class",
        )


def test_a_ta_whose_account_is_an_instructor_sees_published_assignments(db):
    # Make TA1's account an instructor: the list must still treat them as enrolled, not refuse.
    next(p for p in db.rows("profiles") if p["id"] == TA1)["role"] = "instructor"
    out = assignments.get_assignments_for_class(TA1, CLASS)
    assert out and all(a["status"] == "publish" for a in out)


def test_the_class_owner_sees_every_status_whatever_the_account_role(db):
    next(p for p in db.rows("profiles") if p["id"] == INSTR)["role"] = "student"
    out = {a["id"]: a for a in assignments.get_assignments_for_class(INSTR, CLASS)}
    assert set(out) == {A_TSR, A_DRAFT, A_FB, A_FORM}
    assert out[A_TSR]["teams_total"] == 2


# ------------------------------------------------------------ TSR entry edit


def test_evaluator_edit_returns_the_entry_with_its_project_and_is_bounded(db, clock):
    clock(NOW_BEFORE)  # an evaluator may edit only inside the submission window
    entry = assignments.update_tsr_entry(
        S1, A_TSR, "t-new", percent_contribution=60, constructive_feedback="better"
    )
    assert entry["tsr_id"] == "t-new"
    assert entry["project_id"] == P1  # was None: the re-select omitted the column
    assert (entry["percent_contribution"], entry["constructive_feedback"]) == (60, "better")
    assert (entry["evaluator_name"], entry["evaluatee_name"]) == ("Sam X", "Sara X")
    assert entry["scrum_master_tickets"] == ""
    assert next(r for r in db.rows("TSRs") if r["id"] == "t-new")["percent_contribution"] == 60
    # the TSR (its project, class and assignment window embedded), the update (both people
    # embedded) and the tsr_updated event write
    assert db.executes == 3, _trace(db)


def test_the_instructor_edits_any_tsr_entry_and_the_event_says_so(db):
    assignments.update_tsr_entry(INSTR, A_TSR, "t-s2", positive_feedback="edited")
    assert next(r for r in db.rows("TSRs") if r["id"] == "t-s2")["positive_feedback"] == "edited"
    # the TSR (its project, class and assignment window embedded), the update (both people
    # embedded) and the event; the instructor's edit checks no window
    assert db.executes == 3, _trace(db)
    # One event, by the instructor: analytics tells staff corrections from evaluator edits by actor.
    (event,) = db.rows("events")
    assert {k: event[k] for k in ("kind", "actor_id", "class_id", "project_id", "meta")} == {
        "kind": "tsr_updated",
        "actor_id": INSTR,
        "class_id": CLASS,
        "project_id": P1,
        "meta": {"assignment_id": A_TSR, "evaluatee_id": S1},
    }


def test_an_evaluators_scrum_master_answers_follow_the_tsrs_scrum_master(db, clock):
    clock(NOW_BEFORE)
    _rotate_p1_to_s1(db, "2026-01-03T18:00:00+00:00")  # after TSR 1 opened: S2 keeps its step
    db.reset_counter()
    entry = assignments.update_tsr_entry(S2, A_TSR, "t-s2", scrum_master_notes="ran standups")
    assert entry["scrum_master_notes"] == "ran standups"
    assert db.executes == 3, _trace(db)
    db.reset_counter()
    with pytest.raises(HTTPException) as exc:
        assignments.update_tsr_entry(S1, A_TSR, "t-new", scrum_master_notes="")
    assert (exc.value.status_code, exc.value.detail) == (403, NOT_TSR_SCRUM_MASTER)
    assert _trace(db) == ["TSRs:select"]
    assert next(r for r in db.rows("TSRs") if r["id"] == "t-new")["scrum_master_notes"] is None


def test_the_instructor_edits_scrum_master_answers_whatever_the_terms(db):
    db.rows("scrum_master_terms").clear()
    entry = assignments.update_tsr_entry(INSTR, A_TSR, "t-new", scrum_master_tickets="T-7")
    assert entry["scrum_master_tickets"] == "T-7"


def test_self_review_edit_names_both_sides(db, clock):
    clock(NOW_BEFORE)
    db.rows("TSRs").append(
        {
            "id": "t-self",
            "assignment_id": A_TSR,
            "project_id": P1,
            "evaluator_id": S1,
            "evaluatee_id": S1,
            "percent_contribution": 50,
            "positive_feedback": "me",
            "created_at": "2026-01-04T00:00:00+00:00",
            "updated_at": "2026-01-04T00:00:00+00:00",
        }
    )
    entry = assignments.update_tsr_entry(S1, A_TSR, "t-self", positive_feedback="still me")
    assert (entry["evaluator_name"], entry["evaluatee_name"]) == ("Sam X", "Sam X")
    assert entry["positive_feedback"] == "still me"


def test_editing_a_tsr_entry_answers_the_entry(db, client):
    # The route takes UUIDs, so this edit is of a copy of t-s2 under one.
    tsr_id = "00000000-0000-4000-8000-0000000000f1"
    db.rows("TSRs").append(dict(next(r for r in db.rows("TSRs") if r["id"] == "t-s2"), id=tsr_id))
    res = client.patch(
        f"/api/assignments/{A_TSR}/tsrs/{tsr_id}",
        headers=header_for(f"{INSTR}@ucsc.edu", sub=INSTR),
        json={"positive_feedback": "edited"},
    )
    assert res.status_code == 200
    body = res.json()  # the entry itself, not wrapped in {message, tsr}
    assert (body["tsr_id"], body["positive_feedback"]) == (tsr_id, "edited")
    assert not {"message", "tsr"} & set(body)


def test_tsr_edit_validation(db):
    with pytest.raises(HTTPException) as missing:
        assignments.update_tsr_entry(S1, A_TSR, "no-such-tsr", percent_contribution=1)
    assert missing.value.status_code == 404
    with pytest.raises(HTTPException) as wrong_assignment:
        assignments.update_tsr_entry(S1, A_DRAFT, "t-new", percent_contribution=1)
    assert wrong_assignment.value.status_code == 400
    with pytest.raises(HTTPException) as nothing:
        assignments.update_tsr_entry(S1, A_TSR, "t-new")
    assert nothing.value.status_code == 400
    assert not any(q["op"] == "update" for q in db.queries)


# ------------------------------------------------------------- TSR overview


def test_instructor_overview_shape_and_budget(db):
    out = assignments.get_instructor_tsr_overview(INSTR, A_TSR)
    assert out["assignment"]["id"] == A_TSR and set(out["assignment"]) == {
        "id",
        "Title",
        "open_date",
        "close_date",
        "due_at",
        "accept_until",
        "status",
        "class_id",
        "assignment_type",
    }
    assert out["projects"] == [
        {"id": P1, "name": "Alpha", "scrum_master_id": S2},
        {"id": P2, "name": "Beta", "scrum_master_id": None},
        {"id": P3, "name": "Gamma", "scrum_master_id": None},
    ]
    by_id = {e["tsr_id"]: e for e in out["entries"]}
    assert set(by_id) == {"t-new", "t-s2"}  # latest row per evaluator/evaluatee/project
    assert by_id["t-new"]["evaluatee_name"] == "Sara X"
    # P1: both members submitted; P2: S3 did not; P3 has no members, so no key.
    assert out["non_submitters_by_project"] == {P1: [], P2: [{"id": S3, "name": "Sid X"}]}
    assert db.executes <= 6, _trace(db)


def test_ta_overview_is_scoped_to_assigned_teams(db):
    out = assignments.get_instructor_tsr_overview(TA1, A_TSR)
    assert out["projects"] == [{"id": P1, "name": "Alpha", "scrum_master_id": S2}]
    assert {e["project_id"] for e in out["entries"]} == {P1}
    assert set(out["non_submitters_by_project"]) == {P1}
    assert db.executes <= 6, _trace(db)


def test_the_overview_names_the_scrum_master_each_tsr_opened_with(db):
    _rotate_p1_to_s1(db, "2026-01-03T18:00:00+00:00")
    db.reset_counter()
    out = assignments.get_instructor_tsr_overview(INSTR, A_TSR)
    assert {p["id"]: p["scrum_master_id"] for p in out["projects"]} == {P1: S2, P2: None, P3: None}
    assert db.executes <= 6, _trace(db)


def _join(db, project: str, user: str, at: str) -> None:
    """``user`` joined ``project`` at ``at`` (that membership's ``created_at``)."""
    for member in db.rows("project_members"):
        if member["project_id"] == project and member["user_id"] == user:
            member["created_at"] = at


def test_the_overview_reads_every_tsr_row_past_the_row_cap(db):
    db.max_rows = 1000
    db.rows("TSRs").extend(
        {
            "id": f"t-{i:04d}",
            "assignment_id": A_TSR,
            "project_id": P1,
            "evaluator_id": S1,
            "evaluatee_id": f"00000000-0000-4000-8000-1{i:011d}",
            "percent_contribution": 1,
            "positive_feedback": "p",
            "created_at": "2026-01-04T00:00:00+00:00",
        }
        for i in range(1200)
    )
    out = assignments.get_instructor_tsr_overview(INSTR, A_TSR)
    assert len(out["entries"]) == 1202
    assert len([q for q in db.queries if q["table"] == "TSRs" and q["op"] == "select"]) == 2


def test_the_missing_list_leaves_out_a_member_who_joined_after_the_due_date(db):
    _join(db, P2, S3, "2026-01-09T00:30:00-08:00")  # 08:30 UTC: a string comparison says before
    out = assignments.get_instructor_tsr_overview(INSTR, A_TSR)
    assert out["non_submitters_by_project"] == {P1: []}


def test_the_missing_list_keeps_a_member_who_joined_by_the_due_date(db):
    _join(db, P2, S3, "2026-01-08T23:30:00-08:00")  # 07:30 UTC
    out = assignments.get_instructor_tsr_overview(INSTR, A_TSR)
    assert out["non_submitters_by_project"][P2] == [{"id": S3, "name": "Sid X"}]


def test_a_member_who_joined_late_but_submitted_still_counts(db):
    _join(db, P1, S1, "2026-01-10T00:00:00+00:00")
    out = assignments.get_instructor_tsr_overview(INSTR, A_TSR)
    assert out["non_submitters_by_project"][P1] == []


def test_a_tsr_without_a_due_date_counts_every_member(db):
    next(a for a in db.rows("assignments") if a["id"] == A_TSR)["due_at"] = None
    _join(db, P2, S3, "2026-06-01T00:00:00+00:00")
    out = assignments.get_instructor_tsr_overview(INSTR, A_TSR)
    assert out["non_submitters_by_project"][P2] == [{"id": S3, "name": "Sid X"}]


def test_a_student_listed_twice_on_a_team_is_missing_once(db):
    _join(db, P2, S3, "2026-01-01T00:00:00+00:00")
    db.rows("project_members").append(
        {
            "project_id": P2,
            "user_id": S3,
            "role": "member",
            "created_at": "2026-02-01T00:00:00+00:00",
        }
    )
    out = assignments.get_instructor_tsr_overview(INSTR, A_TSR)
    # Counted from the first join, which was before the due date; listed once.
    assert out["non_submitters_by_project"][P2] == [{"id": S3, "name": "Sid X"}]


def test_the_tsr_overview_refuses_an_assignment_that_is_not_a_tsr(db):
    with pytest.raises(HTTPException) as not_tsr:
        assignments.get_instructor_tsr_overview(INSTR, A_FB)
    assert not_tsr.value.status_code == 400


# -------------------------------------------------------- feedback overview


def test_feedback_overview_shape_and_budget(db):
    out = assignments.get_feedback_overview(INSTR, A_FB)
    assert (out["submitted_count"], out["total_count"]) == (1, 4)
    assert out["submissions"][0]["student_name"] == "Sam X"
    assert set(out["submissions"][0]) == {
        "id",
        "student_id",
        "student_name",
        "q1_liked",
        "q2_frustrating",
        "q3_missing_feature",
        "q4_bugs",
        "q5_suggestions",
        "created_at",
        "updated_at",
    }
    assert out["non_submitters"] == [
        {"id": S2, "name": "Sara X"},
        {"id": S3, "name": "Sid X"},
        {"id": TA1, "name": "Tara X"},
    ]
    assert db.executes <= 5, _trace(db)


def test_feedback_submission_timestamp_is_timezone_aware(db, clock):
    clock(dt.datetime(2026, 3, 5, 7, 0, tzinfo=dt.UTC))  # inside the feedback window
    row = assignments.submit_feedback(S2, A_FB, "a", "b", "c", "d", "e")
    assert row["updated_at"].endswith("+00:00")
    assert row["updated_at"] == "2026-03-05T07:00:00+00:00"  # the clock is deadlines.now_utc
    # the assignment (class embedded), the enrollment, the upsert and the event; the school's
    # zone comes from the in-process institutions cache
    assert db.executes <= 4, _trace(db)


# ----------------------------------------------------------- my submissions


def test_my_submissions_lists_only_the_callers_rows(db):
    out = assignments.get_my_submissions(S1, CLASS)
    assert out == {
        "tsrs": [{"assignment_id": A_TSR, "project_id": P1}],
        "feedback_assignment_ids": [A_FB],
    }
    assert db.executes <= 5, _trace(db)
    assert assignments.get_my_submissions(S3, CLASS) == {"tsrs": [], "feedback_assignment_ids": []}


CLASS_UUID = "cccccccc-0000-0000-0000-000000000001"


@patch("app.assignments.views.controller.get_my_submissions")
def test_my_submissions_route_is_not_shadowed(mock_fn, client, auth_header):
    mock_fn.return_value = {"tsrs": [], "feedback_assignment_ids": []}
    r = client.get(f"/api/assignments/my-submissions?class_id={CLASS_UUID}", headers=auth_header)
    assert r.status_code == 200, r.text
    assert mock_fn.call_args.kwargs == {"user_id": "user-abc", "class_id": UUID(CLASS_UUID)}


# ------------------------------------------------------- one assignment, by its id


@pytest.fixture
def teams_db(db):
    """The world above, with the caller's teams readable from their memberships."""
    db.relations[("project_members", "projects")] = ("project_id", "id", False)
    return db


ASSIGNMENT_KEYS = {
    "id",
    "Title",
    "assignment_type",
    "status",
    "class_id",
    "open_date",
    "close_date",
    "due_at",
    "accept_until",
    "teams",
}


def test_a_student_opens_a_tsr_with_their_teams_and_what_they_submitted(teams_db):
    other = "00000000-0000-4000-8000-0000000000d4"
    teams_db.rows("projects").append(
        {"id": other, "class_id": CLASS, "name": "alpha two", "assigned_ta_id": None}
    )
    teams_db.rows("project_members").append({"project_id": other, "user_id": S1, "role": "member"})

    out = assignments.get_assignment(S1, A_TSR)

    assert set(out) == ASSIGNMENT_KEYS
    assert (out["id"], out["Title"], out["class_id"]) == (A_TSR, "TSR 1", CLASS)
    assert out["due_at"] == "2026-01-09T08:00:00+00:00"
    assert out["teams"] == [
        {"id": P1, "name": "Alpha", "submitted": True, "scrum_master_id": S2},
        {"id": other, "name": "alpha two", "submitted": False, "scrum_master_id": None},
    ]


def test_a_tsr_row_without_a_team_counts_for_every_team(teams_db):
    teams_db.rows("TSRs").append(
        {"id": "t-legacy", "assignment_id": A_TSR, "project_id": None, "evaluator_id": S3}
    )
    assert assignments.get_assignment(S3, A_TSR)["teams"] == [
        {"id": P2, "name": "Beta", "submitted": True, "scrum_master_id": None}
    ]


def test_a_team_in_another_class_is_not_listed(teams_db):
    teams_db.rows("projects")[1]["class_id"] = "00000000-0000-4000-8000-0000000000c2"
    assert assignments.get_assignment(S3, A_TSR)["teams"] == []


def test_a_form_has_no_teams_and_three_reads(teams_db):
    teams_db.reset_counter()
    out = assignments.get_assignment(S1, A_FB)
    assert out["teams"] == [] and out["assignment_type"] == "feedback"
    assert _trace(teams_db) == [
        "assignments:select",
        "classes:select",
        "class_enrollments:select",
    ]


def test_a_tsr_takes_at_most_five_requests(teams_db):
    teams_db.reset_counter()
    assignments.get_assignment(S1, A_TSR)
    assert teams_db.executes == 5, _trace(teams_db)


def test_each_team_names_the_scrum_master_its_tsr_opened_with(teams_db):
    assert assignments.get_assignment(S1, A_TSR)["teams"][0]["scrum_master_id"] == S2
    _rotate_p1_to_s1(teams_db, "2026-01-03T18:00:00+00:00")  # handed on while TSR 1 was open
    assert assignments.get_assignment(S1, A_TSR)["teams"][0]["scrum_master_id"] == S2
    earlier = "2025-12-20T00:00:00+00:00"  # handed on before it opened
    teams_db.rows("scrum_master_terms")[0]["ended_at"] = earlier
    teams_db.rows("scrum_master_terms")[1]["started_at"] = earlier
    assert assignments.get_assignment(S1, A_TSR)["teams"][0]["scrum_master_id"] == S1


def test_the_instructor_opens_any_status_without_teams(teams_db):
    out = assignments.get_assignment(INSTR, A_DRAFT)
    assert (out["status"], out["teams"]) == ("draft", [])


@pytest.mark.parametrize(
    ("caller", "assignment_id", "status", "detail"),
    [
        (S1, A_DRAFT, 404, "Assignment not found"),
        (TA1, A_DRAFT, 404, "Assignment not found"),
        # Outside the class, an assignment that exists reads as one that does not.
        (OUTSIDER, A_TSR, 404, "Assignment not found"),
        (OTHER_INSTR, A_TSR, 404, "Assignment not found"),
        (S1, "00000000-0000-4000-8000-0000000000ee", 404, "Assignment not found"),
    ],
    ids=["student-draft", "ta-draft", "outsider", "another-instructor", "missing"],
)
def test_who_may_open_an_assignment(teams_db, caller, assignment_id, status, detail):
    with pytest.raises(HTTPException) as exc:
        assignments.get_assignment(caller, assignment_id)
    assert (exc.value.status_code, exc.value.detail) == (status, detail)


def test_an_assignment_whose_class_is_gone_is_not_found(teams_db):
    teams_db.rows("classes").clear()
    with pytest.raises(HTTPException) as exc:
        assignments.get_assignment(S1, A_TSR)
    assert exc.value.status_code == 404


def test_the_route_answers_the_assignment(teams_db, client):
    res = client.get(f"/api/assignments/{A_FB}", headers=header_for(f"{S1}@ucsc.edu", sub=S1))
    assert res.status_code == 200, res.text
    assert res.json()["Title"] == "Feedback"
    assert set(res.json()) == ASSIGNMENT_KEYS


# ------------------------------------------------------------------ deadlines

# TSR 1 due 2026-01-08 → due_at 01-09 08:00 UTC
NOW_BEFORE = dt.datetime(2026, 1, 5, 12, 0, tzinfo=dt.UTC)
NOW_AFTER = dt.datetime(2026, 1, 10, 12, 0, tzinfo=dt.UTC)


@pytest.fixture
def clock(monkeypatch):
    def set_now(value):
        monkeypatch.setattr(deadlines, "now_utc", lambda: value)

    return set_now


def test_create_assignment_derives_due_at_in_the_schools_zone(db, clock):
    clock(NOW_BEFORE)
    row = assignments.create_assignment(
        INSTR, CLASS, "TSR 9", dt.date(2026, 3, 1), dt.date(2026, 3, 7), "publish", "tsr"
    )
    # The school is on UTC-8 → midnight after March 7 is 08:00 UTC on the 8th.
    assert row["due_at"] == "2026-03-08T08:00:00+00:00"
    assert row.get("accept_until") is None


def test_reschedule_before_the_deadline_moves_due_at(db, clock):
    clock(NOW_BEFORE)
    row = assignments.update_assignment(INSTR, A_TSR, None, None, dt.date(2026, 1, 15), None)
    assert (row["close_date"], row["due_at"]) == ("2026-01-15", "2026-01-16T08:00:00+00:00")


def test_moving_the_due_date_after_the_deadline_is_refused(db, clock):
    clock(NOW_AFTER)
    with pytest.raises(HTTPException) as exc:
        assignments.update_assignment(INSTR, A_TSR, None, None, dt.date(2026, 1, 15), None)
    assert (exc.value.status_code, exc.value.detail) == (400, assignments.DEADLINE_PASSED)
    assert db.rows("assignments")[0]["close_date"] == "2026-01-08"


def test_resending_the_same_close_date_after_the_deadline_is_fine(db, clock):
    # The editor re-sends every field; an unchanged due date is not a move.
    clock(NOW_AFTER)
    row = assignments.update_assignment(
        INSTR, A_TSR, "TSR 1 (renamed)", None, dt.date(2026, 1, 8), None
    )
    assert (row["Title"], row["close_date"]) == ("TSR 1 (renamed)", "2026-01-08")


def test_late_window_after_the_deadline_is_recorded_as_a_reopening(db, clock):
    clock(NOW_AFTER)
    late = dt.datetime(2026, 1, 12, 8, 0, tzinfo=dt.UTC)
    row = assignments.update_assignment(INSTR, A_TSR, None, None, None, None, accept_until=late)
    assert row["accept_until"] == "2026-01-12T08:00:00+00:00"
    assert row["due_at"] == "2026-01-09T08:00:00+00:00"  # untouched
    assert [e["kind"] for e in db.rows("events")] == ["assignment_reopened"]
    assert db.rows("events")[0]["meta"] == {
        "assignment_id": A_TSR,
        "accept_until": "2026-01-12T08:00:00+00:00",
        "after_deadline": True,
    }
    assert db.rows("events")[0]["class_id"] == CLASS
    # assignment, class, update, event; then the recipients (enrollments, TSR rows) and the
    # notification insert; then the TSR entries a TSR assignment's response carries (TSR rows,
    # profiles), which update_assignment read before deadlines existed
    assert db.executes <= 9, _trace(db)


def test_the_editors_save_after_the_deadline_sets_the_late_window(db, clock):
    # The editor sends every field on save: the title it may rename, both dates and the status
    # unchanged, and the window. Nothing there moves close_date or unpublishes.
    clock(NOW_AFTER)
    late = dt.datetime(2026, 1, 12, 8, 0, tzinfo=dt.UTC)
    row = assignments.update_assignment(
        INSTR,
        A_TSR,
        "TSR 1 (renamed)",
        dt.date(2026, 1, 1),
        dt.date(2026, 1, 8),
        "publish",
        accept_until=late,
    )
    assert row["accept_until"] == "2026-01-12T08:00:00+00:00"
    assert db.rows("assignments")[0]["accept_until"] == "2026-01-12T08:00:00+00:00"
    assert [e["kind"] for e in db.rows("events")] == ["assignment_reopened"]
    # as above: assignment, class, update, event, recipients (enrollments, TSR rows), the
    # notification insert, then the response's TSR entries (TSR rows, profiles)
    assert db.executes <= 9, _trace(db)


def test_a_late_window_set_before_the_deadline_is_not_after_it(db, clock):
    clock(NOW_BEFORE)
    late = dt.datetime(2026, 1, 12, 8, 0, tzinfo=dt.UTC)
    assignments.update_assignment(INSTR, A_TSR, None, None, None, None, accept_until=late)
    assert [e["meta"] for e in db.rows("events")] == [
        {
            "assignment_id": A_TSR,
            "accept_until": "2026-01-12T08:00:00+00:00",
            "after_deadline": False,
        }
    ]


def test_after_deadline_is_judged_by_the_deadline_before_the_request(db, clock):
    # Before the deadline (Jan 9), one request moves the due date into the past and sets a window
    # after the new deadline. The deadline in force when the request came in had not passed.
    clock(NOW_BEFORE)
    late = dt.datetime(2026, 1, 12, 8, 0, tzinfo=dt.UTC)
    row = assignments.update_assignment(
        INSTR, A_TSR, None, None, dt.date(2026, 1, 2), None, accept_until=late
    )
    assert deadlines.parse_ts(row["due_at"]) < NOW_BEFORE  # the new deadline has passed
    assert row["accept_until"] == "2026-01-12T08:00:00+00:00"
    assert [e["meta"] for e in db.rows("events")] == [
        {
            "assignment_id": A_TSR,
            "accept_until": "2026-01-12T08:00:00+00:00",
            "after_deadline": False,
        }
    ]


def test_late_window_must_be_after_the_deadline(db, clock):
    clock(NOW_AFTER)
    too_early = dt.datetime(2026, 1, 9, 7, 0, tzinfo=dt.UTC)
    with pytest.raises(HTTPException) as exc:
        assignments.update_assignment(INSTR, A_TSR, None, None, None, None, accept_until=too_early)
    assert (exc.value.status_code, exc.value.detail) == (
        400,
        assignments.ACCEPT_UNTIL_BEFORE_DEADLINE,
    )
    assert db.rows("events") == []


def test_late_window_needs_a_deadline(db, clock):
    clock(NOW_AFTER)
    db.rows("assignments").append(
        {
            "id": "a-open",
            "class_id": CLASS,
            "Title": "Open-ended",
            "assignment_type": "tsr",
            "status": "publish",
            "open_date": "2026-01-01",
            "close_date": None,
            "due_at": None,
        }
    )
    with pytest.raises(HTTPException) as exc:
        assignments.update_assignment(
            INSTR,
            "a-open",
            None,
            None,
            None,
            None,
            accept_until=dt.datetime(2026, 2, 1, tzinfo=dt.UTC),
        )
    assert (exc.value.status_code, exc.value.detail) == (400, assignments.NO_DEADLINE_TO_EXTEND)


def test_clearing_the_late_window(db, clock):
    clock(NOW_AFTER)
    db.rows("assignments")[0]["accept_until"] = "2026-01-12T08:00:00+00:00"
    row = assignments.update_assignment(
        INSTR, A_TSR, None, None, None, None, clear_accept_until=True
    )
    assert row["accept_until"] is None


def test_late_window_is_checked_against_the_rescheduled_deadline(db, clock):
    # One request moves the due date to Jan 15 (due_at Jan 16 08:00 UTC) and sets a window on
    # Jan 12: after the OLD deadline, before the NEW one — it must be refused, nothing written.
    clock(NOW_BEFORE)
    late = dt.datetime(2026, 1, 12, 8, 0, tzinfo=dt.UTC)
    with pytest.raises(HTTPException) as exc:
        assignments.update_assignment(
            INSTR, A_TSR, None, None, dt.date(2026, 1, 15), None, accept_until=late
        )
    assert (exc.value.status_code, exc.value.detail) == (
        400,
        assignments.ACCEPT_UNTIL_BEFORE_DEADLINE,
    )
    assert db.rows("assignments")[0]["close_date"] == "2026-01-08"


def test_reschedule_past_a_late_window_drops_it(db, clock):
    clock(NOW_BEFORE)
    db.rows("assignments")[0]["accept_until"] = "2026-01-12T08:00:00+00:00"
    row = assignments.update_assignment(INSTR, A_TSR, None, None, dt.date(2026, 1, 20), None)
    assert (row["due_at"], row["accept_until"]) == ("2026-01-21T08:00:00+00:00", None)


def test_reschedule_before_a_late_window_keeps_it(db, clock):
    clock(NOW_BEFORE)
    db.rows("assignments")[0]["accept_until"] = "2026-01-12T08:00:00+00:00"
    row = assignments.update_assignment(INSTR, A_TSR, None, None, dt.date(2026, 1, 10), None)
    assert (row["due_at"], row["accept_until"]) == (
        "2026-01-11T08:00:00+00:00",
        "2026-01-12T08:00:00+00:00",
    )


def test_resending_the_same_late_window_is_not_a_reopening(db, clock):
    # The editor re-sends the window it loaded on every save.
    clock(NOW_AFTER)
    db.rows("assignments")[0]["accept_until"] = "2026-01-12T08:00:00+00:00"
    same = dt.datetime(2026, 1, 12, 8, 0, tzinfo=dt.UTC)
    row = assignments.update_assignment(
        INSTR, A_TSR, "TSR 1 (renamed)", None, None, None, accept_until=same
    )
    assert row["accept_until"] == "2026-01-12T08:00:00+00:00"
    assert db.rows("events") == []
    later = dt.datetime(2026, 1, 14, 8, 0, tzinfo=dt.UTC)
    assignments.update_assignment(INSTR, A_TSR, None, None, None, None, accept_until=later)
    assert [e["kind"] for e in db.rows("events")] == ["assignment_reopened"]


def test_due_at_follows_the_schools_zone_on_create_and_reschedule(db, clock, with_istinye):
    # İstinye is UTC+3 with no DST: midnight after a day is 21:00 UTC on that day.
    clock(NOW_BEFORE)
    db.rows("classes")[0]["institution_id"] = ISTINYE_INSTITUTION["id"]
    row = assignments.create_assignment(
        INSTR, CLASS, "TSR 9", dt.date(2026, 3, 1), dt.date(2026, 3, 7), "publish", "tsr"
    )
    assert row["due_at"] == "2026-03-07T21:00:00+00:00"
    moved = assignments.update_assignment(INSTR, A_TSR, None, None, dt.date(2026, 1, 15), None)
    assert moved["due_at"] == "2026-01-15T21:00:00+00:00"


def test_rescheduling_past_a_window_while_resending_it_drops_the_window(db, clock):
    # The editor re-sends the window it loaded; moving the deadline past it must not 400.
    clock(NOW_BEFORE)
    db.rows("assignments")[0]["accept_until"] = "2026-01-12T08:00:00+00:00"
    same = dt.datetime(2026, 1, 12, 8, 0, tzinfo=dt.UTC)
    row = assignments.update_assignment(
        INSTR, A_TSR, None, None, dt.date(2026, 1, 20), None, accept_until=same
    )
    assert (row["due_at"], row["accept_until"]) == ("2026-01-21T08:00:00+00:00", None)
    assert db.rows("events") == []


def test_a_draft_can_always_be_rescheduled(db, clock):
    # A_DRAFT's deadline (2026-02-09 08:00 UTC) has passed, but students never saw it.
    clock(dt.datetime(2026, 2, 15, 12, 0, tzinfo=dt.UTC))
    row = assignments.update_assignment(INSTR, A_DRAFT, None, None, dt.date(2026, 2, 20), None)
    assert (row["close_date"], row["due_at"]) == ("2026-02-20", "2026-02-21T08:00:00+00:00")


def test_a_closed_published_assignment_cannot_be_unpublished(db, clock):
    # Otherwise unpublish → move → republish would rewrite a frozen deadline with no event.
    clock(NOW_AFTER)
    with pytest.raises(HTTPException) as exc:
        assignments.update_assignment(INSTR, A_TSR, None, None, None, "draft")
    assert (exc.value.status_code, exc.value.detail) == (
        400,
        assignments.DEADLINE_PASSED_UNPUBLISH,
    )
    assert db.rows("assignments")[0]["status"] == "publish"


# ------------------------------------------------------ the window is enforced


def _tsr_request(evaluatee: str, assignment: str = A_TSR) -> CreateTSRRequest:
    return CreateTSRRequest(
        evaluatee_id=evaluatee,
        project_id=P1,
        week=1,
        percent_contribution=50,
        positive_feedback="good",
        constructive_feedback="more tests",
        assignment_id=assignment,
    )


def _forget_s2_reviews(db) -> None:
    """Drop S2's existing TSR rows so S2's next submission is a first one, not an edit."""
    db.store["TSRs"] = [r for r in db.rows("TSRs") if r["evaluator_id"] != S2]


def test_tsr_submission_inside_the_window_is_recorded_as_an_event(db, clock):
    clock(NOW_BEFORE)
    _forget_s2_reviews(db)
    row = tsr_controller.create_tsr(S2, _tsr_request(S1))
    assert row["evaluator_id"] == S2
    assert [(e["kind"], e["meta"]) for e in db.rows("events")] == [
        ("tsr_submitted", {"assignment_id": A_TSR, "evaluatee_id": S1})
    ]
    assert (db.rows("events")[0]["project_id"], db.rows("events")[0]["class_id"]) == (P1, CLASS)
    # the project (class embedded), the enrollment, the assignment, the existing-row lookup,
    # the insert and the event
    assert db.executes <= 6, _trace(db)


def test_tsr_submission_after_the_deadline_without_a_late_window_is_refused(db, clock):
    clock(NOW_AFTER)
    _forget_s2_reviews(db)
    with pytest.raises(HTTPException) as exc:
        tsr_controller.create_tsr(S2, _tsr_request(S1))
    assert (exc.value.status_code, exc.value.detail) == (403, assignments.ASSIGNMENT_CLOSED)
    assert db.rows("events") == []


def test_tsr_submission_inside_the_late_window_is_accepted(db, clock):
    clock(NOW_AFTER)
    _forget_s2_reviews(db)
    db.rows("assignments")[0]["accept_until"] = "2026-01-12T08:00:00+00:00"
    tsr_controller.create_tsr(S2, _tsr_request(S1))
    assert [e["kind"] for e in db.rows("events")] == ["tsr_submitted"]
    clock(dt.datetime(2026, 1, 12, 8, 0, tzinfo=dt.UTC))  # the window closes at accept_until
    with pytest.raises(HTTPException) as exc:
        tsr_controller.create_tsr(S1, _tsr_request(S2))
    assert exc.value.status_code == 403


def test_tsr_submission_before_the_open_date_is_refused(db, clock):
    clock(dt.datetime(2025, 12, 31, 12, 0, tzinfo=dt.UTC))
    _forget_s2_reviews(db)
    with pytest.raises(HTTPException) as exc:
        tsr_controller.create_tsr(S2, _tsr_request(S1))
    assert (exc.value.status_code, exc.value.detail) == (403, assignments.ASSIGNMENT_NOT_OPEN)


def test_tsr_submission_to_a_draft_is_refused_before_the_window_check(db, clock):
    # A_DRAFT is not open yet at NOW_BEFORE either (it opens Feb 1): the 400 comes first.
    clock(NOW_BEFORE)
    _forget_s2_reviews(db)
    with pytest.raises(HTTPException) as exc:
        tsr_controller.create_tsr(S2, _tsr_request(S1, A_DRAFT))
    assert (exc.value.status_code, exc.value.detail) == (400, "Assignment is not published")
    assert db.rows("events") == []
    assert not [r for r in db.rows("TSRs") if r["evaluator_id"] == S2]


def test_the_tsr_window_opens_at_midnight_in_the_schools_zone(db, clock, with_istinye):
    # İstinye is UTC+3: A_TSR's open day, Jan 1, starts at 21:00 UTC on Dec 31, eleven hours
    # before it starts at the fixture's UTC-8 school.
    db.rows("classes")[0]["institution_id"] = ISTINYE_INSTITUTION["id"]
    _forget_s2_reviews(db)
    clock(dt.datetime(2025, 12, 31, 20, 59, 59, tzinfo=dt.UTC))
    with pytest.raises(HTTPException) as exc:
        tsr_controller.create_tsr(S2, _tsr_request(S1))
    assert (exc.value.status_code, exc.value.detail) == (403, assignments.ASSIGNMENT_NOT_OPEN)
    clock(dt.datetime(2025, 12, 31, 21, 0, tzinfo=dt.UTC))
    row = tsr_controller.create_tsr(S2, _tsr_request(S1))
    assignments.update_tsr_entry(S2, A_TSR, row["id"], percent_contribution=45)
    assert [(e["kind"], e["actor_id"]) for e in db.rows("events")] == [
        ("tsr_submitted", S2),
        ("tsr_updated", S2),
    ]


def test_resubmitting_updates_in_place_and_records_an_update(db, clock):
    clock(NOW_BEFORE)
    _forget_s2_reviews(db)
    first = tsr_controller.create_tsr(S2, _tsr_request(S1))
    again = tsr_controller.create_tsr(S2, _tsr_request(S1))
    assert again["id"] == first["id"]
    assert [e["kind"] for e in db.rows("events")] == ["tsr_submitted", "tsr_updated"]


def test_a_week_based_submission_does_not_edit_an_assignment_linked_row(db, clock):
    # Assignment-linked rows store week too (the web client sends week ?? 1). After A_TSR closes,
    # the same review sent without assignment_id gets its own row instead of editing S2's A_TSR
    # row in place: only a request naming the assignment is checked against its window.
    clock(NOW_BEFORE)
    _forget_s2_reviews(db)
    tsr_controller.create_tsr(S2, _tsr_request(S1))
    clock(NOW_AFTER)
    late = _tsr_request(S1).model_copy(update={"assignment_id": None, "percent_contribution": 90})
    tsr_controller.create_tsr(S2, late)
    assert {
        (r.get("assignment_id"), r["week"], r["percent_contribution"])
        for r in db.rows("TSRs")
        if r["evaluator_id"] == S2
    } == {(A_TSR, 1, 50), (None, 1, 90)}
    assert [(e["kind"], e["meta"]["assignment_id"]) for e in db.rows("events")] == [
        ("tsr_submitted", A_TSR),
        ("tsr_submitted", None),
    ]


# ------------------------------ who may submit a TSR, and who answers its Scrum Master step


def test_a_submitter_off_the_team_is_refused(db, clock):
    clock(NOW_BEFORE)
    # project_members.user_id is nullable: such a row is nobody.
    db.rows("project_members").append({"project_id": P1, "user_id": None, "role": "member"})
    with pytest.raises(HTTPException) as exc:
        tsr_controller.create_tsr(S3, _tsr_request(S1))  # S3 is enrolled, on P2
    assert (exc.value.status_code, exc.value.detail) == (403, authz.NOT_PROJECT_MEMBER)
    assert _trace(db) == ["projects:select", "class_enrollments:select"]


def test_a_review_of_someone_off_the_team_is_refused(db, clock):
    clock(NOW_BEFORE)
    with pytest.raises(HTTPException) as exc:
        tsr_controller.create_tsr(S1, _tsr_request(S3))
    assert (exc.value.status_code, exc.value.detail) == (400, "That person is not on this team")
    assert db.rows("events") == []


def test_a_self_review_is_accepted(db, clock):
    clock(NOW_BEFORE)
    row = tsr_controller.create_tsr(S1, _tsr_request(S1))
    assert (row["evaluator_id"], row["evaluatee_id"]) == (S1, S1)


def test_scrum_master_answers_come_only_from_the_tsrs_scrum_master(db, clock):
    clock(NOW_BEFORE)
    answered = _tsr_request(S2).model_copy(update={"scrum_master_notes": "ran standups"})
    with pytest.raises(HTTPException) as exc:
        tsr_controller.create_tsr(S1, answered)
    assert (exc.value.status_code, exc.value.detail) == (403, NOT_TSR_SCRUM_MASTER)
    assert not [q for q in db.queries if q["op"] != "select"]
    # The same review without Scrum Master answers is S1's to send.
    assert tsr_controller.create_tsr(S1, _tsr_request(S2))["evaluatee_id"] == S2


def test_an_empty_scrum_master_answer_counts_as_an_answer(db, clock):
    clock(NOW_BEFORE)
    blank = _tsr_request(S2).model_copy(update={"scrum_master_tickets": ""})
    with pytest.raises(HTTPException) as exc:
        tsr_controller.create_tsr(S1, blank)
    assert (exc.value.status_code, exc.value.detail) == (403, NOT_TSR_SCRUM_MASTER)


def test_the_outgoing_scrum_master_answers_the_tsr_they_ran_after_handing_the_role_on(db, clock):
    clock(NOW_BEFORE)
    _forget_s2_reviews(db)
    _rotate_p1_to_s1(db, "2026-01-03T18:00:00+00:00")  # TSR 1 opened Jan 1, 08:00 UTC
    by_s2 = _tsr_request(S1).model_copy(update={"scrum_master_tickets": "T-9"})
    assert tsr_controller.create_tsr(S2, by_s2)["scrum_master_tickets"] == "T-9"
    by_s1 = _tsr_request(S2).model_copy(update={"scrum_master_tickets": "T-9"})
    with pytest.raises(HTTPException) as exc:
        tsr_controller.create_tsr(S1, by_s1)  # the incoming scrum master, on the older TSR
    assert (exc.value.status_code, exc.value.detail) == (403, NOT_TSR_SCRUM_MASTER)


def test_without_an_assignment_only_todays_scrum_master_sends_answers(db, clock):
    clock(NOW_BEFORE)
    _forget_s2_reviews(db)
    weekly = _tsr_request(S1).model_copy(update={"assignment_id": None, "scrum_master_notes": "n"})
    tsr_controller.create_tsr(S2, weekly)
    _rotate_p1_to_s1(db, "2026-01-03T18:00:00+00:00")
    with pytest.raises(HTTPException) as exc:
        tsr_controller.create_tsr(S2, weekly)
    assert (exc.value.status_code, exc.value.detail) == (403, NOT_TSR_SCRUM_MASTER)


@pytest.mark.parametrize("suffix", ["", "/submitted", "/received"])
def test_the_project_wide_tsr_reads_are_gone(db, client, suffix):
    # S2, P1's scrum master, is the caller these routes answered for.
    res = client.get(f"/api/tsrs/{P1}{suffix}", headers=header_for(f"{S2}@ucsc.edu", sub=S2))
    assert res.status_code == 404


def test_a_tsr_with_scrum_master_answers_keeps_its_six_requests(db, clock):
    clock(NOW_BEFORE)
    _forget_s2_reviews(db)
    db.reset_counter()
    tsr_controller.create_tsr(S2, _tsr_request(S1).model_copy(update={"scrum_master_notes": "n"}))
    # The team's members and terms come embedded in the project read.
    assert _trace(db) == [
        "projects:select",
        "class_enrollments:select",
        "assignments:select",
        "TSRs:select",
        "TSRs:insert",
        "events:insert",
    ]


def test_student_edit_of_a_tsr_entry_after_close_is_refused_but_the_instructor_may(db, clock):
    clock(NOW_AFTER)  # after due_at, and A_TSR has no accept_until
    with pytest.raises(HTTPException) as exc:
        assignments.update_tsr_entry(S1, A_TSR, "t-new", percent_contribution=40)
    assert (exc.value.status_code, exc.value.detail) == (403, assignments.ASSIGNMENT_CLOSED)
    assert next(r for r in db.rows("TSRs") if r["id"] == "t-new")["percent_contribution"] == 50
    # Refused from the window embedded in the TSR read, before any write.
    assert _trace(db) == ["TSRs:select"]
    entry = assignments.update_tsr_entry(INSTR, A_TSR, "t-new", percent_contribution=40)
    assert entry["percent_contribution"] == 40
    assert [e["kind"] for e in db.rows("events")] == ["tsr_updated"]


def test_an_evaluator_edit_fails_closed_when_its_assignment_is_gone(db):
    # The TSR's FK cascades, so Postgres never returns a TSR without its assignment; the branch
    # is guarded anyway: never skip the window check because there is no row to check against.
    db.store["assignments"] = [a for a in db.rows("assignments") if a["id"] != A_TSR]
    with pytest.raises(HTTPException) as exc:
        assignments.update_tsr_entry(S1, A_TSR, "t-new", percent_contribution=40)
    assert (exc.value.status_code, exc.value.detail) == (404, "Assignment not found")
    assert next(r for r in db.rows("TSRs") if r["id"] == "t-new")["percent_contribution"] == 50
    assert db.rows("events") == []
    assert _trace(db) == ["TSRs:select"]  # the TSR's assignment embeds as nothing


def test_tsr_entries_carry_their_timestamps(db):
    entries = assignments.get_my_tsr_entries(S1, A_TSR)
    assert entries and all({"submitted_at", "updated_at"} <= set(e) for e in entries)
    newest = next(r for r in db.rows("TSRs") if r["id"] == "t-new")
    assert entries[0]["submitted_at"] == newest["created_at"]


def test_an_edited_entry_keeps_its_submission_time(db):
    # The database trigger bumps updated_at on an edit (the fake does not); created_at stays.
    edited = next(r for r in db.rows("TSRs") if r["id"] == "t-new")
    edited["updated_at"] = "2026-01-04T09:30:00+00:00"
    (entry,) = assignments.get_my_tsr_entries(S1, A_TSR)
    assert (entry["submitted_at"], entry["updated_at"]) == (
        "2026-01-03T00:00:00+00:00",
        "2026-01-04T09:30:00+00:00",
    )


def test_responses_about_a_student_carry_their_timestamps(db):
    entries = assignments.get_tsr_responses_about_user(INSTR, A_TSR, S2)
    assert [(e["tsr_id"], e["submitted_at"], e["updated_at"]) for e in entries] == [
        ("t-new", "2026-01-03T00:00:00+00:00", "2026-01-03T00:00:00+00:00"),
    ]


def test_responses_about_a_student_keep_the_latest_row_per_evaluator_and_project(db):
    # S1 reviewed S2 twice on P1 (t-old, then t-new): only t-new is shown, as in the overview.
    (entry,) = assignments.get_tsr_responses_about_user(INSTR, A_TSR, S2)
    assert (entry["tsr_id"], entry["evaluator_id"], entry["project_id"]) == ("t-new", S1, P1)
    overview = assignments.get_instructor_tsr_overview(INSTR, A_TSR)
    assert {e["tsr_id"] for e in overview["entries"] if e["evaluatee_id"] == S2} == {"t-new"}


# --------------------------------------------- percent_contribution is a percentage


@pytest.mark.parametrize("percent", [0, 100])
def test_percent_contribution_takes_the_ends_of_its_range(percent):
    body = {**_tsr_request(S1).model_dump(), "percent_contribution": percent}
    assert CreateTSRRequest.model_validate(body).percent_contribution == percent
    assert UpdateTSREntryRequest(percent_contribution=percent).percent_contribution == percent


@pytest.mark.parametrize("percent", [-1, 101, -500, 10000])
def test_percent_contribution_outside_0_to_100_is_refused(percent):
    body = {**_tsr_request(S1).model_dump(), "percent_contribution": percent}
    with pytest.raises(ValidationError):
        CreateTSRRequest.model_validate(body)
    with pytest.raises(ValidationError):
        UpdateTSREntryRequest(percent_contribution=percent)


def test_an_edit_may_leave_percent_contribution_out():
    assert UpdateTSREntryRequest(positive_feedback="ok").percent_contribution is None


def test_a_tsr_with_a_contribution_over_100_is_a_422_and_writes_nothing(db, client):
    body = {**_tsr_request(S1).model_dump(mode="json"), "percent_contribution": 101}
    res = client.post("/api/tsrs", json=body, headers=header_for(f"{S2}@ucsc.edu", sub=S2))
    assert res.status_code == 422
    assert [e["loc"] for e in res.json()["detail"]] == [["body", "percent_contribution"]]
    assert not [q for q in db.queries if q["op"] != "select"]


def test_a_tsr_edit_with_a_negative_contribution_is_a_422_and_writes_nothing(db, client):
    res = client.patch(
        f"/api/assignments/{A_TSR}/tsrs/00000000-0000-4000-8000-0000000000f1",
        json={"percent_contribution": -1},
        headers=header_for(f"{S1}@ucsc.edu", sub=S1),
    )
    assert res.status_code == 422
    assert [e["loc"] for e in res.json()["detail"]] == [["body", "percent_contribution"]]
    assert not [q for q in db.queries if q["op"] != "select"]


def test_feedback_after_the_deadline_is_refused_and_inside_is_an_event(db, clock):
    clock(dt.datetime(2026, 3, 9, 8, 0, tzinfo=dt.UTC))  # exactly the deadline
    with pytest.raises(HTTPException) as exc:
        assignments.submit_feedback(S2, A_FB, "a", "b", "c", "d", "e")
    assert (exc.value.status_code, exc.value.detail) == (403, assignments.ASSIGNMENT_CLOSED)
    assert not [
        r
        for r in db.rows("feedback_submissions")
        if (r["student_id"], r["assignment_id"]) == (S2, A_FB)
    ]
    clock(dt.datetime(2026, 3, 5, 7, 0, tzinfo=dt.UTC))
    assignments.submit_feedback(S2, A_FB, "a", "b", "c", "d", "e")
    assert [(e["kind"], e["meta"]) for e in db.rows("events")] == [
        ("feedback_submitted", {"assignment_id": A_FB})
    ]


def test_feedback_window_is_checked_only_for_enrolled_students(db, clock):
    # At the deadline instant the window answers "closed"; an outsider must learn only that
    # they are not enrolled.
    clock(dt.datetime(2026, 3, 9, 8, 0, tzinfo=dt.UTC))
    with pytest.raises(HTTPException) as exc:
        assignments.submit_feedback(OUTSIDER, A_FB, "a", "b", "c", "d", "e")
    assert (exc.value.status_code, exc.value.detail) == (403, authz.NOT_ENROLLED)


def test_the_feedback_window_opens_at_midnight_in_the_schools_zone(db, clock, with_istinye):
    # A_FB's open day, Mar 1, starts at 21:00 UTC on Feb 28 in İstinye (UTC+3).
    db.rows("classes")[0]["institution_id"] = ISTINYE_INSTITUTION["id"]
    clock(dt.datetime(2026, 2, 28, 20, 59, 59, tzinfo=dt.UTC))
    with pytest.raises(HTTPException) as exc:
        assignments.submit_feedback(S2, A_FB, "a", "b", "c", "d", "e")
    assert (exc.value.status_code, exc.value.detail) == (403, assignments.ASSIGNMENT_NOT_OPEN)
    clock(dt.datetime(2026, 2, 28, 21, 0, tzinfo=dt.UTC))
    assignments.submit_feedback(S2, A_FB, "a", "b", "c", "d", "e")
    assert [(e["kind"], e["actor_id"], e["class_id"]) for e in db.rows("events")] == [
        ("feedback_submitted", S2, CLASS)
    ]
