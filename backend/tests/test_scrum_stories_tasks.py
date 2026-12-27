"""Story/task creation (key RPC), updates, story and task delete, tag validation, PR links, a
story's acceptance criteria, the rank a sprint move clears, and the values the web client's
board offers."""

from datetime import UTC, datetime, timedelta
from types import SimpleNamespace
from typing import get_args

import pytest
from fastapi import HTTPException

from app.core.db import get_client
from app.core.errors import AppError, DatabaseUnavailableError
from app.scrum import controller, models
from tests.conftest import header_for
from tests.scrum_support import OTHER_PID, PID, TA, UID, scrum_db
from tests.source_support import web_constant

STORY = {"id": "st1", "project_id": PID, "key": "US-1", "title": "Search", "sprint_id": None}
SPRINT = {
    "id": "sp1",
    "project_id": PID,
    "name": "Sprint 1",
    "starts_at": "2026-08-17",
    "ends_at": "2026-08-30",
    "status": "active",
}
#: A legacy archived row: archived_at is set and it may still name the sprint it left.
ARCHIVED_AT = "2026-09-01T00:00:00Z"
TASK = {
    "id": "t1",
    "story_id": "st1",
    "project_id": PID,
    "key": "GT-1",
    "title": "Endpoint",
    "status": "todo",
    "pr_url": "https://github.com/o/r/pull/42",
}
FOREIGN_SPRINT = {
    "id": "s9",
    "project_id": OTHER_PID,
    "name": "Theirs",
    "starts_at": "2026-08-17",
    "ends_at": "2026-08-30",
    "status": "active",
}


def test_create_story_takes_its_key_from_the_rpc(monkeypatch):
    db = scrum_db(monkeypatch)
    first = controller.create_story(project_id=PID, user_id=UID, fields={"title": "Login flow"})
    second = controller.create_story(project_id=PID, user_id=UID, fields={"title": "Logout"})
    assert (first["key"], second["key"]) == ("US-1", "US-2")
    assert first["reporter_id"] == UID
    assert [q["table"] for q in db.queries].count("rpc:scrum_next_key") == 2


def test_create_story_rejects_a_sprint_from_another_project(monkeypatch):
    db = scrum_db(monkeypatch, sprints=[dict(FOREIGN_SPRINT)])
    with pytest.raises(HTTPException) as e:
        controller.create_story(
            project_id=PID, user_id=UID, fields={"title": "x", "sprint_id": "s9"}
        )
    assert (e.value.status_code, e.value.detail) == (404, controller.SPRINT_NOT_FOUND)
    assert db.rows("user_stories") == []


def test_create_task_rejects_an_unknown_tag(monkeypatch):
    db = scrum_db(monkeypatch, user_stories=[dict(STORY)])
    with pytest.raises(HTTPException) as e:
        controller.create_task(story_id="st1", user_id=UID, fields={"title": "x", "tags": ["yolo"]})
    assert e.value.status_code == 422
    assert db.rows("tasks") == []


def test_create_task_inherits_the_story_project_and_gets_a_task_key(monkeypatch):
    scrum_db(monkeypatch, user_stories=[dict(STORY)])
    out = controller.create_task(
        story_id="st1", user_id=UID, fields={"title": "x", "tags": ["backend"]}
    )
    assert (out["key"], out["project_id"], out["tags"]) == ("GT-1", PID, ["backend"])


def test_creating_a_task_in_a_sprint_reads_the_burnup_totals_once(monkeypatch):
    db = scrum_db(
        monkeypatch,
        sprints=[dict(SPRINT)],
        user_stories=[dict(STORY, sprint_id="sp1", points=13)],
        tasks=[dict(TASK, status="done", points=2)],
    )
    controller.create_task(story_id="st1", user_id=UID, fields={"title": "x", "points": 1})
    [snap] = db.rows("sprint_burnup_days")
    # The tasks' points, the new one's included; the story's 13 count nowhere (spec D21).
    assert (snap["scope_points"], snap["completed_points"]) == (3, 2)
    # The story, the writer check, the key, the insert, then the sprint's stories with their
    # tasks embedded (one read) and the snapshot's upsert.
    assert [q["table"] for q in db.queries if q["op"] == "select"] == [
        "user_stories",
        "project_members",
        "user_stories",
    ]
    assert db.executes == 6


