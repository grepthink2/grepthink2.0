"""Planning a team's chat reminders from its schedule (``app.chat.reminders``).

One class at a school on UTC-8 (``Etc/GMT+8``, a fixed offset). The clock is pinned by passing
``now``; the week is Mon Nov 9 to Sun Nov 15, 2026.

* Alpha (P1), connected: Tuesday 3 PM slot (23:00 UTC), a team meeting Tue 6 PM (02:00 UTC Wed),
  final review Thu 2 PM (22:00 UTC), Sprint 4 from Mon Nov 9 to Sun Nov 22.
* Beta (P2), connected: Wednesday 10 AM slot.
* Gamma (P3): not connected.
* A published TSR due at the end of Friday Nov 13 (08:00 UTC Sat), and a draft.
"""

from __future__ import annotations

from datetime import UTC, datetime, timedelta
from zoneinfo import ZoneInfo

import pytest

from app.chat import reminders
from app.chat.reminders import Reminder
from app.config import settings
from tests.chat_support import connection, register_stub, stub_connection
from tests.fake_supabase import FakeSupabase

ZONE = ZoneInfo("Etc/GMT+8")
SCHOOL = "00000000-0000-4000-8000-0000000000e8"
INSTR = "10000000-0000-0000-0000-000000000001"
CLASS = "c0000000-0000-0000-0000-000000000001"
CLASS2 = "c0000000-0000-0000-0000-000000000002"
CLASS3 = "c0000000-0000-0000-0000-000000000003"
P1, P2, P3 = (f"d0000000-0000-0000-0000-00000000000{i}" for i in (1, 2, 3))
P9 = "d0000000-0000-0000-0000-000000000009"  # a team of the other class
SLOT1, SLOT2 = (f"e0000000-0000-0000-0000-00000000000{i}" for i in (1, 2))
TM1 = "e1000000-0000-0000-0000-000000000001"
TSR, DRAFT = "a0000000-0000-0000-0000-000000000001", "a0000000-0000-0000-0000-000000000002"
SPRINT = "50000000-0000-0000-0000-000000000004"
APP = "https://app.example.org"


def utc(*args) -> datetime:
    return datetime(*args, tzinfo=UTC)


def school(*args) -> datetime:
    """A wall-clock time at the school, as an instant."""
    return datetime(*args, tzinfo=ZONE).astimezone(UTC)


@pytest.fixture(autouse=True)
def _settings(monkeypatch):
    from app.institutions import controller as institutions

    row = {"id": SCHOOL, "name": "Test U", "timezone": "Etc/GMT+8", "email_domains": []}
    monkeypatch.setattr(institutions, "_cache", (float("inf"), [row]))
    monkeypatch.setattr(settings, "FRONTEND_URL", APP)
    monkeypatch.setattr(settings, "DISCORD_CLIENT_ID", "client-123")
    monkeypatch.setattr(settings, "DISCORD_CLIENT_SECRET", "client-secret-456")
    monkeypatch.setattr(settings, "CHAT_REMINDERS", frozenset({"discord"}))


def _meeting_item(kind="ta_meeting", start=utc(2026, 11, 10, 23), **fields) -> dict:
    """A ``team_items`` item for P1."""
    item = {
        "id": f"{kind}:x",
        "kind": kind,
        "title": "TA meeting",
        "starts_at": start.isoformat(),
        "ends_at": (start + timedelta(minutes=30)).isoformat(),
        "all_day": False,
        "project_id": P1,
        "location": "E2-506",
        "zoom_url": "https://ucsc.zoom.us/j/1",
        "source": {"id": SLOT1, "day_of_week": "tuesday", "start_time": "15:00:00"},
    }
    return {**item, **fields}


def _assignment(**fields) -> dict:
    return {
        "id": TSR,
        "Title": "TSR 4",
        "assignment_type": "tsr",
        "due_at": "2026-11-14T08:00:00+00:00",  # midnight after Fri Nov 13 at the school
        "open_date": "2026-11-09",
        **fields,
    }


# ----------------------------------------------------------- meetings ----


