"""Delivering queued chat posts (``app.chat.posts``): the claim, the checks made
again before a post, and what each answer does to a row.

Discord is mocked (``tests.chat_support.Discord``). The clock is ``NOW``, passed in; the budget
clock (``outbox._monotonic``) stands still unless a test moves it.
"""

from __future__ import annotations

import contextlib
import json
import logging
from datetime import datetime, timedelta

import httpx2
import pytest

from app.chat import posts
from app.chat.providers.base import PostResult
from app.chat.providers.discord import provider
from app.config import settings
from app.outbox import controller as outbox
from tests.chat_support import (
    APP,
    CLASS,
    NOW,
    OLD_WEBHOOK_ID,
    OLD_WEBHOOK_TOKEN,
    P1,
    P2,
    SLOT,
    START,
    STUB_SECRET,
    ZOOM,
    Discord,
    connection,
    post,
    post_payload,
    register_stub,
    stub_connection,
)
from tests.fake_supabase import FakeSupabase

TM = "e1000000-0000-0000-0000-000000000001"
TSR = "a0000000-0000-0000-0000-000000000001"
SPRINT = "50000000-0000-0000-0000-000000000004"
START_UNIX = int(datetime.fromisoformat(START).timestamp())  # 1 762 815 600


def deadline_post(project_id: str = P1, **columns) -> dict:
    return post(
        project_id,
        "deadline",
        payload={
            "title": "TSR 4",
            "closes_at": "2026-11-14T08:00:00+00:00",
            "link": f"{APP}/app/assignments/{TSR}",
            "source": {"id": TSR, "due_at": "2026-11-14T08:00:00+00:00"},
        },
        expires_at="2026-11-11T05:00:00+00:00",
        **columns,
    )


@pytest.fixture(autouse=True)
def _settings(monkeypatch):
    monkeypatch.setattr(settings, "DISCORD_CLIENT_ID", "client-123")
    monkeypatch.setattr(settings, "DISCORD_CLIENT_SECRET", "client-secret-456")
    monkeypatch.setattr(settings, "CHAT_REMINDERS", frozenset({"discord"}))
    monkeypatch.setattr(outbox, "_monotonic", lambda: 1000.0)


@pytest.fixture
def db(monkeypatch):
    fake = FakeSupabase(
        relations={
            ("chat_connections", "projects"): ("project_id", "id", False),
            ("projects", "classes"): ("class_id", "id", False),
        },
        classes=[{"id": CLASS, "status": "active"}],
        projects=[
            {"id": P1, "class_id": CLASS, "final_review_at": "2026-11-12T22:00:00+00:00"},
            {"id": P2, "class_id": CLASS, "final_review_at": None},
        ],
        meetings=[
            {
                "id": SLOT,
                "project_id": P1,
                "kind": "ta_meeting",
                "cadence": "weekly",
                "day_of_week": "tuesday",
                "start_time": "15:00:00",
                "scheduled_at": None,
            },
            {
                "id": TM,
                "project_id": P1,
                "kind": "team_meeting",
                "cadence": "once",
                "day_of_week": None,
                "start_time": None,
                "scheduled_at": "2026-11-11T02:00:00+00:00",
            },
        ],
        assignments=[{"id": TSR, "status": "publish", "due_at": "2026-11-14T08:00:00+00:00"}],
        sprints=[{"id": SPRINT, "starts_at": "2026-11-09", "ends_at": "2026-11-22"}],
        chat_connections=[
            connection(P1),
            connection(P2, channel_id="2200000000000000009", webhook_id="1100000000000000002"),
        ],
        chat_posts=[],
    )
    monkeypatch.setattr("app.core.db.service_client", fake, raising=False)
    return fake


@pytest.fixture
def discord(monkeypatch) -> Discord:
    return Discord(monkeypatch)


def _queue(db: FakeSupabase, *rows: dict) -> list[dict]:
    db.rows("chat_posts").extend(rows)
    return list(rows)


def _row(db: FakeSupabase, row: dict) -> dict:
    return next(r for r in db.rows("chat_posts") if r["id"] == row["id"])