def test_create_task_writes_estimate_hours_and_never_the_legacy_text(monkeypatch):
    db = scrum_db(monkeypatch, user_stories=[dict(STORY)])
    controller.create_task(
        story_id="st1",
        user_id=UID,
        fields={"title": "t", "estimate_hours": 4, "time_estimate": "4h"},
    )
    [row] = db.rows("tasks")
    assert row["estimate_hours"] == 4
    assert "time_estimate" not in row


def test_update_task_clears_estimate_hours_with_an_explicit_null(monkeypatch):
    db = scrum_db(monkeypatch, user_stories=[dict(STORY)], tasks=[dict(TASK, estimate_hours=4)])
    controller.update_task(task_id="t1", user_id=UID, fields={"estimate_hours": None})
    assert db.rows("tasks")[0]["estimate_hours"] is None


def test_story_writes_ignore_a_legacy_time_estimate(monkeypatch):
    """A story's hours are its tasks' sum: an old client's story estimate is not written."""
    db = scrum_db(monkeypatch, user_stories=[dict(STORY)])
    controller.create_story(
        project_id=PID, user_id=UID, fields={"title": "s", "time_estimate": "2d"}
    )
    out = controller.update_story(story_id="st1", user_id=UID, fields={"time_estimate": "2d"})
    assert out == STORY
    assert [s for s in db.rows("user_stories") if "time_estimate" in s] == []
    assert [q for q in db.queries if q["op"] == "update"] == []


def test_update_story_rejects_a_sprint_from_another_project(monkeypatch):
    db = scrum_db(monkeypatch, user_stories=[dict(STORY)], sprints=[dict(FOREIGN_SPRINT)])
    with pytest.raises(HTTPException) as e:
        controller.update_story(story_id="st1", user_id=UID, fields={"sprint_id": "s9"})
    assert e.value.status_code == 404
    assert db.rows("user_stories")[0]["sprint_id"] is None


@pytest.mark.parametrize("target", ["sp1", None])
def test_update_story_sprint_write_clears_the_legacy_archive_flag(monkeypatch, target):
    """Moving a legacy archived story, to a sprint (its old one included) or to the backlog,
    normalises it: afterwards only sprint_id says where it is."""
    db = scrum_db(
        monkeypatch,
        sprints=[dict(SPRINT)],
        user_stories=[dict(STORY, sprint_id="sp1", archived_at=ARCHIVED_AT)],
    )
    controller.update_story(story_id="st1", user_id=UID, fields={"sprint_id": target})
    stored = db.rows("user_stories")[0]
    assert stored["archived_at"] is None
    assert stored["sprint_id"] == target


def test_update_story_ignores_an_archived_field(monkeypatch):
    """The archive is gone: an old client or the catalog sending `archived` changes nothing."""
    db = scrum_db(monkeypatch, user_stories=[dict(STORY)])
    out = controller.update_story(story_id="st1", user_id=UID, fields={"archived": True})
    assert out == STORY
    assert "archived_at" not in db.rows("user_stories")[0]
    assert [q for q in db.queries if q["op"] == "update"] == []


def test_update_story_rejects_a_null_title(monkeypatch):
    scrum_db(monkeypatch, user_stories=[dict(STORY)])
    with pytest.raises(HTTPException) as e:
        controller.update_story(story_id="st1", user_id=UID, fields={"title": None})
    assert (e.value.status_code, e.value.detail) == (422, controller.TITLE_REQUIRED)


def test_update_story_404_when_missing(monkeypatch):
    scrum_db(monkeypatch)
    with pytest.raises(HTTPException) as e:
        controller.update_story(story_id="nope", user_id=UID, fields={"title": "x"})
    assert (e.value.status_code, e.value.detail) == (404, controller.STORY_NOT_FOUND)


def test_delete_task_removes_it(monkeypatch):
    db = scrum_db(monkeypatch, user_stories=[dict(STORY)], tasks=[dict(TASK)])
    controller.delete_task(task_id="t1", user_id=UID)
    assert db.rows("tasks") == []


#: A burnup snapshot's four values, in this order.
SNAPSHOT = ("scope_points", "completed_points", "scope_hours", "completed_hours")


def _full_edit(**changes) -> dict:
    """What the web client's task editor sends on every save: each field, with TASK's values
    (t1 in _task_in_sprint) unless changed."""
    return {
        "title": "Endpoint",
        "description_md": None,
        "tags": [],
        "points": 3,
        "estimate_hours": 4,
        "assignee_id": None,
        "pr_url": TASK["pr_url"],
        **changes,
    }


