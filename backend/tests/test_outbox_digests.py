"""Unread message digests: ``app.outbox.digests`` queues them on the dispatch tick, and builds each
again when it is sent.

The school is in ``Etc/GMT+8`` (UTC-8 all year). It is 4:00 PM on Thursday, Oct 8 there
(2026-10-09T00:00Z), with the clocks pinned. Sam has three unread messages in Team Falcon's channel,
the newest two hours old, and one direct message from Kim, thirty minutes old.
"""

from __future__ import annotations

from datetime import UTC, datetime, timedelta

import pytest

from app.assignments import deadlines
from app.config import settings
from app.core.db import get_client
from app.outbox import controller as outbox
from app.outbox import digests, producing
from app.outbox.kinds import Skip
from tests.fake_supabase import FakeSupabase
from tests.outbox_support import Clock, Mailbox, claim_function

SCHOOL = {
    "id": "5c400000-0000-4000-8000-000000000001",
    "name": "Test College",
    "slug": "test-college",
    "email_domains": ["test.edu"],
    "timezone": "Etc/GMT+8",
}
FAR_SCHOOL = {
    "id": "5c400000-0000-4000-8000-000000000002",
    "name": "Far College",
    "slug": "far-college",
    "email_domains": ["far.edu"],
    "timezone": "Etc/GMT-1",
}
INSTRUCTOR = "11111111-2222-4333-8444-555555555555"
CLASS = "c1a55000-0000-4000-8000-000000000001"
FAR_CLASS = "c1a55000-0000-4000-8000-000000000002"
FALCON = "7ea00000-0000-4000-8000-00000000000f"
SAM = "5a000000-0000-4000-8000-000000000001"
KIM = "5a000000-0000-4000-8000-000000000002"
TIA = "7a000000-0000-4000-8000-000000000004"
TEAM = "c0000000-0000-4000-8000-000000000001"  # Team Falcon's channel
TAS = "c0000000-0000-4000-8000-000000000002"  # Team Falcon · TAs
DM = "c0000000-0000-4000-8000-000000000003"  # Sam and Kim

NOW = datetime(2026, 10, 9, 0, 0, tzinfo=UTC)  # 4:00 PM Thursday at the school
RELATIONS = {
    ("conversations", "projects"): ("project_id", "id", False),
    ("conversations", "profiles!conversations_user_a_fkey"): ("user_a", "id", False),
    ("conversations", "profiles!conversations_user_b_fkey"): ("user_b", "id", False),
    ("class_enrollments", "classes!class_enrollments_class_id_fkey"): ("class_id", "id", False),
    ("notifications", "profiles!notifications_actor_id_fkey"): ("actor_id", "id", False),
}
TABLES = (
    "notifications",
    "conversations",
    "conversation_participants",
    "conversation_reads",
    "conversation_deletes",
    "profiles",
    "classes",
    "class_enrollments",
    "projects",
    "email_outbox",
    "email_suppressions",
    "email_preferences",
)


def iso(moment: datetime) -> str:
    return moment.isoformat()


def note(
    user_id: str,
    conversation_id: str,
    *,
    count: int = 1,
    actor: str | None = KIM,
    at: datetime,
    read: datetime | None = None,
    body: str = "the plan for Friday is in the doc",
) -> dict:
    """A ``message`` notification as ``notify_new_message`` writes it."""
    return {
        "id": f"n-{user_id[-2:]}-{conversation_id[-2:]}-{at.timestamp():.0f}",
        "user_id": user_id,
        "type": "message",
        "title": "New message from Kim Two",
        "body": body,
        "entity_type": "conversation",
        "entity_id": conversation_id,
        "message_count": count,
        "actor_id": actor,
        "created_at": iso(at),
        "read_at": iso(read) if read else None,
    }


def conversation(conversation_id: str, type_: str, last_message_at: datetime | None) -> dict:
    """A conversation as the database keeps it: ``last_message_at`` is its newest message's time."""
    dm = type_ == "dm"
    return {
        "id": conversation_id,
        "type": type_,
        "project_id": None if dm else FALCON,
        "user_a": SAM if dm else None,
        "user_b": KIM if dm else None,
        "last_message_at": iso(last_message_at) if last_message_at else None,
    }


