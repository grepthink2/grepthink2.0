"""Shared fixture rows, identities and the made-up class for the assignment tests."""

import datetime as dt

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
P1 = "00000000-0000-4000-8000-0000000000d1"
P2 = "00000000-0000-4000-8000-0000000000d2"
P3 = "00000000-0000-4000-8000-0000000000d3"
A_TSR = "00000000-0000-4000-8000-0000000000e1"
A_DRAFT = "00000000-0000-4000-8000-0000000000e2"
A_FB = "00000000-0000-4000-8000-0000000000e3"
A_FORM = "00000000-0000-4000-8000-0000000000e4"
NOW_AFTER = dt.datetime(2026, 1, 10, 12, 0, tzinfo=dt.UTC)


def profile(uid: str, first: str, role: str = "student") -> dict:
    return {
        "id": uid,
        "email": f"{uid}@ucsc.edu",
        "first_name": first,
        "last_name": "X",
        "role": role,
    }


def published_tsr() -> dict:
    return {
        "id": A_TSR,
        "class_id": CLASS,
        "Title": "TSR 1",
        "assignment_type": "tsr",
        "status": "publish",
        "open_date": "2026-01-01",
        "close_date": "2026-01-08",
        "due_at": "2026-01-09T08:00:00+00:00",
        "created_at": "2026-01-01T00:00:00+00:00",
    }


def tsr_response(row_id: str, submitted_at: str, **fields) -> dict:
    """A response from S1 about S2 on P1's published TSR."""
    return {
        "id": row_id,
        "assignment_id": A_TSR,
        "project_id": P1,
        "evaluator_id": S1,
        "evaluatee_id": S2,
        "percent_contribution": 50,
        "positive_feedback": "p",
        "constructive_feedback": None,
        "scrum_master_tickets": None,
        "scrum_master_assessment": None,
        "scrum_master_notes": None,
        "created_at": submitted_at,
        "updated_at": submitted_at,
        **fields,
    }


def assignments_db(institution_id: str, *, rpc: dict | None = None) -> FakeSupabase:
    """P1 (TA1) = {S1, S2}; P2 = {S3}; P3 has no members. S1 submitted TSRs about
    S2 (twice: an old and a newer row) and a feedback response; S2 reviewed S1.
    S2 has been P1's scrum master since before TSR 1 opened."""
    return FakeSupabase(
        profiles=[
            profile(INSTR, "Ina", "instructor"),
            profile(OTHER_INSTR, "Ivo", "instructor"),
            profile(TA1, "Tara"),
            profile(S1, "Sam"),
            profile(S2, "Sara"),
            profile(S3, "Sid"),
            profile(OUTSIDER, "Oz"),
        ],
        classes=[{"id": CLASS, "created_by": INSTR, "institution_id": institution_id}],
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
            published_tsr(),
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
            tsr_response(
                "t-old",
                "2026-01-02T00:00:00+00:00",
                percent_contribution=40,
                positive_feedback="old",
            ),
            tsr_response(
                "t-new",
                "2026-01-03T00:00:00+00:00",
                positive_feedback="new",
                constructive_feedback="c",
            ),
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
        rpc=rpc,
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
