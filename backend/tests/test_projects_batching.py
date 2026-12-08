"""Behaviour + round-trip budgets for project reads, project creation and the join-request flow.

Each ``*_budget`` test bounds the Supabase round trips and checks that every read
ran in a single ``fan_out`` wave (about one round trip of latency). The other tests
pin today's response shapes, status codes and ``detail`` strings so the batching
cannot change what the endpoints answer; the write paths also check that a
rejected call writes nothing.
"""

from __future__ import annotations

import logging

import pytest
from fastapi import HTTPException

from app.core.db import fan_out
from app.projects import controller as projects
from tests.conftest import make_token
from tests.fake_supabase import FakeSupabase

INSTR, OTHER_INSTR = "instr", "instr-2"
S1, S2, S3, S4, S5, S6 = "s1", "s2", "s3", "s4", "s5", "s6"
OUTSIDER = "outsider"
CLASS, OTHER_CLASS = "class-1", "class-2"
P1, P2, P3, P4 = "proj-1", "proj-2", "proj-3", "proj-4"

R_JOIN_S4_P1 = "r-join-s4-p1"
R_JOIN_S5_P1 = "r-join-s5-p1"
R_REJ_S4_P2 = "r-rej-s4-p2"
R_APPR_S2_P2 = "r-appr-s2-p2"
R_INV_S4_P2 = "r-inv-s4-p2"
R_INV_DECLINED_S3_P1 = "r-inv-declined-s3-p1"
R_INV_S4_P3 = "r-inv-s4-p3"
R_JOIN_S4_P4 = "r-join-s4-p4"

REVIEW_DENIED = "Only the class instructor or project owners/admins can review join requests"

RELATIONS = {
    ("projects", "classes"): ("class_id", "id", False),
    ("projects", "project_members"): ("id", "project_id", True),
    ("project_members", "projects"): ("project_id", "id", False),
    ("project_join_requests", "projects"): ("project_id", "id", False),
    ("project_join_requests", "profiles!project_join_requests_invited_by_fkey"): (
        "invited_by",
        "id",
        False,
    ),
    ("project_join_requests", "profiles!project_join_requests_user_id_fkey"): (
        "user_id",
        "id",
        False,
    ),
}

WRITE_OPS = {"insert", "update", "upsert", "delete"}


def _trace(db) -> list[str]:
    return [f"{q['table']}:{q['op']}" for q in db.queries]


def _profile(uid: str) -> dict:
    return {
        "id": uid,
        "email": f"{uid}@ucsc.edu",
        "role": "instructor" if uid in (INSTR, OTHER_INSTR) else "student",
        "first_name": uid.upper(),
        "last_name": "X",
        "edu_email": f"{uid}@ucsc.edu",
    }


def _project(pid, class_id, name, **extra) -> dict:
    row = {
        "id": pid,
        "class_id": class_id,
        "name": name,
        "description": None,
        "created_by": INSTR,
        "created_at": "2026-01-01T00:00:00+00:00",
        "team_size": 5,
        "num_members": 0,
        "sponsor_company": None,
        "image_url": None,
        "assigned_ta_id": None,
        "sentiment": None,
    }
    row.update(extra)
    return row


def _request(rid, pid, uid, status, invited_by=None, created_at=None, message=None) -> dict:
    return {
        "id": rid,
        "project_id": pid,
        "user_id": uid,
        "request_status": status,
        "invited_by": invited_by,
        "reviewer_id": None,
        "reviewed_at": None,
        "message": message,
        "created_at": created_at,
    }


