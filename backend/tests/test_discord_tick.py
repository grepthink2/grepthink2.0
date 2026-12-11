"""The Discord steps of the dispatch tick (``app.discord.tick``), and that neither they nor the
email producers can stop the other."""

from __future__ import annotations

from datetime import datetime

import httpx
import pytest

from app.config import settings
from app.core.errors import DatabaseError
from app.discord import posts, reminders, tick
from app.discord.reminders import Planned
from app.outbox import controller as outbox
from app.outbox import producing
from tests.discord_support import Discord, connection
from tests.fake_supabase import FakeSupabase
from tests.outbox_support import claim_function
from tests.test_discord_posts import CLASS, NOW, P1, SLOT, post

NOW_UTC = NOW


class _Clock:
    """What the outbox reads as the time (``tests.outbox_support.Clock``'s two methods)."""

    def __init__(self):
        self.mono = 1000.0

    def now(self) -> datetime:
        return NOW_UTC

    def monotonic(self) -> float:
        return self.mono


@pytest.fixture(autouse=True)
def _settings(monkeypatch):
    for name, value in {
        "DISCORD_CLIENT_ID": "client-123",
        "DISCORD_CLIENT_SECRET": "client-secret-456",
        "DISCORD_REMINDERS": True,
        "FRONTEND_URL": "https://app.example.org",
        "EMAIL_DEADLINE_REMINDERS": False,
        "EMAIL_MESSAGE_DIGESTS": False,
    }.items():
        monkeypatch.setattr(settings, name, value)
    monkeypatch.setattr("app.assignments.deadlines.now_utc", lambda: NOW_UTC)
    producing.forget_runs()
    yield
    producing.forget_runs()


@pytest.fixture
def clock(monkeypatch) -> _Clock:
    clock = _Clock()
    monkeypatch.setattr(outbox, "_now", clock.now)
    monkeypatch.setattr(outbox, "_monotonic", clock.monotonic)
    return clock


@pytest.fixture
def db(monkeypatch, clock):
    fake = FakeSupabase(
        relations={
            ("discord_connections", "projects"): ("project_id", "id", False),
            ("projects", "classes"): ("class_id", "id", False),
            ("projects", "project_members"): ("id", "project_id", True),
        },
        classes=[{"id": CLASS, "status": "active", "institution_id": None}],
        projects=[{"id": P1, "class_id": CLASS, "final_review_at": None}],
        project_members=[],
        project_review_tas=[],
        meetings=[
            {
                "id": SLOT,
                "class_id": CLASS,
                "project_id": P1,
                "kind": "ta_meeting",
                "cadence": "weekly",
                "day_of_week": "tuesday",
                "start_time": "15:00:00",
                "scheduled_at": None,
            }
        ],
        assignments=[],
        sprints=[],
        discord_connections=[connection(P1)],
        discord_posts=[],
        email_outbox=[],
        email_suppressions=[],
        email_preferences=[],
        notifications=[],
        pending_invite_jobs=[],
    )
    fake.rpcs["claim_email_outbox"] = claim_function(fake, clock)
    monkeypatch.setattr("app.core.db.service_client", fake, raising=False)
    return fake


@pytest.fixture
def discord(monkeypatch) -> Discord:
    return Discord(monkeypatch)


def _run(db, clock, budget: float = 30.0) -> dict:
    return tick.run(db, clock.mono + budget)


def test_a_tick_delivers_then_plans_each_inside_its_share_of_the_time(
    db, clock, discord, monkeypatch
):
    order = []

    def deliver(client, now, *, max_posts, stop_at):
        order.append(("deliver", now, stop_at))
        return 2

    def plan(client, now, *, stop_at):
        order.append(("plan", now, stop_at))
        return Planned(inserted=3, revived=1)

    monkeypatch.setattr(posts, "deliver_due", deliver)
    monkeypatch.setattr(reminders, "plan_due", plan)

    assert _run(db, clock) == {"discord_planned": 4, "discord_posted": 2}

    # Delivery first, with half of the steps' two seconds; planning until the two are up.
    assert order == [
        ("deliver", NOW_UTC, 1000.0 + tick.TICK_SECONDS / 2),
        ("plan", NOW_UTC, 1000.0 + tick.TICK_SECONDS),
    ]


