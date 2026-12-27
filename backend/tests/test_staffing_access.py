"""Who may use the student-facing staffing routes, what they save, and how the instructor views
read.

``submit_form`` admits the class instructor and anyone enrolled in the class (student or TA),
through ``authz.require_class_access``: a missing class is a 404 and an outsider a 403. It
replaces the caller's own answers in that class, and refuses a form it cannot save before it
deletes anything. The instructor views fan their independent reads out with ``fan_out``, so a
view called from a pool worker runs them inline instead of queueing behind itself.
"""

from __future__ import annotations

import threading
from concurrent.futures import ThreadPoolExecutor

import pytest
from fastapi import HTTPException

from app.core import authz
from app.staffing import controller as staffing
from app.staffing.models import RankedProject
from tests.conftest import header_for
from tests.fake_supabase import FakeSupabase

INSTR = "instr"
TA1 = "ta-1"
# The submission route takes these ids as UUIDs.
S1, S2, S3, OUTSIDER = (f"00000000-0000-4000-8000-00000000000{n}" for n in (1, 2, 3, 9))
CLASS, OTHER_CLASS, MISSING_CLASS = (f"00000000-0000-4000-8000-0000000000c{n}" for n in (1, 2, 9))
P1, P2, P_OTHER = (f"00000000-0000-4000-8000-0000000000d{n}" for n in (1, 2, 3))


def _profile(uid: str) -> dict:
    return {
        "id": uid,
        "email": f"{uid}@ucsc.edu",
        "first_name": uid.upper(),
        "last_name": "X",
        "role": "student",
    }


@pytest.fixture
def db(monkeypatch):
    """CLASS is INSTR's, with TA1 and S1 in it; S1 has ranked P1. OUTSIDER is in OTHER_CLASS,
    whose project is P_OTHER."""
    fake = FakeSupabase(
        profiles=[_profile(u) for u in (INSTR, TA1, S1, S2, S3, OUTSIDER)],
        classes=[
            {"id": CLASS, "created_by": INSTR},
            {"id": OTHER_CLASS, "created_by": "someone-else"},
        ],
        class_enrollments=[
            {"id": "e-ta", "class_id": CLASS, "user_id": TA1, "enrollment_role": "ta"},
            {"id": "e-s1", "class_id": CLASS, "user_id": S1, "enrollment_role": "student"},
            {
                "id": "e-o",
                "class_id": OTHER_CLASS,
                "user_id": OUTSIDER,
                "enrollment_role": "student",
            },
        ],
        projects=[
            {"id": P1, "class_id": CLASS, "name": "Alpha", "team_size": 2, "num_members": 0},
            {"id": P_OTHER, "class_id": OTHER_CLASS, "name": "Omega", "team_size": 2},
        ],
        project_members=[],
        interest_form=[
            {"id": "i1", "user_id": S1, "class_id": CLASS, "project_id": P1, "interest_value": 4},
        ],
        interest_submissions=[],
        interest_team_preferences=[],
    )
    monkeypatch.setattr("app.core.db.service_client", fake, raising=False)
    return fake


def _interest(db, uid):
    return [r for r in db.rows("interest_form") if r["user_id"] == uid]


# ---------------------------------------------------------------- the member check


def _submit_form(user_id, class_id, **form):
    blank = {
        "taking_115c": None,
        "previous_project_name": None,
        "previous_project_link": None,
        "notes": None,
        "ranked_projects": [],
        "work_with": [],
        "dont_work_with": [],
        "submitted": True,
    }
    return staffing.submit_form(user_id, class_id, **{**blank, **form})


@pytest.mark.parametrize("caller", [S1, TA1, INSTR], ids=["student", "ta", "instructor"])
def test_submit_form_admits_the_enrolled_and_the_instructor(db, caller):
    _submit_form(caller, CLASS)
    assert [r["user_id"] for r in db.rows("interest_submissions")] == [caller]


