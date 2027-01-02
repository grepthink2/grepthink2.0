"""The bell's nudge to rotate a team's scrum master (``scrum_master_rotation``).

Made when the bell's first page is read, for each team the reader can change the scrum master
of: once per team and sprint, when a sprint has ended with the same scrum master; marked read
once it is no longer due. The school here is at UTC-8 all year (``Etc/GMT+8``).
"""

from __future__ import annotations

import threading
from datetime import UTC, datetime

import pytest

from app.core.errors import DatabaseUnavailableError
from app.institutions import controller as institutions
from app.notifications import controller as notifications
from tests.conftest import UCSC_INSTITUTION, header_for
from tests.fake_supabase import FakeSupabase

ME = "00000000-0000-4000-8000-0000000000f1"  # TEAM's owner
SM = "00000000-0000-4000-8000-0000000000f2"  # TEAM's scrum master since before Sprint 1
DEV = "00000000-0000-4000-8000-0000000000f3"
INSTR = "00000000-0000-4000-8000-0000000000f4"  # created CLASS
SCHOOL = "5c400000-0000-4000-8000-000000000001"
CLASS = "c1a55000-0000-4000-8000-0000000000f1"
TEAM = "7ea30000-0000-4000-8000-0000000000f1"
GONE_TEAM = "7ea30000-0000-4000-8000-0000000000f2"
NOW = datetime(2026, 10, 14, 20, 0, tzinfo=UTC)  # noon on Wednesday of Sprint 2, school time
BODY = (
    "Sprint 1 of Trailhead has ended and the team still has the same scrum master. "
    "If you rotate the role, pick the next one in Edit Project → Team."
)
SCHOOL_ROW = {
    "id": SCHOOL,
    "name": "Fixed Offset College",
    "slug": "fixed-offset",
    "email_domains": ["fixed-offset.edu"],
    "timezone": "Etc/GMT+8",
}
RELATIONS = {
    ("classes", "projects"): ("id", "class_id", True),
    ("projects", "classes"): ("class_id", "id", False),
    ("projects", "project_members"): ("id", "project_id", True),
    ("projects", "sprints"): ("id", "project_id", True),
    ("projects", "scrum_master_terms"): ("id", "project_id", True),
    ("project_members", "projects"): ("project_id", "id", False),
    ("notifications", "classes"): ("class_id", "id", False),
    ("notifications", "projects"): ("project_id", "id", False),
    ("notifications", "profiles!notifications_actor_id_fkey"): ("actor_id", "id", False),
}


def _stamp(_db, row: dict) -> None:
    """Postgres fills a new notification's created_at and read_at; the fake fills only its id."""
    row.setdefault("created_at", notifications._now().isoformat())
    row.setdefault("read_at", None)


def _sprint(n: int, starts_at: str, ends_at: str) -> dict:
    return {
        "id": f"s{n}",
        "project_id": TEAM,
        "name": f"Sprint {n}",
        "starts_at": starts_at,
        "ends_at": ends_at,
    }


@pytest.fixture
def db(monkeypatch):
    """TEAM ("Trailhead", in INSTR's CLASS at a UTC-8 school): ME its owner, SM its scrum master
    since before Sprint 1, and DEV. Sprint 1 ran Sep 28 to Oct 11; Sprint 2 runs Oct 12 to 25."""
    fake = FakeSupabase(
        relations=RELATIONS,
        triggers={("notifications", "insert"): _stamp},
        profiles=[
            {
                "id": ME,
                "email": "ana@ucsc.edu",
                "role": "student",
                "first_name": "Ana",
                "last_name": "Lopez",
                "edu_email": "ana@ucsc.edu",
            }
        ],
        classes=[{"id": CLASS, "name": "CSE 115B", "created_by": INSTR, "institution_id": SCHOOL}],
        projects=[{"id": TEAM, "class_id": CLASS, "name": "Trailhead"}],
        project_members=[
            {"id": "m-me", "project_id": TEAM, "user_id": ME, "role": "owner"},
            {"id": "m-sm", "project_id": TEAM, "user_id": SM, "role": "scrum master"},
            {"id": "m-dev", "project_id": TEAM, "user_id": DEV, "role": "member"},
        ],
        sprints=[_sprint(1, "2026-09-28", "2026-10-11"), _sprint(2, "2026-10-12", "2026-10-25")],
        scrum_master_terms=[
            {
                "id": "t-sm",
                "project_id": TEAM,
                "user_id": SM,
                "started_at": "2026-09-20T17:00:00+00:00",
                "ended_at": None,
            }
        ],
        notifications=[],
    )
    monkeypatch.setattr("app.core.db.service_client", fake, raising=False)
    monkeypatch.setattr(notifications, "_now", lambda: NOW)
    monkeypatch.setattr(
        institutions, "_cache", (float("inf"), [dict(UCSC_INSTITUTION), dict(SCHOOL_ROW)])
    )
    return fake