def _deliver(db, *, max_posts: int = 10, stop_at: float = 2000.0, now: datetime = NOW) -> int:
    return posts.deliver_due(db, now, max_posts=max_posts, stop_at=stop_at)


def _content(request: httpx2.Request) -> str:
    return json.loads(request.content)["content"]


# --------------------------------------------------------------- claim ----


def test_claim_holds_what_is_due_soonest_window_first(db):
    later = post(expires_at="2026-11-10T23:30:00+00:00")
    sooner = post(expires_at="2026-11-10T22:30:00+00:00")
    not_due = post(due_at="2026-11-10T22:06:00+00:00")
    done = post(status="sent")
    _queue(db, later, sooner, not_due, done)

    held = posts.claim(db, NOW, limit=10)

    assert [row["id"] for row in held] == [sooner["id"], later["id"]]
    for row in (sooner, later):
        stored = _row(db, row)
        assert stored["status"] == "sending"
        assert stored["locked_until"] == (NOW + posts.LEASE).isoformat()
    assert _row(db, not_due)["status"] == "pending"
    assert db.executes == 2  # one read, one conditional update


def test_claim_with_nothing_due_is_one_read(db):
    _queue(db, post(due_at="2026-11-10T23:00:00+00:00"), post(status="sent"))

    assert posts.claim(db, NOW, limit=10) == []
    assert db.executes == 1


def test_claim_takes_at_most_its_limit(db):
    _queue(db, *(post() for _ in range(5)))

    assert len(posts.claim(db, NOW, limit=3)) == 3
    assert [r["status"] for r in db.rows("chat_posts")].count("sending") == 3


def test_two_claims_hold_a_row_once(db):
    [row] = _queue(db, post())

    assert [r["id"] for r in posts.claim(db, NOW, limit=10)] == [row["id"]]
    assert posts.claim(db, NOW + timedelta(seconds=5), limit=10) == []  # second claim answers []


def test_two_ticks_that_read_the_same_row_hold_it_once(db):
    [row] = _queue(db, post())
    seen_by_both = posts._due_rows(db, NOW, 10)  # both ticks read before either writes

    first = posts._hold(db, [dict(r) for r in seen_by_both], NOW)
    second = posts._hold(db, [dict(r) for r in seen_by_both], NOW)

    assert [r["id"] for r in first] == [row["id"]]
    assert second == []


def test_expired_lease_is_claimed_again(db):
    stale = post(
        status="sending", locked_until=(NOW - timedelta(seconds=1)).isoformat(), attempts=1
    )
    leased = post(status="sending", locked_until=(NOW + timedelta(seconds=30)).isoformat())
    _queue(db, stale, leased)

    held = posts.claim(db, NOW, limit=10)

    assert [r["id"] for r in held] == [stale["id"]]
    assert _row(db, stale)["locked_until"] == (NOW + posts.LEASE).isoformat()
    assert (held[0]["attempts"], _row(db, stale)["attempts"]) == (2, 2)  # the lost try counts
    assert _row(db, leased)["locked_until"] == (NOW + timedelta(seconds=30)).isoformat()


def test_a_lease_lost_for_the_last_time_fails_the_row_and_is_not_held(db):
    spent = post(
        status="sending",
        locked_until=(NOW - timedelta(seconds=1)).isoformat(),
        attempts=posts.MAX_ATTEMPTS - 1,
    )
    _queue(db, spent)

    assert posts.claim(db, NOW, limit=10) == []

    stored = _row(db, spent)
    assert (stored["status"], stored["attempts"], stored["last_error"], stored["locked_until"]) == (
        "failed",
        posts.MAX_ATTEMPTS,
        "lease_expired",
        None,
    )


def test_two_ticks_take_an_expired_lease_once(db):
    _queue(db, post(status="sending", locked_until=(NOW - timedelta(seconds=1)).isoformat()))
    seen_by_both = posts._due_rows(db, NOW, 10)

    assert len(posts._hold(db, [dict(r) for r in seen_by_both], NOW)) == 1
    assert posts._hold(db, [dict(r) for r in seen_by_both], NOW) == []


# ---------------------------------------------- the checks before a post ----