def test_what_one_tick_plans_the_next_tick_posts(db, clock, discord, monkeypatch):
    def plan(client, now, *, stop_at):
        client.table("discord_posts").insert(post()).execute()
        return Planned(inserted=1)

    monkeypatch.setattr(reminders, "plan_due", plan)

    assert _run(db, clock) == {"discord_planned": 1, "discord_posted": 0}
    clock.mono += 60
    assert _run(db, clock) == {"discord_planned": 0, "discord_posted": 1}

    assert len(discord.made("POST")) == 1
    assert db.rows("discord_posts")[0]["status"] == "sent"


def test_planning_runs_at_most_every_five_minutes_and_delivery_every_tick(
    db, clock, discord, monkeypatch
):
    runs = []
    monkeypatch.setattr(reminders, "plan_due", lambda *a, **k: runs.append(1) or Planned())
    delivered = []
    monkeypatch.setattr(posts, "deliver_due", lambda *a, **k: delivered.append(k) or 0)

    _run(db, clock)
    clock.mono += 60
    _run(db, clock)
    assert (len(runs), len(delivered)) == (1, 2)

    clock.mono += tick.PLAN_EVERY_SECONDS
    _run(db, clock)
    assert (len(runs), len(delivered)) == (2, 3)
    assert delivered[0]["max_posts"] == tick.TICK_POSTS == 10
    assert tick.PLAN_EVERY_SECONDS == 300


def test_a_plan_cut_short_is_not_stamped_so_the_next_tick_plans_again(
    db, clock, discord, monkeypatch
):
    answers = [Planned(inserted=1, finished=False), Planned(inserted=1, finished=True)]
    runs = []

    def plan(client, now, *, stop_at):
        runs.append(clock.mono)
        return answers[min(len(runs), len(answers)) - 1]

    monkeypatch.setattr(reminders, "plan_due", plan)
    monkeypatch.setattr(posts, "deliver_due", lambda *a, **k: 0)

    _run(db, clock)  # cut short
    clock.mono += 60
    _run(db, clock)  # so this tick plans again, and finishes
    clock.mono += 60
    _run(db, clock)  # stamped a minute ago: not yet
    assert runs == [1000.0, 1060.0]

    clock.mono += tick.PLAN_EVERY_SECONDS
    _run(db, clock)
    assert len(runs) == 3


def test_a_plan_that_fails_is_not_stamped_either(db, clock, discord, monkeypatch):
    runs = []

    def broken(*_args, **_kwargs):
        runs.append(1)
        raise ValueError("a bug in the planner")

    monkeypatch.setattr(reminders, "plan_due", broken)

    _run(db, clock)
    clock.mono += 60
    _run(db, clock)

    assert len(runs) == 2


def test_forgetting_runs_lets_the_next_tick_plan(db, clock, discord, monkeypatch):
    runs = []
    monkeypatch.setattr(reminders, "plan_due", lambda *a, **k: runs.append(1) or Planned())

    _run(db, clock)
    producing.forget_runs()
    _run(db, clock)

    assert len(runs) == 2