def message(db: FakeSupabase, user_id: str, conversation_id: str, *, at: datetime, **note_args):
    """A message to ``user_id`` at ``at``: the conversation's newest, and its notification."""
    for row in db.rows("conversations"):
        if row["id"] == conversation_id:
            row["last_message_at"] = iso(at)
    db.rows("notifications").append(note(user_id, conversation_id, at=at, **note_args))


def member(conversation_id: str, user_id: str) -> dict:
    return {"conversation_id": conversation_id, "user_id": user_id, "role": "member"}


def world() -> dict[str, list[dict]]:
    tables: dict[str, list[dict]] = {name: [] for name in TABLES}
    tables["profiles"] = [
        {"id": SAM, "email": "sam@test.edu", "first_name": "Sam", "last_name": "One"},
        {"id": KIM, "email": "kim@test.edu", "first_name": "Kim", "last_name": "Two"},
        {"id": TIA, "email": "tia@test.edu", "first_name": "Tia", "last_name": "Three"},
    ]
    tables["classes"] = [
        {
            "id": CLASS,
            "name": "CSE 115A",
            "institution_id": SCHOOL["id"],
            "created_by": INSTRUCTOR,
            "created_at": "2026-09-01T00:00:00+00:00",
        }
    ]
    tables["class_enrollments"] = [
        {"id": "e1", "class_id": CLASS, "user_id": SAM, "enrollment_role": "student"},
        {"id": "e2", "class_id": CLASS, "user_id": KIM, "enrollment_role": "student"},
        {"id": "e3", "class_id": CLASS, "user_id": TIA, "enrollment_role": "ta"},
    ]
    tables["projects"] = [{"id": FALCON, "name": "Team Falcon", "class_id": CLASS}]
    tables["conversations"] = [
        conversation(TEAM, "team_members", NOW - timedelta(hours=2)),
        conversation(TAS, "team_ta", None),
        conversation(DM, "dm", NOW - timedelta(minutes=30)),
    ]
    tables["conversation_participants"] = [
        member(TEAM, SAM),
        member(TEAM, KIM),
        member(TAS, SAM),
        member(TAS, KIM),
        member(TAS, TIA),
        member(DM, SAM),
        member(DM, KIM),
    ]
    tables["conversation_reads"] = [
        {"conversation_id": TEAM, "user_id": SAM, "last_read_at": iso(NOW - timedelta(hours=3))}
    ]
    tables["notifications"] = [
        note(SAM, TEAM, count=3, at=NOW - timedelta(hours=2)),
        note(SAM, DM, count=1, at=NOW - timedelta(minutes=30)),
    ]
    return tables


@pytest.fixture(autouse=True)
def _settings(monkeypatch):
    for name, value in {
        "MAILEROO_API_KEY": "",
        "SMTP_HOST": "",
        "FRONTEND_URL": "https://app.example.com",
        "PUBLIC_API_URL": "https://api.example.com",
        "EMAIL_UNSUBSCRIBE_SECRET": "unsubscribe-secret-for-tests",
        "EMAIL_DEADLINE_REMINDERS": False,
        "EMAIL_MESSAGE_DIGESTS": True,
    }.items():
        monkeypatch.setattr(settings, name, value)
    from app.institutions import controller as institutions

    monkeypatch.setattr(institutions, "_cache", (float("inf"), [dict(SCHOOL), dict(FAR_SCHOOL)]))
    producing.forget_runs()
    yield
    producing.forget_runs()


@pytest.fixture
def clock(monkeypatch) -> Clock:
    clock = Clock()
    clock.wall = NOW
    monkeypatch.setattr(outbox, "_now", clock.now)
    monkeypatch.setattr(outbox, "_monotonic", clock.monotonic)
    monkeypatch.setattr(deadlines, "now_utc", clock.now)
    return clock


@pytest.fixture
def mail(monkeypatch, clock) -> Mailbox:
    box = Mailbox(clock)
    monkeypatch.setattr("app.utils.email_transport.send", box.send)
    return box


@pytest.fixture
def db(monkeypatch, clock, mail) -> FakeSupabase:
    db = FakeSupabase(relations=RELATIONS, **world())
    db.rpcs["claim_email_outbox"] = claim_function(db, clock)
    monkeypatch.setattr("app.core.db.service_client", db, raising=False)
    return db