@pytest.fixture
def db(monkeypatch):
    """CLASS: P1 = {S1 product owner, S2 member}, P2 = {S3 owner}.
    OTHER_CLASS: P3 = {S5 admin}, P4 = {}.

    S4 has a pending request to P1, a rejected request to P2, a pending invite
    from P2, and a pending invite / request in OTHER_CLASS. S5 has a pending
    request to P1. S2 was approved into P2 once; S3 declined an invite to P1.
    S6 is enrolled in CLASS and on no team.
    """
    fake = FakeSupabase(
        profiles=[_profile(u) for u in (INSTR, OTHER_INSTR, S1, S2, S3, S4, S5, S6, OUTSIDER)],
        classes=[
            {"id": CLASS, "created_by": INSTR, "name": "CSE 115A", "term": "fall", "year": 2026},
            {
                "id": OTHER_CLASS,
                "created_by": OTHER_INSTR,
                "name": "CSE 115B",
                "term": "spring",
                "year": 2027,
            },
        ],
        class_enrollments=[
            {"id": f"e-{u}", "class_id": CLASS, "user_id": u, "enrollment_role": "student"}
            for u in (S1, S2, S3, S4, S5, S6)
        ]
        + [
            {"id": f"e2-{u}", "class_id": OTHER_CLASS, "user_id": u, "enrollment_role": "student"}
            for u in (S4, S5)
        ],
        projects=[
            _project(
                P1,
                CLASS,
                "Alpha",
                description="first",
                created_by=S1,
                num_members=2,
                sponsor_company="Acme",
                image_url="alpha.png",
                sentiment="positive",
            ),
            _project(P2, CLASS, "Beta", num_members=None, team_size=4),
            _project(P3, OTHER_CLASS, "Gamma", num_members=1),
            _project(P4, OTHER_CLASS, "Delta"),
        ],
        project_members=[
            {"id": "m1", "project_id": P1, "user_id": S1, "role": "product owner"},
            {"id": "m2", "project_id": P1, "user_id": S2, "role": "member"},
            {"id": "m3", "project_id": P2, "user_id": S3, "role": "owner"},
            {"id": "m5", "project_id": P3, "user_id": S5, "role": "admin"},
        ],
        project_join_requests=[
            _request(
                R_JOIN_S4_P1,
                P1,
                S4,
                "pending",
                created_at="2026-02-02T09:00:00+00:00",
                message="Let me in",
            ),
            _request(R_JOIN_S5_P1, P1, S5, "pending", created_at="2026-02-01T09:00:00+00:00"),
            _request(R_REJ_S4_P2, P2, S4, "rejected", created_at="2026-01-20T09:00:00+00:00"),
            _request(R_APPR_S2_P2, P2, S2, "approved", created_at="2026-01-10T09:00:00+00:00"),
            _request(
                R_INV_S4_P2,
                P2,
                S4,
                "pending",
                invited_by=S3,
                created_at="2026-02-03T09:00:00+00:00",
            ),
            _request(
                R_INV_DECLINED_S3_P1,
                P1,
                S3,
                "rejected",
                invited_by=S1,
                created_at="2026-01-15T09:00:00+00:00",
            ),
            _request(
                R_INV_S4_P3,
                P3,
                S4,
                "pending",
                invited_by=S5,
                created_at="2026-02-04T09:00:00+00:00",
            ),
            _request(R_JOIN_S4_P4, P4, S4, "pending", created_at="2026-02-05T09:00:00+00:00"),
        ],
        notifications=[],
        relations=RELATIONS,
    )
    monkeypatch.setattr("app.core.db.service_client", fake, raising=False)
    # notify_join_request / notify_join_request_rejected talk through the
    # notifications module's own client; keep them on the double too.
    monkeypatch.setattr("app.notifications.controller.service_client", fake, raising=False)
    return fake


@pytest.fixture
def waves(monkeypatch):
    """Number of jobs in each ``fan_out`` wave the projects controller issues."""
    sizes: list[int] = []

    def recording(jobs):
        sizes.append(len(jobs))
        return fan_out(jobs)

    monkeypatch.setattr(projects, "fan_out", recording, raising=False)
    return sizes