def test_what_still_stands_is_sent_and_costs_one_wave(db):
    rows = _queue(
        db,
        post(),
        post(
            kind="meeting",
            payload=post_payload(source={"id": TM, "scheduled_at": "2026-11-11T02:00:00+00:00"}),
        ),
        post(
            kind="final_review",
            payload=post_payload(
                source={"project_id": P1, "final_review_at": "2026-11-12T22:00:00+00:00"}
            ),
        ),
        deadline_post(),
        post(
            kind="sprint",
            payload={
                "name": "Sprint 4",
                "edge": "start",
                "link": "x",
                "source": {"id": SPRINT, "starts_at": "2026-11-09"},
            },
        ),
        post(
            kind="sprint",
            payload={
                "name": "Sprint 4",
                "edge": "end",
                "link": "x",
                "source": {"id": SPRINT, "ends_at": "2026-11-22"},
            },
        ),
    )

    send, skip = posts.still_true(db, rows, NOW)

    assert [r["id"] for r in send] == [r["id"] for r in rows]
    assert skip == []
    assert sorted(q["table"] for q in db.queries) == [
        "assignments",
        "chat_connections",
        "meetings",
        "sprints",
    ]


def test_only_the_tables_with_rows_are_read(db):
    posts.still_true(db, _queue(db, deadline_post()), NOW)

    assert sorted(q["table"] for q in db.queries) == ["assignments", "chat_connections"]


def _skipped(db, row, change) -> list[dict]:
    [queued] = _queue(db, row)
    change()
    return posts.still_true(db, [queued], NOW)[1]


def test_moved_meeting_toggle_off_archived_class_deleted_team_are_skipped(db):
    def moved():
        db.rows("meetings")[0]["start_time"] = "16:00:00"

    def toggle_off():
        db.rows("chat_connections")[0]["remind_ta_meetings"] = False

    def archived():
        db.rows("classes")[0]["status"] = "archived"

    def team_deleted():  # its connection goes with it
        db.store["chat_connections"] = [
            c for c in db.rows("chat_connections") if c["project_id"] != P1
        ]
        db.store["projects"] = [p for p in db.rows("projects") if p["id"] != P1]

    for change in (moved, toggle_off, archived, team_deleted):
        snapshot = {name: [dict(r) for r in rows] for name, rows in db.store.items()}
        assert len(_skipped(db, post(), change)) == 1, change.__name__
        db.store = snapshot


@pytest.mark.parametrize(
    ("row", "change"),
    [
        (lambda: post(), lambda db: db.rows("meetings")[0].update(day_of_week="wednesday")),
        (lambda: post(), lambda db: db.store.update(meetings=[])),  # the slot is deleted
        (lambda: post(), lambda db: db.rows("meetings")[0].update(cadence="once")),
        (
            lambda: post(
                kind="meeting",
                payload=post_payload(
                    source={"id": TM, "scheduled_at": "2026-11-11T02:00:00+00:00"}
                ),
            ),
            lambda db: db.rows("meetings")[1].update(scheduled_at="2026-11-11T03:00:00+00:00"),
        ),
        (
            lambda: post(
                kind="final_review",
                payload=post_payload(
                    source={"project_id": P1, "final_review_at": "2026-11-12T22:00:00+00:00"}
                ),
            ),
            lambda db: db.rows("projects")[0].update(final_review_at=None),  # the slot is released
        ),
        (
            lambda: post(
                kind="final_review",
                payload=post_payload(
                    source={"project_id": P1, "final_review_at": "2026-11-12T22:00:00+00:00"}
                ),
            ),
            lambda db: db.rows("projects")[0].update(final_review_at="2026-11-13T22:00:00+00:00"),
        ),
        (lambda: deadline_post(), lambda db: db.rows("assignments")[0].update(status="draft")),
        (
            lambda: deadline_post(),
            lambda db: db.rows("assignments")[0].update(due_at="2026-11-15T08:00:00+00:00"),
        ),
        (lambda: deadline_post(), lambda db: db.store.update(assignments=[])),
        (
            lambda: post(
                kind="sprint",
                payload={
                    "name": "S",
                    "edge": "start",
                    "link": "x",
                    "source": {"id": SPRINT, "starts_at": "2026-11-09"},
                },
            ),
            lambda db: db.rows("sprints")[0].update(starts_at="2026-11-10"),
        ),
        (lambda: post(), lambda db: db.rows("chat_connections")[0].update(state="broken")),
        (lambda: post(expires_at=NOW.isoformat()), lambda db: None),  # its window is over
        (lambda: post(payload={"which": "hour"}), lambda db: None),  # no source to check
    ],
)
def test_a_post_whose_ground_moved_is_skipped(db, row, change):
    [queued] = _queue(db, row())
    change(db)

    send, skip = posts.still_true(db, [queued], NOW)

    assert send == []
    assert [r["id"] for r in skip] == [queued["id"]]


