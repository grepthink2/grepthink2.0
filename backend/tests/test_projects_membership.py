"""Behaviour + round-trip budgets for project membership and role management.

Run against the in-memory FakeSupabase:

- the instructor's add checks for an existing membership in that project only, so a
  student on another team gets a new membership;
- a role change updates the member it names, never the caller, and demoting the role's
  previous holder leaves that member out;
- `num_members` is derived from the real member rows after every write (no drift:
  removing a non-member no longer decrements the counter);
- role changes demote the previous holder with ONE update instead of one per row;
- the six role endpoints no longer leak exception text into the 500 body;
- each path has an upper bound on Supabase round trips;
- creating and updating a project take the class instructor to be the class's creator,
  never an account whose role is ``instructor``;
- withdrawing a request or an invitation deletes that row alone, and only while it waits (or, to
  dismiss it, once it was denied).

Who may not add, remove, name roles, accept or withdraw, and the 404 for a missing project or
request, are pinned in test_authz_status_policy.py.
"""

from __future__ import annotations

import pytest
from fastapi import HTTPException

from app.projects import controller as projects
from tests.conftest import header_for, make_token
from tests.fake_supabase import FakeSupabase

INSTR = "instr"
TA1 = "ta-1"
S1, S2, S3, S4, S5 = "s1", "s2", "s3", "s4", "s5"
OUTSIDER = "outsider"
CLASS = "class-1"
OTHER_CLASS = "class-2"
P1, P2 = "proj-1", "proj-2"

RELATIONS = {
    ("projects", "classes"): ("class_id", "id", False),
    ("projects", "project_members"): ("id", "project_id", True),
    ("project_members", "projects"): ("project_id", "id", False),
    ("project_members", "profiles"): ("user_id", "id", False),
    ("project_join_requests", "projects"): ("project_id", "id", False),
}


def _profile(uid: str) -> dict:
    return {
        "id": uid,
        "email": f"{uid}@ucsc.edu",
        "role": "instructor" if uid == INSTR else "student",
        "first_name": uid.upper(),
        "last_name": "X",
        "linkedin": None,
        "github": None,
        "image_url": None,
        "edu_email": f"{uid}@ucsc.edu",
    }


@pytest.fixture
def db(monkeypatch):
    """P1 = {S1 product owner, S2 member} (no scrum master); P2 = {S3 scrum master, S5 product owner}."""
    fake = FakeSupabase(
        profiles=[_profile(u) for u in (INSTR, TA1, S1, S2, S3, S4, S5, OUTSIDER)],
        classes=[
            {"id": CLASS, "created_by": INSTR, "name": "CSE 115A"},
            {"id": OTHER_CLASS, "created_by": "someone-else", "name": "Other"},
        ],
        class_enrollments=[
            {
                "id": f"e-{u}",
                "class_id": CLASS,
                "user_id": u,
                "enrollment_role": "ta" if u == TA1 else "student",
            }
            for u in (TA1, S1, S2, S3, S4, S5)
        ],
        projects=[
            {
                "id": P1,
                "class_id": CLASS,
                "name": "Alpha",
                "team_size": 5,
                "image_url": None,
                "num_members": 2,
                "created_at": "2026-01-02T00:00:00+00:00",
            },
            {
                "id": P2,
                "class_id": CLASS,
                "name": "Beta",
                "team_size": 4,
                "image_url": "b.png",
                "num_members": 2,
                "created_at": "2026-01-01T00:00:00+00:00",
            },
        ],
        project_members=[
            {
                "id": "m1",
                "project_id": P1,
                "user_id": S1,
                "role": "product owner",
                "created_at": "2026-01-03T00:00:00+00:00",
            },
            {
                "id": "m2",
                "project_id": P1,
                "user_id": S2,
                "role": "member",
                "created_at": "2026-01-04T00:00:00+00:00",
            },
            {
                "id": "m3",
                "project_id": P2,
                "user_id": S3,
                "role": "scrum master",
                "created_at": "2026-01-03T00:00:00+00:00",
            },
            {
                "id": "m5",
                "project_id": P2,
                "user_id": S5,
                "role": "product owner",
                "created_at": "2026-01-03T00:00:00+00:00",
            },
        ],
        project_join_requests=[],
        notifications=[],
        relations=RELATIONS,
    )
    monkeypatch.setattr("app.core.db.service_client", fake)
    return fake


def _members(db, pid):
    return {r["user_id"]: r["role"] for r in db.rows("project_members") if r["project_id"] == pid}


def _num_members(db, pid):
    return next(p for p in db.rows("projects") if p["id"] == pid)["num_members"]