def run(fresh: bool = False) -> int:
    if fresh:
        producing.forget_runs()
    return digests.queue_due_digests(get_client(), outbox._monotonic() + 30)


def digest_rows(db: FakeSupabase) -> list[dict]:
    return [row for row in db.rows("email_outbox") if row["kind"] == "message_digest"]


def tables_read(db: FakeSupabase) -> list[str]:
    return [query["table"] for query in db.queries]


SAM_DIGEST = {
    "total_unread": 4,
    "conversations": [
        {
            "name": "Kim Two",
            "kind": "direct",
            "unread_count": 1,
            "latest_sender": "Kim Two",
            "latest_at": "today 3:30 PM -08",
            "link": f"https://app.example.com/app/messages/{DM}",
        },
        {
            "name": "Team Falcon",
            "kind": "team",
            "unread_count": 3,
            "latest_sender": "Kim Two",
            "latest_at": "today 2:00 PM -08",
            "link": f"https://app.example.com/app/messages/{TEAM}",
        },
    ],
}


# -- wording ---------------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("at", "said"),
    [
        (NOW - timedelta(minutes=30), "today 3:30 PM -08"),
        (NOW - timedelta(hours=20), "yesterday 8:00 PM -08"),
        (NOW - timedelta(days=3), "Monday 4:00 PM -08"),
        (NOW - timedelta(days=7), "Oct 1, 4:00 PM -08"),
    ],
)
def test_when_a_message_came_is_said_from_the_reader_s_day(at, said):
    from zoneinfo import ZoneInfo

    assert digests.when_text(at, ZoneInfo("Etc/GMT+8"), NOW) == said


# -- who is due ------------------------------------------------------------------------------


def test_nothing_is_read_or_queued_while_the_setting_is_off(db, clock, monkeypatch):
    monkeypatch.setattr(settings, "EMAIL_MESSAGE_DIGESTS", False)
    assert run() == 0
    assert db.queries == []


def test_nothing_waiting_an_hour_reads_the_notifications_and_stops(db, clock):
    db.rows("notifications")[0]["created_at"] = iso(NOW - timedelta(minutes=59))
    assert run() == 0
    assert tables_read(db) == ["notifications"]


def test_someone_with_a_message_waiting_an_hour_is_queued_a_digest(db, clock):
    assert run() == 1

    [row] = digest_rows(db)
    assert row["user_id"] == SAM
    assert row["to_email"] == "sam@test.edu"
    assert row["dedupe_key"] == f"message_digest:{SAM}:2026-10-08"
    assert row["payload"] == SAM_DIGEST
    assert row["class_id"] is None and row["created_by"] is None


def test_a_run_that_queues_stays_within_its_round_trips(db, clock):
    db.reset_counter()
    run()
    assert sorted(tables_read(db)) == sorted(
        [
            "notifications",
            "email_outbox",  # the last digests
            "conversations",
            "conversation_participants",
            "conversation_reads",
            "conversation_deletes",
            "profiles",
            "class_enrollments",
            "classes",
            "email_outbox",  # the insert
        ]
    )


def test_a_digest_never_holds_message_text(db, clock, mail):
    outbox.dispatch_tick(budget_seconds=30)
    [message] = mail.sent
    assert "the plan for Friday" not in message.text
    assert "the plan for Friday" not in (message.html or "")
    assert message.subject == "4 unread messages"
    assert "Turn off message digests" in message.text


def test_the_conversations_are_named_as_their_reader_knows_them(db, clock):
    message(db, SAM, TAS, count=2, actor=TIA, at=NOW - timedelta(hours=4))
    db.rows("profiles")[1].update(first_name="", last_name="")  # Kim has no name
    run()
    [row] = digest_rows(db)
    names = [(c["name"], c["latest_sender"]) for c in row["payload"]["conversations"]]
    assert names == [
        ("Direct message", "Someone"),
        ("Team Falcon", "Someone"),
        ("Team Falcon · TAs", "Tia Three"),
    ]
    assert "kim@test.edu" not in str(row["payload"])