def _one_wave(db, waves) -> bool:
    """Every round trip ran inside a single concurrent wave."""
    return len(waves) == 1 and waves[0] == db.executes


def _denied(fn, *args) -> tuple[int, str]:
    with pytest.raises(HTTPException) as exc:
        fn(*args)
    return exc.value.status_code, exc.value.detail


# ---------------------------------------------------------------- get_project_by_id


NOT_CLASS_MEMBER = "You do not have access to this class"
TA = "ta-1"


@pytest.fixture
def with_ta(db):
    """TA: a TA of CLASS, on no team."""
    db.rows("class_enrollments").append(
        {"id": "e-ta", "class_id": CLASS, "user_id": TA, "enrollment_role": "ta"}
    )


@pytest.mark.parametrize(
    ("pid", "viewer", "user_role"),
    [
        (P1, S1, "product owner"),  # on the team
        (P1, S6, None),  # a classmate on no team
        (P1, S3, None),  # a classmate on another team
        (P1, INSTR, None),  # the class instructor, who is not enrolled
        (P1, TA, None),  # a TA of the class
        (P3, S5, "admin"),  # enrolled in CLASS first: the matching enrollment is not the first
        (P3, OTHER_INSTR, None),  # OTHER_CLASS's instructor
    ],
)
def test_project_by_id_returns_the_row_plus_the_callers_role(db, with_ta, pid, viewer, user_role):
    row = next(p for p in db.rows("projects") if p["id"] == pid)
    out = projects.get_project_by_id(pid, viewer)
    assert out == {**row, "user_role": user_role, "sentiment": out["sentiment"]}


@pytest.mark.parametrize(("viewer", "sentiment"), [(INSTR, "positive"), (S1, None), (TA, None)])
def test_only_the_class_instructor_sees_a_projects_sentiment(db, with_ta, viewer, sentiment):
    assert projects.get_project_by_id(P1, viewer)["sentiment"] == sentiment


@pytest.mark.parametrize(
    ("pid", "viewer"),
    [
        (P1, OUTSIDER),  # in no class
        (P1, OTHER_INSTR),  # an instructor account, of another class
        (P3, S6),  # enrolled in CLASS only, reading a project of OTHER_CLASS
        (P3, INSTR),  # CLASS's instructor, reading a project of OTHER_CLASS
    ],
)
def test_project_by_id_refuses_someone_outside_its_class(db, pid, viewer):
    assert _denied(projects.get_project_by_id, pid, viewer) == (403, NOT_CLASS_MEMBER)


def test_project_by_id_follows_the_class_not_the_team(db):
    """A membership row left behind after the enrollment ended does not open the project."""
    enrollments = db.rows("class_enrollments")
    enrollments[:] = [e for e in enrollments if (e["class_id"], e["user_id"]) != (CLASS, S1)]
    assert _denied(projects.get_project_by_id, P1, S1) == (403, NOT_CLASS_MEMBER)


def test_project_by_id_answers_a_missing_project_before_access(db):
    for viewer in (S1, OUTSIDER):
        assert _denied(projects.get_project_by_id, "no-such-project", viewer) == (
            404,
            "Project not found",
        )


def test_project_by_id_budget(db, waves):
    for viewer in (S1, INSTR):
        db.reset_counter()
        waves.clear()
        projects.get_project_by_id(P1, viewer)
        assert db.executes <= 3 and _one_wave(db, waves), (viewer, waves, _trace(db))


def test_the_project_route_refuses_someone_outside_the_class(db, client):
    pid = "00000000-0000-4000-8000-0000000000a1"  # the route takes a UUID
    db.rows("projects").append(_project(pid, CLASS, "Gamma", description="private plans"))

    outsider = client.get(
        f"/api/projects/{pid}", headers={"Authorization": f"Bearer {make_token(sub=OUTSIDER)}"}
    )
    assert outsider.status_code == 403
    assert outsider.json()["detail"] == NOT_CLASS_MEMBER
    assert "private plans" not in outsider.text

    classmate = client.get(
        f"/api/projects/{pid}", headers={"Authorization": f"Bearer {make_token(sub=S6)}"}
    )
    assert classmate.status_code == 200
    assert classmate.json()["project"]["description"] == "private plans"
    assert classmate.json()["project"]["user_role"] is None


