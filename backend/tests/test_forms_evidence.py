"""What GrepThink holds about a team, for its reviewers: ``GET /api/projects/{project_id}/evidence``.

``TEAM`` (Ana and Ben) has a Meeting TA and a Review TA. Its school is on a fixed UTC-8 offset, and the clock
reads noon on Dec 10 there: the second day of Sprint 2.
"""

from __future__ import annotations

import copy
from datetime import UTC, datetime
from uuid import UUID

import pytest
from fastapi import HTTPException

from app.forms import evidence
from app.forms.blocks import SOURCES
from tests.conftest import FIXED_SCHOOL, header_for
from tests.fake_supabase import FakeSupabase

INSTR = "10000000-0000-4000-8000-000000000001"
MEETING_TA = "20000000-0000-4000-8000-000000000001"
REVIEW_TA = "20000000-0000-4000-8000-000000000002"
OTHER_TA = "20000000-0000-4000-8000-000000000003"
ANA = "30000000-0000-4000-8000-000000000001"
BEN = "30000000-0000-4000-8000-000000000002"
GONE = "30000000-0000-4000-8000-000000000009"
OUTSIDER = "40000000-0000-4000-8000-000000000001"
CLASS = "c0000000-0000-4000-8000-000000000001"
TEAM = UUID("b0000000-0000-4000-8000-000000000001")
OTHER_TEAM = "b0000000-0000-4000-8000-000000000002"
TOKEN = "ghp_not_a_real_token"
NOW = datetime(2026, 12, 10, 20, tzinfo=UTC)

RELATIONS = {
    ("projects", "classes"): ("class_id", "id", False),
    ("projects", "project_members"): ("id", "project_id", True),
    ("projects", "attendance"): ("id", "project_id", True),
    ("attendance", "meetings"): ("meeting_id", "id", False),
    ("sprints", "project_documents"): ("id", "sprint_id", True),
    ("sprints", "user_stories"): ("id", "sprint_id", True),
    ("sprints", "sprint_burnup_days"): ("id", "sprint_id", True),
    ("user_stories", "tasks"): ("id", "story_id", True),
}


def sprint(number: int, starts_at: str, ends_at: str) -> dict:
    return {
        "id": f"sp-{number}",
        "project_id": str(TEAM),
        "name": f"Sprint {number}",
        "starts_at": starts_at,
        "ends_at": ends_at,
    }


def document(document_id: str, kind: str, sprint_id=None, *, status="draft", **fields) -> dict:
    return {
        "id": document_id,
        "project_id": str(TEAM),
        "kind": kind,
        "sprint_id": sprint_id,
        "status": status,
        "head_revision": 2,
        "finalized_revision": 2 if status == "final" else None,
        "updated_at": "2026-12-09T10:00:00+00:00",
        "finalized_at": "2026-12-09T11:00:00+00:00" if status == "final" else None,
        **fields,
    }


def story(story_id: str, sprint_id, **fields) -> dict:
    return {"id": story_id, "sprint_id": sprint_id, "archived_at": None, **fields}


def task(story_id: str, hours, points, status) -> dict:
    return {"story_id": story_id, "estimate_hours": hours, "points": points, "status": status}


def day(sprint_id: str, on: str, points: tuple, hours: tuple) -> dict:
    return {
        "sprint_id": sprint_id,
        "day": on,
        "scope_points": points[0],
        "completed_points": points[1],
        "scope_hours": hours[0],
        "completed_hours": hours[1],
    }


def mark(user: str, status: str, week: int, meeting="weekly", team=str(TEAM)) -> dict:
    return {
        "project_id": team,
        "user_id": user,
        "status": status,
        "week_number": week,
        "meeting_id": meeting,
    }


def scenario(result) -> dict:
    return {"title": "Sign in", "result": result}