def test_the_same_instant_written_another_way_still_stands(db):
    db.rows("assignments")[0]["due_at"] = "2026-11-14T00:00:00-08:00"

    send, skip = posts.still_true(db, _queue(db, deadline_post()), NOW)

    assert (len(send), skip) == (1, [])


def test_with_the_setting_off_everything_is_skipped_and_nothing_read(db, monkeypatch):
    monkeypatch.setattr(settings, "CHAT_REMINDERS", frozenset())
    rows = _queue(db, post(), deadline_post())

    send, skip = posts.still_true(db, rows, NOW)

    assert (send, len(skip)) == ([], 2)
    assert db.executes == 0


# ------------------------------------------------------------ delivery ----


def test_a_due_post_is_sent_and_marked(db, discord):
    [row] = _queue(db, post())

    assert _deliver(db) == 1

    [request] = discord.made("POST")
    assert request.url.path == f"/api/v10/webhooks/{OLD_WEBHOOK_ID}/{OLD_WEBHOOK_TOKEN}"
    assert _content(request) == provider.render("ta_meeting", post_payload())
    stored = _row(db, row)
    assert (stored["status"], stored["sent_at"], stored["locked_until"]) == (
        "sent",
        NOW.isoformat(),
        None,
    )


def test_message_content_has_no_mentions_allowed(db, discord):
    _queue(db, post(payload=post_payload(title="@everyone <@&1> @here")))

    _deliver(db)

    body = json.loads(discord.made("POST")[0].content)
    assert body["allowed_mentions"] == {"parse": []}
    assert body["flags"] == 4
    assert set(body) == {"content", "allowed_mentions", "flags"}


def test_nothing_due_is_one_read_and_no_post(db, discord):
    _queue(db, post(due_at="2026-11-10T23:00:00+00:00"))

    assert _deliver(db) == 0
    assert db.executes == 1
    assert discord.requests == []


def test_one_message_per_team_and_the_eleventh_line_waits(db, discord):
    mine = _queue(db, *(post() for _ in range(11)))
    theirs = _queue(db, deadline_post(P2), deadline_post(P2))

    assert _deliver(db) == 2

    by_path = {r.url.path.rsplit("/", 2)[1]: _content(r) for r in discord.made("POST")}
    assert len(by_path[OLD_WEBHOOK_ID].split("\n")) == provider.max_lines == 10
    assert len(by_path["1100000000000000002"].split("\n")) == 2
    statuses = [_row(db, r)["status"] for r in mine]
    assert statuses.count("sent") == 10
    assert statuses.count("pending") == 1  # the eleventh goes on a later tick
    waiting = next(_row(db, r) for r in mine if _row(db, r)["status"] == "pending")
    assert (waiting["locked_until"], waiting["attempts"]) == (None, 0)
    assert [_row(db, r)["status"] for r in theirs] == ["sent", "sent"]

    assert _deliver(db) == 1  # the next tick posts it
    assert all(_row(db, r)["status"] == "sent" for r in mine)