# ------------------------------------------------------------ instructor_add_member


def test_instructor_adds_member_promotes_to_scrum_master_when_none_and_syncs_count(db):
    out = projects.instructor_add_member(P1, INSTR, S4, role="member")
    # the membership as saved, so the promotion shows
    assert out == {"project_id": P1, "user_id": S4, "role": "scrum master"}
    assert _members(db, P1)[S4] == "scrum master"  # first member of a team without one
    assert _num_members(db, P1) == 3  # derived from rows, not incremented blindly
    assert db.executes <= 6, [q["table"] + ":" + q["op"] for q in db.queries]


def test_instructor_adds_member_keeps_role_when_scrum_master_exists(db):
    projects.instructor_add_member(P2, INSTR, S4, role="member")
    assert _members(db, P2)[S4] == "member"
    assert _num_members(db, P2) == 3
    assert db.executes <= 5


def test_precheck_is_scoped_to_the_project(db):
    """S1 is a member of P1 only, so adding S1 to P2 is a NEW membership."""
    out = projects.instructor_add_member(P2, INSTR, S1, role="member")
    assert out == {"project_id": P2, "user_id": S1, "role": "member"}
    assert S1 in _members(db, P2)
    assert _members(db, P1)[S1] == "product owner"  # untouched


def test_role_change_targets_the_target_not_the_requester(db):
    """The instructor names S2 an admin: S2's row changes, and the instructor gets none."""
    out = projects.instructor_add_member(P1, INSTR, S2, role="admin")
    assert out == {"project_id": P1, "user_id": S2, "role": "admin"}
    assert _members(db, P1) == {S1: "product owner", S2: "admin"}
    assert INSTR not in _members(db, P1)
    assert db.executes <= 3


def test_scrum_master_change_demotes_previous_holder_but_not_target(db):
    projects.instructor_add_member(P2, INSTR, S5, role="scrum master")
    assert _members(db, P2) == {S3: "member", S5: "scrum master"}
    updates = [q for q in db.queries if q["op"] == "update"]
    assert len(updates) == 2  # promote target + one demotion statement, not one per holder


def test_elevated_member_adding_a_member_creates_a_pending_invite(db):
    out = projects.instructor_add_member(P1, S1, S4, role="member")  # S1 = product owner
    assert S4 not in _members(db, P1)
    reqs = db.rows("project_join_requests")
    assert len(reqs) == 1 and reqs[0]["request_status"] == "pending"
    # the invitation itself
    assert out == reqs[0]
    assert (out["project_id"], out["user_id"], out["invited_by"]) == (P1, S4, S1)
    assert db.executes <= 4


def test_duplicate_pending_invite_or_request_is_rejected(db):
    db.rows("project_join_requests").append(
        {"id": "r1", "project_id": P1, "user_id": S4, "request_status": "pending", "invited_by": S1}
    )
    with pytest.raises(HTTPException) as exc:
        projects.instructor_add_member(P1, S1, S4, role="member")
    assert exc.value.status_code == 400 and "invitation" in exc.value.detail
    db.rows("project_join_requests")[0]["invited_by"] = None
    with pytest.raises(HTTPException) as exc2:
        projects.instructor_add_member(P1, S1, S4, role="member")
    assert exc2.value.status_code == 400 and "join request" in exc2.value.detail


ADD_WITH_ROLE_DENIED = "Only the class instructor can add someone with a role other than member"
ALREADY_MEMBER = "This user is already a member of this project"


@pytest.mark.parametrize("role", ["scrum master", "admin", "product owner", "owner"])
def test_an_owner_product_owner_or_admin_only_invites_as_a_member(db, role):
    with pytest.raises(HTTPException) as exc:
        projects.instructor_add_member(P1, S1, S4, role=role)  # S1 = P1's product owner
    assert (exc.value.status_code, exc.value.detail) == (403, ADD_WITH_ROLE_DENIED)
    assert S4 not in _members(db, P1)
    assert db.rows("project_join_requests") == []
    assert _num_members(db, P1) == 2


@pytest.mark.parametrize(
    ("project", "requester", "target", "role", "status", "detail"),
    [
        (P1, S1, S2, "admin", 403, ADD_WITH_ROLE_DENIED),  # making a teammate admin needs staff
        (
            P1,
            S1,
            S1,
            "owner",
            403,
            ADD_WITH_ROLE_DENIED,
        ),  # the Product Owner making themselves owner
        (P2, S5, S3, "member", 400, ALREADY_MEMBER),  # the Product Owner demoting the Scrum Master
        (P1, S1, S2, "member", 400, ALREADY_MEMBER),
    ],
)
def test_an_owner_product_owner_or_admin_changes_no_role_here(
    db, project, requester, target, role, status, detail
):
    before = dict(_members(db, project))
    with pytest.raises(HTTPException) as exc:
        projects.instructor_add_member(project, requester, target, role=role)
    assert (exc.value.status_code, exc.value.detail) == (status, detail)
    assert _members(db, project) == before
    assert db.rows("project_join_requests") == []