HELD = {
    "sprints": [
        sprint(3, "2026-12-16", "2026-12-22"),
        sprint(1, "2026-12-02", "2026-12-08"),
        sprint(2, "2026-12-09", "2026-12-15"),
    ],
    "project_documents": [
        document("d-1", "sprint_report", "sp-1", status="final"),
        document("d-0", "sprint_plan", "sp-2"),
        document("d-s", "release_summary"),
        document("d-t", "test_report", status="final"),
    ],
    "project_document_revisions": [
        {"document_id": "d-t", "number": 1, "body": {"scenarios": [scenario("fail")]}},
        {
            "document_id": "d-t",
            "number": 2,
            "body": {"scenarios": [scenario("pass"), scenario("pass"), scenario("fail")]},
        },
    ],
    "user_stories": [
        story("s-1", "sp-2"),
        story("s-2", "sp-2"),
        story("s-old", "sp-2", archived_at="2026-12-09T00:00:00+00:00"),
        story("s-3", "sp-1"),
    ],
    "tasks": [
        task("s-1", 4, 3, "done"),
        task("s-2", 6, None, "todo"),
        task("s-old", 50, 50, "done"),
        task("s-3", 70, 70, "done"),
    ],
    "sprint_burnup_days": [
        day("sp-2", "2026-12-10", (3, 3), (10, 4)),
        day("sp-2", "2026-12-09", (3, 0), (8, 0)),
        day("sp-1", "2026-12-08", (70, 70), (70, 70)),
    ],
    "attendance": [
        mark(ANA, "present", 1),
        mark(ANA, "present", 2),
        mark(ANA, "late", 1, "weekly-2"),
        mark(BEN, "absent", 1),
        mark(BEN, "present", 2),
        mark(GONE, "present", 1),
        mark("someone", "present", 9, team=OTHER_TEAM),
    ],
    "scrum_repos": [
        {
            "id": "repo-1",
            "project_id": str(TEAM),
            "repo_url": "https://github.com/example/tidepool",
            "provider": "github",
            "access_token": TOKEN,
            "created_at": "2026-12-01T00:00:00+00:00",
        }
    ],
}


@pytest.fixture
def make(monkeypatch, clock, fixed_school):
    clock(NOW)

    def build(*, progress_unit="points", **tables) -> FakeSupabase:
        fake = FakeSupabase(
            relations=RELATIONS,
            **copy.deepcopy(
                {
                    "classes": [
                        {"id": CLASS, "created_by": INSTR, "institution_id": FIXED_SCHOOL["id"]}
                    ],
                    "class_enrollments": [
                        {"id": f"e{n}", "class_id": CLASS, "user_id": u, "enrollment_role": role}
                        for n, (u, role) in enumerate(
                            [
                                (MEETING_TA, "ta"),
                                (REVIEW_TA, "ta"),
                                (OTHER_TA, "ta"),
                                (ANA, "student"),
                                (BEN, "student"),
                            ]
                        )
                    ],
                    "projects": [
                        {
                            "id": str(TEAM),
                            "class_id": CLASS,
                            "assigned_ta_id": MEETING_TA,
                            "progress_unit": progress_unit,
                        }
                    ],
                    "project_members": [
                        {"id": "m1", "project_id": str(TEAM), "user_id": ANA, "role": "owner"},
                        {"id": "m2", "project_id": str(TEAM), "user_id": BEN, "role": None},
                    ],
                    "project_review_tas": [{"project_id": str(TEAM), "user_id": REVIEW_TA}],
                    "meetings": [
                        {"id": "weekly", "kind": "ta_meeting", "cadence": "weekly"},
                        {"id": "weekly-2", "kind": "ta_meeting", "cadence": "weekly"},
                        {"id": "one-off", "kind": "ta_meeting", "cadence": "once"},
                        {"id": "team", "kind": "team_meeting", "cadence": "once"},
                    ],
                    **tables,
                }
            ),
        )
        monkeypatch.setattr("app.core.db.service_client", fake, raising=False)
        return fake

    return build


def read(user: str, *sources: str) -> dict:
    return evidence.get_evidence(user, TEAM, list(sources or SOURCES))["evidence"]


