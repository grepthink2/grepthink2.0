"""The scrum board connector's controller (app/mcp/controller.py): what a connected app may read
and the batch it may add, checked in full before one ``scrum_fill_board`` call."""

from __future__ import annotations

from datetime import date

import pytest
from fastapi import HTTPException

from app.core import authz
from app.mcp import controller
from app.mcp.controller import FillRejected
from app.scrum import controller as scrum_controller
from app.scrum.models import DEFAULT_ESTIMATE_SCALE, ESTIMATE_SCALES
from tests.mcp_support import (
    MATE,
    SPRINT_DONE,
    SPRINT_OTHER,
    SPRINT_PLANNED,
    fill_request,
    hand_made,
    mcp_db,
    run_fill,
)
from tests.scrum_support import CLASS, INSTR, OUTSIDER, PID, TA, UID, pin_today, profile

# ------------------------------------------------------------------------- reads ----


def test_list_my_projects_only_member_projects(monkeypatch):
    mcp_db(monkeypatch)

    projects = controller.list_my_projects(user_id=UID)

    assert projects == [
        {
            "project_id": PID,
            "name": "Trailhead",
            "class_name": "Software Engineering",
            "term": "Fall",
            "year": 2026,
        }
    ]
    assert controller.list_my_projects(user_id=TA) == []


def test_list_my_projects_leaves_out_the_class_access_code(monkeypatch):
    """course_code joins the class, and the answer goes to an outside app: it is not read."""
    fake = mcp_db(monkeypatch)
    selects: list[str] = []
    table = fake.table

    def recording(name):
        query = table(name)
        select = query.select

        def noting(columns="*", **kw):
            selects.append(columns)
            return select(columns, **kw)

        query.select = noting
        return query

    monkeypatch.setattr(fake, "table", recording)

    projects = controller.list_my_projects(user_id=UID)

    assert "CSE 115A" not in repr(projects)
    assert all("course_code" not in p for p in projects)
    assert not any("course_code" in columns for columns in selects)


def test_board_context_names_a_nameless_teammate_without_their_email(monkeypatch):
    nameless = {"id": MATE, "first_name": None, "last_name": "  ", "email": f"{MATE}@ucsc.edu"}
    mcp_db(monkeypatch, profiles=[profile(UID, "Tony", "Wu"), nameless])

    ctx = controller.board_context(project_id=PID, user_id=UID)

    assert {m["user_id"]: m["name"] for m in ctx["members"]} == {
        UID: "Tony Wu",
        MATE: controller.NAMELESS_MEMBER,
    }
    assert "@" not in repr(ctx["members"])


def test_a_project_without_a_scale_uses_the_columns_default(monkeypatch):
    """The fake fills no column defaults, so this project's row has no estimate_scale: the
    connector reads it as the column's default, as the board does."""
    assert DEFAULT_ESTIMATE_SCALE == "fibonacci"
    mcp_db(monkeypatch, projects=[{"id": PID, "class_id": CLASS, "name": "Trailhead"}])

    ctx = controller.board_context(project_id=PID, user_id=UID)

    assert ctx["estimate_scale"] == DEFAULT_ESTIMATE_SCALE
    assert ctx["allowed_points"] == ESTIMATE_SCALES[DEFAULT_ESTIMATE_SCALE]
    with pytest.raises(FillRejected) as exc:
        run_fill(fill_request(stories=[{"title": "Six", "points": 6}]))
    assert exc.value.errors == [
        "stories[0].points: 6 is not on the fibonacci scale (1, 2, 3, 5, 8, 13)"
    ]


def test_someone_off_the_team_and_off_the_staff_can_neither_read_nor_add(monkeypatch):
    fake = mcp_db(monkeypatch)

    with pytest.raises(HTTPException) as read:
        controller.board_context(project_id=PID, user_id=OUTSIDER)
    with pytest.raises(HTTPException) as write:
        run_fill(fill_request(), user_id=OUTSIDER)

    assert (read.value.status_code, read.value.detail) == (403, authz.NOT_PROJECT_MEMBER)
    assert (write.value.status_code, write.value.detail) == (403, authz.NOT_PROJECT_MEMBER)
    assert fake.fill_calls == []