def test_over_successive_ticks_every_class_is_planned_and_then_posted(
    db, clock, discord, monkeypatch
):
    # Three classes, and a clock that leaves each planning run time for one. No stand-ins.
    from app.institutions import controller as institutions

    school = "00000000-0000-4000-8000-0000000000e8"
    row = {"id": school, "name": "Test U", "timezone": "Etc/GMT+8", "email_domains": []}
    monkeypatch.setattr(institutions, "_cache", (float("inf"), [row]))
    term = {
        "institution_id": school,
        "created_by": "x",
        "term": "fall",
        "start_date": "2026-09-28",
        "end_date": "2026-12-04",
        "meetings_per_week": 1,
        "meeting_duration_minutes": 30,
        "review_zoom_url": None,
        "sprints_start_on": None,
        "sprint_count": None,
        "sprint_frequency": None,
        "status": "active",
    }
    slot = {
        "kind": "ta_meeting",
        "cadence": "weekly",
        "sequence": 1,
        "day_of_week": "tuesday",
        "start_time": "15:00:00",
        "duration_minutes": 30,
        "zoom_url": None,
        "location": None,
        "scheduled_at": None,
        "created_at": "2026-09-20T18:00:00+00:00",
    }
    db.store["classes"] = [
        {"id": f"c0000000-0000-0000-0000-00000000000{n}", **term} for n in (1, 2, 3)
    ]
    db.store["projects"] = [
        {
            "id": f"d0000000-0000-0000-0000-00000000000{n}",
            "class_id": f"c0000000-0000-0000-0000-00000000000{n}",
            "name": f"Team {n}",
            "assigned_ta_id": None,
            "final_review_at": None,
        }
        for n in (1, 2, 3)
    ]
    db.store["meetings"] = [
        {
            "id": f"e0000000-0000-0000-0000-00000000000{n}",
            "class_id": f"c0000000-0000-0000-0000-00000000000{n}",
            "project_id": f"d0000000-0000-0000-0000-00000000000{n}",
            **slot,
        }
        for n in (1, 2, 3)
    ]
    db.store["discord_connections"] = [
        connection(
            f"d0000000-0000-0000-0000-00000000000{n}",
            channel_id=f"220000000000000000{n}",
            webhook_id=f"110000000000000000{n}",
        )
        for n in (1, 2, 3)
    ]
    real_plan = reminders.plan_due

    def one_class_a_run(client, now, *, stop_at):
        # The budget clock moves a second each time the planner reads it: on its way in, before
        # its first class, and before its second, by when its time is up.
        ticks = iter(range(10_000))
        monkeypatch.setattr(outbox, "_monotonic", lambda: clock.mono + next(ticks))
        try:
            return real_plan(client, now, stop_at=clock.mono + 1.5)
        finally:
            monkeypatch.setattr(outbox, "_monotonic", clock.monotonic)

    monkeypatch.setattr(reminders, "plan_due", one_class_a_run)

    planned = []
    for minute in range(4):
        at = NOW_UTC.replace(minute=NOW_UTC.minute + minute)
        monkeypatch.setattr("app.assignments.deadlines.now_utc", lambda at=at: at)
        planned.append(_run(db, clock)["discord_planned"])
        clock.mono += 60

    # A class a tick for three ticks, each tick planning again because the last was cut short.
    assert planned[:3] == [1, 1, 1]
    assert {row["project_id"] for row in db.rows("discord_posts")} == {
        f"d0000000-0000-0000-0000-00000000000{n}" for n in (1, 2, 3)
    }
    assert [row["status"] for row in db.rows("discord_posts")] == ["sent"] * 3
    assert len(discord.made("POST")) == 3


def test_the_tick_never_outlasts_the_dispatch_run(db, clock, discord, monkeypatch):
    stops = []
    monkeypatch.setattr(
        reminders, "plan_due", lambda *a, stop_at, **k: stops.append(stop_at) or Planned()
    )
    monkeypatch.setattr(posts, "deliver_due", lambda *a, stop_at, **k: stops.append(stop_at) or 0)

    tick.run(db, clock.mono + 0.5)  # the dispatch run has half a second left

    assert stops == [1000.5, 1000.5]


@pytest.mark.parametrize(
    "off",
    [
        {"DISCORD_REMINDERS": False},
        {"DISCORD_CLIENT_ID": ""},
        {"DISCORD_CLIENT_SECRET": ""},
    ],
)
def test_tick_does_nothing_with_the_setting_off(db, clock, discord, monkeypatch, off):
    for name, value in off.items():
        monkeypatch.setattr(settings, name, value)
    db.rows("discord_posts").append(post())

    assert _run(db, clock) == {"discord_planned": 0, "discord_posted": 0}

    assert db.executes == 0
    assert discord.requests == []
    assert db.rows("discord_posts")[0]["status"] == "pending"