def test_meeting_is_due_an_hour_before_and_expires_at_its_start():
    start = utc(2026, 11, 10, 23)

    [reminder] = reminders.item_reminders(_meeting_item(start=start), ZONE)

    assert reminder == Reminder(
        project_id=P1,
        kind="ta_meeting",
        dedupe_key=f"ta_meeting:{P1}:{SLOT1}:2026-11-10T23:00:00+00:00:hour",
        due_at=start - timedelta(hours=1),
        expires_at=start,
        payload={
            "which": "hour",
            "title": "TA meeting",
            "starts_at": "2026-11-10T23:00:00+00:00",
            "location": "E2-506",
            "zoom_url": "https://ucsc.zoom.us/j/1",
            "link": f"{APP}/app/projects/{P1}",
            "source": {"id": SLOT1, "day_of_week": "tuesday", "start_time": "15:00:00"},
        },
    )


def test_a_team_meeting_carries_its_own_title_and_id():
    item = _meeting_item(
        "meeting",
        start=utc(2026, 11, 11, 2),
        title="Sprint planning",
        source={"id": TM1, "scheduled_at": "2026-11-11T02:00:00+00:00"},
    )

    [reminder] = reminders.item_reminders(item, ZONE)

    assert reminder.kind == "meeting"
    assert reminder.dedupe_key == f"meeting:{P1}:{TM1}:2026-11-11T02:00:00+00:00:hour"
    assert reminder.payload["title"] == "Sprint planning"
    assert reminder.payload["source"] == {"id": TM1, "scheduled_at": "2026-11-11T02:00:00+00:00"}


def test_meeting_made_twenty_minutes_before_is_open_now():
    start = utc(2026, 11, 10, 23)
    found = reminders.item_reminders(_meeting_item(start=start), ZONE)
    now = start - timedelta(minutes=20)  # its hour began 40 minutes ago

    assert found[0].due_at < now < found[0].expires_at
    assert reminders.open_now(found, now) == found


def test_a_meeting_is_open_ten_minutes_before_its_hour_and_no_sooner():
    start = utc(2026, 11, 10, 23)
    found = reminders.item_reminders(_meeting_item(start=start), ZONE)

    assert reminders.PLAN_AHEAD.total_seconds() == 600
    assert reminders.open_now(found, start - timedelta(minutes=70)) == found
    assert reminders.open_now(found, start - timedelta(minutes=71)) == []


def test_meeting_that_started_is_not_open():
    start = utc(2026, 11, 10, 23)
    found = reminders.item_reminders(_meeting_item(start=start), ZONE)

    assert reminders.open_now(found, start) == []
    assert reminders.open_now(found, start + timedelta(minutes=5)) == []


def test_moved_meeting_has_a_new_key():
    before = reminders.item_reminders(_meeting_item(start=utc(2026, 11, 10, 23)), ZONE)
    after = reminders.item_reminders(_meeting_item(start=utc(2026, 11, 11, 0)), ZONE)

    assert before[0].dedupe_key != after[0].dedupe_key


def test_final_review_has_a_day_before_and_an_hour_before():
    start = utc(2026, 11, 12, 22)  # Thu 2 PM at the school
    item = _meeting_item(
        "final_review",
        start=start,
        title="Final review",
        location=None,
        zoom_url="https://zoom.example/reviews",
        source={"project_id": P1, "final_review_at": "2026-11-12T22:00:00+00:00"},
    )

    day, hour = sorted(reminders.item_reminders(item, ZONE), key=lambda r: r.due_at)

    assert day.dedupe_key == f"final_review:{P1}:{P1}:2026-11-12T22:00:00+00:00:day"
    assert (day.due_at, day.expires_at) == (school(2026, 11, 11, 9), school(2026, 11, 11, 21))
    assert day.payload["which"] == "day"
    assert hour.dedupe_key == f"final_review:{P1}:{P1}:2026-11-12T22:00:00+00:00:hour"
    assert (hour.due_at, hour.expires_at) == (start - timedelta(hours=1), start)
    assert hour.payload == {
        "which": "hour",
        "title": "Final review",
        "starts_at": "2026-11-12T22:00:00+00:00",
        "location": None,
        "zoom_url": "https://zoom.example/reviews",
        "link": f"{APP}/app/projects/{P1}",
        "source": {"project_id": P1, "final_review_at": "2026-11-12T22:00:00+00:00"},
    }


def test_a_review_early_in_the_school_day_is_still_reminded_the_local_day_before():
    # Fri 00:30 at the school is Fri 08:30 UTC: "the day before" is Thursday at the school.
    start = school(2026, 11, 13, 0, 30)
    item = _meeting_item(
        "final_review", start=start, source={"project_id": P1, "final_review_at": start.isoformat()}
    )

    day = next(r for r in reminders.item_reminders(item, ZONE) if r.payload["which"] == "day")

    assert day.due_at == school(2026, 11, 12, 9)