def test_staff_can_read_the_board_but_not_add_to_it(monkeypatch):
    fake = mcp_db(monkeypatch)

    assert controller.board_context(project_id=PID, user_id=TA)["can_write"] is False
    with pytest.raises(HTTPException) as write:
        run_fill(fill_request(), user_id=TA)

    assert (write.value.status_code, write.value.detail) == (403, scrum_controller.MEMBERS_ONLY)
    assert fake.fill_calls == []


def test_board_context_member(monkeypatch):
    mcp_db(monkeypatch)
    pin_today(monkeypatch, date(2026, 10, 25))

    ctx = controller.board_context(project_id=PID, user_id=UID)

    assert ctx["can_write"] is True
    assert ctx["estimate_scale"] == "fibonacci"
    assert ctx["allowed_points"] == [1, 2, 3, 5, 8, 13]
    assert ctx["hours_range"] == [1, 15]
    assert "frontend" in ctx["tags"]
    assert ctx["today"] == "2026-10-25"
    assert {m["user_id"]: m["name"] for m in ctx["members"]} == {
        UID: "Tony Wu",
        MATE: "Priya Rao",
    }
    assert [s["id"] for s in ctx["sprints"]] == [SPRINT_DONE, SPRINT_PLANNED]
    assert ctx["existing"] == [
        {
            "key": "US-1",
            "title": "Existing story",
            "sprint_id": None,
            "acceptance_criteria": [],
            "tasks": [{"key": "GT-1", "title": "Existing task", "status": "todo"}],
        }
    ]


def test_board_context_carries_each_storys_acceptance_criteria(monkeypatch):
    """In their order. A story read from a database without the column has none, and the read
    still works there: it names no column the migration adds."""
    criteria = ["Finds a trail by name", "Says so when none match"]
    fake = mcp_db(
        monkeypatch,
        user_stories=[
            hand_made(1)[0] | {"key": "US-1", "acceptance_criteria": criteria},
            hand_made(2)[1] | {"key": "US-2"},
        ],
    )
    selects: list[str] = []
    table = fake.table

    def recording(name):
        """The fake's query, noting the columns each user_stories select names."""
        query = table(name)
        if name == "user_stories":
            select = query.select

            def noting(columns="*", **kw):
                selects.append(columns)
                return select(columns, **kw)

            query.select = noting
        return query

    monkeypatch.setattr(fake, "table", recording)

    ctx = controller.board_context(project_id=PID, user_id=UID)

    assert [(s["key"], s["acceptance_criteria"]) for s in ctx["existing"]] == [
        ("US-1", criteria),
        ("US-2", []),
    ]
    [columns] = selects
    assert "acceptance_criteria" not in columns


def test_board_context_staff_reads_but_cannot_write(monkeypatch):
    mcp_db(monkeypatch)

    ctx = controller.board_context(project_id=PID, user_id=TA)

    assert ctx["can_write"] is False


# ------------------------------------------------------------------------ writes ----


def test_fill_requires_confirmed(monkeypatch):
    fake = mcp_db(monkeypatch)

    with pytest.raises(FillRejected) as exc:
        run_fill(fill_request(confirmed=False))

    assert exc.value.errors == [controller.NOT_CONFIRMED]
    assert fake.fill_calls == []


def test_fill_reports_every_error_and_writes_nothing(monkeypatch):
    fake = mcp_db(monkeypatch, user_stories=hand_made(4), tasks=[])
    req = fill_request(
        sprints=[
            {"ref": "s1", "name": "Sprint 2", "starts_at": "2026-11-10", "ends_at": "2026-11-01"},
            {"ref": "s1", "name": "", "starts_at": "2026-11-10", "ends_at": "2026-11-20"},
        ],
        stories=[
            {"title": "", "points": 7, "assignee_id": TA, "sprint": SPRINT_DONE},
            {"title": "x" * 201, "sprint": SPRINT_OTHER},
            {"title": "ok", "sprint": "nope"},
            {
                "title": "tasks",
                "description_md": "d" * 20001,
                "tasks": [
                    {"title": "t", "estimate_hours": 16, "tags": ["frontend", "magic"]},
                    {"title": "t2", "points": 0, "estimate_hours": 0},
                ],
            },
        ],
    )

    with pytest.raises(FillRejected) as exc:
        run_fill(req)

    assert exc.value.errors == [
        "sprints[0]: ends_at must be on or after starts_at",
        "sprints[1].name: must be 1 to 80 characters",
        "sprints[1].ref: 's1' is used by another sprint in this batch",
        "stories[0].title: must be 1 to 200 characters",
        "stories[0].points: 7 is not on the fibonacci scale (1, 2, 3, 5, 8, 13)",
        f"stories[0].assignee_id: {TA} is not on the team",
        "stories[0].sprint: sprint-done is completed; add stories to a planned or active sprint. "
        "A finished sprint takes stories only while a board holds 3 or fewer stories that weren't "
        "imported, and this one holds more",
        "stories[1].title: must be 1 to 200 characters",
        "stories[1].sprint: no sprint of this project or of this batch has that id or ref",
        "stories[2].sprint: no sprint of this project or of this batch has that id or ref",
        "stories[3].description_md: must be at most 20000 characters",
        "stories[3].tasks[0].estimate_hours: 16 is not a whole number of hours from 1 to 15",
        "stories[3].tasks[0].tags: unknown tag 'magic'",
        "stories[3].tasks[1].points: 0 is not on the fibonacci scale (1, 2, 3, 5, 8, 13)",
        "stories[3].tasks[1].estimate_hours: 0 is not a whole number of hours from 1 to 15",
    ]
    assert fake.fill_calls == []