def refused(call, status: int, detail: str) -> None:
    with pytest.raises(HTTPException) as caught:
        call()
    assert (caught.value.status_code, caught.value.detail) == (status, detail)


NO_DOCUMENT = {"state": "none", "updated_at": None, "finalized_at": None, "document_id": None}
NO_SPRINT = {"state": "none", "sprint": None, "unit": "hours", "done": 0, "total": 0, "days": []}
NO_MEETING = {"state": "none", "meetings": 0, "by_member": []}
WITHHELD = {"state": "withheld"}


# --------------------------------------------------------------- the shapes ----


def test_every_source_with_data(make, client):
    make(**HELD)
    res = client.get(
        f"/api/projects/{TEAM}/evidence", headers=header_for("prof@ucsc.edu", sub=INSTR)
    )

    assert res.status_code == 200
    assert res.json() == {
        "evidence": {
            "sprint_report": {
                "state": "final",
                "updated_at": "2026-12-09T10:00:00+00:00",
                "finalized_at": "2026-12-09T11:00:00+00:00",
                "document_id": "d-1",
                "sprint_name": "Sprint 1",
                "made": 1,
                "sprints": 3,
            },
            "release_summary": {
                "state": "draft",
                "updated_at": "2026-12-09T10:00:00+00:00",
                "finalized_at": None,
                "document_id": "d-s",
            },
            "test_report": {
                "state": "final",
                "updated_at": "2026-12-09T10:00:00+00:00",
                "finalized_at": "2026-12-09T11:00:00+00:00",
                "document_id": "d-t",
                "tests_passed": 2,
                "tests_total": 3,
            },
            "burnup": {
                "state": "data",
                "sprint": {
                    "name": "Sprint 2",
                    "starts_at": "2026-12-09",
                    "ends_at": "2026-12-15",
                },
                "unit": "hours",
                "done": 4,
                "total": 10,
                "days": [
                    {"day": "2026-12-09", "scope": 8, "completed": 0},
                    {"day": "2026-12-10", "scope": 10, "completed": 4},
                ],
            },
            "attendance": {
                "state": "data",
                "meetings": 3,
                "by_member": [
                    {"user_id": ANA, "present": 2, "late": 1, "absent": 0},
                    {"user_id": BEN, "present": 1, "late": 0, "absent": 1},
                ],
            },
            "repositories": {
                "state": "data",
                "repos": [
                    {"repo_url": "https://github.com/example/tidepool", "provider": "github"}
                ],
            },
        }
    }


def test_every_source_with_nothing(make):
    make()
    assert read(INSTR) == {
        "sprint_report": {**NO_DOCUMENT, "sprint_name": None, "made": 0, "sprints": 0},
        "release_summary": NO_DOCUMENT,
        "test_report": {**NO_DOCUMENT, "tests_passed": None, "tests_total": None},
        "burnup": NO_SPRINT,
        "attendance": NO_MEETING,
        "repositories": {"state": "none", "repos": []},
    }


def test_the_newest_sprint_with_a_report_is_the_one_shown(make):
    reports = [
        document("d-2", "sprint_report", "sp-2"),
        document("d-1", "sprint_report", "sp-1", status="final"),
    ]
    make(**HELD | {"project_documents": reports})
    found = read(INSTR, "sprint_report")["sprint_report"]
    assert (found["document_id"], found["sprint_name"], found["state"]) == (
        "d-2",
        "Sprint 2",
        "draft",
    )
    assert (found["made"], found["sprints"]) == (2, 3)


@pytest.mark.parametrize(
    ("scenarios", "passed", "total"),
    [
        ([], None, None),
        ([None, None], None, None),
        (["pass", None], 1, 2),  # one that has not been run has not passed
        (["fail"], 0, 1),
    ],
)
def test_the_test_report_counts_its_scenarios_once_one_has_a_result(make, scenarios, passed, total):
    body = {"scenarios": [scenario(result) for result in scenarios]}
    make(
        **HELD | {"project_document_revisions": [{"document_id": "d-t", "number": 2, "body": body}]}
    )
    found = read(INSTR, "test_report")["test_report"]
    assert (found["tests_passed"], found["tests_total"]) == (passed, total)