# ------------------------------------------------- get_pending_team_invites_for_user


def test_team_invites_for_user_are_class_scoped_with_inviter_details(db):
    assert projects.get_pending_team_invites_for_user(S4, CLASS) == [
        {
            "request_id": R_INV_S4_P2,
            "user_id": S4,
            "email": "s3@ucsc.edu",
            "user_role": "student",
            "requested_at": "2026-02-03T09:00:00+00:00",
            "status": "pending",
            "project_id": P2,
            "project_name": "Beta",
        }
    ]
    assert projects.get_pending_team_invites_for_user(S4, OTHER_CLASS) == [
        {
            "request_id": R_INV_S4_P3,
            "user_id": S4,
            "email": "s5@ucsc.edu",
            "user_role": "student",
            "requested_at": "2026-02-04T09:00:00+00:00",
            "status": "pending",
            "project_id": P3,
            "project_name": "Gamma",
        }
    ]
    assert projects.get_pending_team_invites_for_user(S3, CLASS) == []  # declined invite
    assert projects.get_pending_team_invites_for_user(INSTR, CLASS) == []


def test_team_invites_for_user_access_rules(db):
    fn = projects.get_pending_team_invites_for_user
    assert _denied(fn, OUTSIDER, CLASS) == (403, "You do not have access to this class")
    assert _denied(fn, S1, OTHER_CLASS) == (403, "You do not have access to this class")
    assert _denied(fn, S4, "no-such-class") == (404, "Class not found")


def test_team_invites_for_user_budget(db, waves):
    projects.get_pending_team_invites_for_user(S4, CLASS)
    assert db.executes <= 3 and _one_wave(db, waves), (waves, _trace(db))


# --------------------------------------------- get_my_pending_join_requests_for_user


def test_my_join_requests_carry_project_and_course_details(db):
    out = {r["request_id"]: r for r in projects.get_my_pending_join_requests_for_user(S4, CLASS)}
    assert out == {
        R_JOIN_S4_P1: {
            "request_id": R_JOIN_S4_P1,
            "user_id": S4,
            "requested_at": "2026-02-02T09:00:00+00:00",
            "status": "pending",
            "project_id": P1,
            "project_name": "Alpha",
            "member_count": 2,
            "sponsor_company": "Acme",
            "course_label": "2026 fall CSE 115A",
            "image_url": "alpha.png",
        },
        R_REJ_S4_P2: {
            "request_id": R_REJ_S4_P2,
            "user_id": S4,
            "requested_at": "2026-01-20T09:00:00+00:00",
            "status": "rejected",
            "project_id": P2,
            "project_name": "Beta",
            "member_count": 0,  # num_members is NULL
            "sponsor_company": None,
            "course_label": "2026 fall CSE 115A",
            "image_url": None,
        },
    }
    other = projects.get_my_pending_join_requests_for_user(S4, OTHER_CLASS)
    assert [(r["request_id"], r["course_label"]) for r in other] == [
        (R_JOIN_S4_P4, "2027 spring CSE 115B")
    ]
    assert projects.get_my_pending_join_requests_for_user(S2, CLASS) == []  # approved only
    assert projects.get_my_pending_join_requests_for_user(S3, CLASS) == []  # invite, not a request
    assert projects.get_my_pending_join_requests_for_user(INSTR, CLASS) == []


def test_my_join_requests_access_rules(db):
    fn = projects.get_my_pending_join_requests_for_user
    assert _denied(fn, OUTSIDER, CLASS) == (403, "You do not have access to this class")
    assert _denied(fn, S4, "no-such-class") == (404, "Class not found")