def _task_in_sprint(monkeypatch, **story):
    """st1 in sp1 (``story`` changes it) holds t1 (3 points, 4 h, done) and t2 (2 points,
    6 h, to do)."""
    return scrum_db(
        monkeypatch,
        sprints=[dict(SPRINT)],
        user_stories=[{**STORY, "sprint_id": "sp1", **story}],
        tasks=[
            dict(TASK, points=3, estimate_hours=4, status="done"),
            dict(TASK, id="t2", key="GT-2", points=2, estimate_hours=6),
        ],
    )


@pytest.mark.parametrize(
    ("fields", "values"),
    [
        ({"points": 5}, [7, 5, 10, 4]),
        ({"estimate_hours": None}, [5, 3, 6, 0]),
        (_full_edit(estimate_hours=8), [5, 3, 14, 8]),
    ],
)
def test_a_task_estimate_edit_snapshots_its_sprints_burnup(monkeypatch, fields, values):
    """A task's points and hours are its sprint's scope (spec D21), and the web client applies
    an edit to the board it holds without reloading it: the edit snapshots the sprint itself."""
    db = _task_in_sprint(monkeypatch)
    controller.update_task(task_id="t1", user_id=UID, fields=fields)
    [snap] = db.rows("sprint_burnup_days")
    assert [snap[k] for k in SNAPSHOT] == values
    # The task with its story's sprint embedded, the writer check and the update, then the
    # snapshot: the sprint's totals and the upsert. One snapshot, never two.
    assert db.executes == 5


@pytest.mark.parametrize(
    ("story", "fields"),
    [
        ({}, _full_edit(title="Renamed")),  # every field sent, no estimate changed
        ({"sprint_id": None}, {"points": 5}),  # a backlog task
        ({"archived_at": ARCHIVED_AT}, {"points": 5}),  # a legacy archived story counts nowhere
    ],
)
def test_a_task_edit_that_moves_no_burnup_line_takes_no_snapshot(monkeypatch, story, fields):
    db = _task_in_sprint(monkeypatch, **story)
    controller.update_task(task_id="t1", user_id=UID, fields=fields)
    assert db.rows("sprint_burnup_days") == []
    assert db.executes == 3  # the task with its story, the writer check, the update


def test_deleting_a_task_snapshots_its_sprints_burnup(monkeypatch):
    db = _task_in_sprint(monkeypatch)
    controller.delete_task(task_id="t1", user_id=UID)
    [snap] = db.rows("sprint_burnup_days")
    assert [snap[k] for k in SNAPSHOT] == [2, 0, 6, 0]  # t2 is all that is left
    # The task with its story's sprint embedded, the writer check and the delete, then the
    # snapshot: the sprint's totals and the upsert.
    assert db.executes == 5


@pytest.mark.parametrize(
    ("story", "task"),
    [
        ({"sprint_id": None}, {}),  # a backlog task
        ({"archived_at": ARCHIVED_AT}, {}),  # a legacy archived story counts nowhere
        ({}, {"points": None, "estimate_hours": None}),  # no estimate: no line moves
    ],
)
def test_deleting_a_task_that_moves_no_burnup_line_takes_no_snapshot(monkeypatch, story, task):
    db = _task_in_sprint(monkeypatch, **story)
    db.rows("tasks")[0].update(task)
    controller.delete_task(task_id="t1", user_id=UID)
    assert [t["id"] for t in db.rows("tasks")] == ["t2"]
    assert db.rows("sprint_burnup_days") == []
    assert db.executes == 3  # the task with its story, the writer check, the delete


def test_delete_story_removes_a_backlog_story(monkeypatch):
    # Postgres cascades the story's tasks, comments and moves (ON DELETE CASCADE); the fake
    # does not, so only the story row is asserted.
    db = scrum_db(monkeypatch, user_stories=[dict(STORY)])
    controller.delete_story(story_id="st1", user_id=UID)
    assert db.rows("user_stories") == []
    assert db.executes <= 3


def test_delete_story_removes_a_legacy_archived_story_whatever_its_sprint(monkeypatch):
    """The board lists an archived row in the backlog even while it names a sprint."""
    db = scrum_db(
        monkeypatch,
        sprints=[dict(SPRINT)],
        user_stories=[dict(STORY, sprint_id="sp1", archived_at=ARCHIVED_AT)],
    )
    controller.delete_story(story_id="st1", user_id=UID)
    assert db.rows("user_stories") == []


