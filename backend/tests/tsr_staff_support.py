"""The made-up class of ``assignments_support``, extended for the staff's reads of TSR responses:
a second TSR that is over and one that has not opened, more TAs, and a second class."""

import datetime as dt

from tests.assignments_support import (
    A_TSR,
    CLASS,
    P1,
    P2,
    S1,
    S2,
    S3,
    assignments_db,
    published_tsr,
    tsr_response,
)
from tests.conftest import header_for
from tests.fake_supabase import FakeSupabase

TA2 = "00000000-0000-4000-8000-0000000000b2"  # P2's TA
TA3 = "00000000-0000-4000-8000-0000000000b3"  # a TA without teams
S4 = "00000000-0000-4000-8000-000000000004"
S5 = "00000000-0000-4000-8000-000000000005"  # left P1 after answering TSR 1
# S3's own class: an instructor there, a student in CLASS.
OTHER_CLASS = "00000000-0000-4000-8000-0000000000c2"
P_ELSEWHERE = "00000000-0000-4000-8000-0000000000d9"
A_TSR3 = "00000000-0000-4000-8000-0000000000e5"
A_NEXT = "00000000-0000-4000-8000-0000000000e6"  # published, opens May 1
A_ELSEWHERE = "00000000-0000-4000-8000-0000000000e9"
MISSING = "00000000-0000-4000-8000-0000000000ff"

NOW = dt.datetime(2026, 3, 1, 12, 0, tzinfo=dt.UTC)

#: First and last names of the people on or once on P1.
NAMES = {
    S1: ("José", "Núñez"),
    S2: ("Dee", "O'Marsh"),
    S4: ("Mary-Ann", "Lee"),
    S5: ("Finn", "Grove"),
}


def answer(row_id: str, evaluator: str, evaluatee: str, **fields) -> dict:
    """A TSR row by ``evaluator`` about ``evaluatee``: P1's, for TSR 1, unless ``fields`` differ."""
    return tsr_response(
        row_id,
        "2026-01-04T00:00:00+00:00",
        **{
            "evaluator_id": evaluator,
            "evaluatee_id": evaluatee,
            "percent_contribution": 37,
            "constructive_feedback": "Ask for help sooner",
            **fields,
        },
    )


def staff_db(institution_id: str) -> FakeSupabase:
    """P1 (TA1) = {S1, S2, S4}, once S5 too; P2 (TA2) = {S3}; P3 has no members.

    TSR 1: everyone on P1 answered, S1 about S2 twice. TSR 3: S1 and S4 did, S2 did not. S2 was
    P1's scrum master until February, S1 since.
    """
    db = assignments_db(institution_id)
    for uid, (first, last) in NAMES.items():
        person = {"id": uid, "email": f"{uid}@ucsc.edu", "role": "student"}
        db.rows("profiles")[:] = [p for p in db.rows("profiles") if p["id"] != uid]
        db.rows("profiles").append({**person, "first_name": first, "last_name": last})
    db.rows("classes").append(
        {"id": OTHER_CLASS, "created_by": S3, "institution_id": institution_id}
    )
    for uid, role in ((TA2, "ta"), (TA3, "ta"), (S4, "student"), (S5, "student")):
        db.rows("class_enrollments").append(
            {"id": f"e-{uid}", "class_id": CLASS, "user_id": uid, "enrollment_role": role}
        )
    next(p for p in db.rows("projects") if p["id"] == P2)["assigned_ta_id"] = TA2
    db.rows("projects").append(
        {"id": P_ELSEWHERE, "class_id": OTHER_CLASS, "name": "Omega", "assigned_ta_id": None}
    )
    db.rows("project_members").append({"project_id": P1, "user_id": S4, "role": "member"})
    db.rows("scrum_master_terms")[0]["ended_at"] = "2026-02-01T00:00:00+00:00"
    db.rows("scrum_master_terms").append(
        {
            "id": "term-s1",
            "project_id": P1,
            "user_id": S1,
            "started_at": "2026-02-01T00:00:00+00:00",
            "ended_at": None,
        }
    )
    db.rows("assignments").extend(
        [
            {
                **published_tsr(),
                "id": A_TSR3,
                "Title": "TSR 3",
                "open_date": "2026-02-10",
                "close_date": "2026-02-17",
                "due_at": "2026-02-18T08:00:00+00:00",
            },
            {
                **published_tsr(),
                "id": A_NEXT,
                "Title": "TSR 4",
                "open_date": "2026-05-01",
                "close_date": "2026-05-08",
                "due_at": "2026-05-09T08:00:00+00:00",
            },
            {**published_tsr(), "id": A_ELSEWHERE, "class_id": OTHER_CLASS},
        ]
    )
    db.rows("TSRs").extend(
        [
            answer("t-s4", S4, S2),
            answer("t-s5", S5, S2, constructive_feedback=None),
            answer("t-p2a", S3, S3, project_id=P2),
            answer("t-p2b", S5, S3, project_id=P2),
            answer("t-p2c", S3, S2, project_id=P2),
            answer("t3-s1", S1, S2, assignment_id=A_TSR3),
            answer("t3-s4", S4, S2, assignment_id=A_TSR3),
            answer("t-other", S3, S2, assignment_id=A_ELSEWHERE, project_id=P_ELSEWHERE),
        ]
    )
    return db


def read_team(client, user_id: str, project_id: str = P1):
    return client.get(f"/api/projects/{project_id}/tsrs", headers=header_for(sub=user_id))


def read_overview(client, user_id: str, assignment_id: str = A_TSR):
    return client.get(
        f"/api/assignments/{assignment_id}/tsr-overview", headers=header_for(sub=user_id)
    )
