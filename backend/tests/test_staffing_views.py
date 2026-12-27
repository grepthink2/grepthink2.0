"""What the instructor reads before staffing a class: the projects ranked by the interest in them,
and every student with their team. Who may read them is pinned in test_authz_status_policy.py.
"""

from __future__ import annotations

import logging

import pytest

from tests.conftest import header_for
from tests.fake_supabase import FakeSupabase

INSTR = "instr"
CLASS, OTHER_CLASS = (f"00000000-0000-4000-8000-0000000000c{n}" for n in (1, 2))


@pytest.fixture
def db(monkeypatch):
    """CLASS is INSTR's; each test adds its teams, its people and their interest."""
    fake = FakeSupabase(
        classes=[
            {"id": CLASS, "created_by": INSTR},
            {"id": OTHER_CLASS, "created_by": "someone-else"},
        ]
    )
    monkeypatch.setattr("app.core.db.service_client", fake)
    return fake


def _enroll(db, uid, first_name="Sam", last_name="Lee", role="student"):
    db.rows("class_enrollments").append(
        {"id": f"e-{uid}", "class_id": CLASS, "user_id": uid, "enrollment_role": role}
    )
    db.rows("profiles").append(
        {
            "id": uid,
            "email": f"{first_name.lower()}@ucsc.edu",
            "first_name": first_name,
            "last_name": last_name,
        }
    )


def _add_interest(db, project_id, uid, value):
    db.rows("interest_form").append(
        {
            "id": f"{project_id}-{uid}",
            "class_id": CLASS,
            "project_id": project_id,
            "user_id": uid,
            "interest_value": value,
        }
    )


def _add_project(db, name, *, class_id=CLASS, team_size=4, members=(), interest=()):
    """A project whose id is ``p-<name>``: ``members`` are ``(user id, role)``, and ``interest`` is
    what each student who ranked it gave it."""
    pid = f"p-{name}"
    db.rows("projects").append(
        {"id": pid, "class_id": class_id, "name": name, "team_size": team_size}
    )
    db.rows("project_members").extend(
        {"id": f"{pid}-{uid}", "project_id": pid, "user_id": uid, "role": role}
        for uid, role in members
    )
    for n, value in enumerate(interest):
        _enroll(db, f"{name}-fan-{n}")
        _add_interest(db, pid, f"{name}-fan-{n}", value)


def _read(client, view, key) -> list[dict]:
    res = client.get(f"/api/staffing/{CLASS}/{view}", headers=header_for(sub=INSTR))
    assert res.status_code == 200, res.text
    return res.json()[key]


# --------------------------------------------------------------------- project rank


def test_projects_with_equal_interest_share_a_rank_and_go_by_name(db, client):
    _add_project(db, "Gamma")
    _add_project(db, "Beta", interest=[4, 4])
    _add_project(db, "alpha", interest=[5, 3])
    rows = _read(client, "project-rank", "projects")
    assert [
        (r["project_name"], r["breadth"], r["depth"], r["strength"], r["total_rank"]) for r in rows
    ] == [
        ("alpha", 2, 8, 4.0, 1),
        ("Beta", 2, 8, 4.0, 1),
        ("Gamma", 0, 0, 0.0, 3),  # two projects are ahead of it
    ]
    assert [(r["breadth_rank"], r["depth_rank"], r["strength_rank"]) for r in rows] == [
        (1, 1, 1),
        (1, 1, 1),
        (3, 3, 3),
    ]


def test_a_rank_adds_the_ranks_by_students_by_total_and_by_average(db, client):
    _add_project(db, "Alpha", interest=[1, 1, 1, 1])  # the most students
    _add_project(db, "Beta", interest=[4, 3])  # the highest total
    _add_project(db, "Gamma", interest=[5])  # the highest average
    ranks = ("breadth_rank", "depth_rank", "strength_rank", "sum_of_ranks", "total_rank")
    rows = _read(client, "project-rank", "projects")
    assert [(r["project_name"], *(r[rank] for rank in ranks)) for r in rows] == [
        ("Beta", 2, 1, 2, 5, 1),
        ("Gamma", 3, 2, 1, 6, 2),
        ("Alpha", 1, 3, 3, 7, 3),
    ]


def test_only_the_classs_students_count_towards_a_projects_interest(db, client):
    _add_project(db, "Alpha", interest=[5])
    _enroll(db, "ta-1", role="ta")
    for uid in ("left-the-class", "ta-1", INSTR):
        _add_interest(db, "p-Alpha", uid, 1)
    [alpha] = _read(client, "project-rank", "projects")
    assert (alpha["breadth"], alpha["depth"], alpha["strength"]) == (1, 5, 5.0)


def test_a_project_counts_its_own_members_against_its_size(db, client):
    _add_project(db, "Alpha", team_size=5, members=[("s1", "member"), ("s2", "scrum master")])
    _add_project(db, "Beta", team_size=4)
    _add_project(db, "Gamma", team_size=None)  # nobody set one
    _add_project(db, "Omega", class_id=OTHER_CLASS, members=[("s3", "member")])
    rows = _read(client, "project-rank", "projects")
    assert [
        (r["project_name"], r["team_size"], r["num_staff"], r["availability"]) for r in rows
    ] == [("Alpha", 5, 2, 3), ("Beta", 4, 0, 4), ("Gamma", 0, 0, 0)]


# ---------------------------------------------------------------------- assignments


def test_assignments_list_every_student_by_name_with_their_team_or_none(db, client):
    _enroll(db, "s1", "Cy", "Vo")
    _enroll(db, "s2", "bea", "Ng")
    _enroll(db, "s3", "Al", "Ito")
    _enroll(db, "ta-1", "Abe", "Oh", role="ta")
    _add_project(db, "Omega", class_id=OTHER_CLASS, members=[("s3", "member")])
    _add_project(db, "Alpha", members=[("s2", "product owner")])
    _add_project(db, "Beta", members=[("s1", "admin")])
    assert _read(client, "assignments", "assignments") == [
        {
            "user_id": uid,
            "user_name": name,
            "user_email": email,
            "assigned_project_id": project_id,
            "assigned_project_name": project_name,
            "role": role,
        }
        for uid, name, email, project_id, project_name, role in (
            ("s3", "Al Ito", "al@ucsc.edu", None, None, None),  # on a team in another class only
            ("s2", "bea Ng", "bea@ucsc.edu", "p-Alpha", "Alpha", "product owner"),
            ("s1", "Cy Vo", "cy@ucsc.edu", "p-Beta", "Beta", "admin"),
        )
    ]


def test_a_student_on_two_teams_is_listed_once_and_logged(db, client, caplog):
    _enroll(db, "s1", "Cy", "Vo")
    _add_project(db, "Alpha", members=[("s1", "scrum master")])
    _add_project(db, "Beta", members=[("s1", "member")])
    [row] = _read(client, "assignments", "assignments")
    assert (row["assigned_project_id"], row["assigned_project_name"], row["role"]) == (
        "p-Alpha",
        "Alpha",
        "scrum master",
    )
    [warning] = [r for r in caplog.records if r.name == "app.staffing.controller"]
    assert warning.levelno == logging.WARNING
    logged = warning.getMessage()
    assert "s1" in logged and CLASS in logged
    assert "ucsc.edu" not in logged and "Cy" not in logged