def test_fill_caps_the_batch(monkeypatch):
    mcp_db(monkeypatch)
    req = fill_request(
        sprints=[
            {"ref": f"s{i}", "name": "S", "starts_at": "2026-11-01", "ends_at": "2026-11-02"}
            for i in range(11)
        ],
        stories=[{"title": "s", "tasks": [{"title": "t"}] * 6} for _ in range(61)],
    )

    with pytest.raises(FillRejected) as exc:
        run_fill(req)

    assert exc.value.errors[:3] == [
        "at most 10 sprints per batch (got 11)",
        "at most 60 stories per batch (got 61)",
        "at most 300 tasks per batch (got 366)",
    ]


def test_fill_needs_a_story_or_sprint(monkeypatch):
    mcp_db(monkeypatch)

    with pytest.raises(FillRejected) as exc:
        run_fill(fill_request(stories=[]))

    assert exc.value.errors == ["nothing to add: send at least one sprint or story"]


def test_fill_warnings(monkeypatch):
    mcp_db(monkeypatch)
    req = fill_request(
        stories=[
            {
                "title": "Bare story",
                "tasks": [{"title": "Bare task"}],
            },
            {
                "title": "Mismatch",
                "description_md": "d",
                "points": 8,
                "assignee_id": UID,
                "tasks": [
                    {
                        "title": "t",
                        "description_md": "d",
                        "points": 3,
                        "estimate_hours": 2,
                        "assignee_id": UID,
                    }
                ],
            },
        ]
    )

    result = run_fill(req)

    assert result["warnings"] == [
        "stories[0] 'Bare story': no points, no assignee, no description",
        "stories[0].tasks[0] 'Bare task': no points or hours (the burnup counts only task "
        "estimates), no assignee, "
        "no description",
        "stories[1] 'Mismatch': its tasks' points add up to 3, not its 8 points",
    ]


def test_fill_past_the_move_in_calls_rpc_once_and_snapshots(monkeypatch):
    fake = mcp_db(monkeypatch, user_stories=hand_made(4), tasks=[])
    pin_today(monkeypatch, date(2026, 10, 27))
    req = fill_request(
        sprints=[
            {"ref": "s2", "name": "Sprint 2", "starts_at": "2026-11-09", "ends_at": "2026-11-20"}
        ],
        stories=[
            {"title": "In new", "points": 3, "sprint": "s2"},
            {"title": "In planned", "points": 5, "sprint": SPRINT_PLANNED},
            {"title": "Backlog"},
        ],
    )

    def fill(params):
        return {
            "sprints": [{"ref": "s2", "id": "new-s2", "name": "Sprint 2"}],
            "stories": [
                {"id": "a", "key": "US-2", "title": "In new", "sprint_id": "new-s2", "tasks": []},
                {
                    "id": "b",
                    "key": "US-3",
                    "title": "In planned",
                    "sprint_id": SPRINT_PLANNED,
                    "tasks": [],
                },
                {"id": "c", "key": "US-4", "title": "Backlog", "sprint_id": None, "tasks": []},
            ],
        }

    fake.rpcs["scrum_fill_board"] = lambda p: (fake.fill_calls.append(p), fill(p))[1]

    result = run_fill(req)

    assert len(fake.fill_calls) == 1
    params = fake.fill_calls[0]
    assert params["p_project_id"] == PID and params["p_reporter_id"] == UID
    assert params["p_sprints"] == [
        {"ref": "s2", "name": "Sprint 2", "starts_at": "2026-11-09", "ends_at": "2026-11-20"}
    ]
    assert [(s["title"], s.get("sprint_ref"), s.get("sprint_id")) for s in params["p_stories"]] == [
        ("In new", "s2", None),
        ("In planned", None, SPRINT_PLANNED),
        ("Backlog", None, None),
    ]
    assert [s["imported_at"] for s in params["p_stories"]] == [None, None, None]
    assert params["p_burnup"] == []
    assert [s["key"] for s in result["stories"]] == ["US-2", "US-3", "US-4"]
    assert sorted(r["sprint_id"] for r in fake.rows("sprint_burnup_days")) == [
        "new-s2",
        SPRINT_PLANNED,
    ]
    (event,) = fake.rows("events")
    assert event["kind"] == "board_agent_fill"
    assert event["project_id"] == PID
    assert event["meta"] == {
        "sprints": 1,
        "stories": 3,
        "tasks": 0,
        "done": 0,
        "in_progress": 0,
        "imported": 0,
        "warnings": 6,
        "client_id": "client-claude",
    }


