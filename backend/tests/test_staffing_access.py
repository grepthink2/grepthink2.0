"""Who may use the student-facing staffing routes, and how the instructor views read.

``submit_interest`` and ``submit_form`` admit the class instructor and anyone enrolled in the
class (student or TA), through ``authz.require_class_access``: a missing class is a 404 and an
outsider a 403. The instructor views fan their independent reads out with ``fan_out``, so a view
called from a pool worker runs them inline instead of queueing behind itself.
"""

from __future__ import annotations

import threading
from concurrent.futures import ThreadPoolExecutor

import pytest
from fastapi import HTTPException

from app.core import authz
from app.staffing import controller as staffing
from tests.fake_supabase import FakeSupabase

INSTR = "instr"
TA1 = "ta-1"
S1 = "s1"
OUTSIDER = "outsider"
CLASS = "class-1"
MISSING_CLASS = "class-missing"
P1 = "proj-1"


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
    fake = FakeSupabase(
        profiles=[_profile(u) for u in (INSTR, TA1, S1, OUTSIDER)],
        classes=[{"id": CLASS, "created_by": INSTR}],
        class_enrollments=[
            {"id": "e-ta", "class_id": CLASS, "user_id": TA1, "enrollment_role": "ta"},
            {"id": "e-s1", "class_id": CLASS, "user_id": S1, "enrollment_role": "student"},
        ],
        projects=[
            {"id": P1, "class_id": CLASS, "name": "Alpha", "team_size": 2, "num_members": 0},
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


@pytest.mark.parametrize("caller", [S1, TA1, INSTR])
def test_submit_interest_admits_the_enrolled_and_the_instructor(db, caller):
    row = staffing.submit_interest(caller, CLASS, P1, 3, "fits")
    assert row["user_id"] == caller and row["interest_value"] == 3
    assert [r["interest_value"] for r in _interest(db, caller)] == [3]


def test_submit_interest_refuses_someone_not_in_the_class(db):
    with pytest.raises(HTTPException) as exc:
        staffing.submit_interest(OUTSIDER, CLASS, P1, 3)
    assert (exc.value.status_code, exc.value.detail) == (403, authz.NOT_CLASS_MEMBER)
    assert _interest(db, OUTSIDER) == []


def test_submit_interest_on_a_missing_class_is_not_found(db):
    with pytest.raises(HTTPException) as exc:
        staffing.submit_interest(S1, MISSING_CLASS, P1, 3)
    assert (exc.value.status_code, exc.value.detail) == (404, authz.CLASS_NOT_FOUND)


def _submit_form(user_id, class_id):
    return staffing.submit_form(
        user_id,
        class_id,
        taking_115c=None,
        previous_project_name=None,
        previous_project_link=None,
        notes=None,
        ranked_projects=[],
        work_with=[],
        dont_work_with=[],
        submitted=True,
    )


def test_submit_form_admits_an_enrolled_student(db):
    _submit_form(S1, CLASS)
    assert _interest(db, S1) == []  # the submission replaced the ranked projects
    assert [r["user_id"] for r in db.rows("interest_submissions")] == [S1]


@pytest.mark.parametrize(
    ("caller", "class_id", "status", "detail"),
    [
        (OUTSIDER, CLASS, 403, authz.NOT_CLASS_MEMBER),
        (S1, MISSING_CLASS, 404, authz.CLASS_NOT_FOUND),
    ],
)
def test_submit_form_refuses_before_writing(db, caller, class_id, status, detail):
    with pytest.raises(HTTPException) as exc:
        _submit_form(caller, class_id)
    assert (exc.value.status_code, exc.value.detail) == (status, detail)
    assert _interest(db, S1) != []  # nothing deleted
    assert db.rows("interest_submissions") == []
    assert not any(q["op"] in {"insert", "update", "delete"} for q in db.queries)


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