# ------------------------------------------------------------ sprints ----


def _sprint_item(edge: str, day: str) -> dict:
    midnight = datetime.fromisoformat(day).replace(tzinfo=ZONE).astimezone(UTC)
    return {
        "id": f"sprint:{SPRINT}:{edge}",
        "kind": "sprint",
        "title": "Sprint 4",
        "starts_at": midnight.isoformat(),
        "ends_at": None,
        "all_day": True,
        "date": day,
        "sprint": {"name": "Sprint 4", "edge": edge},
        "project_id": P1,
        "source": {"id": SPRINT, ("starts_at" if edge == "start" else "ends_at"): day},
    }


def test_sprint_start_and_end_are_two_reminders_at_9am():
    [start] = reminders.item_reminders(_sprint_item("start", "2026-11-09"), ZONE)
    [end] = reminders.item_reminders(_sprint_item("end", "2026-11-22"), ZONE)

    assert start == Reminder(
        project_id=P1,
        kind="sprint",
        dedupe_key=f"sprint:{P1}:{SPRINT}:2026-11-09T08:00:00+00:00:start",
        due_at=school(2026, 11, 9, 9),
        expires_at=school(2026, 11, 9, 21),
        payload={
            "name": "Sprint 4",
            "edge": "start",
            "link": f"{APP}/app/projects/{P1}/board",
            "source": {"id": SPRINT, "starts_at": "2026-11-09"},
        },
    )
    assert end.dedupe_key == f"sprint:{P1}:{SPRINT}:2026-11-22T08:00:00+00:00:end"
    assert (end.due_at, end.expires_at) == (school(2026, 11, 22, 9), school(2026, 11, 22, 21))
    assert end.payload["edge"] == "end"


def test_an_item_of_another_kind_or_with_no_start_has_no_reminder():
    assert reminders.item_reminders({"kind": "office_hours", "project_id": P1}, ZONE) == []
    assert reminders.item_reminders({"kind": "deadline", "project_id": P1}, ZONE) == []
    assert reminders.item_reminders(_meeting_item(starts_at="not a time"), ZONE) == []
    assert reminders.item_reminders(_meeting_item(starts_at=None), ZONE) == []
    assert reminders.item_reminders(_meeting_item(project_id=None), ZONE) == []


# ---------------------------------------------------------- deadlines ----


def test_deadline_at_midnight_is_due_9am_that_day_until_9pm():
    now = school(2026, 11, 13, 8)

    one, two = reminders.deadline_reminders(_assignment(), [P1, P2], ZONE, now)

    assert one == Reminder(
        project_id=P1,
        kind="deadline",
        dedupe_key=f"deadline:{P1}:{TSR}:2026-11-14T08:00:00+00:00:morning",
        due_at=school(2026, 11, 13, 9),
        expires_at=school(2026, 11, 13, 21),  # 9 PM, not two hours before midnight
        payload={
            "title": "TSR 4",
            "closes_at": "2026-11-14T08:00:00+00:00",
            "link": f"{APP}/app/assignments/{TSR}",
            "source": {"id": TSR, "due_at": "2026-11-14T08:00:00+00:00"},
        },
    )
    assert two.project_id == P2
    assert two.dedupe_key == f"deadline:{P2}:{TSR}:2026-11-14T08:00:00+00:00:morning"


def test_deadline_closing_at_10am_is_due_9am_the_day_before():
    closes = school(2026, 11, 13, 10)

    [reminder] = reminders.deadline_reminders(
        _assignment(due_at=closes.isoformat()), [P1], ZONE, school(2026, 11, 12, 8)
    )

    assert reminder.due_at == school(2026, 11, 12, 9)
    assert reminder.expires_at == school(2026, 11, 12, 21)


def test_a_deadline_closing_at_noon_stops_two_hours_before_it_closes():
    closes = school(2026, 11, 13, 12)

    [reminder] = reminders.deadline_reminders(
        _assignment(due_at=closes.isoformat()), [P1], ZONE, school(2026, 11, 13, 8)
    )

    assert (reminder.due_at, reminder.expires_at) == (
        school(2026, 11, 13, 9),
        school(2026, 11, 13, 10),
    )