def _at(monkeypatch, when: datetime) -> None:
    monkeypatch.setattr(notifications, "_now", lambda: when)


def _check(user: str = ME) -> None:
    notifications.ensure_scrum_master_rotation_notifications(user)


def _nudges(db, user: str = ME) -> list[dict]:
    return [
        n
        for n in db.rows("notifications")
        if n["user_id"] == user and n["type"] == "scrum_master_rotation"
    ]


def _writes(db) -> list[dict]:
    return [q for q in db.queries if q["op"] != "select"]


def _member(db, user: str) -> dict:
    return next(m for m in db.rows("project_members") if m["user_id"] == user)


def _hand_over(db, to: str, at: str) -> None:
    """SM hands the role to ``to`` at ``at``, as the trigger on project_members records it."""
    _member(db, SM)["role"] = "member"
    _member(db, to)["role"] = "scrum master"
    db.rows("scrum_master_terms")[0]["ended_at"] = at
    db.rows("scrum_master_terms").append(
        {"id": "t-next", "project_id": TEAM, "user_id": to, "started_at": at, "ended_at": None}
    )


def test_a_sprint_that_ended_with_the_same_scrum_master_nudges_the_owner_once(db):
    _check()
    [nudge] = _nudges(db)
    keys = ("title", "body", "entity_type", "entity_id", "class_id", "project_id", "read_at")
    assert {key: nudge.get(key) for key in keys} == {
        "title": "Rotate your scrum master?",
        "body": BODY,
        "entity_type": "project",
        "entity_id": TEAM,
        "class_id": CLASS,
        "project_id": TEAM,
        "read_at": None,
    }


def test_an_unchanged_nudge_writes_nothing(db):
    _check()
    db.reset_counter()
    _check()
    assert len(_nudges(db)) == 1
    assert _writes(db) == []


def test_a_read_nudge_is_not_written_again_that_sprint(db):
    _check()
    _nudges(db)[0]["read_at"] = "2026-10-14T21:00:00+00:00"
    _check()
    assert len(_nudges(db)) == 1


def test_the_nudge_clears_once_the_role_changes(db):
    _check()
    _hand_over(db, DEV, "2026-10-14T19:00:00+00:00")
    _check()
    assert [n["read_at"] for n in _nudges(db)] == [NOW.isoformat()]


def test_the_nudge_clears_when_the_sprint_ends(db, monkeypatch):
    _check()
    later = datetime(2026, 10, 26, 20, tzinfo=UTC)  # Oct 26, school time: no sprint is active
    _at(monkeypatch, later)
    _check()
    assert [n["read_at"] for n in _nudges(db)] == [later.isoformat()]


def test_the_nudge_clears_when_the_user_stops_managing_the_team(db):
    _check()
    _member(db, ME)["role"] = "member"
    _check()
    assert [n["read_at"] for n in _nudges(db)] == [NOW.isoformat()]


def test_the_next_sprint_brings_a_new_nudge_and_retires_the_unread_one(db, monkeypatch):
    db.rows("sprints").append(_sprint(3, "2026-10-26", "2026-11-08"))
    _check()
    later = datetime(2026, 10, 28, 20, tzinfo=UTC)
    _at(monkeypatch, later)
    _check()
    old, new = _nudges(db)
    assert old["read_at"] == later.isoformat()
    assert (new["read_at"], new["body"]) == (None, BODY.replace("Sprint 1", "Sprint 2"))


def test_no_nudge_in_a_teams_first_sprint(db, monkeypatch):
    _at(monkeypatch, datetime(2026, 10, 1, 20, tzinfo=UTC))
    _check()
    assert _nudges(db) == [] and _writes(db) == []


def test_no_nudge_for_a_team_without_a_scrum_master(db):
    _member(db, SM)["role"] = "member"
    db.rows("scrum_master_terms")[0]["ended_at"] = "2026-10-01T17:00:00+00:00"
    _check()
    assert _nudges(db) == []


def test_the_instructor_is_nudged_only_for_a_team_with_no_owner_product_owner_or_admin(db):
    _check(INSTR)
    assert _nudges(db, INSTR) == []  # ME owns the team
    _member(db, ME)["role"] = "member"
    _check(INSTR)
    assert [n["project_id"] for n in _nudges(db, INSTR)] == [TEAM]