def test_delete_story_refuses_a_story_in_a_sprint(monkeypatch):
    db = scrum_db(monkeypatch, sprints=[dict(SPRINT)], user_stories=[dict(STORY, sprint_id="sp1")])
    with pytest.raises(HTTPException) as e:
        controller.delete_story(story_id="st1", user_id=UID)
    assert (e.value.status_code, e.value.detail) == (409, controller.STORY_IN_SPRINT)
    assert [s["id"] for s in db.rows("user_stories")] == ["st1"]


def test_delete_story_404_when_missing(monkeypatch):
    scrum_db(monkeypatch)
    with pytest.raises(HTTPException) as e:
        controller.delete_story(story_id="nope", user_id=UID)
    assert (e.value.status_code, e.value.detail) == (404, controller.STORY_NOT_FOUND)


def test_pr_fields_fetch_failure_stores_a_null_state(monkeypatch):
    scrum_db(monkeypatch)
    monkeypatch.setattr(controller, "fetch_pr_state", lambda parsed, token: None)
    out = controller._pr_fields(get_client(), "https://github.com/o/r/pull/42", project_id=PID)
    assert out["pr_provider"] == "github"
    assert out["pr_state"] is None and out["pr_checked_at"] is None


def test_pr_fields_fetch_success_stamps_the_state(monkeypatch):
    scrum_db(monkeypatch)
    monkeypatch.setattr(controller, "fetch_pr_state", lambda parsed, token: "merged")
    out = controller._pr_fields(get_client(), "https://github.com/o/r/pull/42", project_id=PID)
    assert out["pr_state"] == "merged" and out["pr_checked_at"] is not None


def test_pr_fields_rejects_an_unknown_host(monkeypatch):
    scrum_db(monkeypatch)
    with pytest.raises(HTTPException) as e:
        controller._pr_fields(
            get_client(), "https://gitlab.com/o/r/-/merge_requests/1", project_id=PID
        )
    assert e.value.status_code == 422


def test_update_task_skips_the_pr_fetch_when_the_url_is_unchanged(monkeypatch):
    scrum_db(monkeypatch, user_stories=[dict(STORY)], tasks=[dict(TASK)])
    calls = []
    monkeypatch.setattr(controller, "_pr_fields", lambda *a, **k: calls.append(1) or {})
    out = controller.update_task(task_id="t1", user_id=UID, fields={"pr_url": TASK["pr_url"]})
    assert calls == [] and out["id"] == "t1"


# ------------------------------------------------------- refreshing pull requests ----

NOW = datetime(2026, 10, 20, 18, 0, tzinfo=UTC)


class _StoppedClock(datetime):
    @classmethod
    def now(cls, tz=None):
        return NOW.astimezone(tz)


@pytest.fixture
def github(monkeypatch):
    """``states``: what GitHub answers for each pull request number (nothing: no answer).
    ``asked``: the numbers it was asked about, each with the token sent. The clock reads NOW."""
    fake = SimpleNamespace(states={}, asked=[])

    def fetch(parsed, token):
        fake.asked.append((parsed["number"], token))
        return fake.states.get(parsed["number"])

    monkeypatch.setattr(controller, "fetch_pr_state", fetch)
    monkeypatch.setattr(controller, "datetime", _StoppedClock)
    return fake


def _ago(minutes: int) -> str:
    return (NOW - timedelta(minutes=minutes)).isoformat()


def _pr_task(number: int, state="open", checked=None, **fields) -> dict:
    """Task ``t<number>``, linked to the pull request of that number."""
    return {
        **TASK,
        "id": f"t{number}",
        "pr_url": f"https://github.com/ucsc/trailhead/pull/{number}",
        "pr_state": state,
        "pr_checked_at": checked,
        **fields,
    }


def _by_task(db, column: str) -> dict:
    return {t["id"]: t[column] for t in db.rows("tasks")}