def test_the_class_instructor_adds_someone_with_a_role_directly(db):
    out = projects.instructor_add_member(P1, INSTR, S4, role="admin")
    assert out == {"project_id": P1, "user_id": S4, "role": "admin"}
    assert _members(db, P1)[S4] == "admin"
    assert db.rows("project_join_requests") == []
    assert _num_members(db, P1) == 3


def _someone_joins_meanwhile(db, pid, uid):
    """Another request puts ``uid`` on ``pid`` while the code under test writes its own row."""

    def trigger(fake, row):
        if str(row.get("project_id")) == pid and row.get("user_id") != uid:
            fake.rows("project_members").append(
                {"id": f"m-{uid}", "project_id": pid, "user_id": uid, "role": "member"}
            )

    db.triggers[("project_members", "insert")] = trigger


def test_an_add_counts_the_rows_saved_not_the_rows_read(db):
    _someone_joins_meanwhile(db, P1, S5)
    projects.instructor_add_member(P1, INSTR, S4, role="member")
    assert len(_members(db, P1)) == 4
    assert _num_members(db, P1) == 4


@pytest.mark.parametrize(
    ("project", "target", "role", "previous"),
    [
        (P1, S2, "product owner", S1),  # P1's Product Owner is S1
        (P2, S5, "scrum master", S3),  # P2's Scrum Master is S3
    ],
)
def test_the_instructor_naming_a_one_holder_role_demotes_the_previous_holder(
    db, project, target, role, previous
):
    out = projects.instructor_add_member(project, INSTR, target, role=role)
    assert out == {"project_id": project, "user_id": target, "role": role}
    assert _members(db, project)[previous] == "member"
    assert [uid for uid, r in _members(db, project).items() if r == role] == [target]


def test_the_instructor_adding_a_newcomer_with_a_one_holder_role_demotes_the_previous_holder(db):
    projects.instructor_add_member(P1, INSTR, S4, role="product owner")
    assert _members(db, P1) == {S1: "member", S2: "member", S4: "product owner"}


NOT_ENROLLED_DETAIL = "User is not enrolled in this class"


@pytest.mark.parametrize("requester", [INSTR, S1])  # S1 = product owner (invites)
@pytest.mark.parametrize("target", [OUTSIDER, "no-such-account"])
def test_nobody_outside_the_class_is_added_or_invited(db, requester, target):
    with pytest.raises(HTTPException) as exc:
        projects.instructor_add_member(P1, requester, target, role="member")
    # an account outside the class and a missing account get the same answer
    assert (exc.value.status_code, exc.value.detail) == (400, NOT_ENROLLED_DETAIL)
    assert target not in _members(db, P1)
    assert db.rows("project_join_requests") == []
    assert _num_members(db, P1) == 2


def test_the_class_instructor_is_not_added_to_a_team(db):
    with pytest.raises(HTTPException) as exc:
        projects.instructor_add_member(P1, INSTR, INSTR, role="admin")
    assert (exc.value.status_code, exc.value.detail) == (400, NOT_ENROLLED_DETAIL)


@pytest.mark.parametrize("role", ["superuser", "Admin", "", "instructor"])
@pytest.mark.parametrize("target", [S4, S2])  # a newcomer and an existing member
def test_only_the_stored_project_roles_are_accepted(db, role, target):
    before = dict(_members(db, P1))
    with pytest.raises(HTTPException) as exc:
        projects.instructor_add_member(P1, INSTR, target, role=role)
    assert (exc.value.status_code, exc.value.detail) == (400, "Invalid project role")
    assert _members(db, P1) == before


def test_a_missing_role_means_member(db):
    out = projects.instructor_add_member(P2, INSTR, S4, role=None)
    assert out["role"] == "member"
    assert _members(db, P2)[S4] == "member"


# --------------------------------------------------------- instructor_remove_member


def test_instructor_removes_member_and_syncs_count(db):
    out = projects.instructor_remove_member(P1, INSTR, S2)
    assert out == {"message": "Removed member successfully", "user_id": S2}
    assert _members(db, P1) == {S1: "product owner"}
    assert _num_members(db, P1) == 1
    assert db.executes <= 4