def test_only_five_are_shown_and_the_total_counts_them_all(db, clock):
    for n in range(5):
        conversation_id = f"c0000000-0000-4000-8000-0000000000{n + 10}"
        db.rows("conversations").append({**conversation(DM, "dm", None), "id": conversation_id})
        db.rows("conversation_participants").append(member(conversation_id, SAM))
        message(db, SAM, conversation_id, count=2, at=NOW - timedelta(hours=3 + n))
    run()
    [row] = digest_rows(db)
    payload = row["payload"]
    assert payload["total_unread"] == 4 + 10
    assert len(payload["conversations"]) == 5
    assert payload["more_count"] == 2


@pytest.mark.parametrize(
    "change",
    [
        # Read since its newest message.
        lambda db: db.rows("conversation_reads").append(
            {"conversation_id": DM, "user_id": SAM, "last_read_at": iso(NOW - timedelta(minutes=5))}
        ),
        # No longer in the conversation.
        lambda db: db.rows("conversation_participants").remove(member(DM, SAM)),
        # Hidden since its newest message.
        lambda db: db.rows("conversation_deletes").append(
            {"conversation_id": DM, "user_id": SAM, "deleted_at": iso(NOW - timedelta(minutes=5))}
        ),
        # The conversation is gone.
        lambda db: db.rows("conversations").pop(2),
    ],
    ids=["read", "left", "hidden", "deleted"],
)
def test_a_conversation_read_left_or_hidden_is_not_listed(db, clock, change):
    change(db)
    run()
    [row] = digest_rows(db)
    assert [c["name"] for c in row["payload"]["conversations"]] == ["Team Falcon"]
    assert row["payload"]["total_unread"] == 3


def test_a_conversation_read_before_its_newest_message_is_still_unread(db, clock):
    # Sam read the team channel three hours ago; its newest message came two hours ago.
    run()
    assert digest_rows(db)[0]["payload"]["conversations"][1]["name"] == "Team Falcon"


def test_nobody_is_due_when_what_waited_was_read(db, clock):
    db.rows("conversation_reads")[0]["last_read_at"] = iso(NOW - timedelta(minutes=10))
    assert run() == 0  # the direct message has not waited an hour yet


def test_at_most_one_digest_a_day(db, clock):
    assert run() == 1
    # Something new after it: the TAs' channel, two hours later.
    message(db, SAM, TAS, at=NOW + timedelta(hours=2))
    clock.advance(23 * 3600)
    assert run(fresh=True) == 0
    clock.advance(3600)
    assert run(fresh=True) == 1
    assert [row["dedupe_key"] for row in digest_rows(db)] == [
        f"message_digest:{SAM}:2026-10-08",
        f"message_digest:{SAM}:2026-10-09",
    ]


def test_a_digest_does_not_repeat_what_the_last_one_said(db, clock):
    assert run() == 1
    clock.advance(25 * 3600)  # the same unread messages a day later: nothing new
    assert run(fresh=True) == 0


def test_no_digest_at_night_and_the_morning_s_run_sends_it(db, clock):
    clock.wall = datetime(2026, 10, 9, 6, 0, tzinfo=UTC)  # 10:00 PM at the school
    assert run() == 0
    clock.wall = datetime(2026, 10, 9, 16, 0, tzinfo=UTC)  # 8:00 AM
    assert run(fresh=True) == 1


def test_the_zone_is_the_school_of_the_reader_s_newest_class(db, clock):
    db.rows("classes").append(
        {
            "id": FAR_CLASS,
            "name": "CS 101",
            "institution_id": FAR_SCHOOL["id"],
            "created_by": INSTRUCTOR,
            "created_at": "2026-09-15T00:00:00+00:00",
        }
    )
    db.rows("class_enrollments").append(
        {"id": "e4", "class_id": FAR_CLASS, "user_id": SAM, "enrollment_role": "student"}
    )
    clock.wall = datetime(2026, 10, 8, 16, 0, tzinfo=UTC)  # 5:00 PM there, 8:00 AM at home
    for row in db.rows("notifications"):
        row["created_at"] = iso(clock.wall - timedelta(hours=2))
    for row in db.rows("conversations"):
        if row["last_message_at"]:
            row["last_message_at"] = iso(clock.wall - timedelta(hours=2))
    run()
    [row] = digest_rows(db)
    assert row["payload"]["conversations"][0]["latest_at"] == "today 3:00 PM +01"
    assert row["dedupe_key"].endswith(":2026-10-08")