def test_a_report_edited_since_it_was_handed_in_shows_what_was_handed_in(make):
    """As staff find it when they open the document: revision 1 failed its one scenario."""
    report = document("d-t", "test_report", status="final", finalized_revision=1)
    make(**HELD | {"project_documents": [report]})
    found = read(INSTR, "test_report")["test_report"]
    assert (found["state"], found["tests_passed"], found["tests_total"]) == ("final", 0, 1)


# --------------------------------------------------------------- the burnup ----


def test_the_burnup_is_none_before_the_first_sprint_starts(make):
    make(**HELD | {"sprints": [sprint(2, "2026-12-11", "2026-12-15")]})
    assert read(INSTR, "burnup")["burnup"] == NO_SPRINT


def test_the_sprints_first_day_is_the_schools(make, clock):
    make(**HELD | {"sprints": [sprint(2, "2026-12-11", "2026-12-15")]})
    clock(datetime(2026, 12, 11, 7, 59, tzinfo=UTC))  # Dec 10, 11:59 PM at the school
    assert read(INSTR, "burnup")["burnup"]["state"] == "none"
    clock(datetime(2026, 12, 11, 8, tzinfo=UTC))
    assert read(INSTR, "burnup")["burnup"]["state"] == "data"


def test_the_burnup_is_in_points_only_when_every_task_has_points(make):
    pointed = [task("s-1", 4, 3, "done"), task("s-2", 6, 5, "todo")]
    make(**HELD | {"tasks": pointed})
    found = read(INSTR, "burnup")["burnup"]
    assert (found["unit"], found["done"], found["total"]) == ("points", 3, 8)
    assert found["days"] == [
        {"day": "2026-12-09", "scope": 3, "completed": 0},
        {"day": "2026-12-10", "scope": 3, "completed": 3},
    ]

    make(**HELD | {"tasks": []})
    assert read(INSTR, "burnup")["burnup"]["unit"] == "hours"


def test_the_burnup_of_a_project_that_counts_hours_is_in_hours(make):
    """As on its board, whatever points its tasks have."""
    pointed = [task("s-1", 4, 3, "done"), task("s-2", 6, 5, "todo")]
    make(progress_unit="hours", **HELD | {"tasks": pointed})
    found = read(INSTR, "burnup")["burnup"]
    assert (found["unit"], found["done"], found["total"]) == ("hours", 4, 10)


def test_a_day_saved_before_hours_were_kept_is_left_out_in_hours(make):
    days = [
        day("sp-2", "2026-12-09", (3, 0), (0, 0)),
        day("sp-2", "2026-12-10", (3, 3), (10, 4)),
    ]
    make(**HELD | {"sprint_burnup_days": days})
    assert [d["day"] for d in read(INSTR, "burnup")["burnup"]["days"]] == ["2026-12-10"]


def test_days_saved_after_the_sprint_ended_are_not_its_burnup(make, clock):
    """The board saves a day whenever it is opened, and its own chart leaves those out too."""
    late = [*HELD["sprint_burnup_days"], day("sp-2", "2026-12-16", (3, 3), (12, 12))]
    make(**HELD | {"sprints": [sprint(2, "2026-12-09", "2026-12-15")], "sprint_burnup_days": late})
    clock(datetime(2026, 12, 20, 20, tzinfo=UTC))
    found = read(INSTR, "burnup")["burnup"]
    assert [d["day"] for d in found["days"]] == ["2026-12-09", "2026-12-10"]
    assert (found["done"], found["total"]) == (4, 10)


# --------------------------------------------------------------- attendance ----