def test_a_member_removes_themselves_and_an_elevated_member_removes_others(db):
    projects.instructor_remove_member(P1, S2, S2)  # self
    assert S2 not in _members(db, P1)
    projects.instructor_add_member(P1, INSTR, S2, role="member")
    projects.instructor_remove_member(P1, S1, S2)  # product owner removes member
    assert S2 not in _members(db, P1)


def test_removing_a_non_member_does_not_touch_the_counter(db):
    projects.instructor_remove_member(P1, INSTR, S4)  # S4 is not on P1
    assert _num_members(db, P1) == 2  # was decremented unconditionally before


# ----------------------------------------------------------------- role endpoints


def test_assign_product_owner_demotes_previous_holder_in_one_update(db):
    out = projects.assign_product_owner(P1, INSTR, S2)
    assert out == {"role": "product owner", "user_id": S2}
    assert _members(db, P1) == {S1: "member", S2: "product owner"}
    assert [q["op"] for q in db.queries].count("update") == 2
    assert db.executes <= 4


def test_the_product_owner_hands_the_role_on_to_a_teammate_only(db):
    projects.assign_product_owner(P1, S1, S2)  # current product owner may reassign
    assert _members(db, P1)[S2] == "product owner"
    with pytest.raises(HTTPException) as nm:
        projects.assign_product_owner(P1, INSTR, S4)  # not a member
    assert nm.value.status_code == 404


def test_assign_scrum_master_demotes_previous_and_remove_requires_current_holder(db):
    projects.assign_scrum_master(P2, INSTR, S5)
    assert _members(db, P2) == {S3: "member", S5: "scrum master"}
    with pytest.raises(HTTPException) as exc:
        projects.remove_scrum_master(P2, INSTR, S3)  # S3 no longer holds the role
    assert exc.value.status_code == 400
    assert projects.remove_scrum_master(P2, INSTR, S5) == {"role": "member", "user_id": S5}
    assert _members(db, P2)[S5] == "member"


def test_a_class_ta_names_an_admin_and_the_instructor_removes_them_once(db):
    assert projects.assign_admin(P1, TA1, S2) == {"role": "admin", "user_id": S2}
    assert _members(db, P1)[S2] == "admin"
    assert projects.remove_admin(P1, INSTR, S2) == {"role": "member", "user_id": S2}
    with pytest.raises(HTTPException) as exc2:
        projects.remove_admin(P1, INSTR, S2)  # no longer admin
    assert exc2.value.status_code == 400


def test_role_endpoint_errors_do_not_leak_exception_text(db, monkeypatch):
    def boom(*_a, **_k):
        raise RuntimeError("duplicate key value violates unique constraint project_members_pkey")

    monkeypatch.setattr(projects.authz, "load_project", boom)
    for fn in (
        projects.assign_product_owner,
        projects.assign_scrum_master,
        projects.assign_admin,
        projects.remove_product_owner,
        projects.remove_scrum_master,
        projects.remove_admin,
    ):
        with pytest.raises(HTTPException) as exc:
            fn(P1, INSTR, S2)
        assert exc.value.status_code == 500
        assert "constraint" not in exc.value.detail
        assert "project_members_pkey" not in exc.value.detail


# ------------------------------ who may remove or replace a team's Product Owner


UNSEATING = {
    "remove from the team": lambda who: projects.instructor_remove_member(P1, who, S1),
    "take the role away": lambda who: projects.remove_product_owner(P1, who, S1),
    "name someone else": lambda who: projects.assign_product_owner(P1, who, S3),
    "make them scrum master": lambda who: projects.assign_scrum_master(P1, who, S1),
}


def _join(db, uid, role):
    """Put ``uid`` on P1 as ``role``."""
    db.rows("project_members")[:] = [
        m for m in db.rows("project_members") if (m["project_id"], m["user_id"]) != (P1, uid)
    ]
    db.rows("project_members").append(
        {"id": f"x-{uid}", "project_id": P1, "user_id": uid, "role": role}
    )


@pytest.mark.parametrize("action", UNSEATING.values(), ids=UNSEATING.keys())
def test_an_admin_cannot_unseat_the_product_owner(db, action):
    _join(db, S2, "admin")
    _join(db, S3, "member")
    before = dict(_members(db, P1))
    with pytest.raises(HTTPException) as exc:
        action(S2)
    assert (exc.value.status_code, exc.value.detail) == (403, projects.PRODUCT_OWNER_PROTECTED)
    assert _members(db, P1) == before
    assert db.writes() == []


@pytest.mark.parametrize("who", [INSTR, S4, S1], ids=["instructor", "owner", "product-owner"])
@pytest.mark.parametrize("action", UNSEATING.values(), ids=UNSEATING.keys())
def test_the_instructor_the_owner_and_the_product_owner_may(db, action, who):
    _join(db, S3, "member")
    _join(db, S4, "owner")
    action(who)
    assert _members(db, P1).get(S1) != "product owner"