@pytest.mark.parametrize("pg_code", ["PGRST205", "42P01"])
@pytest.mark.parametrize("table", ["discord_connections", "discord_posts"])
def test_tick_does_nothing_with_the_tables_missing(
    db, clock, discord, monkeypatch, caplog, pg_code, table
):
    real_table = db.table

    def missing(name):
        if name == table:
            raise DatabaseError(operation="read", target=name, pg_code=pg_code)
        return real_table(name)

    monkeypatch.setattr(db, "table", missing)

    assert _run(db, clock) == {"discord_planned": 0, "discord_posted": 0}
    assert [r for r in caplog.records if r.levelname in ("ERROR", "CRITICAL")] == []


def test_tick_does_nothing_with_the_setting_off_or_tables_missing(db, clock, discord, monkeypatch):
    # Both at once, as a deployment is before the feature is switched on.
    monkeypatch.setattr(settings, "DISCORD_REMINDERS", False)
    monkeypatch.setattr(
        db, "table", lambda name: (_ for _ in ()).throw(AssertionError("no table is read"))
    )

    assert _run(db, clock) == {"discord_planned": 0, "discord_posted": 0}


def test_a_planning_failure_does_not_stop_delivery(db, clock, discord, monkeypatch, caplog):
    def broken(*_args, **_kwargs):
        raise ValueError("a bug in the planner")

    monkeypatch.setattr(reminders, "plan_due", broken)
    db.rows("discord_posts").append(post())

    assert _run(db, clock) == {"discord_planned": 0, "discord_posted": 1}
    assert any("planning failed" in r.getMessage() for r in caplog.records)


@pytest.mark.parametrize(
    "error",
    [
        DatabaseError(operation="read", target="discord_connections", pg_code="42501"),
        DatabaseError(operation="read", target="classes", pg_code="57014"),
        RuntimeError("anything else"),
    ],
)
def test_no_planning_failure_of_any_kind_stops_delivery(db, clock, discord, monkeypatch, error):
    def broken(*_args, **_kwargs):
        raise error

    monkeypatch.setattr(reminders, "plan_due", broken)
    db.rows("discord_posts").append(post())

    assert _run(db, clock) == {"discord_planned": 0, "discord_posted": 1}
    assert db.rows("discord_posts")[0]["status"] == "sent"


@pytest.mark.parametrize(
    "error",
    [
        DatabaseError(operation="read", target="discord_posts", pg_code="42501"),
        RuntimeError("the database went away part of the way through"),
    ],
)
def test_a_delivery_failure_does_not_stop_planning(db, clock, monkeypatch, caplog, error):
    planned = []
    monkeypatch.setattr(
        reminders, "plan_due", lambda *a, **k: planned.append(1) or Planned(inserted=2)
    )

    def broken(*_args, **_kwargs):
        raise error

    monkeypatch.setattr(posts, "deliver_due", broken)

    assert _run(db, clock) == {"discord_planned": 2, "discord_posted": 0}
    assert planned == [1]
    assert any("delivery failed" in r.getMessage() for r in caplog.records)


def test_a_database_outage_is_a_warning_not_an_error(db, clock, monkeypatch, caplog):
    from app.core.errors import DatabaseUnavailableError

    def outage(*_args, **_kwargs):
        raise DatabaseUnavailableError(operation="read", target="discord_posts", pg_code="57014")

    monkeypatch.setattr(posts, "deliver_due", outage)
    monkeypatch.setattr(reminders, "plan_due", outage)

    assert _run(db, clock) == {"discord_planned": 0, "discord_posted": 0}
    assert [r.levelname for r in caplog.records if r.name == "app.discord.tick"] == [
        "WARNING",
        "WARNING",
    ]


# ---------------------------------------------- inside the dispatch run ----


def _dispatch(budget: float = 30.0) -> dict:
    return outbox.dispatch_tick(budget_seconds=budget)


def test_the_dispatch_run_answers_the_two_discord_counts(db, clock, discord):
    db.rows("discord_posts").append(post())

    counts = _dispatch()

    assert (counts["discord_planned"], counts["discord_posted"]) == (0, 1)
    assert counts["unavailable"] is False


def test_tick_runs_when_an_email_producer_raises_outbox_unavailable(
    db, clock, discord, monkeypatch
):
    def unavailable(client, deadline):
        raise outbox.OutboxUnavailable

    monkeypatch.setattr(outbox, "_producers", lambda: (unavailable,))
    db.rows("discord_posts").append(post())

    counts = _dispatch()

    assert counts["unavailable"] is True  # email stops here, as before
    assert counts["discord_posted"] == 1
    assert db.rows("discord_posts")[0]["status"] == "sent"