def test_one_teammate_is_nothing_to_rotate_and_a_row_without_a_person_counts_for_nobody(db):
    # project_members.user_id is nullable: such a row is neither a teammate nor a manager.
    db.store["project_members"] = [
        {"id": "m-sm", "project_id": TEAM, "user_id": SM, "role": "scrum master"},
        {"id": "m-ghost", "project_id": TEAM, "user_id": None, "role": "owner"},
    ]
    _check(INSTR)
    assert _nudges(db, INSTR) == []  # one teammate
    db.rows("project_members").append(
        {"id": "m-dev", "project_id": TEAM, "user_id": DEV, "role": "member"}
    )
    _check(INSTR)
    assert len(_nudges(db, INSTR)) == 1  # the ownerless row stood in for no owner


@pytest.mark.parametrize(
    ("started_at", "nudged"),
    [
        # Sprint 1 runs Mon Sep 28 to Sun Oct 11; its middle day is Sun Oct 4.
        ("2026-10-09T20:00:00+00:00", False),  # Fri Oct 9, at its review: the team rotated
        ("2026-09-28T17:00:00+00:00", True),  # Sep 28, at its planning: that holder ran Sprint 1
        ("2026-10-04T08:00:00+00:00", False),  # the start of the middle day, school time
        ("2026-10-04T07:59:59+00:00", True),  # one second before it
    ],
)
def test_a_hand_over_in_the_sprints_second_half_counts_as_a_rotation(
    db, monkeypatch, started_at, nudged
):
    _at(monkeypatch, datetime(2026, 10, 12, 20, tzinfo=UTC))  # Mon Oct 12, Sprint 2's first day
    db.rows("scrum_master_terms")[0]["started_at"] = started_at
    _check()
    assert len(_nudges(db)) == (1 if nudged else 0)


def test_an_instructor_on_a_team_of_their_own_class_gets_one_nudge(db):
    _member(db, ME)["role"] = "member"
    db.rows("project_members").append(
        {"id": "m-instr", "project_id": TEAM, "user_id": INSTR, "role": "admin"}
    )
    _check(INSTR)
    assert len(_nudges(db, INSTR)) == 1


def test_the_nudge_of_a_deleted_team_is_cleared(db):
    # Deleting a team sets its notifications' project_id to NULL.
    db.rows("notifications").append(
        {
            "id": "n-gone",
            "user_id": ME,
            "type": "scrum_master_rotation",
            "title": "Rotate your scrum master?",
            "body": BODY,
            "entity_type": "project",
            "entity_id": GONE_TEAM,
            "class_id": None,
            "project_id": None,
            "created_at": "2026-10-13T20:00:00+00:00",
            "read_at": None,
        }
    )
    _check()
    gone = next(n for n in db.rows("notifications") if n["id"] == "n-gone")
    assert gone["read_at"] == NOW.isoformat()


def test_a_sprint_overlapping_the_active_one_did_not_end_before_it(db):
    db.rows("sprints")[0]["ends_at"] = "2026-10-12"  # Sprint 1 now ends on Sprint 2's first day
    _check()
    assert _nudges(db) == []


def test_someone_who_manages_no_team_pays_one_wave_of_three_reads(db):
    _member(db, ME)["role"] = "member"
    barrier = threading.Barrier(3, timeout=1)
    make_query = db.table

    def table(name):
        query = make_query(name)
        run = query.execute

        def execute():
            barrier.wait()  # each read waits until all three are in flight
            return run()

        query.execute = execute
        return query

    db.table = table
    _check()
    assert db.executes == 3
    assert _writes(db) == []


def test_a_failed_read_skips_the_nudge_and_never_raises(db):
    make_query = db.table

    def table(name):
        if name == "project_members":
            raise DatabaseUnavailableError(operation="read", target="project_members")
        return make_query(name)

    db.table = table
    _check()
    assert _nudges(db) == []


def test_an_instructor_pays_one_more_read_for_their_classes_teams(db):
    _check(INSTR)  # ME owns the team, so nothing is due for INSTR
    assert db.executes == 4
    assert _writes(db) == []


def test_a_failed_teams_read_skips_the_nudge_and_never_raises(db):
    _member(db, ME)["role"] = "member"  # with no owner left, INSTR's nudge would be due
    make_query = db.table

    def table(name):
        if name == "projects":
            raise DatabaseUnavailableError(operation="read", target="projects")
        return make_query(name)

    db.table = table
    _check(INSTR)
    assert _nudges(db, INSTR) == []


def test_the_bells_first_page_shows_the_nudge(db, client):
    res = client.get("/api/notifications", headers=header_for("ana@ucsc.edu", sub=ME))
    assert res.status_code == 200, res.text
    [item] = res.json()["notifications"]
    assert (item["type"], item["title"], item["team"], item["class"]) == (
        "scrum_master_rotation",
        "Rotate your scrum master?",
        {"id": TEAM, "name": "Trailhead"},
        {"id": CLASS, "name": "CSE 115B"},
    )
    assert res.json()["unread_count"] == 1