def test_an_admin_still_names_a_product_owner_when_there_is_none(db):
    _join(db, S1, "member")
    _join(db, S2, "admin")
    projects.assign_product_owner(P1, S2, S1)
    assert _members(db, P1)[S1] == "product owner"


def test_an_admin_naming_the_same_product_owner_changes_nothing(db):
    _join(db, S2, "admin")
    assert projects.assign_product_owner(P1, S2, S1)["user_id"] == S1
    assert _members(db, P1)[S1] == "product owner"


def test_an_admin_still_removes_anyone_else(db):
    _join(db, S2, "admin")
    _join(db, S3, "member")
    projects.instructor_remove_member(P1, S2, S3)
    assert S3 not in _members(db, P1)


# ------------------------------------------------ create / update: who is the class instructor
#
# The class's creator, whatever their account role: an account can teach one class and be a
# TA or student in another.


def _set_account_role(db, uid, role):
    next(p for p in db.rows("profiles") if p["id"] == uid)["role"] = role


def test_an_enrolled_ta_whose_account_is_an_instructor_creates_a_project_as_a_member(db):
    _set_account_role(db, TA1, "instructor")
    project = projects.create_project(CLASS, "Gamma", "d", TA1, 4, sponsor_name="Acme")
    assert "sponsor_name" not in project  # sponsor fields are the class instructor's
    assert _members(db, project["id"]) == {TA1: "product owner"}


def test_the_class_owner_whose_account_is_a_student_creates_a_sponsored_project(db):
    _set_account_role(db, INSTR, "student")
    project = projects.create_project(CLASS, "Sponsored", "d", INSTR, 4, sponsor_name="Acme")
    assert project["sponsor_name"] == "Acme"
    assert _members(db, project["id"]) == {}  # the instructor does not join the team


def test_a_new_project_tracks_progress_in_hours(db):
    project = projects.create_project(CLASS, "Gamma", "d", TA1, 4)
    row = next(p for p in db.rows("projects") if p["id"] == project["id"])
    assert row["progress_unit"] == "hours"


def test_update_project_follows_the_class_owner_not_the_account_role(db):
    _set_account_role(db, INSTR, "student")
    assert projects.update_project(P1, INSTR, name="Renamed")["name"] == "Renamed"

    # An instructor account that only assists in this class is not on P1's team.
    _set_account_role(db, TA1, "instructor")
    with pytest.raises(HTTPException) as exc:
        projects.update_project(P1, TA1, name="Nope")
    assert (exc.value.status_code, exc.value.detail) == (403, "Not a member of this project")
    assert next(p for p in db.rows("projects") if p["id"] == P1)["name"] == "Renamed"


def test_update_project_reads_the_project_with_its_class_owner_in_one_round_trip(db):
    projects.update_project(P1, INSTR, name="Renamed")
    trace = [f"{q['table']}:{q['op']}" for q in db.queries]
    assert trace == ["projects:select", "projects:update"]  # no separate classes read

    db.reset_counter()
    projects.update_project(P1, S1, name="Again")  # S1 is P1's product owner
    trace = [f"{q['table']}:{q['op']}" for q in db.queries]
    assert trace == ["projects:select", "project_members:select", "projects:update"]

    with pytest.raises(HTTPException) as missing:
        projects.update_project("no-such-project", INSTR, name="Nope")
    assert (missing.value.status_code, missing.value.detail) == (404, "Project not found")


# ------------------------------------------------------------ get_projects_for_user


def test_class_projects_for_instructor_in_three_queries(db):
    out = projects.get_projects_for_user(INSTR, CLASS)
    assert [p["id"] for p in out] == [P1, P2]  # created_at desc
    assert out[0] == {
        "id": P1,
        "name": "Alpha",
        "team_size": 5,
        "image_url": None,
        "member_count": 2,
        "user_role": None,
    }
    assert db.executes <= 3  # the class and the enrollment together, then the projects


def test_class_projects_for_enrolled_student_carry_their_role(db):
    out = projects.get_projects_for_user(S1, CLASS)
    roles = {p["id"]: p["user_role"] for p in out}
    assert roles == {P1: "product owner", P2: None}
    assert db.executes <= 3


def test_my_projects_without_class_filter(db):
    out = projects.get_projects_for_user(S3)
    assert out == [
        {
            "id": P2,
            "name": "Beta",
            "team_size": None,
            "image_url": None,
            "member_count": 2,
            "user_role": "scrum master",
        }
    ]
    assert db.executes <= 2