def test_tick_runs_when_an_email_producer_fails(db, clock, discord, monkeypatch):
    def broken(client, deadline):
        raise ValueError("a bug in a producer")

    monkeypatch.setattr(outbox, "_producers", lambda: (broken,))
    db.rows("discord_posts").append(post())

    assert _dispatch()["discord_posted"] == 1


def test_tick_failure_does_not_stop_email(db, clock, discord, monkeypatch, caplog):
    def broken(client, deadline):
        raise RuntimeError("Discord's steps broke")

    monkeypatch.setattr(tick, "run", broken)
    ran = []

    def producer(client, deadline):
        ran.append(deadline)
        return 3

    monkeypatch.setattr(outbox, "_producers", lambda: (producer,))

    counts = _dispatch()

    assert ran == [1030.0]
    assert counts["expanded"] == 3
    assert (counts["discord_planned"], counts["discord_posted"]) == (0, 0)
    [logged] = [r for r in caplog.records if "discord" in r.getMessage()]
    assert logged.levelname == "ERROR"


def test_a_slow_discord_cannot_take_the_email_budget(db, clock, discord, monkeypatch):
    # Discord's steps end at their own two seconds; email keeps the rest of the run's thirty.
    stops = []
    monkeypatch.setattr(
        reminders, "plan_due", lambda *a, stop_at, **k: stops.append(stop_at) or Planned()
    )
    monkeypatch.setattr(posts, "deliver_due", lambda *a, stop_at, **k: stops.append(stop_at) or 0)
    deadlines = []
    monkeypatch.setattr(outbox, "_producers", lambda: (lambda c, d: deadlines.append(d) or 0,))

    _dispatch()

    assert stops == [1000.0 + tick.TICK_SECONDS / 2, 1000.0 + tick.TICK_SECONDS]
    assert deadlines == [1030.0]


def test_with_discord_off_a_dispatch_run_reads_nothing_of_it(db, clock, monkeypatch):
    monkeypatch.setattr(settings, "DISCORD_REMINDERS", False)

    counts = _dispatch()

    assert (counts["discord_planned"], counts["discord_posted"]) == (0, 0)
    assert all(not q["table"].startswith("discord") for q in db.queries)


def test_a_real_plan_and_delivery_post_one_message(db, clock, discord, monkeypatch):
    # No stand-ins: the planner reads the schedule, queues the hour-before row, and it is posted.
    from app.institutions import controller as institutions

    school = "00000000-0000-4000-8000-0000000000e8"
    row = {"id": school, "name": "Test U", "timezone": "Etc/GMT+8", "email_domains": []}
    monkeypatch.setattr(institutions, "_cache", (float("inf"), [row]))
    db.rows("classes")[0].update(
        institution_id=school,
        created_by="x",
        term="fall",
        start_date="2026-09-28",
        end_date="2026-12-04",
        meetings_per_week=1,
        meeting_duration_minutes=30,
        review_zoom_url=None,
        sprints_start_on=None,
        sprint_count=None,
        sprint_frequency=None,
    )
    db.rows("meetings")[0].update(
        sequence=1,
        duration_minutes=30,
        zoom_url="zoom room 5",
        location="E2-506",
        created_at="2026-09-20T18:00:00+00:00",
    )
    # The school is on UTC-8: Tue Nov 10, 3 PM there is 23:00 UTC, and NOW is 22:05. The row one
    # tick plans, the next tick posts.
    assert _run(db, clock) == {"discord_planned": 1, "discord_posted": 0}
    clock.mono += 60
    assert _run(db, clock) == {"discord_planned": 0, "discord_posted": 1}

    [request] = discord.made("POST")
    content = httpx.Response(200, content=request.content).json()["content"]
    assert content.startswith("**TA meeting** <t:")
    assert "E2-506" in content
    assert "Join on Zoom" not in content  # the stored link is not a link
    assert "[Open in GrepThink](https://app.example.org/app/projects/" in content