def test_deadline_not_yet_open_or_draft_has_no_reminder():
    now = school(2026, 11, 13, 9)

    assert reminders.deadline_reminders(_assignment(open_date="2026-11-14"), [P1], ZONE, now) == []
    assert reminders.deadline_reminders(_assignment(status="draft"), [P1], ZONE, now) == []
    assert reminders.deadline_reminders(_assignment(due_at=None), [P1], ZONE, now) == []
    assert reminders.deadline_reminders(_assignment(), [], ZONE, now) == []
    # Opened this morning, no open date at all, and any type: each counts.
    assert reminders.deadline_reminders(_assignment(open_date="2026-11-13"), [P1], ZONE, now)
    assert reminders.deadline_reminders(_assignment(open_date=None), [P1], ZONE, now)
    assert reminders.deadline_reminders(_assignment(assignment_type="other"), [P1], ZONE, now)


def test_a_moved_deadline_has_a_new_key():
    now = school(2026, 11, 13, 9)
    [before] = reminders.deadline_reminders(_assignment(), [P1], ZONE, now)
    [after] = reminders.deadline_reminders(
        _assignment(due_at="2026-11-15T08:00:00+00:00"), [P1], ZONE, now
    )

    assert before.dedupe_key != after.dedupe_key


# ----------------------------------------------------------- the plan ----


def _slot(sid, pid, day, at):
    return {
        "id": sid,
        "class_id": CLASS,
        "project_id": pid,
        "kind": "ta_meeting",
        "cadence": "weekly",
        "sequence": 1,
        "day_of_week": day,
        "start_time": at,
        "duration_minutes": 30,
        "zoom_url": "https://ucsc.zoom.us/j/1",
        "location": "E2-506",
        "created_at": "2026-09-20T18:00:00+00:00",
    }


def _class(class_id=CLASS, **fields) -> dict:
    return {
        "id": class_id,
        "created_by": INSTR,
        "status": "active",
        "term": "fall",
        "start_date": "2026-09-28",
        "end_date": "2026-12-04",
        "institution_id": SCHOOL,
        "meetings_per_week": 1,
        "meeting_duration_minutes": 30,
        "review_zoom_url": "https://zoom.example/reviews",
        "sprints_start_on": None,
        "sprint_count": None,
        "sprint_frequency": None,
        **fields,
    }


@pytest.fixture
def db(monkeypatch):
    fake = FakeSupabase(
        relations={
            ("projects", "project_members"): ("id", "project_id", True),
            ("chat_connections", "projects"): ("project_id", "id", False),
        },
        classes=[_class()],
        projects=[
            {
                "id": P1,
                "class_id": CLASS,
                "name": "Alpha",
                "assigned_ta_id": None,
                "final_review_at": "2026-11-12T22:00:00+00:00",
            },
            {
                "id": P2,
                "class_id": CLASS,
                "name": "Beta",
                "assigned_ta_id": None,
                "final_review_at": None,
            },
            {
                "id": P3,
                "class_id": CLASS,
                "name": "Gamma",
                "assigned_ta_id": None,
                "final_review_at": "2026-11-12T22:00:00+00:00",
            },
        ],
        project_members=[],
        project_review_tas=[],
        meetings=[
            _slot(SLOT1, P1, "tuesday", "15:00:00"),
            _slot(SLOT2, P2, "wednesday", "10:00:00"),
            {
                "id": TM1,
                "class_id": CLASS,
                "project_id": P1,
                "kind": "team_meeting",
                "cadence": "once",
                "title": "Sprint planning",
                "scheduled_at": "2026-11-11T02:00:00+00:00",
                "duration_minutes": 60,
                "location": "BE 312",
                "zoom_url": None,
                "note": None,
                "created_by": INSTR,
            },
        ],
        assignments=[
            {**_assignment(), "class_id": CLASS, "status": "publish"},
            {**_assignment(id=DRAFT, Title="TSR 5"), "class_id": CLASS, "status": "draft"},
        ],
        sprints=[
            {
                "id": SPRINT,
                "project_id": P1,
                "name": "Sprint 4",
                "starts_at": "2026-11-09",
                "ends_at": "2026-11-22",
            }
        ],
        chat_connections=[connection(P1), connection(P2, channel_id="2200000000000000009")],
        chat_posts=[],
    )
    monkeypatch.setattr("app.core.db.service_client", fake, raising=False)
    return fake


def _keys(db: FakeSupabase) -> set[str]:
    return {row["dedupe_key"] for row in db.rows("chat_posts")}