# --------------------------------------------------------------- get_project_members


def _member(out, uid):
    return next(m for m in out if m["user_id"] == uid)


def test_a_teammate_sees_login_emails_but_no_school_email_or_account_role(db):
    out = projects.get_project_members(P1, S2)
    assert {m["user_id"] for m in out} == {S1, S2}
    assert _member(out, S1) == {
        "user_id": S1,
        "email": "s1@ucsc.edu",
        "project_role": "product owner",
        "joined_at": "2026-01-03T00:00:00+00:00",
        "first_name": "S1",
        "last_name": "X",
        "linkedin": None,
        "github": None,
        "image_url": None,
        "can_message": True,
    }
    assert _member(out, S2)["can_message"] is False  # themselves
    # their own row carries their school email
    assert _member(out, S2)["edu_email"] == "s2@ucsc.edu"
    assert all("user_role" not in m for m in out)
    assert db.executes <= 2, [q["table"] + ":" + q["op"] for q in db.queries]


def test_a_classmate_on_another_team_sees_the_same_fields_as_a_teammate(db):
    out = projects.get_project_members(P1, S3)
    assert all("edu_email" not in m and "user_role" not in m for m in out)
    assert _member(out, S1)["email"] == "s1@ucsc.edu"


@pytest.mark.parametrize("viewer", [INSTR, TA1])
def test_class_staff_see_school_emails(db, viewer):
    out = projects.get_project_members(P1, viewer)
    assert _member(out, S1)["edu_email"] == "s1@ucsc.edu"
    assert all("user_role" not in m for m in out)
    assert db.executes <= 2, [q["table"] + ":" + q["op"] for q in db.queries]


def test_the_members_route_refuses_someone_outside_the_class(db, client):
    pid = "00000000-0000-4000-8000-0000000000a1"  # the route takes a UUID
    db.rows("projects").append({"id": pid, "class_id": CLASS, "name": "Gamma"})
    db.rows("project_members").append(
        {"id": "m-g", "project_id": pid, "user_id": S1, "role": "owner", "created_at": None}
    )
    res = client.get(
        f"/api/projects/{pid}/members",
        headers={"Authorization": f"Bearer {make_token(sub=OUTSIDER)}"},
    )
    assert res.status_code == 403
    assert "s1@ucsc.edu" not in res.text


def test_someone_outside_the_class_cannot_read_a_team(db):
    with pytest.raises(HTTPException) as exc:
        projects.get_project_members(P1, OUTSIDER)
    assert exc.value.status_code == 403
    assert exc.value.detail == "You do not have access to this class"


def test_a_member_from_the_old_site_cannot_be_messaged(db):
    old = "01d01d01-0001-8000-8000-000000000007"
    db.rows("profiles").append({"id": old, "email": None, "first_name": "Ona", "last_name": "Vale"})
    db.rows("project_members").append(
        {"id": "m-old", "project_id": P1, "user_id": old, "role": "member", "created_at": None}
    )
    out = projects.get_project_members(P1, INSTR)
    assert {m["user_id"]: m["can_message"] for m in out} == {S1: True, S2: True, old: False}


def test_an_empty_team_has_no_members(db):
    db.rows("projects").append({"id": "p-empty", "class_id": CLASS, "name": "Empty"})
    assert projects.get_project_members("p-empty", INSTR) == []


# ------------------------------------------------------------- accept_join_request


def test_accept_student_request_moves_them_and_notifies_old_product_owner(db):
    db.rows("project_join_requests").append(
        {
            "id": "r1",
            "project_id": P1,
            "user_id": S3,
            "request_status": "pending",
            "invited_by": None,
        }
    )
    out = projects.accept_join_request("r1", INSTR)
    assert out == {"project_id": P1, "user_id": S3, "role": "scrum master"}  # the membership
    assert _members(db, P1)[S3] == "scrum master"  # P1 had no scrum master
    assert S3 not in _members(db, P2)
    assert _num_members(db, P1) == 3 and _num_members(db, P2) == 1
    req = db.rows("project_join_requests")[0]
    assert req["request_status"] == "approved" and req["reviewer_id"] == INSTR
    notes = db.rows("notifications")
    assert [n["user_id"] for n in notes] == [S5]  # P2's product owner
    assert {key: notes[0].get(key) for key in ("type", "title", "class_id", "project_id")} == {
        "type": "member_removed",
        "title": "S3 X left Beta",
        "class_id": CLASS,
        "project_id": P2,
    }
    assert notes[0].get("actor_id") == S3
    assert "Beta" in notes[0]["body"] and "Alpha" in notes[0]["body"]
    assert db.executes <= 13, [q["table"] + ":" + q["op"] for q in db.queries]