def test_my_join_requests_budget(db, waves):
    projects.get_my_pending_join_requests_for_user(S4, CLASS)
    assert db.executes <= 3 and _one_wave(db, waves), (waves, _trace(db))


# ------------------------------------------------------- get_project_pending_invites


def test_project_pending_invites_list_invitees(db):
    expected = [
        {
            "request_id": R_INV_S4_P2,
            "user_id": S4,
            "email": "s4@ucsc.edu",
            "invited_at": "2026-02-03T09:00:00+00:00",
        }
    ]
    assert projects.get_project_pending_invites(P2, S3) == expected  # owner
    assert projects.get_project_pending_invites(P2, INSTR) == expected  # class instructor
    assert projects.get_project_pending_invites(P1, S1) == []  # only a declined invite
    assert projects.get_project_pending_invites(P3, S5) == [
        {
            "request_id": R_INV_S4_P3,
            "user_id": S4,
            "email": "s4@ucsc.edu",
            "invited_at": "2026-02-04T09:00:00+00:00",
        }
    ]


def test_project_pending_invites_access_rules(db):
    fn = projects.get_project_pending_invites
    assert _denied(fn, P1, S2) == (403, REVIEW_DENIED)  # plain member
    assert _denied(fn, P1, S3) == (403, REVIEW_DENIED)  # owner of another project
    assert _denied(fn, P2, OTHER_INSTR) == (403, REVIEW_DENIED)  # another class's instructor
    assert _denied(fn, "no-such-project", INSTR) == (404, "Project not found")


def test_project_pending_invites_budget(db, waves):
    projects.get_project_pending_invites(P2, S3)
    assert db.executes <= 2 and _one_wave(db, waves), (waves, _trace(db))


# --------------------------------------------------------- get_pending_join_requests


def test_pending_join_requests_are_student_initiated_with_requester_details(db, waves):
    expected = {
        R_JOIN_S4_P1: {
            "request_id": R_JOIN_S4_P1,
            "user_id": S4,
            "email": "s4@ucsc.edu",
            "user_role": "student",
            "requested_at": "2026-02-02T09:00:00+00:00",
            "status": "pending",
            "message": "Let me in",
        },
        R_JOIN_S5_P1: {
            "request_id": R_JOIN_S5_P1,
            "user_id": S5,
            "email": "s5@ucsc.edu",
            "user_role": "student",
            "requested_at": "2026-02-01T09:00:00+00:00",
            "status": "pending",
            "message": None,
        },
    }
    for reviewer in (S1, INSTR):
        db.reset_counter()
        waves.clear()
        out = projects.get_pending_join_requests(P1, reviewer)
        assert {r["request_id"]: r for r in out} == expected
        assert db.executes <= 2 and _one_wave(db, waves), (waves, _trace(db))
    # P2 has a pending invite, an approved and a rejected request: none is listed.
    assert projects.get_pending_join_requests(P2, S3) == []
    assert projects.get_pending_join_requests(P3, S5) == []  # admin; only an invite pending


def test_pending_join_requests_access_rules(db):
    fn = projects.get_pending_join_requests
    assert _denied(fn, P1, S2) == (403, REVIEW_DENIED)
    assert _denied(fn, P1, S3) == (403, REVIEW_DENIED)
    assert _denied(fn, P1, OUTSIDER) == (403, REVIEW_DENIED)
    assert _denied(fn, "no-such-project", S1) == (404, "Project not found")


# ------------------------------------------------------------- reject_join_request


def _request_row(db, rid) -> dict:
    return next(r for r in db.rows("project_join_requests") if r["id"] == rid)


def _without_id(row: dict) -> dict:
    return {k: v for k, v in row.items() if k != "id"}