def test_fill_round_trips(monkeypatch):
    fake = mcp_db(monkeypatch)
    before = fake.executes

    run_fill(fill_request())

    # access check, then the stories + project + sprints + members reads fanned out, the rpc,
    # and the event insert. No sprint touched, so no snapshot.
    assert fake.executes - before == 7


# ------------------------------------------------------------------ class rules ----


def _scheduled_class(**over) -> list[dict]:
    row = {
        "id": CLASS,
        "created_by": INSTR,
        "name": "Software Engineering",
        "course_code": "CSE 115A",
        "term": "Fall",
        "year": 2026,
        "institution_id": None,
        "sprint_count": 3,
        "start_date": "2026-09-24",
        "end_date": "2026-12-04",  # a Friday: sprints may end on Sunday Dec 6
    }
    row.update(over)
    return [row]


def test_a_sprint_ended_by_its_dates_is_completed_whatever_its_stored_status(monkeypatch):
    # The stored status is never read: a class schedule's sprints keep "planned" for ever.
    mcp_db(monkeypatch, user_stories=hand_made(4), tasks=[])
    pin_today(monkeypatch, date(2026, 11, 10))  # after Sprint 1 ends (Nov 6)

    with pytest.raises(FillRejected) as exc:
        run_fill(fill_request(stories=[{"title": "late", "sprint": SPRINT_PLANNED}]))

    assert exc.value.errors == [
        "stories[0].sprint: sprint-planned is completed; add stories to a planned or active "
        "sprint. A finished sprint takes stories only while a board holds 3 or fewer stories that "
        "weren't imported, and this one holds more"
    ]


def test_board_context_gives_statuses_from_dates_and_the_class_rules(monkeypatch):
    mcp_db(monkeypatch, classes=_scheduled_class())
    pin_today(monkeypatch, date(2026, 10, 27))

    ctx = controller.board_context(project_id=PID, user_id=UID)

    assert {s["id"]: s["status"] for s in ctx["sprints"]} == {
        SPRINT_DONE: "completed",
        SPRINT_PLANNED: "active",
    }
    assert ctx["sprint_rules"] == {
        "max_sprints": 3,
        "new_sprints_allowed": 1,
        "first_day": "2026-09-24",
        "last_day": "2026-12-06",
    }


def test_new_sprints_stay_within_the_class(monkeypatch):
    fake = mcp_db(monkeypatch, classes=_scheduled_class())
    pin_today(monkeypatch, date(2026, 10, 27))
    req = fill_request(
        sprints=[
            {"ref": "a", "name": "Early", "starts_at": "2026-09-20", "ends_at": "2026-10-01"},
            {"ref": "b", "name": "Late", "starts_at": "2026-12-01", "ends_at": "2026-12-07"},
        ],
        stories=[],
    )

    with pytest.raises(FillRejected) as exc:
        run_fill(req)

    assert exc.value.errors == [
        "at most 1 new sprint: this class runs 3 sprints and the team has 2",
        "sprints[0]: A sprint must run between Sep 24, 2026 and Dec 6, 2026",
        "sprints[1]: A sprint must run between Sep 24, 2026 and Dec 6, 2026",
    ]
    assert fake.fill_calls == []