def test_a_message_never_passes_discords_length(db, discord):
    long_link = "https://ucsc.zoom.us/j/" + "9" * 470
    rows = _queue(
        db,
        *(
            post(payload=post_payload(title="*" * 80, location="_" * 120, zoom_url=long_link))
            for _ in range(6)
        ),
    )

    _deliver(db)

    [request] = discord.made("POST")
    assert len(_content(request)) <= 2000
    sent = [r for r in rows if _row(db, r)["status"] == "sent"]
    assert 1 <= len(sent) < 6
    assert all(_row(db, r)["status"] in ("sent", "pending") for r in rows)


def test_a_row_with_a_very_long_link_is_still_sent_without_it(db, discord):
    long_link = "https://ucsc.zoom.us/j/" + "9" * (1968 - len("https://ucsc.zoom.us/j/"))
    [row] = _queue(db, post(payload=post_payload(zoom_url=long_link)))

    assert _deliver(db) == 1

    content = _content(discord.made("POST")[0])
    assert "Join on Zoom" not in content and "Open in GrepThink" in content
    assert _row(db, row)["status"] == "sent"


def test_a_skipped_row_another_tick_took_meanwhile_is_left_to_it(db, discord, monkeypatch):
    # The toggle is off, so this run would skip the row; another tick claims it first.
    db.rows("chat_connections")[0]["remind_ta_meetings"] = False
    [row] = _queue(db, post())
    real_checked = posts._checked

    def claimed_meanwhile(client, rows, now):
        result = real_checked(client, rows, now)
        _row(db, row).update(status="sending", locked_until=(NOW + posts.LEASE).isoformat())
        return result

    monkeypatch.setattr(posts, "_checked", claimed_meanwhile)

    _deliver(db)

    assert _row(db, row)["status"] == "sending"


def test_skipped_rows_are_marked_and_not_posted(db, discord):
    db.rows("chat_connections")[0]["remind_ta_meetings"] = False
    [row] = _queue(db, post())

    assert _deliver(db) == 0

    assert discord.requests == []
    stored = _row(db, row)
    assert (stored["status"], stored["last_error"]) == ("skipped", "toggle_off")


def test_a_row_that_cannot_be_shown_fails_without_a_post(db, discord):
    [bad] = _queue(db, post(payload={**post_payload(), "starts_at": "soon"}))

    assert _deliver(db) == 0

    assert discord.requests == []
    assert (_row(db, bad)["status"], _row(db, bad)["last_error"]) == ("failed", "bad_payload")


def test_404_breaks_the_connection_and_skips_its_rows(db, discord):
    held = _queue(db, post(), post())
    not_due = _queue(db, post(due_at="2026-11-10T22:30:00+00:00"))[0]
    other = _queue(db, deadline_post(P2))[0]
    discord.posts = [httpx2.Response(404, json={"message": "Unknown Webhook", "code": 10015})]

    assert _deliver(db) == 1  # the other team's post still goes

    mine = db.rows("chat_connections")[0]
    assert (mine["state"], mine["broken_at"]) == ("broken", NOW.isoformat())
    assert db.rows("chat_connections")[1]["state"] == "active"
    assert [_row(db, r)["status"] for r in (*held, not_due)] == ["skipped"] * 3
    assert _row(db, other)["status"] == "sent"

    discord.requests.clear()
    assert _deliver(db, now=NOW + timedelta(minutes=30)) == 0
    assert discord.requests == []  # a webhook that answered 404 is never used again


def test_429_waits_the_retry_after_and_503_retries_up_to_five_times(db, discord):
    [row] = _queue(db, post(expires_at="2026-11-11T05:00:00+00:00"))
    discord.posts = [httpx2.Response(429, headers={"Retry-After": "120"})]

    assert _deliver(db) == 0

    stored = _row(db, row)
    assert (stored["status"], stored["attempts"], stored["locked_until"]) == ("pending", 1, None)
    assert stored["due_at"] == (NOW + timedelta(seconds=120)).isoformat()
    assert _deliver(db, now=NOW + timedelta(seconds=60)) == 0  # not yet
    assert len(discord.made("POST")) == 1

    # 503 after 503: a minute's wait each time, and the fifth attempt is the last.
    discord.post = httpx2.Response(503)
    now = NOW + timedelta(seconds=120)
    for attempt in (2, 3, 4):
        assert _deliver(db, now=now) == 0
        stored = _row(db, row)
        assert (stored["status"], stored["attempts"]) == ("pending", attempt)
        assert stored["due_at"] == (now + posts.RETRY_FLOOR).isoformat()
        now += posts.RETRY_FLOOR
    assert _deliver(db, now=now) == 0
    stored = _row(db, row)
    assert (stored["status"], stored["attempts"], stored["last_error"]) == ("failed", 5, "http_503")
    assert posts.MAX_ATTEMPTS == 5