def test_attendance_is_withheld_from_the_review_ta_and_other_tas(make):
    db = make(**HELD)
    for user in (REVIEW_TA, OTHER_TA):
        found = read(user)
        assert found["attendance"] == WITHHELD
        assert found["repositories"]["state"] == "data"
    # Nor when there is none: that would say so.
    assert not any(q["table"] == "attendance" for q in db.queries)
    make()
    assert read(REVIEW_TA, "attendance") == {"attendance": WITHHELD}


def test_attendance_is_given_to_the_instructor_and_the_meeting_ta(make):
    make(**HELD)
    for user in (INSTR, MEETING_TA):
        assert read(user, "attendance")["attendance"]["meetings"] == 3


def test_team_meetings_and_one_off_meetings_are_not_counted(make):
    others = [
        mark(ANA, "present", 1, "one-off"),
        mark(ANA, "present", 1, "team"),
        mark(ANA, "present", 1, None),
    ]
    make(**HELD | {"attendance": others})
    assert read(INSTR, "attendance")["attendance"] == NO_MEETING

    make(**HELD | {"attendance": [*others, mark(ANA, "present", 1)]})
    found = read(INSTR, "attendance")["attendance"]
    assert (found["meetings"], found["by_member"][0]["present"]) == (1, 1)


# ------------------------------------------------------------------ who may ----


def test_a_member_of_the_team_is_refused(make):
    db = make(**HELD)
    for user in (ANA, OUTSIDER):
        refused(lambda user=user: read(user), 403, evidence.STAFF_ONLY)
    assert {q["table"] for q in db.queries} == {"projects", "class_enrollments"}


def test_a_teams_ta_who_is_no_longer_a_class_ta_is_refused(make):
    db = make(**HELD)
    db.rows("class_enrollments")[0]["enrollment_role"] = "student"
    refused(lambda: read(MEETING_TA), 403, evidence.STAFF_ONLY)


def test_a_team_that_does_not_exist_is_404(make):
    make(projects=[])
    refused(lambda: read(INSTR), 404, "Project not found")


# --------------------------------------------------------------- the reading ----


def test_only_the_asked_sources_are_read(make, client):
    db = make(**HELD)

    def ask(sources: str):
        return client.get(
            f"/api/projects/{TEAM}/evidence?sources={sources}",
            headers=header_for("prof@ucsc.edu", sub=INSTR),
        )

    assert list(ask("burnup").json()["evidence"]) == ["burnup"]
    assert db.executes == 2  # the project, and the source
    assert list(ask("repositories,burnup,burnup").json()["evidence"]) == ["repositories", "burnup"]
    assert ask("").json() == {"evidence": {}}
    unknown = ask("burnup,grades")
    assert (unknown.status_code, unknown.json()["detail"]) == (422, evidence.UNKNOWN_SOURCE)


def test_no_token_and_no_has_token_in_repositories(make, monkeypatch):
    selected = []
    make(**HELD)
    query = type(FakeSupabase().table("x"))
    select = query.select

    def spy(self, columns="*", *args, **kwargs):
        selected.append(columns)
        return select(self, columns, *args, **kwargs)

    monkeypatch.setattr(query, "select", spy)
    found = read(INSTR)

    assert set(found["repositories"]["repos"][0]) == {"repo_url", "provider"}
    assert TOKEN not in str(found)
    assert selected
    assert not any("token" in columns or "*" in columns for columns in selected)


def test_reading_evidence_writes_nothing_and_records_no_event(make):
    db = make(**HELD)
    before = copy.deepcopy(db.store)
    read(INSTR)
    assert db.writes() == []
    assert db.store == before
    assert "events" not in db.store


def test_evidence_stays_within_its_budget(make):
    db = make(**HELD)
    read(INSTR)
    assert db.executes == 8  # the project; one read a source, and the test report's body
    db.reset_counter()
    read(MEETING_TA)
    assert db.executes == 9  # and the caller's enrollment
    db.reset_counter()
    read(REVIEW_TA)
    assert db.executes == 8  # but no attendance