def test_a_refresh_asks_about_the_teams_prs_not_checked_for_ten_minutes(monkeypatch, github):
    repo = {"repo_url": "https://github.com/ucsc/trailhead", "provider": "github"}
    db = scrum_db(
        monkeypatch,
        tasks=[
            _pr_task(1, checked=_ago(9)),
            _pr_task(2, checked=_ago(11)),
            _pr_task(3),  # never checked
            _pr_task(4, pr_url=None),
            _pr_task(5, project_id=OTHER_PID),
        ],
        scrum_repos=[
            {**repo, "id": "r1", "project_id": OTHER_PID, "access_token": "their-token"},
            {**repo, "id": "r2", "project_id": PID, "access_token": "team-token"},
        ],
    )
    controller.refresh_pr_states(project_id=PID, user_id=UID)
    assert sorted(github.asked) == [(2, "team-token"), (3, "team-token")]
    # GitHub answered about neither, and both count as checked all the same.
    assert _by_task(db, "pr_checked_at") == {
        "t1": _ago(9),
        "t2": _ago(0),
        "t3": _ago(0),
        "t4": None,
        "t5": None,
    }


def test_a_refresh_saves_each_state_and_answers_the_ones_that_changed(monkeypatch, github):
    db = scrum_db(
        monkeypatch, tasks=[_pr_task(1), _pr_task(2), _pr_task(3, "draft"), _pr_task(4, None)]
    )
    github.states = {1: "merged", 2: "open", 4: "closed"}  # no answer about 3
    out = controller.refresh_pr_states(project_id=PID, user_id=TA)  # staff read the board too
    assert out == {"updated": {"t1": "merged", "t4": "closed"}}
    assert _by_task(db, "pr_state") == {"t1": "merged", "t2": "open", "t3": "draft", "t4": "closed"}


def test_a_refresh_takes_twenty_prs_and_the_next_one_the_rest(monkeypatch, github):
    scrum_db(monkeypatch, tasks=[_pr_task(n) for n in range(1, 26)])
    controller.refresh_pr_states(project_id=PID, user_id=UID)
    first = {number for number, _token in github.asked}
    assert len(github.asked) == len(first) == 20
    github.asked.clear()
    controller.refresh_pr_states(project_id=PID, user_id=UID)
    assert {number for number, _token in github.asked} == set(range(1, 26)) - first


def test_a_refresh_saves_the_other_states_when_one_write_fails(monkeypatch, github):
    db = scrum_db(monkeypatch, tasks=[_pr_task(1), _pr_task(2), _pr_task(3)])
    github.states = dict.fromkeys((1, 2, 3), "merged")
    table = db.table

    def table_that_loses_t2(name):
        query = table(name)
        run = query.execute

        def execute():
            if query._op == "update" and ("id", "eq", "t2") in query._filters:
                raise DatabaseUnavailableError(operation="write", target=name)
            return run()

        query.execute = execute
        return query

    monkeypatch.setattr(db, "table", table_that_loses_t2)
    controller.refresh_pr_states(project_id=PID, user_id=UID)
    assert _by_task(db, "pr_state") == {"t1": "merged", "t2": "open", "t3": "merged"}


# ------------------------------------------------------------- acceptance criteria ----


def test_create_story_writes_its_acceptance_criteria(monkeypatch):
    db = scrum_db(monkeypatch)
    criteria = ["Finds by name", "Shows no results"]
    out = controller.create_story(
        project_id=PID, user_id=UID, fields={"title": "Search", "acceptance_criteria": criteria}
    )
    [row] = db.rows("user_stories")
    assert row["acceptance_criteria"] == out["acceptance_criteria"] == criteria


@pytest.mark.parametrize("fields", [{}, {"acceptance_criteria": []}, {"acceptance_criteria": None}])
def test_create_story_names_no_criteria_column_without_criteria(monkeypatch, fields):
    """The insert sends the column only for a list with something in it."""
    db = scrum_db(monkeypatch)
    controller.create_story(project_id=PID, user_id=UID, fields={"title": "Search", **fields})
    [row] = db.rows("user_stories")
    assert "acceptance_criteria" not in row


@pytest.mark.parametrize("criteria", [["Finds by name"], []])
def test_update_story_replaces_its_criteria_and_an_empty_list_clears_them(monkeypatch, criteria):
    db = scrum_db(monkeypatch, user_stories=[dict(STORY, acceptance_criteria=["Old", "Older"])])
    out = controller.update_story(
        story_id="st1", user_id=UID, fields={"acceptance_criteria": criteria}
    )
    [row] = db.rows("user_stories")
    assert row["acceptance_criteria"] == out["acceptance_criteria"] == criteria