def test_a_short_retry_after_still_waits_a_minute(db, discord):
    [row] = _queue(db, post())
    discord.posts = [httpx2.Response(429, headers={"Retry-After": "2"})]

    _deliver(db)

    assert _row(db, row)["due_at"] == (NOW + timedelta(seconds=60)).isoformat()


def test_a_timeout_is_tried_again_and_then_sent(db, discord):
    [row] = _queue(db, post())
    discord.posts = [httpx2.ReadTimeout("no answer")]

    assert _deliver(db) == 0
    assert (_row(db, row)["status"], _row(db, row)["attempts"]) == ("pending", 1)

    assert _deliver(db, now=NOW + timedelta(seconds=61)) == 1
    assert _row(db, row)["status"] == "sent"


def test_400_fails_the_row_with_its_status_and_no_body_text(db, discord):
    [row] = _queue(db, post())
    discord.posts = [httpx2.Response(400, json={"message": "Invalid Form Body: TA meeting"})]

    assert _deliver(db) == 0

    stored = _row(db, row)
    assert (stored["status"], stored["last_error"]) == ("failed", "http_400")
    assert "Invalid" not in json.dumps(stored)
    assert db.rows("chat_connections")[0]["state"] == "active"


def test_retry_past_the_window_fails(db, discord):
    # The meeting starts in 55 minutes and Discord asks for an hour.
    [row] = _queue(db, post())
    discord.posts = [httpx2.Response(429, headers={"Retry-After": "3600"})]

    assert _deliver(db) == 0

    stored = _row(db, row)
    assert (stored["status"], stored["attempts"], stored["last_error"]) == ("failed", 1, "http_429")


def test_a_timeout_past_the_window_fails_as_unreachable(db, discord):
    [row] = _queue(db, post(expires_at=(NOW + timedelta(seconds=30)).isoformat()))
    discord.posts = [httpx2.ConnectError("no route")]

    _deliver(db)

    assert (_row(db, row)["status"], _row(db, row)["last_error"]) == ("failed", "unreachable")


def test_delivery_stops_at_its_post_cap_and_puts_the_rest_back(db, discord):
    mine = _queue(db, post())
    theirs = _queue(db, deadline_post(P2))

    assert _deliver(db, max_posts=1) == 1

    assert len(discord.made("POST")) == 1
    statuses = sorted(_row(db, r)["status"] for r in (*mine, *theirs))
    assert statuses == ["pending", "sent"]
    waiting = next(_row(db, r) for r in (*mine, *theirs) if _row(db, r)["status"] == "pending")
    assert (waiting["locked_until"], waiting["attempts"]) == (None, 0)


def test_delivery_stops_when_its_time_is_up(db, discord, monkeypatch):
    rows = _queue(db, post(), deadline_post(P2))
    # Read on the way in, and before each team: the second team finds the time up.
    clock = iter([1000.0, 1000.0] + [3000.0] * 20)
    monkeypatch.setattr(outbox, "_monotonic", lambda: next(clock))

    assert _deliver(db, stop_at=2000.0) == 1

    assert sorted(_row(db, r)["status"] for r in rows) == ["pending", "sent"]
    waiting = next(_row(db, r) for r in rows if _row(db, r)["status"] == "pending")
    assert (waiting["locked_until"], waiting["attempts"]) == (None, 0)


def test_delivery_claims_nothing_when_its_time_has_passed(db, discord):
    [row] = _queue(db, post())

    assert _deliver(db, stop_at=1000.0) == 0  # the clock stands at 1000

    assert db.executes == 0
    assert discord.requests == []
    assert _row(db, row) == row