def test_an_instructor_s_zone_comes_from_the_class_they_teach(db, clock):
    db.rows("profiles").append(
        {"id": INSTRUCTOR, "email": "ina@test.edu", "first_name": "Ina", "last_name": "S"}
    )
    db.rows("conversation_participants").append(member(TEAM, INSTRUCTOR))
    db.rows("notifications")[:] = [note(INSTRUCTOR, TEAM, at=NOW - timedelta(hours=2))]
    run()
    [row] = digest_rows(db)
    assert row["user_id"] == INSTRUCTOR
    assert row["payload"]["conversations"][0]["latest_at"] == "today 2:00 PM -08"


def test_two_unread_rows_for_one_conversation_are_one_listing(db, clock):
    # A message written as the first row was being read starts a second unread row.
    message(db, SAM, TEAM, count=2, actor=TIA, at=NOW - timedelta(hours=1, minutes=30))
    run()
    [row] = digest_rows(db)
    team = [c for c in row["payload"]["conversations"] if c["name"] == "Team Falcon"]
    assert [(c["unread_count"], c["latest_sender"], c["latest_at"]) for c in team] == [
        (5, "Tia Three", "today 2:30 PM -08")
    ]
    assert row["payload"]["total_unread"] == 6


def test_a_notification_that_names_no_conversation_is_left_out(db, clock):
    db.rows("notifications").append(note(SAM, "not-a-conversation", at=NOW - timedelta(hours=3)))
    run()
    [row] = digest_rows(db)
    assert len(row["payload"]["conversations"]) == 2


def test_an_old_or_read_notification_is_not_counted(db, clock):
    db.rows("notifications")[:] = [
        note(SAM, TEAM, at=NOW - timedelta(days=8)),
        note(SAM, DM, at=NOW - timedelta(hours=2), read=NOW - timedelta(hours=1)),
    ]
    assert run() == 0


def test_someone_without_an_address_gets_none(db, clock):
    db.rows("profiles")[0]["email"] = None
    assert run() == 0


def test_runs_are_spaced_five_minutes_apart(db, clock):
    run()
    db.reset_counter()
    clock.advance(digests.RUN_EVERY_SECONDS - 1)
    assert digests.queue_due_digests(get_client(), outbox._monotonic() + 30) == 0
    assert db.executes == 0


# -- when it is sent -------------------------------------------------------------------------


def test_a_digest_is_built_again_when_it_is_sent(db, clock):
    run()
    [row] = digest_rows(db)
    db.rows("notifications")[0]["message_count"] = 5  # two more since
    db.reset_counter()

    fresh = digests.refresh(get_client(), row)

    assert fresh["total_unread"] == 6
    assert len(tables_read(db)) == 8  # the person's notifications, then one wave


def test_a_digest_read_meanwhile_is_skipped(db, clock):
    run()
    [row] = digest_rows(db)
    for notification in db.rows("notifications"):
        notification["read_at"] = iso(NOW)
    assert digests.refresh(get_client(), row) == Skip("no longer relevant")


def test_turning_the_setting_off_skips_what_is_still_queued(db, clock, monkeypatch):
    run()
    [row] = digest_rows(db)
    monkeypatch.setattr(settings, "EMAIL_MESSAGE_DIGESTS", False)
    assert digests.refresh(get_client(), row) == Skip("turned off")


def test_a_row_without_a_recipient_account_is_not_sent(db, clock):
    assert digests.refresh(get_client(), {"id": "r1", "payload": {}}) == Skip("no longer relevant")


# -- what counts as read ---------------------------------------------------------------------


def test_a_conversation_read_before_its_notification_was_written_is_not_listed(db, clock):
    # The reader had the thread open: the newest message came at 3:30 PM, they read it a second
    # later, and their notification row was written a second after that. The inbox counts it read.
    newest = NOW - timedelta(minutes=30)
    db.rows("notifications")[1]["created_at"] = iso(newest + timedelta(seconds=2))
    db.rows("conversation_reads").append(
        {"conversation_id": DM, "user_id": SAM, "last_read_at": iso(newest + timedelta(seconds=1))}
    )
    run()
    [row] = digest_rows(db)
    assert [c["name"] for c in row["payload"]["conversations"]] == ["Team Falcon"]