def test_reject_student_request_marks_it_rejected_and_notifies_the_requester(db):
    out = projects.reject_join_request(R_JOIN_S4_P1, S1)  # P1's product owner
    assert out == {"message": "Join request rejected successfully", "user_id": S4}
    row = _request_row(db, R_JOIN_S4_P1)
    assert (row["request_status"], row["reviewer_id"]) == ("rejected", S1)
    assert row["reviewed_at"].endswith("+00:00")
    assert [_without_id(n) for n in db.rows("notifications")] == [
        {
            "user_id": S4,
            "type": "join_rejected",
            "title": "Alpha declined your request to join",
            "body": 'Your request to join "Alpha" was denied.',
            "entity_type": "project",
            "entity_id": P1,
            "class_id": CLASS,
            "project_id": P1,
        }
    ]


def test_reject_budget(db):
    projects.reject_join_request(R_JOIN_S4_P1, S1)
    # the request (project, class owner and members embedded), the update, the notification
    assert db.executes <= 3, _trace(db)
    db.reset_counter()
    projects.reject_join_request(R_JOIN_S5_P1, INSTR)
    assert db.executes <= 3, _trace(db)
    assert _request_row(db, R_JOIN_S5_P1)["reviewer_id"] == INSTR


def test_invitee_declines_a_team_invite_without_notifying_anyone(db):
    out = projects.reject_join_request(R_INV_S4_P2, S4)
    assert out == {"message": "Join request rejected successfully", "user_id": S4}
    assert _request_row(db, R_INV_S4_P2)["request_status"] == "rejected"
    assert db.rows("notifications") == []
    assert db.executes <= 2, _trace(db)


def test_reject_denials_write_nothing(db):
    fn = projects.reject_join_request
    invitee_only = "Only the invited user can decline this invitation"
    db.rows("project_join_requests").append(_request("r-orphan", None, S4, "pending"))
    assert _denied(fn, R_JOIN_S4_P1, S2) == (403, REVIEW_DENIED)  # plain member
    assert _denied(fn, R_JOIN_S4_P1, S3) == (403, REVIEW_DENIED)  # owner of another project
    assert _denied(fn, R_JOIN_S4_P1, OTHER_INSTR) == (403, REVIEW_DENIED)
    assert _denied(fn, R_INV_S4_P2, S3) == (403, invitee_only)  # the inviter
    assert _denied(fn, R_INV_S4_P2, INSTR) == (403, invitee_only)
    assert _denied(fn, R_REJ_S4_P2, S3) == (400, "Request already rejected")
    assert _denied(fn, R_APPR_S2_P2, S3) == (400, "Request already approved")
    assert _denied(fn, "no-such-request", S1) == (404, "Join request not found")
    assert _denied(fn, "r-orphan", S1) == (404, "Project not found")
    assert not any(q["op"] in WRITE_OPS for q in db.queries), _trace(db)
    assert db.rows("notifications") == []


# --------------------------------------------------------- request_to_join_project


def test_request_to_join_creates_a_pending_request_and_notifies_the_owner(db):
    out = projects.request_to_join_project(P2, S6, "  hello team  ")
    assert out["message"] == "Join request submitted successfully"
    assert out["project"] == {"id": P2, "name": "Beta", "class_id": CLASS}
    assert _without_id(out["request"]) == {
        "project_id": P2,
        "user_id": S6,
        "request_status": "pending",
        "reviewer_id": None,
        "reviewed_at": None,
        "invited_by": None,
        "message": "hello team",
    }
    assert _request_row(db, out["request"]["id"])["user_id"] == S6
    assert [_without_id(n) for n in db.rows("notifications")] == [
        {
            "user_id": S3,  # P2's owner
            "type": "join_request",
            "title": "S6 X asked to join Beta",
            "body": 'S6 X requested to join Beta. "hello team"',
            "entity_type": "project",
            "entity_id": P2,
            "class_id": CLASS,
            "project_id": P2,
            "actor_id": S6,
        }
    ]