def test_update_story_names_no_criteria_column_unless_the_request_does(monkeypatch):
    """An edit that leaves the criteria out does not name them."""
    db = scrum_db(monkeypatch, user_stories=[dict(STORY)])
    controller.update_story(story_id="st1", user_id=UID, fields={"title": "Find a trail"})
    stored = db.rows("user_stories")[0]
    assert stored["title"] == "Find a trail"
    assert "acceptance_criteria" not in stored


def test_update_story_refuses_null_criteria(monkeypatch):
    db = scrum_db(monkeypatch, user_stories=[dict(STORY, acceptance_criteria=["Kept"])])
    with pytest.raises(HTTPException) as e:
        controller.update_story(story_id="st1", user_id=UID, fields={"acceptance_criteria": None})
    assert (e.value.status_code, e.value.detail) == (422, controller.CRITERIA_REQUIRED)
    assert db.rows("user_stories")[0]["acceptance_criteria"] == ["Kept"]


def _story_write(client, method: str, criteria) -> object:
    """Create (POST) or edit (PATCH) a story through the router with these criteria."""
    headers = header_for("tony@ucsc.edu", sub=UID)
    if method == "POST":
        return client.post(
            f"/api/projects/{PID}/scrum/stories",
            headers=headers,
            json={"title": "Search", "acceptance_criteria": criteria},
        )
    return client.patch(
        "/api/scrum/stories/st1", headers=headers, json={"acceptance_criteria": criteria}
    )


@pytest.mark.parametrize("method", ["POST", "PATCH"])
def test_criteria_are_trimmed_and_may_be_300_characters(monkeypatch, client, method):
    db = scrum_db(monkeypatch, user_stories=[dict(STORY, reporter_id=UID)])
    longest = "x" * 300
    res = _story_write(client, method, ["  Finds by name  ", f" {longest}\n"])
    assert res.status_code == 200, res.text
    assert res.json()["acceptance_criteria"] == ["Finds by name", longest]
    written = [s for s in db.rows("user_stories") if s.get("acceptance_criteria")]
    assert [s["acceptance_criteria"] for s in written] == [["Finds by name", longest]]


@pytest.mark.parametrize("method", ["POST", "PATCH"])
@pytest.mark.parametrize(
    "criteria",
    [
        pytest.param(["One more"] * 21, id="21 criteria"),
        pytest.param(["x" * 301], id="301 characters"),
        pytest.param(["Finds by name", "   "], id="a blank one"),
        pytest.param([""], id="an empty one"),
    ],
)
def test_criteria_past_a_limit_are_refused_and_nothing_is_written(
    monkeypatch, client, method, criteria
):
    db = scrum_db(monkeypatch, user_stories=[dict(STORY, reporter_id=UID)])
    res = _story_write(client, method, criteria)
    assert res.status_code == 422
    assert [s["id"] for s in db.rows("user_stories")] == ["st1"]
    assert "acceptance_criteria" not in db.rows("user_stories")[0]
    assert db.executes == 0


# ------------------------------------------------------------------------- rank ----

SPRINT_2 = dict(SPRINT, id="sp2", name="Sprint 2")


@pytest.mark.parametrize(
    ("story", "target"),
    [
        pytest.param({"sprint_id": "sp1"}, "sp2", id="to another sprint"),
        pytest.param({"sprint_id": "sp1"}, None, id="to the backlog"),
        pytest.param({"sprint_id": None}, "sp1", id="from the backlog"),
        pytest.param(
            {"sprint_id": "sp1", "archived_at": ARCHIVED_AT},
            "sp1",
            id="a legacy archived story into the sprint it names",
        ),
    ],
)
def test_a_story_that_changes_lists_loses_its_rank(monkeypatch, story, target):
    """It comes last in its new list, among the stories nobody has ordered."""
    db = scrum_db(
        monkeypatch,
        sprints=[dict(SPRINT), dict(SPRINT_2)],
        user_stories=[{**STORY, "rank": 2, **story}],
    )
    out = controller.update_story(story_id="st1", user_id=UID, fields={"sprint_id": target})
    [row] = db.rows("user_stories")
    assert (row["sprint_id"], row["rank"], out["rank"]) == (target, None, None)