@pytest.mark.parametrize(
    ("caller", "class_id", "status", "detail"),
    [
        (OUTSIDER, CLASS, 403, authz.NOT_CLASS_MEMBER),
        (S1, MISSING_CLASS, 404, authz.CLASS_NOT_FOUND),
    ],
    ids=["outsider", "missing class"],
)
def test_submit_form_refuses_before_writing(db, caller, class_id, status, detail):
    with pytest.raises(HTTPException) as exc:
        _submit_form(caller, class_id)
    assert (exc.value.status_code, exc.value.detail) == (status, detail)
    assert _interest(db, S1) != []  # nothing deleted
    assert db.rows("interest_submissions") == []
    assert not any(q["op"] in {"insert", "update", "delete"} for q in db.queries)


# --------------------------------------------------------------- what a form may say


@pytest.fixture
def class_db(db):
    """S2 and S3 are S1's classmates, and P2 is the class's second project."""
    db.rows("class_enrollments").extend(
        {"id": f"e-{uid}", "class_id": CLASS, "user_id": uid, "enrollment_role": "student"}
        for uid in (S2, S3)
    )
    db.rows("projects").append({"id": P2, "class_id": CLASS, "name": "Beta", "team_size": 2})
    return db


def _ranked(project_id, interest_value):
    # model_construct skips the model's own check of the value, the route's first defence.
    return RankedProject.model_construct(
        project_id=project_id, interest_value=interest_value, interest_reason=None
    )


@pytest.mark.parametrize(
    ("form", "detail"),
    [
        ({"ranked_projects": [_ranked(P1, 0)]}, "interest_value must be between 1 and 5"),
        ({"ranked_projects": [_ranked(P1, 6)]}, "interest_value must be between 1 and 5"),
        (
            {"ranked_projects": [_ranked(P1, 5), _ranked(P1, 4)]},
            "Each project may only be ranked once per submission",
        ),
        (
            {"ranked_projects": [_ranked(P_OTHER, 5)]},
            "Project does not belong to the specified class",
        ),
        ({"work_with": [S1]}, "You cannot list yourself as a teammate preference"),
        ({"work_with": [TA1]}, "Teammate preference references a user not in this class"),
        (
            {"dont_work_with": [OUTSIDER]},
            "Teammate preference references a user not in this class",
        ),
        ({"work_with": [S2, S2]}, "Each teammate may only be listed once per list"),
        ({"dont_work_with": [S3, S2, S3]}, "Each teammate may only be listed once per list"),
    ],
    ids=[
        "interest under 1",
        "interest over 5",
        "a project twice",
        "another class's project",
        "yourself as a teammate",
        "a TA as a teammate",
        "someone outside the class",
        "a teammate twice",
        "someone to avoid twice",
    ],
)
def test_submit_form_refuses_and_writes_nothing(class_db, form, detail):
    with pytest.raises(HTTPException) as exc:
        _submit_form(S1, CLASS, **form)
    assert (exc.value.status_code, exc.value.detail) == (400, detail)
    assert class_db.writes() == []


# ------------------------------------------------------------------- what a form saves


def _post_form(client, **form) -> dict:
    """S1's submission as the route answers it."""
    res = client.post(f"/api/staffing/{CLASS}/submission", json=form, headers=header_for(sub=S1))
    assert res.status_code == 200, res.text
    return res.json()["submission"]