@pytest.mark.parametrize("team", ["nobody left", "nobody with a reviewing role"])
def test_a_request_nobody_on_the_team_can_review_goes_to_the_class_instructor(db, team):
    if team == "nobody left":
        db.store["project_members"] = [
            m for m in db.rows("project_members") if m["project_id"] != P2
        ]
    else:
        next(m for m in db.rows("project_members") if m["user_id"] == S3)["role"] = "scrum master"
    projects.request_to_join_project(P2, S6, "hi")
    assert [_without_id(n) for n in db.rows("notifications")] == [
        {
            "user_id": INSTR,  # CLASS's instructor
            "type": "join_request_unreviewed",
            "title": "S6 X's request to join Beta needs your review",
            "body": 'S6 X requested to join Beta, which has no product owner or admin to review it. "hi"',
            "entity_type": "project",
            "entity_id": P2,
            "class_id": CLASS,
            "project_id": P2,
            "actor_id": S6,
        }
    ]
    # the usual path plus one read of the project's class for its instructor
    assert db.executes <= 8, _trace(db)


def test_request_to_join_budget(db, waves):
    projects.request_to_join_project(P2, S6)
    # one wave (project, memberships, pending row) + the insert, then
    # notify_join_request: owners, requester profile, one insert per owner
    assert waves == [3], waves
    assert db.executes <= 7, _trace(db)


def _team_of(db, uid, class_projects=(P1, P2)) -> set[str]:
    return {m["project_id"] for m in db.rows("project_members") if m["user_id"] == uid} & set(
        class_projects
    )


def test_request_to_join_keeps_the_student_on_their_team_until_it_is_accepted(db):
    out = projects.request_to_join_project(P2, S2, "   ")  # S2 is on P1 (product owner S1)
    assert (out["request"]["project_id"], out["request"]["message"]) == (P2, None)
    assert _team_of(db, S2) == {P1}
    assert next(p for p in db.rows("projects") if p["id"] == P1)["num_members"] == 2
    assert [(n["user_id"], n["title"]) for n in db.rows("notifications")] == [
        (S3, "S2 X asked to join Beta")  # P2's owner; nobody hears that S2 left, because S2 has not
    ]
    assert not any(q["op"] == "delete" for q in db.queries), _trace(db)


def test_accepting_the_request_moves_the_student_and_tells_the_old_product_owner(db):
    out = projects.request_to_join_project(P2, S2)
    projects.accept_join_request(out["request"]["id"], S3)  # P2's owner accepts
    assert _team_of(db, S2) == {P2}
    assert next(p for p in db.rows("projects") if p["id"] == P1)["num_members"] == 1
    left = [n for n in db.rows("notifications") if n["type"] == "member_removed"]
    assert [
        (n["user_id"], n["title"], n["body"], n["entity_id"], n["class_id"], n["actor_id"])
        for n in left
    ] == [(S1, "S2 X left Alpha", 'S2 X has left "Alpha" to join "Beta".', P1, CLASS, S2)]


@pytest.mark.parametrize("outcome", ["rejected by the owner", "cancelled by the student"])
def test_a_request_that_is_not_accepted_leaves_the_student_on_their_team(db, outcome):
    out = projects.request_to_join_project(P2, S2)
    if outcome == "rejected by the owner":
        projects.reject_join_request(out["request"]["id"], S3)
    else:
        projects.cancel_my_join_request(out["request"]["id"], S2)
    assert _team_of(db, S2) == {P1}
    assert next(p for p in db.rows("projects") if p["id"] == P1)["num_members"] == 2


def test_request_to_join_keeps_teams_in_other_classes(db):
    projects.request_to_join_project(P2, S5)  # S5 is P3's admin in OTHER_CLASS
    assert {m["project_id"] for m in db.rows("project_members") if m["user_id"] == S5} == {P3}
    assert not any(q["op"] == "delete" for q in db.queries), _trace(db)