def test_a_conversation_whose_newest_message_is_the_reader_s_own_is_not_listed(db, clock):
    # Sam answered Kim at 3:45 PM: sending marks the conversation read up to that message.
    answered = NOW - timedelta(minutes=15)
    db.rows("conversations")[2]["last_message_at"] = iso(answered)
    db.rows("conversation_reads").append(
        {"conversation_id": DM, "user_id": SAM, "last_read_at": iso(answered)}
    )
    run()
    [row] = digest_rows(db)
    assert [c["name"] for c in row["payload"]["conversations"]] == ["Team Falcon"]


# -- a digest that did not go out ------------------------------------------------------------


@pytest.mark.parametrize("ended", ["skipped", "failed"])
def test_a_digest_that_was_not_sent_does_not_hold_back_the_next_day_s(db, clock, ended):
    assert run() == 1
    digest_rows(db)[0]["status"] = ended
    message(db, SAM, TAS, at=NOW + timedelta(hours=2))  # 6:00 PM
    clock.advance(16 * 3600)  # 8:00 AM the next day
    assert run(fresh=True) == 1
    assert digest_rows(db)[1]["dedupe_key"] == f"message_digest:{SAM}:2026-10-09"


def test_a_digest_skipped_today_is_not_followed_by_another_today(db, clock):
    # The key is the reader's day: what is new later that day waits for the next one.
    assert run() == 1
    digest_rows(db)[0]["status"] = "skipped"
    message(db, SAM, TAS, at=NOW + timedelta(hours=1))
    clock.advance(int(2.5 * 3600))  # 6:30 PM the same day
    assert run(fresh=True) == 0
    assert len(digest_rows(db)) == 1


def test_a_sent_digest_holds_back_the_next_for_a_day(db, clock):
    assert run() == 1
    digest_rows(db)[0]["status"] = "sent"
    message(db, SAM, TAS, at=NOW + timedelta(hours=2))
    clock.advance(16 * 3600)
    assert run(fresh=True) == 0


# -- night -----------------------------------------------------------------------------------


def test_a_digest_that_would_go_out_at_night_is_skipped(db, clock):
    run()
    [row] = digest_rows(db)
    clock.wall = datetime(2026, 10, 9, 6, 0, tzinfo=UTC)  # 10:00 PM at the school
    assert digests.refresh(get_client(), row) == Skip("quiet hours")


def test_at_night_the_conversations_are_not_read_and_the_next_run_reads_only_what_is_unread(
    db, clock
):
    clock.wall = datetime(2026, 10, 9, 6, 0, tzinfo=UTC)  # 10:00 PM at the school
    assert run() == 0
    assert "conversations" not in tables_read(db)

    db.reset_counter()
    clock.advance(digests.RUN_EVERY_SECONDS)
    assert digests.queue_due_digests(get_client(), outbox._monotonic() + 30) == 0
    assert tables_read(db) == ["notifications"]

    clock.wall = datetime(2026, 10, 9, 16, 0, tzinfo=UTC)  # 8:00 AM
    clock.advance(digests.RUN_EVERY_SECONDS)
    assert digests.queue_due_digests(get_client(), outbox._monotonic() + 30) == 1


def test_someone_with_nothing_to_list_is_left_alone_until_a_new_message(db, clock):
    # Sam's one unread conversation is a team channel Sam has since left.
    db.rows("notifications").pop(1)
    for row in db.rows("conversation_participants"):
        if (row["conversation_id"], row["user_id"]) == (TEAM, SAM):
            row["user_id"] = TIA
    assert run() == 0

    db.reset_counter()
    clock.advance(digests.RUN_EVERY_SECONDS)
    assert digests.queue_due_digests(get_client(), outbox._monotonic() + 30) == 0
    assert tables_read(db) == ["notifications"]

    message(db, SAM, DM, at=NOW - timedelta(minutes=61))  # a direct message, waiting an hour
    clock.advance(digests.RUN_EVERY_SECONDS)
    assert digests.queue_due_digests(get_client(), outbox._monotonic() + 30) == 1
