"""Shared fixture rows and identities for assignment and late-window tests."""

import datetime as dt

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
A_TSR = "00000000-0000-4000-8000-0000000000e1"
A_DRAFT = "00000000-0000-4000-8000-0000000000e2"
A_FB = "00000000-0000-4000-8000-0000000000e3"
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
