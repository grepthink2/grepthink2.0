"""The roles a project is looking for: their limits on create and on update, and who changes them.

The in-memory FakeSupabase enforces nothing, so every refusal here is the controller's own.
"""

from __future__ import annotations

import pytest
from fastapi import HTTPException

from app.projects import controller as projects
from tests.conftest import header_for
from tests.fake_supabase import FakeSupabase

INSTR, TA, OTHER_INSTR, OUTSIDER = "instr", "ta", "other-instr", "outsider"
OWNER, PO, ADMIN, SM, MEMBER, CLASSMATE, NEWCOMER = "own", "po", "adm", "sm", "mem", "mate", "new"
CLASS = "11111111-1111-4111-8111-111111111111"
OTHER_CLASS = "22222222-2222-4222-8222-222222222222"
PROJECT = "33333333-3333-4333-8333-333333333333"
OTHER_PROJECT = "44444444-4444-4444-8444-444444444444"
STORED = ["frontend", "Poet"]
TEAM = {OWNER: "owner", PO: "product owner", ADMIN: "admin", SM: "scrum master", MEMBER: "member"}


@pytest.fixture
def db(monkeypatch):
    fake = FakeSupabase(
        profiles=[],
        classes=[
            {"id": CLASS, "created_by": INSTR, "name": "CSE 115A"},
            {"id": OTHER_CLASS, "created_by": OTHER_INSTR, "name": "Other"},
        ],
        class_enrollments=[
            {
                "id": f"e-{uid}",
                "class_id": CLASS,
                "user_id": uid,
                "enrollment_role": "ta" if uid == TA else "student",
            }
            for uid in (TA, *TEAM, CLASSMATE, NEWCOMER)
        ],
        projects=[
            {
                "id": pid,
                "class_id": CLASS,
                "name": "Alpha",
                "description": "Ours",
                "team_size": 5,
                "image_url": "a.png",
                "skills": ["Python"],
                "looking_for_roles": list(STORED),
            }
            for pid in (PROJECT, OTHER_PROJECT)
        ],
        project_members=[
            *(
                {"id": f"m-{uid}", "project_id": PROJECT, "user_id": uid, "role": role}
                for uid, role in TEAM.items()
            ),
            # The Product Owner of another team in the same class.
            {
                "id": "m-mate",
                "project_id": OTHER_PROJECT,
                "user_id": CLASSMATE,
                "role": "product owner",
            },
        ],
        notifications=[],
        relations={
            ("projects", "classes"): ("class_id", "id", False),
            ("project_members", "projects"): ("project_id", "id", False),
        },
    )
    monkeypatch.setattr("app.core.db.service_client", fake)
    return fake


def _row(db, project_id=PROJECT):
    return next(p for p in db.rows("projects") if p["id"] == project_id)


def _create(roles):
    return projects.create_project(CLASS, "Gamma", "d", NEWCOMER, 4, looking_for_roles=roles)


def _update(roles):
    return projects.update_project(PROJECT, PO, looking_for_roles=roles)


both = pytest.mark.parametrize("write", [_create, _update], ids=["create", "update"])

TEN = [f"Role {n}" for n in range(10)]


@both
@pytest.mark.parametrize(
    ("sent", "stored"),
    [
        (["qa", "backend", "Biologist"], ["qa", "backend", "Biologist"]),
        (["  Biologist ", "frontend"], ["Biologist", "frontend"]),
        (["Poet", "frontend", "POET", "poet ", "frontend"], ["Poet", "frontend"]),
        (["QA", "x" * 40], ["QA", "x" * 40]),
        (["Diseñadora", "数据"], ["Diseñadora", "数据"]),
        (TEN, TEN),
        ([*TEN, "role 3"], TEN),  # duplicates do not count towards the limit
        ([], []),
    ],
    ids=["order", "trimmed", "duplicates", "lengths", "letters", "ten", "ten-and-a-twin", "empty"],
)
def test_the_roles_are_stored_trimmed_once_and_in_the_order_sent(db, write, sent, stored):
    project = write(sent)
    assert project["looking_for_roles"] == stored
    assert _row(db, project["id"])["looking_for_roles"] == stored


