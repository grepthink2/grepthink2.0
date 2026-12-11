"""The Discord steps of the dispatch tick (``app.discord.tick``), and that neither they nor the
email producers can stop the other."""

from __future__ import annotations

from datetime import datetime

import httpx
import pytest

from app.config import settings
from app.core.errors import DatabaseError
from app.discord import posts, reminders, tick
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


def test_a_tick_plans_then_delivers(db, clock, discord, monkeypatch):
    planned = []

    def plan(client, now, *, stop_at):
        planned.append((now, stop_at))
        client.table("discord_posts").insert(post()).execute()
        return 1

    monkeypatch.setattr(reminders, "plan_due", plan)

    assert _run(db, clock) == {"discord_planned": 1, "discord_posted": 1}

    assert planned == [
        (NOW_UTC, 1000.0 + tick.TICK_SECONDS)
    ]  # its own two seconds of the tick's thirty
    assert len(discord.made("POST")) == 1
    assert db.rows("discord_posts")[0]["status"] == "sent"


def test_planning_runs_at_most_every_five_minutes_and_delivery_every_tick(
    db, clock, discord, monkeypatch
):
    runs = []
    monkeypatch.setattr(reminders, "plan_due", lambda *a, **k: runs.append(1) or 0)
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


def test_the_tick_never_outlasts_the_dispatch_run(db, clock, discord, monkeypatch):
    stops = []
    monkeypatch.setattr(reminders, "plan_due", lambda *a, **k: 0)
    monkeypatch.setattr(posts, "deliver_due", lambda *a, stop_at, **k: stops.append(stop_at) or 0)

    tick.run(db, clock.mono + 0.5)  # the dispatch run has half a second left

    assert stops == [1000.5]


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


def test_any_other_database_error_is_raised_to_the_dispatch_run(db, clock, monkeypatch):
    monkeypatch.setattr(reminders, "plan_due", lambda *a, **k: 0)

    def denied(*_args, **_kwargs):
        raise DatabaseError(operation="read", target="discord_posts", pg_code="42501")

    monkeypatch.setattr(posts, "deliver_due", denied)

    with pytest.raises(DatabaseError):
        _run(db, clock)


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
    monkeypatch.setattr(reminders, "plan_due", lambda *a, **k: 0)
    monkeypatch.setattr(posts, "deliver_due", lambda *a, stop_at, **k: stops.append(stop_at) or 0)
    deadlines = []
    monkeypatch.setattr(outbox, "_producers", lambda: (lambda c, d: deadlines.append(d) or 0,))

    _dispatch()

    assert stops == [1000.0 + tick.TICK_SECONDS]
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
    # The school is on UTC-8: Tue Nov 10, 3 PM there is 23:00 UTC, and NOW is 22:05.
    assert _run(db, clock) == {"discord_planned": 1, "discord_posted": 1}

    [request] = discord.made("POST")
    content = httpx.Response(200, content=request.content).json()["content"]
    assert content.startswith("**TA meeting** <t:")
    assert "E2-506" in content
    assert "Join on Zoom" not in content  # the stored link is not a link
    assert "[Open in GrepThink](https://app.example.org/app/projects/" in content