def test_the_product_owner_accepts_a_request_once(db):
    db.rows("project_join_requests").append(
        {
            "id": "r1",
            "project_id": P1,
            "user_id": S4,
            "request_status": "pending",
            "invited_by": None,
        }
    )
    projects.accept_join_request("r1", S1)  # product owner may
    assert S4 in _members(db, P1)
    with pytest.raises(HTTPException) as again:
        projects.accept_join_request("r1", S1)
    assert again.value.status_code == 400  # already approved


@pytest.mark.parametrize("p1_has_a_scrum_master", [False, True])
def test_a_request_from_someone_already_on_the_team_is_not_accepted(db, p1_has_a_scrum_master):
    """The instructor can add someone whose request still waits. Accepting it then would give the
    Product Owner a second row, and with it a role a team admin may take away."""
    _join(db, S2, "admin")
    if p1_has_a_scrum_master:
        _join(db, S4, "scrum master")
    db.rows("project_join_requests").append(
        {
            "id": "r1",
            "project_id": P1,
            "user_id": S1,
            "request_status": "pending",
            "invited_by": None,
        }
    )
    before = [dict(m) for m in db.rows("project_members")]
    with pytest.raises(HTTPException) as exc:
        projects.accept_join_request("r1", S2)
    assert (exc.value.status_code, exc.value.detail) == (400, projects.ALREADY_MEMBER_DETAIL)
    assert db.rows("project_members") == before
    assert db.writes() == []


def test_the_invitee_accepts_a_team_invite(db):
    db.rows("project_join_requests").append(
        {"id": "r2", "project_id": P1, "user_id": S4, "request_status": "pending", "invited_by": S1}
    )
    out = projects.accept_join_request("r2", S4)
    assert out == {"project_id": P1, "user_id": S4, "role": "scrum master"}
    assert S4 in _members(db, P1)


def test_nobody_outside_the_class_asks_to_join_a_team(db):
    with pytest.raises(HTTPException) as exc:
        projects.request_to_join_project(P1, OUTSIDER, "let me in")
    assert (exc.value.status_code, exc.value.detail) == (403, "You are not enrolled in this class")
    assert db.rows("project_join_requests") == []


@pytest.mark.parametrize("invited_by", [None, S1])  # a request, and a team invite
def test_a_request_or_invite_for_someone_no_longer_enrolled_is_not_accepted(db, invited_by):
    db.rows("project_join_requests").append(
        {
            "id": "r9",
            "project_id": P1,
            "user_id": S4,
            "request_status": "pending",
            "invited_by": invited_by,
        }
    )
    db.rows("class_enrollments")[:] = [
        e for e in db.rows("class_enrollments") if e["user_id"] != S4
    ]
    with pytest.raises(HTTPException) as exc:
        projects.accept_join_request("r9", S4 if invited_by else S1)
    assert (exc.value.status_code, exc.value.detail) == (400, "User is not enrolled in this class")
    assert S4 not in _members(db, P1)
    assert db.rows("project_join_requests")[0]["request_status"] == "pending"
    assert _num_members(db, P1) == 2


def test_an_acceptance_counts_the_rows_saved_not_the_rows_read(db):
    db.rows("project_join_requests").append(
        {
            "id": "r1",
            "project_id": P1,
            "user_id": S4,
            "request_status": "pending",
            "invited_by": None,
        }
    )
    _someone_joins_meanwhile(db, P1, S5)
    projects.accept_join_request("r1", INSTR)
    assert len(_members(db, P1)) == 4
    assert _num_members(db, P1) == 4


# ------------------------------------------- withdrawing a request or an invitation
# S4 asked to join P2, was denied and has asked again. S1 invited S4 to P1 twice: S4 declined the
# first invitation and has not answered the second.

OWN, DENIED, INVITE, DECLINED = (f"00000000-0000-4000-8000-0000000000e{n}" for n in range(1, 5))


@pytest.fixture
def requests_db(db):
    # The first project in the table is in another class: an invitation's class is its own team's.
    db.rows("projects").insert(0, {"id": "proj-3", "class_id": OTHER_CLASS, "name": "Omega"})
    db.rows("project_join_requests").extend(
        {
            "id": request_id,
            "project_id": project_id,
            "user_id": S4,
            "request_status": status,
            "invited_by": invited_by,
        }
        for request_id, project_id, status, invited_by in (
            (OWN, P2, "pending", None),
            (DENIED, P2, "rejected", None),
            (DECLINED, P1, "rejected", S1),
            (INVITE, P1, "pending", S1),
        )
    )
    return db