def test_rejected_join_requests_write_nothing_and_keep_the_old_team(db):
    fn = projects.request_to_join_project
    db.rows("project_join_requests").append(
        _request("r-inv-s2-p2", P2, S2, "pending", invited_by=S3)
    )
    assert _denied(fn, P2, S2) == (
        400,
        "You have a pending invitation to this project. Accept or decline it first.",
    )
    _request_row(db, "r-inv-s2-p2")["invited_by"] = None  # now a pending student request
    assert _denied(fn, P2, S2) == (400, "Join request already pending")
    assert _denied(fn, P1, S1) == (400, "Already a member of this project")
    assert _denied(fn, "no-such-project", S6) == (404, "Project not found")
    assert not any(q["op"] in WRITE_OPS for q in db.queries), _trace(db)
    assert {m["user_id"] for m in db.rows("project_members") if m["project_id"] == P1} == {S1, S2}
    assert db.rows("notifications") == []


# ------------------------------------------------------------------- create_project


def test_create_project_budget(db, waves):
    """CLASS has no sprint schedule, so nothing reads or writes sprints; a class with one costs two
    round trips more (tests/test_class_sprint_schedule.py)."""
    gamma = projects.create_project(CLASS, "Gamma", "d", S6, 4)  # S6 is enrolled, on no team
    assert [
        (m["project_id"], m["role"]) for m in db.rows("project_members") if m["user_id"] == S6
    ] == [(gamma["id"], "product owner")]
    [note] = db.rows("notifications")
    assert {k: note.get(k) for k in ("user_id", "type", "title", "class_id", "project_id")} == {
        "user_id": INSTR,
        "type": "project_created",
        "title": "S6 X created Gamma",
        "class_id": CLASS,
        "project_id": gamma["id"],
    }
    assert note.get("actor_id") == S6
    # One wave (the class, S6's enrollment); CLASS's teams and S6's memberships in them; the
    # insert; S6's member row and the recount (a read and a write); the instructor's notification
    # (S6's profile, the insert).
    assert waves == [2], waves
    assert db.executes == 10, _trace(db)
    assert not [q for q in db.queries if q["table"] == "sprints"], _trace(db)

    db.reset_counter()
    waves.clear()
    projects.create_project(CLASS, "Delta", "d", INSTR, 4)
    # One wave (the class, an enrollment the instructor turns out not to need); the insert.
    assert waves == [2], waves
    assert db.executes == 3, _trace(db)
    assert not [q for q in db.queries if q["table"] == "sprints"], _trace(db)


# A team's name is its students' own text: what create_project logs names ids only (AGENTS.md,
# Sentry).


def test_create_project_logs_the_new_team_by_ids_only(db, caplog):
    with caplog.at_level(logging.INFO, logger="app.projects.controller"):
        gamma = projects.create_project(CLASS, "Gamma Squad", "d", S6, 4)
    [created] = [r for r in caplog.records if r.name == "app.projects.controller"]
    assert created.levelno == logging.INFO
    assert created.getMessage() == (
        f"Project created | project_id={gamma['id']} class_id={CLASS} created_by={S6} "
        "is_instructor=False"
    )


def test_a_failed_create_project_logs_ids_only(db, caplog, monkeypatch):
    def bug(*_args, **_kwargs):
        raise RuntimeError("a bug")

    monkeypatch.setattr(projects, "_get_student_project_in_class", bug)
    with caplog.at_level(logging.INFO, logger="app.projects.controller"):
        assert _denied(projects.create_project, CLASS, "Gamma Squad", "d", S6, 4) == (
            500,
            "Failed to create project",
        )
    [error] = [r for r in caplog.records if r.name == "app.projects.controller"]
    assert error.levelno == logging.ERROR
    assert error.getMessage() == f"Error creating project | class_id={CLASS}"
    assert error.exc_info is not None