def test_a_failed_rotation_check_never_fails_the_list(db, monkeypatch):
    def down(_institution_id):
        raise DatabaseUnavailableError(operation="read", target="institutions")

    monkeypatch.setattr(notifications, "institution_timezone", down)
    out = notifications.list_notifications(ME)
    assert out["notifications"] == [] and _nudges(db) == []


def _nudge(id: str, created_at: str, read_at: str | None = None) -> dict:
    return {
        "id": id,
        "user_id": ME,
        "type": "scrum_master_rotation",
        "title": "Rotate your scrum master?",
        "body": BODY,
        "entity_type": "project",
        "entity_id": TEAM,
        "class_id": CLASS,
        "project_id": TEAM,
        "created_at": created_at,
        "read_at": read_at,
    }


def test_two_tabs_nudges_in_one_sprint_are_cut_to_one(db):
    # Two first pages at once each wrote one: Sprint 2 began Oct 12, 08:00 UTC.
    db.rows("notifications").extend(
        [_nudge("n-b", "2026-10-13T20:00:00+00:00"), _nudge("n-a", "2026-10-13T20:00:00+00:00")]
    )
    db.reset_counter()
    _check()
    assert [(q["table"], q["op"]) for q in _writes(db)] == [("notifications", "delete")]
    assert [n["id"] for n in _nudges(db)] == ["n-a"]  # the same created_at: the lower id
    db.reset_counter()
    _check()
    assert _writes(db) == []


def test_a_read_duplicate_is_kept_over_an_older_unread_one(db):
    db.rows("notifications").extend(
        [
            _nudge("n-old", "2026-10-12T20:00:00+00:00"),
            _nudge("n-new", "2026-10-13T20:00:00+00:00", read_at="2026-10-13T21:00:00+00:00"),
        ]
    )
    _check()
    assert [n["id"] for n in _nudges(db)] == ["n-new"]


def test_earlier_sprints_nudges_are_not_duplicates(db):
    db.rows("notifications").extend(
        [
            _nudge("n-sprint-1", "2026-09-30T20:00:00+00:00", read_at="2026-09-30T21:00:00+00:00"),
            _nudge("n-sprint-2", "2026-10-13T20:00:00+00:00"),
        ]
    )
    db.reset_counter()
    _check()
    assert _writes(db) == []
    assert [n["id"] for n in _nudges(db)] == ["n-sprint-1", "n-sprint-2"]


def _teams_reads(db) -> int:
    return sum(1 for q in db.queries if q["table"] == "projects" and q["op"] == "select")


def test_an_instructor_whose_classes_have_ended_pays_no_teams_read(db):
    _member(db, ME)["role"] = "member"  # with no owner left, INSTR's nudge would be due
    db.rows("classes")[0]["end_date"] = "2026-09-30"  # its last sprint week ended Sun Oct 4
    db.reset_counter()
    _check(INSTR)
    assert db.executes == 3 and _teams_reads(db) == 0
    assert _nudges(db, INSTR) == []


@pytest.mark.parametrize("user", [ME, INSTR], ids=["its-owner", "the-instructor"])
def test_a_class_marked_finished_early_asks_nobody_and_clears_the_nudge(db, user):
    if user == INSTR:
        _member(db, ME)["role"] = "member"  # a team with nobody else to ask
    _check(user)
    assert [n["read_at"] for n in _nudges(db, user)] == [None]
    db.rows("classes")[0]["status"] = "complete"
    _check(user)
    assert [n["read_at"] is None for n in _nudges(db, user)] == [False]


def test_a_class_without_an_end_date_still_nudges(db):
    _member(db, ME)["role"] = "member"
    db.rows("classes")[0]["end_date"] = None
    _check(INSTR)
    assert len(_nudges(db, INSTR)) == 1


@pytest.mark.parametrize(
    ("now", "read"),
    [
        (datetime(2026, 10, 18, 20, tzinfo=UTC), True),  # Sun Oct 18, noon at the school
        (datetime(2026, 10, 19, 8, 30, tzinfo=UTC), False),  # Mon Oct 19, 00:30 at the school
    ],
)
def test_a_class_ending_on_a_friday_is_read_through_that_weeks_sunday(db, monkeypatch, now, read):
    _member(db, ME)["role"] = "member"
    db.rows("classes")[0]["end_date"] = "2026-10-16"  # a Friday
    _at(monkeypatch, now)
    db.reset_counter()
    _check(INSTR)
    assert _teams_reads(db) == (1 if read else 0)
    assert len(_nudges(db, INSTR)) == (1 if read else 0)