def _withdraw(client, action, caller, request_id):
    return client.post(
        f"/api/projects/{action}", json={"request_id": request_id}, headers=header_for(sub=caller)
    )


@pytest.mark.parametrize(
    ("action", "caller", "request_id", "detail"),
    [
        ("dismiss-request", S4, OWN, "Only denied requests can be dismissed"),
        ("cancel-request", S4, DENIED, "Only pending requests can be cancelled"),
        ("cancel-request", S4, INVITE, "This is a team's invitation: decline it instead"),
        ("cancel-invite", INSTR, OWN, "This is not a team invite"),
        ("cancel-invite", S1, DECLINED, "Only pending invites can be cancelled"),
    ],
    ids=[
        "dismiss a pending request",
        "cancel a denied request",
        "cancel an invitation as a request",
        "cancel a request as an invitation",
        "cancel a declined invitation",
    ],
)
def test_what_cannot_be_withdrawn_stays(requests_db, client, action, caller, request_id, detail):
    """Each caller may withdraw such a row: only its kind or its state stands in the way."""
    res = _withdraw(client, action, caller, request_id)
    assert (res.status_code, res.json()["detail"]) == (400, detail)
    assert requests_db.writes() == []


@pytest.mark.parametrize(
    ("action", "caller", "request_id"),
    [
        ("dismiss-request", S4, DENIED),
        ("cancel-request", S4, OWN),
        ("cancel-invite", S1, INVITE),
        ("cancel-invite", INSTR, INVITE),
    ],
    ids=["dismiss", "cancel", "cancel as the sender", "cancel as the instructor"],
)
def test_withdrawing_deletes_that_request_or_invitation_only(
    requests_db, client, action, caller, request_id
):
    res = _withdraw(client, action, caller, request_id)
    assert (res.status_code, res.json().get("request_id")) == (200, request_id)
    left = {row["id"] for row in requests_db.rows("project_join_requests")}
    assert left == {OWN, DENIED, DECLINED, INVITE} - {request_id}


# ------------------------------------------------------------------- delete_project
# A student leaves a team by removing themselves or by moving to another team, and
# the project stays behind. The creator of a project nobody is left in may delete it.

DELETE_DENIED = "Only product owners, admins, or the class instructor can delete this project"


def _project_row(db, pid):
    return next((p for p in db.rows("projects") if p["id"] == pid), None)


def _empty_p1_created_by(db, uid):
    """P1 was created by ``uid`` and every member has since left it."""
    _project_row(db, P1).update(created_by=uid, num_members=0)
    db.store["project_members"] = [m for m in db.rows("project_members") if m["project_id"] != P1]


def test_the_creator_deletes_their_project_once_nobody_is_left(db):
    _empty_p1_created_by(db, S1)
    out = projects.delete_project(P1, S1)
    assert out == {"message": "Project deleted successfully", "project_id": P1}
    assert _project_row(db, P1) is None


def test_the_creator_cannot_delete_while_members_remain(db):
    _project_row(db, P1)["created_by"] = S2  # S2 created P1 and is now a plain member
    with pytest.raises(HTTPException) as exc:
        projects.delete_project(P1, S2)
    assert (exc.value.status_code, exc.value.detail) == (403, DELETE_DENIED)
    _project_row(db, P1)["created_by"] = S3  # S3 created P1 and left; S1 and S2 remain
    with pytest.raises(HTTPException) as exc:
        projects.delete_project(P1, S3)
    assert (exc.value.status_code, exc.value.detail) == (403, "Not a member of this project")
    assert _project_row(db, P1) is not None


def test_someone_else_cannot_delete_an_empty_project(db):
    _empty_p1_created_by(db, S1)
    with pytest.raises(HTTPException) as exc:
        projects.delete_project(P1, S2)
    assert (exc.value.status_code, exc.value.detail) == (403, "Not a member of this project")
    assert _project_row(db, P1) is not None


def test_a_creator_who_left_the_class_cannot_delete(db):
    _empty_p1_created_by(db, S1)
    db.store["class_enrollments"] = [e for e in db.rows("class_enrollments") if e["user_id"] != S1]
    with pytest.raises(HTTPException) as exc:
        projects.delete_project(P1, S1)
    assert (exc.value.status_code, exc.value.detail) == (403, "You are not enrolled in this class")
    assert _project_row(db, P1) is not None


def test_product_owners_and_the_instructor_still_delete(db):
    projects.delete_project(P1, S1)  # S1 is P1's product owner
    assert _project_row(db, P1) is None
    projects.delete_project(P2, INSTR)
    assert _project_row(db, P2) is None