@pytest.mark.parametrize(
    "fields",
    [
        pytest.param({"title": "Find a trail"}, id="an edit"),
        pytest.param({"sprint_id": "sp1"}, id="its own sprint again"),
    ],
)
def test_a_story_that_stays_in_its_list_keeps_its_rank(monkeypatch, fields):
    db = scrum_db(
        monkeypatch, sprints=[dict(SPRINT)], user_stories=[{**STORY, "sprint_id": "sp1", "rank": 2}]
    )
    controller.update_story(story_id="st1", user_id=UID, fields=fields)
    assert db.rows("user_stories")[0]["rank"] == 2


def test_a_reorder_landing_between_the_read_and_the_move_leaves_no_rank(monkeypatch):
    """The story was unranked when update_story read it, and a teammate's reorder of its old list
    ranked it before the move was written: the move still clears the rank, so the story comes last
    in its new list rather than taking a place from the old one."""
    db = scrum_db(
        monkeypatch,
        sprints=[dict(SPRINT), dict(SPRINT_2)],
        user_stories=[{**STORY, "sprint_id": "sp1", "rank": None}],
    )
    table = db.table

    def reorder_lands_first(name):
        query = table(name)
        if name == "user_stories":
            update = query.update

            def after_the_reorder(payload, *args, **kwargs):
                db.rows("user_stories")[0]["rank"] = 2
                return update(payload, *args, **kwargs)

            query.update = after_the_reorder
        return query

    monkeypatch.setattr(db, "table", reorder_lands_first)
    controller.update_story(story_id="st1", user_id=UID, fields={"sprint_id": "sp2"})
    [row] = db.rows("user_stories")
    assert (row["sprint_id"], row["rank"]) == ("sp2", None)


# ------------------------------------------------- hours on a task under way ----


def _hours_task(monkeypatch, *, unit="hours", status="in_progress", hours=4):
    db = scrum_db(
        monkeypatch,
        user_stories=[dict(STORY)],
        tasks=[dict(TASK, status=status, estimate_hours=hours)],
    )
    if unit:
        next(p for p in db.rows("projects") if p["id"] == PID)["progress_unit"] = unit
    return db


@pytest.mark.parametrize("status", ["in_progress", "done"])
def test_clearing_the_hours_of_a_task_under_way_is_refused(monkeypatch, status):
    db = _hours_task(monkeypatch, status=status)
    with pytest.raises(AppError) as e:
        controller.update_task(task_id="t1", user_id=UID, fields={"estimate_hours": None})
    assert (e.value.status_code, e.value.code, e.value.detail) == (
        409,
        "task_needs_hours",
        controller.TASK_NEEDS_HOURS,
    )
    assert db.rows("tasks")[0]["estimate_hours"] == 4
    assert not [q for q in db.queries if q["op"] == "update"]


@pytest.mark.parametrize(
    ("unit", "status", "fields", "hours"),
    [
        ("hours", "in_progress", {"estimate_hours": 6}, 6),  # changing the number is fine
        ("hours", "in_progress", {"title": "Renamed"}, 4),  # so is leaving it out
        ("hours", "todo", {"estimate_hours": None}, None),  # a task in To do needs none
        ("points", "in_progress", {"estimate_hours": None}, None),  # nor one on a points board
        (None, "done", {"estimate_hours": None}, None),
    ],
)
def test_other_hours_edits_go_through(monkeypatch, unit, status, fields, hours):
    db = _hours_task(monkeypatch, unit=unit, status=status)
    out = controller.update_task(task_id="t1", user_id=UID, fields=fields)
    assert db.rows("tasks")[0]["estimate_hours"] == hours
    assert "projects" not in out


def test_an_edit_that_changes_nothing_answers_the_task_without_the_units_embed(monkeypatch):
    _hours_task(monkeypatch)
    out = controller.update_task(task_id="t1", user_id=UID, fields={})
    assert "projects" not in out and "user_stories" not in out


# ------------------------------------------- what the web client's board offers ----

WEB_BOARD = "features/scrum/config/scrumTags.ts"


def test_the_board_offers_the_tags_scales_and_statuses_the_api_takes():
    assert set(web_constant(WEB_BOARD, "TASK_TAGS")) == set(models.TASK_TAGS)
    # Unlike the tags, a scale's values and the columns have an order: low to high, left to right.
    assert web_constant(WEB_BOARD, "ESTIMATE_SCALES") == models.ESTIMATE_SCALES
    assert list(models.ESTIMATE_SCALES) == list(get_args(models.EstimateScale))
    columns = [column["id"] for column in web_constant(WEB_BOARD, "BOARD_COLUMNS")]
    assert columns == list(get_args(models.BoardStatus))