@both
@pytest.mark.parametrize(
    ("sent", "detail"),
    [
        ([*TEN, "One more"], projects.TOO_MANY_ROLES_DETAIL),
        (["Q"], projects.ROLE_LABEL_DETAIL),
        ([""], projects.ROLE_LABEL_DETAIL),
        (["   "], projects.ROLE_LABEL_DETAIL),
        (["frontend", "x" * 41], projects.ROLE_LABEL_DETAIL),
        (["Sound\nDesigner"], projects.ROLE_LABEL_DETAIL),
        (["Sound\tDesigner"], projects.ROLE_LABEL_DETAIL),
        (["Sound" + chr(0) + "Designer"], projects.ROLE_LABEL_DETAIL),
        (["Sound" + chr(0x2028) + "Designer"], projects.ROLE_LABEL_DETAIL),
        (["Sound" + chr(0x2029) + "Designer"], projects.ROLE_LABEL_DETAIL),
        (["Sound" + chr(0xD800)], projects.ROLE_LABEL_DETAIL),
    ],
    ids=[
        "eleven",
        "one-letter",
        "empty",
        "blank",
        "too-long",
        "line-feed",
        "tab",
        "nul",
        "line-separator",
        "paragraph-separator",
        "surrogate",
    ],
)
def test_roles_outside_the_limits_are_refused_and_nothing_is_written(db, write, sent, detail):
    with pytest.raises(HTTPException) as exc:
        write(sent)
    assert (exc.value.status_code, exc.value.detail) == (400, detail)
    assert db.writes() == []


def _patch(client, uid, body, project_id=PROJECT):
    return client.patch(f"/api/projects/{project_id}", json=body, headers=header_for(sub=uid))


@pytest.mark.parametrize("uid", [OWNER, PO, ADMIN, INSTR])
def test_who_may_edit_the_project_changes_its_roles_alone(client, db, uid):
    before, other = dict(_row(db)), dict(_row(db, OTHER_PROJECT))
    res = _patch(client, uid, {"looking_for_roles": ["security", "Biologist"]})
    assert res.status_code == 200
    assert res.json() == {
        **before,
        "looking_for_roles": ["security", "Biologist"],
    }  # the row itself
    assert _row(db) == res.json()
    assert _row(db, OTHER_PROJECT) == other


@pytest.mark.parametrize("uid", [MEMBER, SM, TA, CLASSMATE, OUTSIDER, OTHER_INSTR])
@pytest.mark.parametrize("roles", [["security"], []], ids=["replace", "clear"])
def test_anyone_else_is_refused_and_nothing_is_written(client, db, uid, roles):
    res = _patch(client, uid, {"looking_for_roles": roles})
    assert res.status_code == 403
    assert db.writes() == []
    assert _row(db)["looking_for_roles"] == STORED


def test_a_signed_out_caller_is_refused(client, db):
    res = client.patch(f"/api/projects/{PROJECT}", json={"looking_for_roles": ["security"]})
    assert res.status_code == 401
    assert db.writes() == []


@pytest.mark.parametrize("uid", [OWNER, PO, ADMIN])
def test_a_role_on_one_team_changes_nothing_on_another(client, db, uid):
    res = _patch(client, uid, {"looking_for_roles": ["security"]}, project_id=OTHER_PROJECT)
    assert res.status_code == 403
    assert db.writes() == []


def test_a_project_that_does_not_exist_is_not_found(client, db):
    res = _patch(client, PO, {"looking_for_roles": ["security"]}, project_id=OTHER_CLASS)
    assert (res.status_code, res.json()["detail"]) == (404, "Project not found")


def test_an_empty_list_clears_the_roles(client, db):
    assert _patch(client, PO, {"looking_for_roles": []}).json()["looking_for_roles"] == []
    assert _row(db)["looking_for_roles"] == []


@pytest.mark.parametrize("body", [{}, {"looking_for_roles": None}], ids=["missing", "null"])
def test_no_roles_given_is_no_field_given(client, db, body):
    res = _patch(client, PO, body)
    assert (res.status_code, res.json()["detail"]) == (400, "Provide at least one field to update")
    assert db.writes() == []


def test_an_update_without_roles_leaves_them(client, db):
    assert _patch(client, PO, {"name": "Beta"}).json()["looking_for_roles"] == STORED


def test_a_refused_role_saves_none_of_the_other_fields(client, db):
    res = _patch(client, PO, {"name": "Beta", "looking_for_roles": ["Q"]})
    assert (res.status_code, res.json()["detail"]) == (400, projects.ROLE_LABEL_DETAIL)
    assert _row(db)["name"] == "Alpha"