def test_a_form_is_saved_and_answered_as_sent(class_db, client):
    general = {
        "taking_115c": False,
        "previous_project_name": "Trailhead",
        "previous_project_link": "https://example.org/trailhead",
        "notes": "Evenings only",
    }
    saved = _post_form(
        client,
        **general,
        ranked_projects=[
            {"project_id": P2, "interest_value": 1, "interest_reason": "maps"},
            {"project_id": P1, "interest_value": 5, "interest_reason": "search"},
        ],
        work_with=[S2],
        dont_work_with=[S3],
    )
    assert {key: saved[key] for key in general} == general
    assert saved["submitted_at"] is not None
    # the first choice first, whatever order they came in
    assert [
        (r["project_id"], r["project_name"], r["interest_value"], r["interest_reason"])
        for r in saved["ranked_projects"]
    ] == [(P1, "Alpha", 5, "search"), (P2, "Beta", 1, "maps")]
    for kind, uid in (("work_with", S2), ("dont_work_with", S3)):
        assert [(peer["user_id"], peer["email"]) for peer in saved[kind]] == [
            (uid, f"{uid}@ucsc.edu")
        ]


def _answers(db, user_id, class_id) -> list[list[dict]]:
    """One student's saved form in one class: the submission, the ranks and the teammates."""
    return [
        [dict(r) for r in db.rows(table) if (r["user_id"], r["class_id"]) == (user_id, class_id)]
        for table in ("interest_submissions", "interest_form", "interest_team_preferences")
    ]


def test_submitting_again_replaces_the_students_own_answers_in_that_class(class_db, client):
    # A classmate's form here, and S1's own in another class.
    others = {(S2, CLASS): P1, (S1, OTHER_CLASS): P_OTHER}
    for n, ((user_id, class_id), project_id) in enumerate(others.items()):
        whose = {"id": f"other-{n}", "user_id": user_id, "class_id": class_id}
        class_db.rows("interest_submissions").append({**whose, "notes": "kept"})
        class_db.rows("interest_form").append(
            {**whose, "project_id": project_id, "interest_value": 2}
        )
        class_db.rows("interest_team_preferences").append(
            {**whose, "peer_user_id": S3, "kind": "work_with"}
        )
    before = [_answers(class_db, *whose) for whose in others]

    draft = _post_form(
        client,
        ranked_projects=[
            {"project_id": P1, "interest_value": 5},
            {"project_id": P2, "interest_value": 4},
        ],
        work_with=[S2],
        dont_work_with=[S3],
        notes="Mornings",
        submitted=False,
    )
    assert draft["submitted_at"] is None
    assert [len(rows) for rows in _answers(class_db, S1, CLASS)] == [1, 2, 2]

    final = _post_form(
        client,
        ranked_projects=[{"project_id": P2, "interest_value": 3, "interest_reason": "fits"}],
        notes="Evenings",
    )
    assert final["submitted_at"] is not None
    assert [r["project_id"] for r in final["ranked_projects"]] == [P2]
    assert (final["work_with"], final["dont_work_with"]) == ([], [])
    [submission], [ranked], teammates = _answers(class_db, S1, CLASS)
    assert submission["notes"] == "Evenings"
    assert (ranked["project_id"], ranked["interest_value"], ranked["interest_reason"]) == (
        P2,
        3,
        "fits",
    )
    assert teammates == []
    assert [_answers(class_db, *whose) for whose in others] == before


# ------------------------------------------------------------- the instructor views


def test_a_view_called_from_a_pool_worker_reads_inline(db, monkeypatch):
    """Reads issued from a ``query_pool`` worker stay on that thread (``fan_out``'s rule), so a
    view run inside another fan-out job cannot queue behind itself on a full pool."""
    threads: list[str] = []
    real_table = db.table

    def recording_table(name):
        threads.append(threading.current_thread().name)
        return real_table(name)

    monkeypatch.setattr(db, "table", recording_table)

    # One worker named like query_pool's own, so fan_out sees itself inside the pool.
    with ThreadPoolExecutor(max_workers=1, thread_name_prefix="supabase-query-test") as worker:
        job = worker.submit(staffing.get_class_students_with_interest, INSTR, CLASS)
        rows = job.result(timeout=10)

    assert [r["user_id"] for r in rows] == [S1]
    assert len(set(threads)) == 1
    assert threads[0].startswith("supabase-query-test")