def _which(db: FakeSupabase) -> set[tuple[str, str]]:
    """(team, kind:which) of every queued row."""
    return {
        (
            row["project_id"],
            row["dedupe_key"].split(":", 1)[0] + ":" + row["dedupe_key"].rsplit(":", 1)[1],
        )
        for row in db.rows("chat_posts")
    }


def test_plan_queues_what_opens_in_the_next_ten_minutes(db):
    # Tue 2:05 PM at the school: Alpha's 3 PM TA meeting is inside its hour. Its 6 PM team meeting,
    # Thursday's review and Friday's deadline are not open yet, and Beta meets tomorrow.
    assert reminders.plan_due(db, school(2026, 11, 10, 14, 5)).inserted == 1

    [row] = db.rows("chat_posts")
    assert row == {
        "id": row["id"],
        "project_id": P1,
        "provider": "discord",
        "kind": "ta_meeting",
        "dedupe_key": f"ta_meeting:{P1}:{SLOT1}:2026-11-10T23:00:00+00:00:hour",
        "due_at": "2026-11-10T22:00:00+00:00",
        "expires_at": "2026-11-10T23:00:00+00:00",
        "status": "pending",
        "attempts": 0,
        "payload": {
            "which": "hour",
            "title": "TA meeting",
            "starts_at": "2026-11-10T23:00:00+00:00",
            "location": "E2-506",
            "zoom_url": "https://ucsc.zoom.us/j/1",
            "link": f"{APP}/app/projects/{P1}",
            "source": {"id": SLOT1, "day_of_week": "tuesday", "start_time": "15:00:00"},
        },
    }


def test_plan_queues_each_kind_in_its_window(db):
    reminders.plan_due(db, school(2026, 11, 9, 8, 55))  # Mon: Sprint 4 starts today
    assert _which(db) == {(P1, "sprint:start")}

    reminders.plan_due(db, school(2026, 11, 10, 16, 55))  # Tue: the 6 PM team meeting
    assert (P1, "meeting:hour") in _which(db)

    reminders.plan_due(
        db, school(2026, 11, 11, 9, 30)
    )  # Wed: Beta's 10 AM, Alpha's review tomorrow
    assert {(P2, "ta_meeting:hour"), (P1, "final_review:day")} <= _which(db)

    reminders.plan_due(db, school(2026, 11, 12, 13, 30))  # Thu: the review at 2 PM
    assert (P1, "final_review:hour") in _which(db)

    reminders.plan_due(db, school(2026, 11, 13, 12))  # Fri: the TSR closes tonight, for both teams
    assert {(P1, "deadline:morning"), (P2, "deadline:morning")} <= _which(db)
    assert all(row["project_id"] != P3 for row in db.rows("chat_posts"))  # Gamma is not connected
    assert DRAFT not in "".join(_keys(db))


def test_nothing_is_queued_after_its_window(db):
    assert reminders.plan_due(db, school(2026, 11, 13, 21, 1)).inserted == 0  # Fri, past 9 PM
    assert db.rows("chat_posts") == []


def test_plan_twice_inserts_once(db):
    now = school(2026, 11, 10, 14, 5)

    assert reminders.plan_due(db, now).inserted == 1
    assert reminders.plan_due(db, now + timedelta(minutes=5)).inserted == 0
    assert len(db.rows("chat_posts")) == 1


def test_plan_skips_archived_classes_broken_connections_and_off_toggles(db):
    now = school(2026, 11, 10, 14, 5)

    db.rows("chat_connections")[0]["remind_ta_meetings"] = False
    assert reminders.plan_due(db, now).inserted == 0

    db.rows("chat_connections")[0].update(remind_ta_meetings=True, state="broken")
    assert reminders.plan_due(db, now).inserted == 0

    db.rows("chat_connections")[0]["state"] = "active"
    db.rows("classes")[0]["status"] = "archived"
    assert reminders.plan_due(db, now).inserted == 0
    assert db.rows("chat_posts") == []

    db.rows("classes")[0]["status"] = "active"
    assert reminders.plan_due(db, now).inserted == 1


def test_an_off_toggle_drops_only_its_kind(db):
    db.rows("chat_connections")[0]["remind_deadlines"] = False

    reminders.plan_due(db, school(2026, 11, 13, 12))

    assert _which(db) == {(P2, "deadline:morning")}