def test_delivery_never_claims_a_row_it_does_not_post(db, discord):
    # A run of one post takes the first team's rows; the other team's are read with them and
    # never claimed.
    rows = _queue(db, post(), post(), post(), deadline_post(P2), deadline_post(P2))
    writes: list[set[str]] = []
    real_table = db.table

    def table(name):
        query = real_table(name)
        if name == "chat_posts":
            real_update = query.update

            def update(payload, **kwargs):
                writes.append({str(payload.get("status"))})
                return real_update(payload, **kwargs)

            query.update = update
        return query

    db.table = table

    assert _deliver(db, max_posts=1) == 1

    statuses = [_row(db, r)["status"] for r in rows]
    assert statuses.count("sent") == 3 and statuses.count("pending") == 2
    assert all(
        (_row(db, r)["locked_until"], _row(db, r)["attempts"]) == (None, 0)
        for r in rows
        if _row(db, r)["status"] == "pending"
    )
    # Nothing was ever written back to pending: only the claim and the outcome.
    assert writes == [{"sending"}, {"sent"}]


# ------------------------------------------- a failure part of the way through ----


def _three_teams(db) -> tuple[dict, dict, dict]:
    """A due post for each of three teams, P1's window ending first and P3's last."""
    p3 = "d0000000-0000-0000-0000-000000000003"
    db.rows("projects").append({"id": p3, "class_id": CLASS, "final_review_at": None})
    db.rows("chat_connections").append(
        connection(p3, channel_id="2200000000000000033", webhook_id="1100000000000000003")
    )
    first = post()
    second = deadline_post(P2)
    third = {**deadline_post(p3), "expires_at": "2026-11-11T06:00:00+00:00"}
    _queue(db, first, second, third)
    return first, second, third


def test_each_teams_rows_are_written_right_after_its_post(db, discord, monkeypatch):
    first, second, third = _three_teams(db)
    real_write = posts._write
    calls = []

    def failing_second(client, changes):
        calls.append(len(changes))
        if len(calls) == 2:
            raise RuntimeError("the database went away")
        return real_write(client, changes)

    monkeypatch.setattr(posts, "_write", failing_second)

    with pytest.raises(RuntimeError):
        _deliver(db)

    assert _row(db, first)["status"] == "sent"  # written before the second team was posted
    assert _row(db, second)["status"] == "sending"  # posted, its outcome not written
    assert _row(db, third)["status"] == "pending"  # the run stopped: never claimed, never posted
    assert len(discord.made("POST")) == 2


def test_a_failure_marking_a_connection_broken_leaves_earlier_teams_written(
    db, discord, monkeypatch
):
    first, second, third = _three_teams(db)
    discord.posts = [httpx2.Response(204), httpx2.Response(404)]

    def failing(*_args, **_kwargs):
        raise RuntimeError("the database went away")

    monkeypatch.setattr(posts, "mark_broken", failing)

    with pytest.raises(RuntimeError):
        _deliver(db)

    assert _row(db, first)["status"] == "sent"
    assert _row(db, third)["status"] == "pending"
    assert len(discord.made("POST")) == 2


def test_no_row_is_posted_more_than_five_times_even_when_no_outcome_is_ever_written(
    db, discord, monkeypatch
):
    [row] = _queue(db, post(expires_at="2026-11-11T05:00:00+00:00"))

    def lost(*_args, **_kwargs):
        raise RuntimeError("the database went away")

    monkeypatch.setattr(posts, "_write", lost)
    now = NOW
    for _ in range(posts.MAX_ATTEMPTS + 3):
        with contextlib.suppress(RuntimeError):
            _deliver(db, now=now)
        now += posts.LEASE + timedelta(seconds=1)

    assert len(discord.made("POST")) == posts.MAX_ATTEMPTS
    stored = _row(db, row)
    assert (stored["status"], stored["attempts"], stored["last_error"]) == (
        "failed",
        posts.MAX_ATTEMPTS,
        "lease_expired",
    )