def test_plan_round_trips(db):
    now = school(2026, 11, 10, 14, 5)

    reminders.plan_due(db, now)

    # The connections, their classes, the class's five reads and its teams' sprints, one insert,
    # and one update that puts back what was skipped.
    assert [f"{q['table']}:{q['op']}" for q in db.queries][:2] == [
        "chat_connections:select",
        "classes:select",
    ]
    assert [f"{q['table']}:{q['op']}" for q in db.queries][-2:] == [
        "chat_posts:upsert",
        "chat_posts:update",
    ]
    assert db.executes == 2 + 6 + 2


def test_plan_with_no_connection_is_one_read(db):
    db.rows("chat_connections").clear()

    assert reminders.plan_due(db, school(2026, 11, 10, 14, 5)).inserted == 0
    assert db.executes == 1


def test_plan_with_nothing_due_writes_nothing(db):
    assert reminders.plan_due(db, school(2026, 11, 10, 3)).inserted == 0  # Tue 3 AM

    assert all(q["table"] != "chat_posts" for q in db.queries)


def test_plan_reads_each_class_once_whatever_its_teams(db):
    db.rows("classes").append(_class(CLASS2))
    db.rows("projects").append(
        {
            "id": P9,
            "class_id": CLASS2,
            "name": "Nine",
            "assigned_ta_id": None,
            "final_review_at": None,
        }
    )
    db.rows("meetings").append(
        {
            **_slot("e0000000-0000-0000-0000-000000000009", P9, "tuesday", "15:00:00"),
            "class_id": CLASS2,
        }
    )
    db.rows("chat_connections").append(connection(P9, channel_id="2200000000000000099"))

    assert reminders.plan_due(db, school(2026, 11, 10, 14, 5)).inserted == 2

    assert {row["project_id"] for row in db.rows("chat_posts")} == {P1, P9}
    assert db.executes == 2 + 6 * 2 + 2


def _three_classes(db):
    """Two more classes, each with one connected team that meets Tuesday at 3 PM."""
    for n, class_id in ((7, CLASS2), (8, CLASS3)):
        team = f"d0000000-0000-0000-0000-00000000000{n}"
        db.rows("classes").append(_class(class_id))
        db.rows("projects").append(
            {
                "id": team,
                "class_id": class_id,
                "name": f"Team {n}",
                "assigned_ta_id": None,
                "final_review_at": None,
            }
        )
        db.rows("meetings").append(
            {
                **_slot(f"e0000000-0000-0000-0000-00000000000{n}", team, "tuesday", "15:00:00"),
                "class_id": class_id,
            }
        )
        db.rows("chat_connections").append(connection(team, channel_id=f"220000000000000000{n}"))


def _class_of(db: FakeSupabase, row: dict) -> str:
    return next(p["class_id"] for p in db.rows("projects") if p["id"] == row["project_id"])


def _ticking(monkeypatch, start: float = 0.0):
    """The budget clock, one second later each time it is read."""
    from app.outbox import controller as outbox

    ticks = iter(range(int(start), 10_000))
    monkeypatch.setattr(outbox, "_monotonic", lambda: float(next(ticks)))


def test_plan_answers_that_it_finished_and_what_it_queued(db):
    result = reminders.plan_due(db, school(2026, 11, 10, 14, 5))

    assert (result.inserted, result.revived, result.queued, result.finished) == (1, 0, 1, True)


def test_plan_reads_nothing_once_its_time_is_up(db, monkeypatch):
    from app.outbox import controller as outbox

    monkeypatch.setattr(outbox, "_monotonic", lambda: 100.0)

    result = reminders.plan_due(db, school(2026, 11, 10, 14, 5), stop_at=99.0)

    assert (result.queued, result.finished) == (0, False)
    assert db.executes == 0


def test_a_plan_cut_short_keeps_what_it_found_and_says_it_did_not_finish(db, monkeypatch):
    _three_classes(db)
    _ticking(monkeypatch)  # read at the start (0), then before each class (1, 2, 3)

    result = reminders.plan_due(db, school(2026, 11, 10, 14, 5), stop_at=1.5)

    assert (result.inserted, result.finished) == (1, False)  # one class, then the time was up
    assert len(db.rows("chat_posts")) == 1


def test_a_plan_with_time_for_every_class_finishes(db, monkeypatch):
    _three_classes(db)
    _ticking(monkeypatch)

    result = reminders.plan_due(db, school(2026, 11, 10, 14, 5), stop_at=1000.0)

    assert (result.inserted, result.finished) == (3, True)


def test_each_minute_starts_with_another_class_so_every_class_is_planned(db, monkeypatch):
    _three_classes(db)
    first = []
    for minute in range(3):
        _ticking(monkeypatch)
        before = len(db.rows("chat_posts"))
        result = reminders.plan_due(db, school(2026, 11, 10, 14, 5 + minute), stop_at=1.5)
        assert result.finished is False
        new = db.rows("chat_posts")[before:]
        first.append(_class_of(db, new[0]) if new else None)

    # Each run had time for one class only, and each began with a different one.
    assert sorted(first) == sorted([CLASS, CLASS2, CLASS3])
    assert {_class_of(db, row) for row in db.rows("chat_posts")} == {CLASS, CLASS2, CLASS3}


def test_the_first_class_follows_the_minute_whichever_process_asks(db, monkeypatch):
    _three_classes(db)
    now = school(2026, 11, 10, 14, 5)
    expected = sorted([CLASS, CLASS2, CLASS3])[int(now.timestamp() // 60) % 3]
    _ticking(monkeypatch)

    reminders.plan_due(db, now, stop_at=1.5)

    assert [_class_of(db, row) for row in db.rows("chat_posts")] == [expected]


# ------------------------------------------------- skipped, then valid again ----


def _queued_row(db: FakeSupabase) -> dict:
    [row] = db.rows("chat_posts")
    return row


def test_a_row_skipped_while_broken_is_put_back_once_the_team_reconnects(db):
    now = school(2026, 11, 10, 14, 5)
    reminders.plan_due(db, now)
    # Discord answered 404: the connection broke and its queue was skipped.
    db.rows("chat_connections")[0]["state"] = "broken"
    _queued_row(db).update(
        status="skipped", last_error="connection_broken", locked_until="2026-11-10T22:06:00+00:00"
    )

    assert reminders.plan_due(db, now + timedelta(minutes=5)).queued == 0  # still broken
    assert _queued_row(db)["status"] == "skipped"

    db.rows("chat_connections")[0]["state"] = "active"  # connected again, inside the window
    result = reminders.plan_due(db, now + timedelta(minutes=10))

    assert (result.inserted, result.revived, result.queued) == (0, 1, 1)
    row = _queued_row(db)
    assert (row["status"], row["last_error"], row["locked_until"]) == ("pending", None, None)


def test_a_row_skipped_for_an_off_toggle_is_put_back_when_it_is_on_again(db):
    now = school(2026, 11, 10, 14, 5)
    reminders.plan_due(db, now)
    db.rows("chat_connections")[0]["remind_ta_meetings"] = False
    _queued_row(db).update(status="skipped", last_error="toggle_off")

    assert reminders.plan_due(db, now + timedelta(minutes=5)).revived == 0
    assert _queued_row(db)["status"] == "skipped"

    db.rows("chat_connections")[0]["remind_ta_meetings"] = True
    assert reminders.plan_due(db, now + timedelta(minutes=10)).revived == 1
    assert _queued_row(db)["status"] == "pending"


@pytest.mark.parametrize("status", ["sent", "failed", "sending", "pending"])
def test_only_a_skipped_row_is_put_back(db, status):
    now = school(2026, 11, 10, 14, 5)
    reminders.plan_due(db, now)
    _queued_row(db).update(status=status, last_error="http_400", locked_until="x", attempts=3)
    before = dict(_queued_row(db))

    result = reminders.plan_due(db, now + timedelta(minutes=5))

    assert (result.inserted, result.revived) == (0, 0)
    assert _queued_row(db) == before


def test_a_row_skipped_after_its_window_is_not_produced_so_not_put_back(db):
    now = school(2026, 11, 10, 14, 5)
    reminders.plan_due(db, now)
    _queued_row(db).update(status="skipped", last_error="expired")

    result = reminders.plan_due(db, school(2026, 11, 10, 15, 0))  # the meeting has started

    assert result.queued == 0
    assert (_queued_row(db)["status"], _queued_row(db)["last_error"]) == ("skipped", "expired")


def test_another_teams_skipped_row_is_left_alone(db):
    now = school(2026, 11, 10, 14, 5)
    reminders.plan_due(db, now)
    db.rows("chat_posts").append(
        {
            "id": "other",
            "project_id": P3,
            "kind": "ta_meeting",
            "dedupe_key": f"ta_meeting:{P3}:x:2026-11-10T23:00:00+00:00:hour",
            "status": "skipped",
            "last_error": "not_connected",
        }
    )

    reminders.plan_due(db, now + timedelta(minutes=5))

    assert db.rows("chat_posts")[-1]["status"] == "skipped"


def test_the_keys_to_put_back_are_asked_for_a_hundred_at_a_time(db, monkeypatch):
    found = [
        Reminder(
            project_id=P1,
            kind="deadline",
            dedupe_key=f"deadline:{P1}:{n}",
            due_at=school(2026, 11, 10, 9),
            expires_at=school(2026, 11, 10, 21),
            payload={},
        )
        for n in range(250)
    ]
    monkeypatch.setattr(
        reminders, "_class_reminders", lambda *_a, **_k: [("discord", r) for r in found]
    )
    db.rows("chat_posts").extend(
        {
            "id": f"row-{n}",
            "project_id": P1,
            "provider": "discord",
            "dedupe_key": r.dedupe_key,
            "status": "skipped",
        }
        for n, r in enumerate(found)
    )

    result = reminders.plan_due(db, school(2026, 11, 10, 14, 5))

    assert (result.inserted, result.revived) == (0, 250)
    updates = [q for q in db.queries if q["table"] == "chat_posts" and q["op"] == "update"]
    assert len(updates) == 3
    assert all(
        len(value) <= 100
        for q in updates
        for column, _op, value in q["filters"]
        if column == "dedupe_key"
    )


# ------------------------------------------------------------ two services ----


@pytest.fixture
def stub(monkeypatch):
    monkeypatch.setattr(settings, "CHAT_REMINDERS", frozenset({"discord", "slack"}))
    return register_stub(monkeypatch)


def _by_service(db: FakeSupabase) -> list[tuple[str, str]]:
    return sorted((row["provider"], row["project_id"]) for row in db.rows("chat_posts"))


def test_a_team_on_two_services_gets_each_reminder_once_for_each(db, stub):
    db.rows("chat_connections").append(stub_connection(P1))
    now = school(2026, 11, 10, 14, 5)

    assert reminders.plan_due(db, now).inserted == 2
    assert reminders.plan_due(db, now + timedelta(minutes=5)).queued == 0

    assert _by_service(db) == [("discord", P1), ("slack", P1)]
    assert len(_keys(db)) == 1  # one reminder, one key, a row for each service


def test_a_second_service_adds_no_read_to_a_class(db, stub):
    now = school(2026, 11, 10, 14, 5)
    reminders.plan_due(db, now)
    alone = [q["table"] for q in db.queries if q["op"] == "select"]

    db.rows("chat_posts").clear()
    db.reset_counter()
    db.rows("chat_connections").append(stub_connection(P1))
    reminders.plan_due(db, now)

    assert [q["table"] for q in db.queries if q["op"] == "select"] == alone


def test_a_toggle_belongs_to_one_service(db, stub):
    db.rows("chat_connections").append(stub_connection(P1, remind_ta_meetings=False))

    reminders.plan_due(db, school(2026, 11, 10, 14, 5))

    assert _by_service(db) == [("discord", P1)]


@pytest.mark.parametrize("why", ["not named", "not configured"])
def test_a_service_that_does_not_post_is_not_planned_and_the_other_is(db, stub, monkeypatch, why):
    db.rows("chat_connections").append(stub_connection(P1))
    if why == "not named":
        monkeypatch.setattr(settings, "CHAT_REMINDERS", frozenset({"discord"}))
    else:
        stub.on = False

    reminders.plan_due(db, school(2026, 11, 10, 14, 5))

    assert _by_service(db) == [("discord", P1)]


def test_with_no_service_posting_nothing_is_read(db, monkeypatch):
    monkeypatch.setattr(settings, "CHAT_REMINDERS", frozenset())

    assert reminders.plan_due(db, school(2026, 11, 10, 14, 5)) == reminders.Planned()
    assert db.executes == 0


def test_a_skipped_row_is_put_back_for_its_own_service_only(db, stub):
    db.rows("chat_connections").append(stub_connection(P1))
    now = school(2026, 11, 10, 14, 5)
    reminders.plan_due(db, now)
    for row in db.rows("chat_posts"):
        row.update(status="skipped", last_error="connection_broken")
    db.rows("chat_connections")[0]["state"] = "broken"  # Discord's; the other is active again

    assert reminders.plan_due(db, now + timedelta(minutes=5)).revived == 1
    assert {r["provider"]: r["status"] for r in db.rows("chat_posts")} == {
        "discord": "skipped",
        "slack": "pending",
    }