def test_a_reclaimed_row_that_discord_refuses_again_counts_both_tries(db, discord):
    [row] = _queue(
        db,
        post(
            status="sending",
            locked_until=(NOW - timedelta(seconds=1)).isoformat(),
            attempts=1,
            expires_at="2026-11-11T05:00:00+00:00",
        ),
    )
    discord.posts = [httpx2.Response(503)]

    _deliver(db)

    assert (_row(db, row)["status"], _row(db, row)["attempts"]) == ("pending", 3)


def test_delivery_logs_ids_and_statuses_only(db, discord, caplog):
    caplog.set_level(logging.DEBUG)
    _queue(
        db,
        post(payload=post_payload(title="Secret planning", location="Room 9")),
        deadline_post(P2),
    )
    discord.posts = [httpx2.Response(400), httpx2.Response(404)]

    _deliver(db)

    logged = "\n".join(record.getMessage() for record in caplog.records)
    for private in (OLD_WEBHOOK_TOKEN, "Secret planning", "Room 9", "TSR 4", ZOOM):
        assert private not in logged


# ------------------------------------------------------------ two services ----


@pytest.fixture
def stub(db, monkeypatch):
    """P1 is on the stub service too, and both services post."""
    monkeypatch.setattr(settings, "CHAT_REMINDERS", frozenset({"discord", "slack"}))
    db.rows("chat_connections").append(stub_connection(P1))
    return register_stub(monkeypatch)


def test_each_service_gets_its_own_message_in_its_own_words(db, discord, stub):
    _queue(db, post(), post(provider="slack"))

    assert _deliver(db) == 2

    assert _content(discord.made("POST")[0]) == provider.render("ta_meeting", post_payload())
    assert stub.posted == [(STUB_SECRET, "ta_meeting: TA meeting")]
    assert {r["status"] for r in db.rows("chat_posts")} == {"sent"}


def test_a_message_holds_what_its_own_service_allows(db, discord, stub):
    _queue(db, *(post() for _ in range(5)), *(post(provider="slack") for _ in range(5)))

    assert _deliver(db) == 2

    assert len(_content(discord.made("POST")[0]).split("\n")) == 5
    assert len(stub.posted[0][1].split("\n")) == stub.max_lines == 3


def test_one_service_breaking_leaves_the_others_rows_and_connection(db, discord, stub):
    stub.result = PostResult("gone", status=404)
    mine = _queue(db, post(), post(due_at="2026-11-10T22:30:00+00:00"))
    theirs = _queue(
        db, post(provider="slack"), post(provider="slack", due_at="2026-11-10T22:30:00+00:00")
    )

    assert _deliver(db) == 1

    assert [_row(db, r)["status"] for r in mine] == ["sent", "pending"]
    assert [_row(db, r)["status"] for r in theirs] == ["skipped", "skipped"]
    states = {(c["project_id"], c["provider"]): c["state"] for c in db.rows("chat_connections")}
    assert states == {
        (P1, "discord"): "active",
        (P2, "discord"): "active",
        (P1, "slack"): "broken",
    }


def test_a_service_switched_off_posts_nothing_and_its_rows_wait(db, discord, stub, monkeypatch):
    monkeypatch.setattr(settings, "CHAT_REMINDERS", frozenset({"discord"}))
    [mine] = _queue(db, post())
    [theirs] = _queue(db, post(provider="slack"))

    assert _deliver(db) == 1

    assert stub.posted == []
    assert (_row(db, mine)["status"], _row(db, theirs)["status"]) == ("sent", "pending")


def test_a_row_whose_service_went_off_is_not_true_any_more(db, stub):
    rows = _queue(db, post(), post(provider="slack"))
    stub.on = False

    send, skip = posts.still_true(db, rows, NOW)

    assert ([r["provider"] for r in send], [r["provider"] for r in skip]) == (
        ["discord"],
        ["slack"],
    )


def test_a_teams_connection_to_one_service_does_not_stand_for_the_other(db, stub):
    db.store["chat_connections"] = [stub_connection(P1)]
    rows = _queue(db, post(), post(provider="slack"))

    send, skip = posts.still_true(db, rows, NOW)

    assert ([r["provider"] for r in send], [r["provider"] for r in skip]) == (
        ["slack"],
        ["discord"],
    )
