"""The email outbox engine (app.outbox.controller) and the kinds of email it sends (app.outbox.kinds).

Everything runs against FakeSupabase, with the doubles of tests/outbox_support.py: a claim
function that does in Python what ``claim_email_outbox`` does in SQL, a stand-in for
``email_transport.send`` that records each message, and a clock. Time belongs to the tests:
``_now`` and ``_monotonic`` are patched, so leases, backoff and budgets are exact.
"""

from __future__ import annotations

import logging
import re
import uuid
from datetime import timedelta
from types import SimpleNamespace

import pytest
from postgrest.types import ReturnMethod

from app.config import settings
from app.core.db import get_client
from app.core.errors import DatabaseError, DatabaseUnavailableError
from app.emails import render_email
from app.notifications import controller as notifications
from app.outbox import controller as outbox
from app.outbox import digests, invite_jobs, kinds, reminders
from app.outbox import preferences as prefs
from app.outbox.kinds import KINDS, Kind, RenderContext, Rendered, get_kind
from app.utils.email_transport import (
    EmailMessage,
    EmailMisconfiguredError,
    EmailNotConfiguredError,
    PermanentEmailError,
    TransientEmailError,
    reference_id_for,
)
from tests.fake_supabase import FakeSupabase
from tests.outbox_support import NOW, START, Clock, Mailbox, claim_function

INSTRUCTOR = "11111111-2222-4333-8444-555555555555"
STUDENT = "1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d"
CLASS = "c1a55000-0000-4000-8000-000000000001"
BATCH = "ba7c0000-0000-4000-8000-000000000001"

INVITE_PAYLOAD = {
    "class_name": "CSE 115C",
    "course_code": "ABCD1234",
    "instructor_name": "Ina Structor",
    "registered": False,
}

TABLES = ("email_outbox", "email_suppressions", "email_preferences", "notifications", "profiles")

#: The columns every inserted outbox row carries, whatever the caller set.
EVERY_COLUMN = {
    "id",
    "kind",
    "to_email",
    "payload",
    "user_id",
    "class_id",
    "batch_id",
    "created_by",
    "dedupe_key",
    "status",
    "attempts",
    "next_attempt_at",
    "locked_until",
    "last_error",
    "provider_reference_id",
    "sent_at",
    "delivered_at",
    "created_at",
    "updated_at",
}

NO_COUNTS = {
    "expanded": 0,
    "claimed": 0,
    "sent": 0,
    "retried": 0,
    "failed": 0,
    "skipped": 0,
    "unavailable": False,
    "paused": False,
    # Discord's reminder steps run first in every tick; they do nothing while Discord is off.
    "discord_planned": 0,
    "discord_posted": 0,
}

#: The transport refusing us rather than the email: every other row would fail the same way.
MISCONFIGURED = [
    pytest.param(
        EmailMisconfiguredError("Maileroo refused the request (HTTP 401: invalid key)"),
        id="misconfigured",
    ),
    pytest.param(EmailNotConfiguredError("Email delivery is not configured."), id="not-configured"),
]


# -- time, mail and the database ---------------------------------------------------------------


class FailingDb(FakeSupabase):
    """FakeSupabase whose table requests for which ``fails(table, op)`` holds raise ``error(...)``.

    ``error(operation, table)`` builds the ``DatabaseError`` the real client would raise.
    """

    def __init__(self, fails, error, **tables):
        super().__init__(**tables)
        self._fails = fails
        self._error = error

    def table(self, name):
        query = super().table(name)
        execute = query.execute

        def maybe_fail():
            if self._fails(name, query._op):
                raise self._error("read" if query._op == "select" else "write", name)
            return execute()

        query.execute = maybe_fail
        return query


class TextBodyDb(FakeSupabase):
    """FakeSupabase whose reads of one table answer text, as postgrest-py hands back a 2xx body
    that is not JSON (a proxy's error page, say)."""

    def __init__(self, text_table: str, **tables):
        super().__init__(**tables)
        self._text_table = text_table

    def table(self, name):
        query = super().table(name)
        if name == self._text_table:
            execute = query.execute

            def text_body():
                result = execute()
                if query._op != "select":
                    return result
                return SimpleNamespace(data="<html>502 Bad Gateway</html>", count=None)

            query.execute = text_body
        return query


def outage(operation, target):
    return DatabaseUnavailableError(
        operation=operation,
        target=target,
        pg_code="57014",
        pg_message="canceling statement due to statement timeout",
    )


def denied(operation, target):
    return DatabaseError(
        operation=operation,
        target=target,
        pg_code="42501",
        pg_message=f"permission denied for {target}",
    )


def missing(pg_code):
    def make(operation, target):
        return DatabaseError(
            operation=operation,
            target=target,
            pg_code=pg_code,
            pg_message=f"Could not find '{target}' in the schema cache",
        )

    return make


def raising(error: Exception):
    def fail(*args, **kwargs):
        raise error

    return fail


def empty_tables() -> dict[str, list]:
    return {name: [] for name in TABLES}


def install(monkeypatch, clock: Clock, db: FakeSupabase) -> FakeSupabase:
    """Make ``db`` the service client, with ``claim_email_outbox`` running against its rows."""
    db.rpcs.setdefault("claim_email_outbox", claim_function(db, clock))
    monkeypatch.setattr("app.core.db.service_client", db, raising=False)
    return db


@pytest.fixture(autouse=True)
def _settings(monkeypatch):
    """No mail provider whatever the developer's .env holds, and fixed bases for links."""
    for name, value in {
        "MAILEROO_API_KEY": "",
        "SMTP_HOST": "",
        "SMTP_USER": "",
        "SMTP_PASSWORD": "",
        "FRONTEND_URL": "https://app.example.com",
        "PUBLIC_API_URL": "https://api.example.com",
        "EMAIL_UNSUBSCRIBE_SECRET": "unsubscribe-secret-for-tests",
        # Off, as they ship: the producers' own tests turn them on.
        "EMAIL_DEADLINE_REMINDERS": False,
        "EMAIL_MESSAGE_DIGESTS": False,
    }.items():
        monkeypatch.setattr(settings, name, value)


@pytest.fixture
def clock(monkeypatch) -> Clock:
    clock = Clock()
    monkeypatch.setattr(outbox, "_now", clock.now)
    monkeypatch.setattr(outbox, "_monotonic", clock.monotonic)
    return clock


@pytest.fixture
def mail(monkeypatch, clock) -> Mailbox:
    box = Mailbox(clock)
    monkeypatch.setattr("app.utils.email_transport.send", box.send)
    return box


@pytest.fixture
def db(monkeypatch, clock, mail) -> FakeSupabase:
    return install(monkeypatch, clock, FakeSupabase(**empty_tables()))


# -- rows ------------------------------------------------------------------------------------


def queued(
    to: str = "student@ucsc.edu",
    *,
    kind: str = "class_invite",
    payload: dict | None = None,
    key: str | None = None,
    user_id: str | None = None,
    class_id: str | None = CLASS,
    created_by: str | None = INSTRUCTOR,
) -> outbox.OutboxRow:
    return outbox.OutboxRow(
        kind=kind,
        to_email=to,
        payload=dict(INVITE_PAYLOAD) if payload is None else payload,
        user_id=user_id,
        class_id=class_id,
        batch_id=BATCH,
        created_by=created_by,
        dedupe_key=key,
    )


def stored(db: FakeSupabase, row: outbox.OutboxRow, **columns) -> dict:
    """Put ``row`` straight into the table (pending and due now, unless ``columns`` say otherwise)."""
    record = {**row.as_insert(owned=False, now=NOW), **columns}
    db.rows("email_outbox").append(record)
    return record


def row_of(db: FakeSupabase, row_id: str) -> dict:
    return next(record for record in db.rows("email_outbox") if record["id"] == row_id)


def send_owned(*rows: outbox.OutboxRow, budget: float = 30.0) -> dict[str, str]:
    """Queue ``rows`` leased to the caller, then deliver them: what a request does."""
    client = get_client()
    owned = outbox.enqueue(client, list(rows), owned=True)
    return outbox.deliver_owned_rows(client, owned, budget_seconds=budget)


def deliver(*records: dict, budget: float = 30.0) -> dict[str, str]:
    """Deliver rows already in the table and leased to the caller."""
    return outbox.deliver_owned_rows(
        get_client(), [dict(record) for record in records], budget_seconds=budget
    )


def leased(db: FakeSupabase, row: outbox.OutboxRow, *, attempts: int) -> dict:
    return stored(
        db,
        row,
        status="sending",
        attempts=attempts,
        locked_until=(NOW + timedelta(seconds=outbox.LEASE_SECONDS)).isoformat(),
    )


def note_of(db: FakeSupabase) -> dict:
    """The one notification written, without the id the fake gives it."""
    [note] = db.rows("notifications")
    return {key: value for key, value in note.items() if key != "id"}


def reads_of(db: FakeSupabase, table: str) -> list[dict]:
    return [query for query in db.queries if query["table"] == table]


def outbox_logs(caplog) -> list[tuple[str, str]]:
    """The outbox's log records, as (level, message)."""
    return [
        (record.levelname, record.getMessage())
        for record in caplog.records
        if record.name == "app.outbox.controller"
    ]


def tick(budget: float = 30.0) -> dict:
    return outbox.dispatch_tick(budget_seconds=budget)


def error_logs(caplog) -> list[str]:
    """The outbox's ERROR (and worse) log messages."""
    return [
        record.getMessage()
        for record in caplog.records
        if record.name == "app.outbox.controller" and record.levelno >= logging.ERROR
    ]


# -- OutboxRow.as_insert ---------------------------------------------------------------------


def test_as_insert_writes_every_column_whether_owned_or_not():
    # PostgREST needs the same keys in every object of a bulk write, so nothing is left out.
    row = queued(key="k")
    bare = outbox.OutboxRow(kind="custom_invite", to_email="a@ucsc.edu", payload={})
    for candidate in (row, bare):
        assert set(candidate.as_insert(owned=False, now=NOW)) == EVERY_COLUMN
        assert set(candidate.as_insert(owned=True, now=NOW)) == EVERY_COLUMN


def test_as_insert_trims_and_lower_cases_the_address():
    inserted = queued("  Ann@Example.COM \n").as_insert(owned=False, now=NOW)
    assert inserted["to_email"] == "ann@example.com"


def test_a_row_that_is_not_owned_is_pending_and_due_now():
    row = queued(key="invite:1", user_id=STUDENT)
    assert row.as_insert(owned=False, now=NOW) == {
        "id": row.id,
        "kind": "class_invite",
        "to_email": "student@ucsc.edu",
        "payload": INVITE_PAYLOAD,
        "user_id": STUDENT,
        "class_id": CLASS,
        "batch_id": BATCH,
        "created_by": INSTRUCTOR,
        "dedupe_key": "invite:1",
        "status": "pending",
        "attempts": 0,
        "next_attempt_at": NOW.isoformat(),
        "locked_until": None,
        "last_error": None,
        "provider_reference_id": None,
        "sent_at": None,
        "delivered_at": None,
        "created_at": NOW.isoformat(),
        "updated_at": NOW.isoformat(),
    }


def test_an_owned_row_is_already_leased_to_the_caller():
    row = queued()
    owned = row.as_insert(owned=True, now=NOW)
    assert (owned["status"], owned["attempts"]) == ("sending", 1)
    assert owned["locked_until"] == (NOW + timedelta(seconds=outbox.LEASE_SECONDS)).isoformat()
    # Apart from the lease, it is the same row.
    lease = {"status", "attempts", "locked_until"}
    not_owned = row.as_insert(owned=False, now=NOW)
    assert {k: v for k, v in owned.items() if k not in lease} == {
        k: v for k, v in not_owned.items() if k not in lease
    }


def test_every_row_gets_its_own_uuid():
    first, second = queued(), queued()
    assert first.id != second.id
    assert str(uuid.UUID(first.id)) == first.id


def test_typed_ids_are_written_as_text():
    row = outbox.OutboxRow(
        kind="class_invite",
        to_email="a@ucsc.edu",
        payload={},
        user_id=uuid.UUID(STUDENT),
        class_id=uuid.UUID(CLASS),
        batch_id=uuid.UUID(BATCH),
        created_by=uuid.UUID(INSTRUCTOR),
    )
    inserted = row.as_insert(owned=False, now=NOW)
    assert (inserted["user_id"], inserted["class_id"], inserted["batch_id"]) == (
        STUDENT,
        CLASS,
        BATCH,
    )
    assert inserted["created_by"] == INSTRUCTOR


# -- enqueue ---------------------------------------------------------------------------------


def test_enqueue_inserts_the_rows_and_returns_them(db):
    rows = [queued("a@ucsc.edu"), queued("b@ucsc.edu")]
    inserted = outbox.enqueue(get_client(), rows)
    assert inserted == [row.as_insert(owned=False, now=NOW) for row in rows]
    assert db.rows("email_outbox") == inserted
    assert db.executes == 1


def test_enqueue_owned_rows_are_leased_to_the_caller(db):
    [inserted] = outbox.enqueue(get_client(), [queued()], owned=True)
    assert (inserted["status"], inserted["attempts"]) == ("sending", 1)
    assert inserted["locked_until"] == (NOW + timedelta(seconds=outbox.LEASE_SECONDS)).isoformat()


def test_enqueue_skips_a_dedupe_key_that_is_already_queued(db):
    first = queued("a@ucsc.edu", key="invite:a")
    outbox.enqueue(get_client(), [first])
    again, fresh = queued("a@ucsc.edu", key="invite:a"), queued("b@ucsc.edu", key="invite:b")

    inserted = outbox.enqueue(get_client(), [again, fresh])

    assert [row["id"] for row in inserted] == [fresh.id]
    assert [row["id"] for row in db.rows("email_outbox")] == [first.id, fresh.id]


def test_enqueue_keeps_the_first_of_a_dedupe_key_repeated_in_one_call(db):
    first, repeat, other = (
        queued("a@ucsc.edu", key="k"),
        queued("b@ucsc.edu", key="k"),
        queued("c@ucsc.edu", key="j"),
    )
    inserted = outbox.enqueue(get_client(), [first, repeat, other])
    assert [row["id"] for row in inserted] == [first.id, other.id]
    assert db.executes == 1


def test_enqueue_does_not_send_a_repeated_dedupe_key(db, monkeypatch):
    # Postgres would skip the repeat as well; not sending it keeps the first either way.
    sent: list[list[dict]] = []
    table = db.table

    def recording_table(name):
        query = table(name)
        upsert = query.upsert

        def recording_upsert(payload, **options):
            sent.append(payload)
            return upsert(payload, **options)

        query.upsert = recording_upsert
        return query

    monkeypatch.setattr(db, "table", recording_table)

    outbox.enqueue(
        get_client(),
        [queued("a@ucsc.edu", key="k"), queued("b@ucsc.edu", key="k"), queued("c@ucsc.edu")],
    )

    [payload] = sent
    assert [item["to_email"] for item in payload] == ["a@ucsc.edu", "c@ucsc.edu"]


def test_enqueue_inserts_every_row_without_a_dedupe_key(db):
    # Postgres never matches a NULL key: rows without one are all inserted, next to rows already
    # queued without one too. A repeated key still counts once.
    outbox.enqueue(get_client(), [queued("a@ucsc.edu")])
    rows = [
        queued("b@ucsc.edu"),
        queued("c@ucsc.edu"),
        queued("d@ucsc.edu", key="k"),
        queued("e@ucsc.edu", key="k"),
    ]

    inserted = outbox.enqueue(get_client(), rows, owned=True)

    assert [row["to_email"] for row in inserted] == ["b@ucsc.edu", "c@ucsc.edu", "d@ucsc.edu"]
    assert [row["to_email"] for row in db.rows("email_outbox")] == [
        "a@ucsc.edu",
        "b@ucsc.edu",
        "c@ucsc.edu",
        "d@ucsc.edu",
    ]
    assert all(set(row) == EVERY_COLUMN for row in db.rows("email_outbox"))


def test_enqueue_with_nothing_to_queue_makes_no_request(db):
    assert outbox.enqueue(get_client(), []) == []
    assert db.executes == 0


def record_upserts(db: FakeSupabase, monkeypatch) -> list[tuple[list[dict], dict]]:
    """Every upsert sent through ``db``: its rows and its options."""
    sent: list[tuple[list[dict], dict]] = []
    table = db.table

    def recording_table(name):
        query = table(name)
        upsert = query.upsert

        def recording_upsert(payload, **options):
            sent.append((payload, options))
            return upsert(payload, **options)

        query.upsert = recording_upsert
        return query

    monkeypatch.setattr(db, "table", recording_table)
    return sent


def test_enqueue_sends_at_most_100_rows_per_request(db, monkeypatch):
    sent = record_upserts(db, monkeypatch)
    rows = [queued(f"s{n}@ucsc.edu") for n in range(101)]

    inserted = outbox.enqueue(get_client(), rows)

    assert outbox._ROWS_PER_INSERT == 100
    assert [len(payload) for payload, _ in sent] == [100, 1]
    assert [row["id"] for row in inserted] == [row.id for row in rows]
    assert len(db.rows("email_outbox")) == 101


def test_enqueue_keeps_one_row_per_dedupe_key_across_requests(db, monkeypatch):
    sent = record_upserts(db, monkeypatch)
    rows = [queued(f"s{n}@ucsc.edu", key=f"k{n}") for n in range(101)]
    repeat = queued("again@ucsc.edu", key="k0")  # the first row's key, a full request later

    inserted = outbox.enqueue(get_client(), [*rows, repeat])

    assert [len(payload) for payload, _ in sent] == [100, 1]
    assert repeat.id not in {item["id"] for payload, _ in sent for item in payload}
    assert [row["id"] for row in inserted] == [row.id for row in rows]


def test_enqueue_without_rows_back_returns_nothing_and_still_inserts(db, monkeypatch):
    sent = record_upserts(db, monkeypatch)
    rows = [queued("a@ucsc.edu"), queued("b@ucsc.edu")]

    assert outbox.enqueue(get_client(), rows, return_rows=False) == []

    assert [row["id"] for row in db.rows("email_outbox")] == [row.id for row in rows]
    [(_, options)] = sent
    assert options["returning"] == ReturnMethod.minimal
    # By default the rows come back: deliver_owned_rows needs them.
    outbox.enqueue(get_client(), [queued("c@ucsc.edu")])
    assert sent[-1][1]["returning"] == ReturnMethod.representation


def test_a_later_insert_request_that_fails_leaves_the_earlier_rows_queued(monkeypatch, clock, mail):
    upserts: list[str] = []

    def the_second_upsert(table, op):
        if table == "email_outbox" and op == "upsert":
            upserts.append(op)
            return len(upserts) == 2
        return False

    db = install(monkeypatch, clock, FailingDb(the_second_upsert, outage, **empty_tables()))
    rows = [queued(f"s{n}@ucsc.edu") for n in range(150)]

    with pytest.raises(DatabaseError):
        outbox.enqueue(get_client(), rows)

    assert [row["id"] for row in db.rows("email_outbox")] == [row.id for row in rows[:100]]


def test_the_missing_outbox_codes_cover_the_table_and_the_claim_function():
    assert {"PGRST205", "42P01", "PGRST202", "42883"} == outbox.OUTBOX_MISSING_CODES


@pytest.mark.parametrize("pg_code", sorted(outbox.OUTBOX_MISSING_CODES))
def test_enqueue_says_the_outbox_is_unavailable_before_the_migration(
    monkeypatch, clock, caplog, pg_code
):
    install(monkeypatch, clock, FailingDb(lambda table, op: True, missing(pg_code)))
    with (
        caplog.at_level(logging.DEBUG, logger="app.outbox.controller"),
        pytest.raises(outbox.OutboxUnavailable) as caught,
    ):
        outbox.enqueue(get_client(), [queued()])
    assert isinstance(caught.value.__cause__, DatabaseError)
    # Every invite says so until the migration is applied: a warning, not a Sentry event each.
    assert outbox_logs(caplog) == [("WARNING", "email_outbox: table missing, sending directly")]


@pytest.mark.parametrize("make", [outage, denied], ids=["outage", "denied"])
def test_enqueue_lets_any_other_database_error_through(monkeypatch, clock, make):
    install(monkeypatch, clock, FailingDb(lambda table, op: True, make))
    with pytest.raises(DatabaseError) as caught:
        outbox.enqueue(get_client(), [queued()])
    assert caught.value.target == "email_outbox"


# -- deliver_owned_rows: sending -------------------------------------------------------------


def test_an_owned_row_is_sent_and_recorded(db, mail):
    row = queued("Student@UCSC.edu")

    assert send_owned(row) == {row.id: "sent"}

    expected = render_email("class_invite_new", INVITE_PAYLOAD, recipient_email="student@ucsc.edu")
    assert "Sent to student@ucsc.edu" in expected.text
    assert mail.sent == [
        EmailMessage(
            to="student@ucsc.edu",
            subject=expected.subject,
            text=expected.text,
            html=expected.html,
            headers={},
            tags={"kind": "class_invite"},
            reference_id=reference_id_for(row.id, 1),
        )
    ]
    record = row_of(db, row.id)
    assert record["status"] == "sent"
    assert record["provider_reference_id"] == "ref-1"
    assert record["sent_at"] == NOW.isoformat()
    assert record["updated_at"] == NOW.isoformat()
    assert record["locked_until"] is None
    assert record["last_error"] is None
    assert record["attempts"] == 1
    assert db.rows("notifications") == []


def test_a_custom_invite_goes_out_with_its_copies(db, mail):
    payload = {
        "subject": "Welcome to CSE 115C",
        "body_text": "Hello everyone",
        "body_html": "<div>Hello everyone</div>",
        "cc": ["ta@ucsc.edu"],
        "bcc": ["prof@ucsc.edu"],
    }
    row = queued(kind="custom_invite", payload=payload)

    assert send_owned(row) == {row.id: "sent"}

    [message] = mail.sent
    assert message.subject == "Welcome to CSE 115C"
    assert "\nHello everyone\n" in message.text
    assert '<div style="margin:0;padding:0">Hello everyone</div>' in message.html
    assert (message.cc, message.bcc) == (("ta@ucsc.edu",), ("prof@ucsc.edu",))
    assert message.tags == {"kind": "custom_invite"}


def test_a_rejected_address_fails_the_row_and_tells_whoever_queued_it(db, mail, caplog):
    row = queued()
    mail.fail(
        "student@ucsc.edu", PermanentEmailError("Maileroo rejected the email (HTTP 400)", code=400)
    )

    with caplog.at_level(logging.DEBUG, logger="app.outbox.controller"):
        assert send_owned(row) == {row.id: "failed"}

    record = row_of(db, row.id)
    assert record["status"] == "failed"
    assert record["last_error"] == "Maileroo rejected the email (HTTP 400)"
    assert record["locked_until"] is None
    assert record["updated_at"] == NOW.isoformat()
    assert note_of(db) == {
        "user_id": INSTRUCTOR,
        "type": "email_undeliverable",
        "title": "An email couldn't be delivered",
        "body": "Your invite to student@ucsc.edu couldn't be delivered (the mail server refused it).",
        "entity_type": "class",
        "entity_id": CLASS,
        "class_id": CLASS,
    }
    # A mistyped address needs the instructor, not a developer: a warning, no Sentry event.
    assert outbox_logs(caplog) == [
        (
            "WARNING",
            f"email_outbox: refused by the mail server | kind=class_invite row={row.id} "
            "attempts=1 error=PermanentEmailError 400",
        )
    ]


#: What mail servers say when they refuse an address, or put it off: they quote it.
REFUSED = PermanentEmailError("550 5.1.1 <student@ucsc.edu>: Recipient address rejected", code=550)
BUSY = TransientEmailError("451 4.2.1 <student@ucsc.edu>: Mailbox busy, try later", code=451)
UNREACHABLE = TransientEmailError("Maileroo could not be reached (ConnectError)")


@pytest.mark.parametrize(
    ("error", "attempts", "outcome", "logged"),
    [
        pytest.param(REFUSED, 1, "failed", "PermanentEmailError 550", id="refused"),
        pytest.param(BUSY, 1, "queued", "TransientEmailError 451", id="will-retry"),
        pytest.param(BUSY, outbox.MAX_ATTEMPTS, "failed", "TransientEmailError 451", id="gave-up"),
        pytest.param(UNREACHABLE, 1, "queued", "TransientEmailError", id="no-code"),
    ],
)
def test_a_delivery_error_is_logged_by_type_and_code_and_kept_whole_on_the_row(
    db, mail, caplog, error, attempts, outcome, logged
):
    record = leased(db, queued(), attempts=attempts)
    mail.fail("student@ucsc.edu", error)

    with caplog.at_level(logging.DEBUG, logger="app.outbox.controller"):
        assert deliver(record) == {record["id"]: outcome}

    assert row_of(db, record["id"])["last_error"] == str(error)
    messages = [message for _, message in outbox_logs(caplog)]
    assert [m for m in messages if m.endswith(f" error={logged}")] != []
    assert all("student@ucsc.edu" not in m and str(error) not in m for m in messages)


def test_a_direct_send_logs_the_error_by_type_and_code(monkeypatch, clock, mail, caplog):
    monkeypatch.setattr("app.core.db.service_client", _NoDatabase(), raising=False)
    row = queued()
    mail.fail("student@ucsc.edu", REFUSED)

    with caplog.at_level(logging.DEBUG, logger="app.outbox.controller"):
        assert outbox.deliver_now([row]) == {row.id: "failed"}

    assert outbox_logs(caplog) == [
        (
            "WARNING",
            f"email_outbox: direct send failed | kind=class_invite row={row.id} "
            "error=PermanentEmailError 550",
        )
    ]


def test_a_run_of_refusals_is_one_error(db, mail, caplog):
    # A sender the provider stopped trusting refuses everyone: someone has to hear of it.
    rows = [queued(f"{name}@ucsc.edu") for name in "abcd"]
    for row in rows[:3]:
        mail.fail(row.to_email, PermanentEmailError("550 sender rejected"))

    with caplog.at_level(logging.WARNING, logger="app.outbox.controller"):
        outcomes = send_owned(*rows)

    assert list(outcomes.values()) == ["failed", "failed", "failed", "sent"]
    refusals = [m for level, m in outbox_logs(caplog) if "refused by the mail server" in m]
    assert len(refusals) == 4  # one WARNING per row, then the run's ERROR
    assert error_logs(caplog) == [
        "email_outbox: 3 emails refused by the mail server in one run | kinds=class_invite"
    ]


def test_two_refusals_are_no_error(db, mail, caplog):
    rows = [queued(f"{name}@ucsc.edu") for name in "ab"]
    for row in rows:
        mail.fail(row.to_email, PermanentEmailError("550 no such user"))

    with caplog.at_level(logging.WARNING, logger="app.outbox.controller"):
        send_owned(*rows)

    assert error_logs(caplog) == []


def test_refusals_are_counted_across_the_batches_of_a_tick(db, mail, monkeypatch, caplog):
    monkeypatch.setattr(outbox, "CLAIM_BATCH", 2)
    custom = {"subject": "Welcome", "body_text": "Hello"}
    stored(db, queued("a@ucsc.edu"))
    stored(db, queued("b@ucsc.edu", kind="custom_invite", payload=custom))
    stored(db, queued("c@ucsc.edu"))
    for address in ("a@ucsc.edu", "b@ucsc.edu", "c@ucsc.edu"):
        mail.fail(address, PermanentEmailError("550 sender rejected"))

    with caplog.at_level(logging.WARNING, logger="app.outbox.controller"):
        assert tick() == {**NO_COUNTS, "claimed": 3, "failed": 3}

    assert error_logs(caplog) == [
        "email_outbox: 3 emails refused by the mail server in one run "
        "| kinds=class_invite,custom_invite"
    ]


def test_a_long_error_is_cut_to_500_characters(db, mail):
    row = queued()
    mail.fail("student@ucsc.edu", PermanentEmailError("x" * 800))
    send_owned(row)
    assert row_of(db, row.id)["last_error"] == "x" * 500


def test_a_failure_with_nobody_to_tell_still_fails_the_row(db, mail):
    row = queued(created_by=None)
    mail.fail("student@ucsc.edu", PermanentEmailError("bad address"))
    assert send_owned(row) == {row.id: "failed"}
    assert db.rows("notifications") == []


def test_a_temporary_failure_on_the_first_attempt_waits_a_minute(db, mail):
    row = queued()
    error = TransientEmailError("Maileroo could not take the email (HTTP 503)")
    mail.fail("student@ucsc.edu", error)

    assert send_owned(row) == {row.id: "queued"}

    record = row_of(db, row.id)
    assert record["status"] == "pending"
    assert record["attempts"] == 1
    assert record["next_attempt_at"] == (NOW + timedelta(seconds=60)).isoformat()
    assert record["locked_until"] is None
    assert record["last_error"] == str(error)
    assert record["updated_at"] == NOW.isoformat()
    assert db.rows("notifications") == []


def test_the_retry_schedule():
    assert outbox.BACKOFF_SECONDS == (60, 300, 1800, 7200, 43200)
    # Every attempt before the last has a wait.
    assert len(outbox.BACKOFF_SECONDS) + 1 == outbox.MAX_ATTEMPTS


@pytest.mark.parametrize(
    ("attempts", "wait"), [(1, 60), (2, 300), (3, 1800), (4, 7200), (5, 43200)]
)
def test_each_retry_waits_longer_than_the_last(db, mail, attempts, wait):
    record = leased(db, queued(), attempts=attempts)
    mail.fail("student@ucsc.edu", TransientEmailError("provider down"))

    assert deliver(record) == {record["id"]: "queued"}

    after = row_of(db, record["id"])
    assert after["next_attempt_at"] == (NOW + timedelta(seconds=wait)).isoformat()
    assert after["attempts"] == attempts


@pytest.mark.parametrize("attempts", [0, None, "junk"])
def test_a_row_without_a_usable_attempt_count_waits_the_first_step(db, mail, attempts):
    record = leased(db, queued(), attempts=attempts)
    mail.fail("student@ucsc.edu", TransientEmailError("provider down"))
    assert deliver(record) == {record["id"]: "queued"}
    assert row_of(db, record["id"])["next_attempt_at"] == (NOW + timedelta(seconds=60)).isoformat()


@pytest.mark.parametrize("attempts", [outbox.MAX_ATTEMPTS, outbox.MAX_ATTEMPTS + 1])
def test_the_last_attempt_gives_up_and_tells_whoever_queued_it(db, mail, caplog, attempts):
    record = leased(db, queued(), attempts=attempts)
    mail.fail("student@ucsc.edu", TransientEmailError("Maileroo could not take the email"))

    with caplog.at_level(logging.ERROR, logger="app.outbox.controller"):
        assert deliver(record) == {record["id"]: "failed"}

    after = row_of(db, record["id"])
    assert (after["status"], after["last_error"]) == (
        "failed",
        "Maileroo could not take the email",
    )
    assert after["locked_until"] is None
    assert note_of(db)["body"] == (
        "Your invite to student@ucsc.edu couldn't be delivered (delivery kept failing)."
    )
    assert (
        f"email_outbox: gave up | kind=class_invite row={record['id']} attempts={attempts}"
        in caplog.text
    )


# -- pauses ----------------------------------------------------------------------------------


def pause_end(clock: Clock) -> str:
    """When a pause that starts now ends."""
    return (clock.now() + timedelta(seconds=outbox.PAUSE_SECONDS)).isoformat()


def test_a_pause_lasts_five_minutes():
    assert outbox.PAUSE_SECONDS == 300


@pytest.mark.parametrize("error", MISCONFIGURED)
def test_a_misconfigured_transport_pauses_the_whole_outbox(db, mail, clock, caplog, error):
    # Rows other requests queued: one due, one coming due during the pause (a retry a minute
    # out), one due after it, one being sent right now.
    due = stored(
        db, queued("due@ucsc.edu"), next_attempt_at=(NOW - timedelta(minutes=1)).isoformat()
    )
    soon = stored(
        db, queued("soon@ucsc.edu"), next_attempt_at=(NOW + timedelta(seconds=70)).isoformat()
    )
    later = stored(
        db, queued("later@ucsc.edu"), next_attempt_at=(NOW + timedelta(minutes=10)).isoformat()
    )
    busy = leased(db, queued("busy@ucsc.edu"), attempts=1)
    due_before, soon_before = dict(due), dict(soon)
    later_before, busy_before = dict(later), dict(busy)
    clock.advance(10)
    rows = [queued(f"{name}@ucsc.edu") for name in "abc"]
    mail.fail("b@ucsc.edu", error)

    with caplog.at_level(logging.WARNING, logger="app.outbox.controller"):
        outcomes = send_owned(*rows)

    assert outcomes == {rows[0].id: "sent", rows[1].id: "queued", rows[2].id: "queued"}
    assert [message.to for message in mail.attempts] == ["a@ucsc.edu", "b@ucsc.edu"]
    now, until = clock.now().isoformat(), pause_end(clock)
    met = row_of(db, rows[1].id)
    # Its attempt is not spent, and it waits for the pause to end.
    assert (met["status"], met["attempts"], met["locked_until"]) == ("pending", 0, None)
    assert (met["next_attempt_at"], met["updated_at"]) == (until, now)
    assert met["last_error"] == str(error)
    # The row the request had not tried goes back untried, due when the pause ends...
    rest = row_of(db, rows[2].id)
    assert (rest["status"], rest["attempts"], rest["locked_until"]) == ("pending", 0, None)
    assert rest["next_attempt_at"] == until
    # ...and no other pending row comes due before then. The others are left alone.
    assert row_of(db, due["id"]) == {**due_before, "next_attempt_at": until, "updated_at": now}
    assert row_of(db, soon["id"]) == {**soon_before, "next_attempt_at": until, "updated_at": now}
    assert row_of(db, later["id"]) == later_before
    assert row_of(db, busy["id"]) == busy_before
    assert db.rows("notifications") == []
    assert error_logs(caplog) == [f"email_outbox: transport misconfigured, pausing | error={error}"]


def test_a_misconfigured_transport_never_uses_up_the_last_attempt(db, mail):
    record = leased(db, queued(), attempts=outbox.MAX_ATTEMPTS)
    mail.fail("student@ucsc.edu", EmailMisconfiguredError("Maileroo refused the request"))

    assert deliver(record) == {record["id"]: "queued"}

    after = row_of(db, record["id"])
    assert (after["status"], after["attempts"]) == ("pending", outbox.MAX_ATTEMPTS - 1)
    assert db.rows("notifications") == []


@pytest.mark.parametrize("error", MISCONFIGURED)
def test_a_misconfigured_transport_pauses_the_tick(db, mail, clock, caplog, monkeypatch, error):
    monkeypatch.setattr(outbox, "CLAIM_BATCH", 3)
    records = [
        stored(
            db,
            queued(f"{name}@ucsc.edu"),
            attempts=attempts,
            next_attempt_at=(NOW - timedelta(seconds=4 - index)).isoformat(),
        )
        for index, (name, attempts) in enumerate([("a", 0), ("b", 2), ("c", 1), ("d", 0)])
    ]
    later = stored(
        db, queued("later@ucsc.edu"), next_attempt_at=(NOW + timedelta(minutes=10)).isoformat()
    )
    later_before = dict(later)
    mail.fail("b@ucsc.edu", error)

    with caplog.at_level(logging.WARNING, logger="app.outbox.controller"):
        counts = tick()

    assert counts == {**NO_COUNTS, "claimed": 3, "sent": 1, "retried": 1, "paused": True}
    assert [message.to for message in mail.attempts] == ["a@ucsc.edu", "b@ucsc.edu"]
    until = pause_end(clock)
    met = row_of(db, records[1]["id"])
    # Back to 2: the claim counted a third attempt that the transport never let happen.
    assert (met["status"], met["attempts"], met["locked_until"]) == ("pending", 2, None)
    assert met["next_attempt_at"] == until
    assert met["last_error"] == str(error)
    # Claimed, not tried: back with its attempt uncounted, due when the pause ends.
    rest = row_of(db, records[2]["id"])
    assert (rest["status"], rest["attempts"], rest["locked_until"]) == ("pending", 1, None)
    assert rest["next_attempt_at"] == until
    # Due, not claimed: it waits for the pause too.
    waiting = row_of(db, records[3]["id"])
    assert (waiting["status"], waiting["attempts"], waiting["next_attempt_at"]) == (
        "pending",
        0,
        until,
    )
    assert row_of(db, later["id"]) == later_before
    assert len(reads_of(db, "rpc:claim_email_outbox")) == 1  # nothing more is claimed this tick
    assert db.rows("notifications") == []
    assert error_logs(caplog) == [f"email_outbox: transport misconfigured, pausing | error={error}"]


def test_a_pause_ends_the_tick_even_with_rows_left_to_claim(db, mail, monkeypatch):
    # A row whose lease ran out can still be claimed (the pause holds pending rows only); only
    # ending the run keeps it from meeting the same error, and logging it, in the same run.
    monkeypatch.setattr(outbox, "CLAIM_BATCH", 1)
    stored(db, queued("a@ucsc.edu"), next_attempt_at=(NOW - timedelta(seconds=2)).isoformat())
    expired = stored(
        db,
        queued("b@ucsc.edu"),
        status="sending",
        attempts=1,
        next_attempt_at=(NOW - timedelta(seconds=1)).isoformat(),
        locked_until=(NOW - timedelta(seconds=1)).isoformat(),
    )
    expired_before = dict(expired)
    mail.fail("a@ucsc.edu", EmailMisconfiguredError("Maileroo refused the request"))

    assert tick() == {**NO_COUNTS, "claimed": 1, "retried": 1, "paused": True}

    assert [message.to for message in mail.attempts] == ["a@ucsc.edu"]
    assert row_of(db, expired["id"]) == expired_before


def test_during_a_pause_the_ticks_find_nothing_due(db, mail, clock, caplog):
    for name in "abc":
        stored(db, queued(f"{name}@ucsc.edu"))
        mail.fail(f"{name}@ucsc.edu", EmailMisconfiguredError("Maileroo refused the request"))

    with caplog.at_level(logging.WARNING, logger="app.outbox.controller"):
        assert tick()["paused"] is True
        clock.advance(60)
        assert tick() == NO_COUNTS
        clock.advance(outbox.PAUSE_SECONDS - 60)
        assert tick()["paused"] is True  # the pause is over; the transport still refuses us

    # One attempt and one error per pause, not one per tick.
    assert [message.to for message in mail.attempts] == ["a@ucsc.edu", "a@ucsc.edu"]
    assert (
        error_logs(caplog)
        == ["email_outbox: transport misconfigured, pausing | error=Maileroo refused the request"]
        * 2
    )


CHECK_FAILURES = pytest.mark.parametrize("make", [outage, denied], ids=["outage", "denied"])


@CHECK_FAILURES
def test_a_suppression_list_that_cannot_be_read_pauses_the_outbox(
    monkeypatch, clock, mail, caplog, make
):
    # A grants mistake, or an outage, holds the emails; it never fails them.
    db = install(
        monkeypatch,
        clock,
        FailingDb(lambda table, op: table == "email_suppressions", make, **empty_tables()),
    )
    rows = [queued("a@ucsc.edu"), queued("b@ucsc.edu")]

    with caplog.at_level(logging.WARNING, logger="app.outbox.controller"):
        assert send_owned(*rows) == {rows[0].id: "queued", rows[1].id: "queued"}

    assert mail.attempts == []
    until = pause_end(clock)
    for record in db.rows("email_outbox"):
        assert (record["status"], record["attempts"], record["locked_until"]) == (
            "pending",
            0,
            None,
        )
        assert record["next_attempt_at"] == until
    error = make("read", "email_suppressions")
    assert row_of(db, rows[0].id)["last_error"] == str(error)
    assert db.rows("notifications") == []
    assert error_logs(caplog) == [
        f"email_outbox: cannot check suppressions, pausing | code={error.pg_code} error={error}"
    ]


@CHECK_FAILURES
def test_a_preference_that_cannot_be_read_pauses_the_outbox(
    monkeypatch, clock, mail, caplog, reminder, make
):
    db = install(
        monkeypatch,
        clock,
        FailingDb(lambda table, op: table == "email_preferences", make, **empty_tables()),
    )
    first, second = reminder_row(), queued("b@ucsc.edu")

    with caplog.at_level(logging.WARNING, logger="app.outbox.controller"):
        assert send_owned(first, second) == {first.id: "queued", second.id: "queued"}

    assert mail.attempts == []
    until = pause_end(clock)
    met = row_of(db, first.id)
    assert (met["status"], met["attempts"], met["next_attempt_at"]) == ("pending", 0, until)
    assert row_of(db, second.id)["next_attempt_at"] == until
    error = make("read", "email_preferences")
    assert error_logs(caplog) == [
        f"email_outbox: cannot check preferences, pausing | code={error.pg_code} error={error}"
    ]


def test_a_refresh_during_a_database_outage_logs_one_pause_and_tells_no_one(
    db, mail, clock, caplog, monkeypatch
):
    error = outage("read", "attendance")
    kind = Kind(
        name="test_timely",
        render=lambda payload, ctx: Rendered(subject="Meeting at 3", text="See you there"),
        refresh=raising(error),
        notify_creator_on_failure=True,
    )
    monkeypatch.setitem(KINDS, kind.name, kind)
    row = queued(kind="test_timely", payload={})

    with caplog.at_level(logging.WARNING, logger="app.outbox.controller"):
        assert send_owned(row) == {row.id: "queued"}

    met = row_of(db, row.id)
    assert (met["status"], met["attempts"], met["next_attempt_at"]) == (
        "pending",
        0,
        pause_end(clock),
    )
    assert mail.attempts == []
    assert db.rows("notifications") == []
    assert error_logs(caplog) == [
        f"email_outbox: cannot check relevance, pausing | code={error.pg_code} error={error}"
    ]


def test_a_pause_holds_a_row_of_an_unknown_kind_too(monkeypatch, clock, mail, caplog):
    # The pause comes first: the row keeps its attempt instead of spending it on a backoff.
    db = install(
        monkeypatch,
        clock,
        FailingDb(lambda table, op: table == "email_suppressions", denied, **empty_tables()),
    )
    row = queued(kind="no_such_kind", payload={})

    with caplog.at_level(logging.WARNING, logger="app.outbox.controller"):
        assert send_owned(row) == {row.id: "queued"}

    record = row_of(db, row.id)
    assert (record["status"], record["attempts"], record["next_attempt_at"]) == (
        "pending",
        0,
        pause_end(clock),
    )
    [logged] = error_logs(caplog)
    assert logged.startswith("email_outbox: cannot check suppressions, pausing")


def test_a_check_that_cannot_read_the_database_pauses_the_tick(monkeypatch, clock, mail, caplog):
    db = install(
        monkeypatch,
        clock,
        FailingDb(lambda table, op: table == "email_suppressions", denied, **empty_tables()),
    )
    records = [stored(db, queued(f"{name}@ucsc.edu"), attempts=1) for name in "ab"]

    with caplog.at_level(logging.WARNING, logger="app.outbox.controller"):
        assert tick() == {**NO_COUNTS, "claimed": 2, "retried": 1, "paused": True}

    until = pause_end(clock)
    for record in records:
        after = row_of(db, record["id"])
        # The attempt the claim counted is taken back from both.
        assert (after["status"], after["attempts"], after["next_attempt_at"]) == (
            "pending",
            1,
            until,
        )
    assert mail.attempts == []
    assert len(error_logs(caplog)) == 1


@pytest.mark.parametrize(
    "error",
    [denied("read", "attendance"), ValueError("a bug in the check")],
    ids=["denied", "bug"],
)
def test_a_refresh_that_fails_otherwise_waits_like_a_temporary_failure(
    db, mail, caplog, monkeypatch, error
):
    # One kind's problem: its row waits like any temporary failure, and the others go on.
    kind = Kind(
        name="test_timely",
        render=lambda payload, ctx: Rendered(subject="s", text="t"),
        refresh=raising(error),
        notify_creator_on_failure=True,
    )
    monkeypatch.setitem(KINDS, kind.name, kind)
    broken, fine = queued("a@ucsc.edu", kind="test_timely", payload={}), queued("b@ucsc.edu")

    with caplog.at_level(logging.WARNING, logger="app.outbox.controller"):
        assert send_owned(broken, fine) == {broken.id: "queued", fine.id: "sent"}

    after = row_of(db, broken.id)
    assert (after["status"], after["attempts"]) == ("pending", 1)
    assert after["next_attempt_at"] == (NOW + timedelta(seconds=60)).isoformat()
    assert after["last_error"] == str(error)
    assert error_logs(caplog) == []  # no pause
    [warning] = [r for r in caplog.records if r.getMessage().startswith("email_outbox: will retry")]
    assert warning.exc_info[1] is error  # the traceback goes along
    assert db.rows("notifications") == []


def test_a_refresh_that_keeps_failing_is_given_up_on(db, mail, monkeypatch, caplog):
    kind = Kind(
        name="test_timely",
        render=lambda payload, ctx: Rendered(subject="s", text="t"),
        refresh=raising(ValueError("a bug in the check")),
        notify_creator_on_failure=True,
    )
    monkeypatch.setitem(KINDS, kind.name, kind)
    record = leased(db, queued(kind="test_timely", payload={}), attempts=outbox.MAX_ATTEMPTS)

    with caplog.at_level(logging.WARNING, logger="app.outbox.controller"):
        assert deliver(record) == {record["id"]: "failed"}

    after = row_of(db, record["id"])
    assert (after["status"], after["last_error"]) == ("failed", "a bug in the check")
    assert note_of(db)["body"] == (
        "Your invite to student@ucsc.edu couldn't be delivered (delivery kept failing)."
    )
    # The log names the error's type; its text stays on the row (and in the traceback).
    assert error_logs(caplog) == [
        f"email_outbox: gave up | kind=test_timely row={record['id']} attempts=6 error=ValueError"
    ]


@pytest.mark.parametrize(
    ("table", "check"),
    [("email_suppressions", "suppressions"), ("email_preferences", "preferences")],
)
def test_a_shared_table_that_answers_something_unreadable_pauses_the_outbox(
    monkeypatch, clock, mail, caplog, reminder, table, check
):
    # Reading rows out of text raises AttributeError, and every row would meet it: pause, and
    # log the traceback so it reaches Sentry. Failing them all would lose the batch.
    db = install(monkeypatch, clock, TextBodyDb(table, **empty_tables()))
    first, second = reminder_row(), queued("b@ucsc.edu")

    with caplog.at_level(logging.WARNING, logger="app.outbox.controller"):
        assert send_owned(first, second) == {first.id: "queued", second.id: "queued"}

    assert mail.attempts == []
    until = pause_end(clock)
    for record in db.rows("email_outbox"):
        assert (record["status"], record["attempts"], record["next_attempt_at"]) == (
            "pending",
            0,
            until,
        )
    [logged] = [
        r
        for r in caplog.records
        if r.name == "app.outbox.controller" and r.levelno >= logging.ERROR
    ]
    assert logged.getMessage().startswith(
        f"email_outbox: cannot check {check}, pausing | code=None error="
    )
    assert isinstance(logged.exc_info[1], AttributeError)
    assert db.rows("notifications") == []


# -- deliver_owned_rows: the time budget -----------------------------------------------------


def test_without_time_left_the_rows_are_put_back_unsent(db, mail):
    rows = [queued("a@ucsc.edu"), queued("b@ucsc.edu")]
    client = get_client()
    owned = outbox.enqueue(client, rows, owned=True)
    db.reset_counter()

    assert outbox.deliver_owned_rows(client, owned, budget_seconds=0) == {
        rows[0].id: "queued",
        rows[1].id: "queued",
    }

    assert mail.attempts == []
    for record in db.rows("email_outbox"):
        assert (record["status"], record["attempts"], record["locked_until"]) == (
            "pending",
            0,
            None,
        )
        assert record["next_attempt_at"] == NOW.isoformat()
        assert record["updated_at"] == NOW.isoformat()
    # One update for all of them, and no suppression read for rows that are not sent.
    assert [(query["table"], query["op"]) for query in db.queries] == [("email_outbox", "update")]
    assert db.queries[0]["filters"] == [
        ("id", "in", [rows[0].id, rows[1].id]),
        ("status", "eq", "sending"),
        ("attempts", "eq", 1),
    ]


def test_rows_left_when_time_runs_out_are_put_back_in_one_update(db, mail, clock):
    rows = [queued(f"{name}@ucsc.edu") for name in "abc"]
    client = get_client()
    owned = outbox.enqueue(client, rows, owned=True)
    db.reset_counter()
    mail.seconds_per_send = 3

    outcomes = outbox.deliver_owned_rows(client, owned, budget_seconds=5)

    assert outcomes == {rows[0].id: "sent", rows[1].id: "sent", rows[2].id: "queued"}
    assert [message.to for message in mail.sent] == ["a@ucsc.edu", "b@ucsc.edu"]
    last = row_of(db, rows[2].id)
    assert (last["status"], last["attempts"], last["locked_until"]) == ("pending", 0, None)
    assert last["updated_at"] == clock.now().isoformat()
    assert [(query["table"], query["op"]) for query in db.queries] == [
        ("email_suppressions", "select"),
        ("email_outbox", "update"),  # a sent
        ("email_outbox", "update"),  # b sent
        ("email_outbox", "update"),  # c put back
    ]


def test_a_request_with_a_long_budget_starts_no_send_its_lease_cannot_cover(db, mail):
    rows = [queued(f"{name}@ucsc.edu") for name in "abcde"]
    mail.seconds_per_send = 50

    outcomes = send_owned(*rows, budget=1000)

    # The lease runs 300 s from the insert, and no send starts in its last 120 s.
    assert mail.started == [0, 50, 100, 150]
    assert outcomes == {**{row.id: "sent" for row in rows[:4]}, rows[4].id: "queued"}
    last = row_of(db, rows[4].id)
    assert (last["status"], last["attempts"], last["locked_until"]) == ("pending", 0, None)


def test_a_tick_with_a_long_budget_starts_no_send_a_lease_cannot_cover(db, mail):
    for name in "abcdef":
        stored(db, queued(f"{name}@ucsc.edu"))
    mail.seconds_per_send = 50

    counts = tick(budget=1000)

    # Claimed at 0, the first batch starts sends until 180 s; the two left go back and the next
    # claim (at 200 s, a new lease) sends them.
    assert mail.started == [0, 50, 100, 150, 200, 250]
    assert counts == {**NO_COUNTS, "claimed": 8, "sent": 6}
    assert len(reads_of(db, "rpc:claim_email_outbox")) == 3  # 6 rows, 2 rows, nothing
    assert outbox.LEASE_SECONDS - outbox.SEND_MARGIN_SECONDS == 180


def test_rows_a_tick_puts_back_take_one_update_per_attempt_count(db, mail):
    records = [
        stored(
            db,
            queued(f"{name}@ucsc.edu"),
            attempts=attempts,
            next_attempt_at=(NOW - timedelta(seconds=5 - index)).isoformat(),
        )
        for index, (name, attempts) in enumerate([("a", 0), ("b", 0), ("c", 2), ("d", 0), ("e", 0)])
    ]
    mail.seconds_per_send = 3

    assert tick(budget=5) == {**NO_COUNTS, "claimed": 5, "sent": 2}

    put_backs = [
        query["filters"]
        for query in db.queries
        if query["op"] == "update" and query["filters"][0][:2] == ("id", "in")
    ]
    # Each update also checks the attempts the rows were leased at (the claim counted one).
    assert put_backs == [
        [("id", "in", [records[2]["id"]]), ("status", "eq", "sending"), ("attempts", "eq", 3)],
        [
            ("id", "in", [records[3]["id"], records[4]["id"]]),
            ("status", "eq", "sending"),
            ("attempts", "eq", 1),
        ],
    ]
    assert [row_of(db, record["id"])["attempts"] for record in records[2:]] == [2, 0, 0]


def test_putting_owned_rows_back_uncounts_their_attempt(db, mail):
    twice = leased(db, queued("a@ucsc.edu"), attempts=2)

    assert deliver(twice, budget=0) == {twice["id"]: "queued"}

    after = row_of(db, twice["id"])
    assert (after["status"], after["attempts"]) == ("pending", 1)  # 2 - 1, not 0


@pytest.mark.parametrize(
    "columns",
    [{}, {"status": "sent", "sent_at": NOW.isoformat()}],
    ids=["pending", "sent"],
)
def test_a_request_never_sends_a_row_it_does_not_hold(db, mail, caplog, columns):
    held = leased(db, queued("a@ucsc.edu"), attempts=1)
    other = stored(db, queued("b@ucsc.edu"), **columns)  # not leased to this caller
    other_before = dict(other)

    with caplog.at_level(logging.WARNING, logger="app.outbox.controller"):
        outcomes = deliver(held, other)

    assert outcomes == {held["id"]: "sent", other["id"]: "queued"}
    assert [message.to for message in mail.attempts] == ["a@ucsc.edu"]
    assert row_of(db, other["id"]) == other_before
    assert (
        "WARNING",
        f"email_outbox: not sending a row the caller does not hold | row={other['id']} "
        f"status={other['status']}",
    ) in outbox_logs(caplog)


def test_putting_rows_back_leaves_a_row_someone_else_finished_alone(db, mail):
    row = queued()
    client = get_client()
    owned = outbox.enqueue(client, [row], owned=True)
    row_of(db, row.id)["status"] = "cancelled"

    assert outbox.deliver_owned_rows(client, owned, budget_seconds=0) == {row.id: "queued"}
    assert row_of(db, row.id)["status"] == "cancelled"


def test_a_failure_to_put_rows_back_is_logged_not_raised(monkeypatch, clock, mail, caplog):
    db = install(
        monkeypatch,
        clock,
        FailingDb(lambda table, op: table == "email_outbox" and op == "update", outage),
    )
    row = queued()
    with caplog.at_level(logging.ERROR, logger="app.outbox.controller"):
        assert send_owned(row, budget=0) == {row.id: "queued"}
    # Still leased: the dispatcher takes it once the lease runs out.
    assert row_of(db, row.id)["status"] == "sending"
    assert "email_outbox: could not put rows back, their lease will run out | rows=1" in (
        caplog.text
    )


def test_nothing_to_deliver_touches_nothing(db, mail):
    assert outbox.deliver_owned_rows(get_client(), [], budget_seconds=30) == {}
    assert db.executes == 0


# -- deliver_owned_rows: suppressions, preferences, relevance ---------------------------------


@pytest.mark.parametrize(
    ("reason", "said"),
    [
        ("bounced", "the address bounced before"),
        ("rejected", "the address was rejected before"),
        ("complained", "the address reported our email as spam"),
    ],
)
def test_a_suppressed_address_is_skipped_and_whoever_queued_it_is_told_why(db, mail, reason, said):
    db.rows("email_suppressions").append({"email": "student@ucsc.edu", "reason": reason})
    row = queued("Student@UCSC.edu")

    assert send_owned(row) == {row.id: "skipped"}

    assert mail.attempts == []
    record = row_of(db, row.id)
    assert (record["status"], record["last_error"]) == ("skipped", f"suppressed: {reason}")
    assert record["locked_until"] is None
    assert record["updated_at"] == NOW.isoformat()
    assert note_of(db)["body"] == f"Your invite to student@ucsc.edu couldn't be delivered ({said})."


def test_suppressed_copies_are_left_out(db, mail, caplog):
    db.rows("email_suppressions").extend(
        [
            {"email": "gone@ucsc.edu", "reason": "bounced"},
            {"email": "prof@ucsc.edu", "reason": "complained"},
        ]
    )
    payload = {
        "subject": "Welcome",
        "body_text": "Hello",
        "body_html": None,
        "cc": ["TA@ucsc.edu", "Gone@ucsc.edu"],
        "bcc": ["Prof@UCSC.edu", "log@ucsc.edu"],
    }
    row = queued(kind="custom_invite", payload=payload)

    with caplog.at_level(logging.WARNING, logger="app.outbox.controller"):
        assert send_owned(row) == {row.id: "sent"}

    [message] = mail.sent
    assert (message.cc, message.bcc) == (("TA@ucsc.edu",), ("log@ucsc.edu",))
    # One read covers the copies too.
    [read] = reads_of(db, "email_suppressions")
    assert read["filters"] == [
        (
            "email",
            "in",
            ["gone@ucsc.edu", "log@ucsc.edu", "prof@ucsc.edu", "student@ucsc.edu", "ta@ucsc.edu"],
        )
    ]
    # The log says how many, never who.
    assert outbox_logs(caplog) == [
        (
            "WARNING",
            f"email_outbox: left suppressed copies out | kind=custom_invite row={row.id} count=2",
        )
    ]


def test_a_suppressed_recipient_skips_the_email_whatever_its_copies(db, mail):
    db.rows("email_suppressions").append({"email": "student@ucsc.edu", "reason": "complained"})
    payload = {"subject": "Welcome", "body_text": "Hello", "cc": ["ta@ucsc.edu"], "bcc": []}
    row = queued(kind="custom_invite", payload=payload)

    assert send_owned(row) == {row.id: "skipped"}
    assert mail.attempts == []


def test_suppressions_are_read_once_for_the_whole_batch(db, mail):
    db.rows("email_suppressions").append({"email": "b@ucsc.edu", "reason": "bounced"})
    rows = [queued(f"{name}@ucsc.edu") for name in "abc"]
    client = get_client()
    owned = outbox.enqueue(client, rows, owned=True)
    db.reset_counter()

    outcomes = outbox.deliver_owned_rows(client, owned, budget_seconds=30)

    assert outcomes == {rows[0].id: "sent", rows[1].id: "skipped", rows[2].id: "sent"}
    [read] = reads_of(db, "email_suppressions")
    assert read["filters"] == [("email", "in", ["a@ucsc.edu", "b@ucsc.edu", "c@ucsc.edu"])]


@pytest.fixture
def reminder(monkeypatch) -> list[RenderContext]:
    """A throwaway kind in the "reminders" category; the list collects each render's context."""
    contexts: list[RenderContext] = []

    def render(payload, ctx):
        contexts.append(ctx)
        return Rendered(subject="TSR 3 closes tonight", text="Submit it before midnight.")

    kind = Kind(name="test_reminder", render=render, category="reminders")
    monkeypatch.setitem(KINDS, kind.name, kind)
    return contexts


def reminder_row(user_id: str | None = STUDENT) -> outbox.OutboxRow:
    return queued(kind="test_reminder", payload={}, user_id=user_id, created_by=None)


def test_a_category_email_someone_switched_off_is_skipped(db, mail, reminder):
    db.rows("email_preferences").append(
        {"user_id": STUDENT, "category": "reminders", "enabled": False}
    )
    row = reminder_row()

    assert send_owned(row) == {row.id: "skipped"}

    assert mail.attempts == []
    assert reminder == []  # not even rendered
    record = row_of(db, row.id)
    assert (record["status"], record["last_error"]) == ("skipped", "preference")
    assert db.rows("notifications") == []


def test_preferences_are_read_once_for_the_whole_batch(db, mail, reminder):
    other = "2b3c4d5e-6f7a-4b8c-9d0e-1f2a3b4c5d6e"
    db.rows("email_preferences").append(
        {"user_id": other, "category": "reminders", "enabled": False}
    )
    rows = [reminder_row(), reminder_row(user_id=other), queued("c@ucsc.edu"), reminder_row()]

    assert send_owned(*rows) == {
        rows[0].id: "sent",
        rows[1].id: "skipped",
        rows[2].id: "sent",
        rows[3].id: "sent",
    }

    assert len(reads_of(db, "email_preferences")) == 1
    assert row_of(db, rows[1].id)["last_error"] == "preference"


def test_a_preference_read_that_fails_holds_the_batch_from_the_first_row_that_needs_it(
    monkeypatch, clock, mail, reminder
):
    install(
        monkeypatch,
        clock,
        FailingDb(lambda table, op: table == "email_preferences", denied, **empty_tables()),
    )
    invite, first, after = queued("a@ucsc.edu"), reminder_row(), queued("b@ucsc.edu")

    outcomes = send_owned(invite, first, after)

    assert outcomes == {invite.id: "sent", first.id: "queued", after.id: "queued"}
    assert [message.to for message in mail.attempts] == ["a@ucsc.edu"]


def test_a_category_email_offers_one_click_unsubscribe(db, mail, reminder):
    row = reminder_row()
    page, one_click = prefs.unsubscribe_links(STUDENT, "reminders")
    assert page.startswith("https://app.example.com/unsubscribe?token=")
    assert one_click.startswith("https://api.example.com/api/email/unsubscribe?token=")

    assert send_owned(row) == {row.id: "sent"}

    [message] = mail.sent
    assert message.headers == {
        "List-Unsubscribe": f"<{one_click}>, <{page}>",
        "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
    }
    assert reminder == [RenderContext(unsubscribe_url=page, recipient_email="student@ucsc.edu")]
    assert message.tags == {"kind": "test_reminder"}


def test_without_a_public_api_url_only_the_page_link_is_offered(db, mail, reminder, monkeypatch):
    monkeypatch.setattr(settings, "PUBLIC_API_URL", "")
    row = reminder_row()
    page, one_click = prefs.unsubscribe_links(STUDENT, "reminders")
    assert one_click is None

    assert send_owned(row) == {row.id: "sent"}

    assert mail.sent[0].headers == {"List-Unsubscribe": f"<{page}>"}
    assert reminder == [RenderContext(unsubscribe_url=page, recipient_email="student@ucsc.edu")]


def test_a_category_email_to_an_address_without_an_account_has_no_unsubscribe_link(
    db, mail, reminder
):
    row = reminder_row(user_id=None)
    assert send_owned(row) == {row.id: "sent"}
    assert mail.sent[0].headers == {}
    assert reminder == [RenderContext(unsubscribe_url=None, recipient_email="student@ucsc.edu")]


def test_transactional_email_ignores_preferences_and_has_no_unsubscribe_link(db, mail):
    db.rows("email_preferences").extend(
        {"user_id": STUDENT, "category": category, "enabled": False}
        for category in prefs.CATEGORIES
    )
    row = queued(user_id=STUDENT)

    assert send_owned(row) == {row.id: "sent"}

    assert mail.sent[0].headers == {}
    assert reads_of(db, "email_preferences") == []


def _refreshing_kind(monkeypatch, refresh) -> list[dict]:
    """A throwaway kind with ``refresh``; the list collects each payload it renders."""
    rendered: list[dict] = []

    def render(payload, ctx):
        rendered.append(dict(payload))
        return Rendered(subject=f"{payload.get('n', 0)} items", text="t")

    kind = Kind(name="test_fresh", render=render, refresh=refresh)
    monkeypatch.setitem(KINDS, kind.name, kind)
    return rendered


def test_a_refreshed_payload_is_what_is_rendered_and_the_row_keeps_its_own(db, mail, monkeypatch):
    seen = []

    def refresh(client, row):
        seen.append(dict(row["payload"]))
        return {"n": 2}

    rendered = _refreshing_kind(monkeypatch, refresh)
    row = queued(kind="test_fresh", payload={"n": 1})

    assert send_owned(row) == {row.id: "sent"}

    assert seen == [{"n": 1}]
    assert rendered == [{"n": 2}]
    assert mail.sent[0].subject == "2 items"
    assert row_of(db, row.id)["payload"] == {"n": 1}  # the stored data is left as it was


def test_a_refresh_that_skips_records_its_reason(db, mail, monkeypatch):
    rendered = _refreshing_kind(monkeypatch, lambda client, row: kinds.Skip("sent with x"))
    row = queued(kind="test_fresh", payload={"n": 1})

    assert send_owned(row) == {row.id: "skipped"}

    assert rendered == []
    assert mail.attempts == []
    record = row_of(db, row.id)
    assert (record["status"], record["last_error"]) == ("skipped", "sent with x")


def test_a_refresh_that_waits_puts_the_row_back_without_spending_an_attempt(
    db, mail, clock, monkeypatch
):
    until = NOW + timedelta(hours=2)
    rendered = _refreshing_kind(monkeypatch, lambda client, row: kinds.Wait(until, "waiting for x"))
    row = queued(kind="test_fresh", payload={"n": 1})

    assert send_owned(row) == {row.id: "queued"}

    assert rendered == [] and mail.attempts == []
    record = row_of(db, row.id)
    assert (
        record["status"],
        record["attempts"],
        record["next_attempt_at"],
        record["locked_until"],
        record["last_error"],
    ) == ("pending", 0, until.isoformat(), None, "waiting for x")


def test_a_wait_lasts_at_least_a_minute(db, mail, clock, monkeypatch):
    _refreshing_kind(monkeypatch, lambda client, row: kinds.Wait(NOW - timedelta(hours=1), "late"))
    row = queued(kind="test_fresh", payload={})
    assert send_owned(row) == {row.id: "queued"}
    record = row_of(db, row.id)
    assert (record["next_attempt_at"], record["attempts"], record["last_error"]) == (
        (NOW + timedelta(minutes=1)).isoformat(),
        0,
        "late",
    )


def test_a_waiting_row_counts_as_retried_in_a_tick(db, mail, clock, monkeypatch):
    _refreshing_kind(
        monkeypatch, lambda client, row: kinds.Wait(NOW + timedelta(hours=1), "waiting")
    )
    record = stored(db, queued(kind="test_fresh", payload={}))
    assert tick() == {**NO_COUNTS, "claimed": 1, "retried": 1}
    after = row_of(db, record["id"])
    assert (after["status"], after["attempts"], after["last_error"]) == ("pending", 0, "waiting")


def test_a_refresh_during_a_database_outage_pauses_the_outbox(db, mail, clock, monkeypatch):
    _refreshing_kind(monkeypatch, raising(outage("read", "assignments")))
    row = queued(kind="test_fresh", payload={})

    assert send_owned(row) == {row.id: "queued"}

    met = row_of(db, row.id)
    assert (met["status"], met["attempts"], met["next_attempt_at"]) == (
        "pending",
        0,
        pause_end(clock),
    )


def test_a_refresh_that_fails_otherwise_holds_only_its_row(db, mail, monkeypatch, caplog):
    error = ValueError("a bug in the refresh")
    _refreshing_kind(monkeypatch, raising(error))
    broken, fine = queued("a@ucsc.edu", kind="test_fresh", payload={}), queued("b@ucsc.edu")

    with caplog.at_level(logging.WARNING, logger="app.outbox.controller"):
        assert send_owned(broken, fine) == {broken.id: "queued", fine.id: "sent"}

    after = row_of(db, broken.id)
    assert (after["status"], after["attempts"], after["last_error"]) == (
        "pending",
        1,
        str(error),
    )
    assert error_logs(caplog) == []


# -- deliver_owned_rows: what goes wrong -----------------------------------------------------


def test_an_unknown_kind_waits_for_a_deploy_that_knows_it(db, mail, caplog):
    # A rollback past the kind's release must not throw its rows away, nor flood Sentry with
    # an event per row and retry: WARNINGs until it is given up on.
    row = queued(kind="no_such_kind", payload={})

    with caplog.at_level(logging.WARNING, logger="app.outbox.controller"):
        assert send_owned(row) == {row.id: "queued"}

    assert mail.attempts == []
    record = row_of(db, row.id)
    assert (record["status"], record["attempts"], record["last_error"]) == (
        "pending",
        1,
        "unknown kind",
    )
    assert record["next_attempt_at"] == (NOW + timedelta(seconds=60)).isoformat()
    assert error_logs(caplog) == []
    assert (
        "WARNING",
        f"email_outbox: unknown kind | kind=no_such_kind row={row.id}",
    ) in outbox_logs(caplog)


def test_an_unknown_kind_is_given_up_on_after_the_last_attempt(db, mail, caplog):
    record = leased(db, queued(kind="no_such_kind", payload={}), attempts=outbox.MAX_ATTEMPTS)

    with caplog.at_level(logging.WARNING, logger="app.outbox.controller"):
        assert deliver(record) == {record["id"]: "failed"}

    after = row_of(db, record["id"])
    assert (after["status"], after["last_error"]) == ("failed", "unknown kind")
    assert db.rows("notifications") == []  # without its kind, nobody knows whom to tell
    assert error_logs(caplog) == [
        f"email_outbox: gave up | kind=no_such_kind row={record['id']} attempts=6 "
        "error=unknown kind"
    ]


def test_a_payload_that_cannot_be_rendered_fails_the_row(db, mail, caplog):
    row = queued(payload={"class_name": "CSE 115C"})  # the other fields are missing

    with caplog.at_level(logging.ERROR, logger="app.outbox.controller"):
        assert send_owned(row) == {row.id: "failed"}

    assert mail.attempts == []
    record = row_of(db, row.id)
    assert (record["status"], record["last_error"]) == ("failed", "KeyError")
    assert db.rows("notifications") == []
    [logged] = [r for r in caplog.records if r.name == "app.outbox.controller" and r.exc_info]
    assert logged.levelno == logging.ERROR
    assert isinstance(logged.exc_info[1], KeyError)


def test_an_unexpected_transport_error_fails_the_row(db, mail):
    row = queued()
    mail.fail("student@ucsc.edu", ValueError("not an email error"))

    assert send_owned(row) == {row.id: "failed"}

    record = row_of(db, row.id)
    assert (record["status"], record["last_error"]) == ("failed", "ValueError")
    assert db.rows("notifications") == []


def test_one_bad_row_does_not_stop_the_others(db, mail):
    rows = [
        queued("a@ucsc.edu", kind="no_such_kind", payload={}),
        queued("b@ucsc.edu", payload={}),
        queued("c@ucsc.edu"),
    ]
    assert send_owned(*rows) == {rows[0].id: "queued", rows[1].id: "failed", rows[2].id: "sent"}
    assert [message.to for message in mail.sent] == ["c@ucsc.edu"]


def test_a_status_write_that_fails_after_sending_is_logged_not_raised(
    monkeypatch, clock, mail, caplog
):
    db = install(
        monkeypatch,
        clock,
        FailingDb(lambda table, op: table == "email_outbox" and op == "update", outage),
    )
    row = queued()

    with caplog.at_level(logging.WARNING, logger="app.outbox.controller"):
        assert send_owned(row) == {row.id: "sent"}

    assert len(mail.sent) == 1
    # Tried twice, then left leased: when the lease runs out the dispatcher takes it again.
    assert row_of(db, row.id)["status"] == "sending"
    status = f"kind=class_invite row={row.id} status=sent"
    assert [entry for entry in outbox_logs(caplog) if "could not record" in entry[1]] == [
        ("WARNING", f"email_outbox: could not record the outcome, trying again | {status}"),
        ("ERROR", f"email_outbox: could not record the outcome | {status}"),
    ]


def test_a_sent_write_that_fails_is_tried_once_more(monkeypatch, clock, mail, caplog):
    first_update = iter([True])
    db = install(
        monkeypatch,
        clock,
        FailingDb(
            lambda table, op: (
                table == "email_outbox" and op == "update" and next(first_update, False)
            ),
            outage,
        ),
    )
    row = queued()

    with caplog.at_level(logging.WARNING, logger="app.outbox.controller"):
        assert send_owned(row) == {row.id: "sent"}

    record = row_of(db, row.id)
    assert (record["status"], record["provider_reference_id"]) == ("sent", "ref-1")
    assert "email_outbox: could not record the outcome, trying again" in caplog.text
    assert error_logs(caplog) == []


def test_nobody_is_told_of_a_failure_that_could_not_be_recorded(monkeypatch, clock, mail):
    # The row will be tried again, and whoever queued it hears of it once it is recorded.
    db = install(
        monkeypatch,
        clock,
        FailingDb(lambda table, op: table == "email_outbox" and op == "update", outage),
    )
    row = queued()
    mail.fail("student@ucsc.edu", PermanentEmailError("bad address"))

    assert send_owned(row) == {row.id: "failed"}
    assert db.rows("notifications") == []


def test_every_status_write_stamps_updated_at(db, mail, clock):
    db.rows("email_suppressions").append({"email": "skip@ucsc.edu", "reason": "bounced"})
    names = ["sent", "retry", "fail", "skip", "unknown", "paused", "untried"]
    rows = [
        queued(f"{name}@ucsc.edu")
        if name != "unknown"
        else queued(f"{name}@ucsc.edu", kind="no_such_kind", payload={})
        for name in names
    ]
    client = get_client()
    owned = outbox.enqueue(client, rows, owned=True)  # stamped NOW
    clock.advance(30)
    mail.fail("retry@ucsc.edu", TransientEmailError("provider down"))
    mail.fail("fail@ucsc.edu", PermanentEmailError("bad address"))
    mail.fail("paused@ucsc.edu", EmailMisconfiguredError("Maileroo refused the request"))

    outcomes = outbox.deliver_owned_rows(client, owned, budget_seconds=30)

    assert [outcomes[row.id] for row in rows] == [
        "sent",
        "queued",
        "failed",
        "skipped",
        "queued",
        "queued",
        "queued",
    ]
    later = (NOW + timedelta(seconds=30)).isoformat()
    assert {r["to_email"]: r["updated_at"] for r in db.rows("email_outbox")} == {
        f"{name}@ucsc.edu": later for name in names
    }


@pytest.mark.parametrize(
    "error",
    [
        TransientEmailError("provider down"),
        PermanentEmailError("bad address"),
        EmailMisconfiguredError("Maileroo refused the request"),
    ],
    ids=["transient", "permanent", "misconfigured"],
)
def test_a_failure_never_overwrites_a_row_finished_elsewhere_meanwhile(
    db, mail, monkeypatch, error
):
    # The lease ran out mid-send and another dispatcher sent the row, say. Writing "pending"
    # over that would send it again.
    row = queued()
    client = get_client()
    owned = outbox.enqueue(client, [row], owned=True)

    def send(message):
        row_of(db, row.id)["status"] = "sent"
        raise error

    monkeypatch.setattr("app.utils.email_transport.send", send)
    outbox.deliver_owned_rows(client, owned, budget_seconds=30)

    assert row_of(db, row.id)["status"] == "sent"
    assert db.rows("notifications") == []


@pytest.mark.parametrize(
    "error",
    [
        TransientEmailError("timed out"),
        PermanentEmailError("bad address"),
        EmailMisconfiguredError("Maileroo refused the request"),
    ],
    ids=["transient", "permanent", "misconfigured"],
)
def test_a_worker_whose_lease_ran_out_mid_send_changes_nothing(db, mail, clock, monkeypatch, error):
    # Worker A's send outlives its lease and worker B claims the row again: a new lease, so
    # attempts 2. Then A's send fails. Nothing A writes may undo B's lease.
    record = stored(db, queued())
    claim = db.rpcs["claim_email_outbox"]
    taken_over: list[dict] = []

    def slow_send(message):
        clock.advance(outbox.LEASE_SECONDS + 1)
        taken_over.extend(claim({"p_limit": 10, "p_lease_seconds": outbox.LEASE_SECONDS}))
        raise error

    monkeypatch.setattr("app.utils.email_transport.send", slow_send)

    tick()

    [lease_b] = taken_over
    after = row_of(db, record["id"])
    assert (after["status"], after["attempts"], after["locked_until"]) == (
        "sending",
        2,
        lease_b["locked_until"],
    )
    assert after["last_error"] is None
    assert db.rows("notifications") == []


def test_putting_back_with_a_stale_lease_leaves_the_new_lease_alone(db, mail):
    record = leased(db, queued(), attempts=2)  # as worker B leased it
    before = dict(record)
    stale = {**record, "attempts": 1}  # worker A's copy, from the lease that ran out

    assert deliver(stale, budget=0) == {record["id"]: "queued"}

    assert row_of(db, record["id"]) == before


def test_a_send_is_recorded_even_when_the_row_changed_meanwhile(db, monkeypatch):
    # The email did go out, whatever else happened to the row.
    row = queued()
    client = get_client()
    owned = outbox.enqueue(client, [row], owned=True)

    def send(message):
        row_of(db, row.id)["status"] = "cancelled"
        return "ref-mine"

    monkeypatch.setattr("app.utils.email_transport.send", send)

    assert outbox.deliver_owned_rows(client, owned, budget_seconds=30) == {row.id: "sent"}
    record = row_of(db, row.id)
    assert (record["status"], record["provider_reference_id"]) == ("sent", "ref-mine")


def test_the_outbox_never_logs_a_subject_or_a_body(db, mail, monkeypatch, caplog):
    kind = Kind(
        name="test_private",
        render=lambda payload, ctx: Rendered(
            subject="SUBJECT Ann Lee", text="BODY Ann Lee", html="<p>HTML Ann Lee</p>"
        ),
        notify_creator_on_failure=True,
    )
    monkeypatch.setitem(KINDS, kind.name, kind)
    rows = [queued(f"{name}@ucsc.edu", kind="test_private") for name in "abcde"]
    leased_rows = [leased(db, row, attempts=1) for row in rows]
    leased_rows[3]["attempts"] = outbox.MAX_ATTEMPTS
    mail.fail("b@ucsc.edu", TransientEmailError("provider down"))
    mail.fail("c@ucsc.edu", PermanentEmailError("bad address"))
    mail.fail("d@ucsc.edu", TransientEmailError("provider down"))
    mail.fail("e@ucsc.edu", EmailMisconfiguredError("Maileroo refused the request"))

    with caplog.at_level(logging.DEBUG):
        deliver(*leased_rows)

    assert caplog.records  # it did log
    assert "Ann Lee" not in caplog.text


# -- dispatch_tick ---------------------------------------------------------------------------


def test_a_tick_claims_only_what_is_due(db, mail):
    due = stored(
        db,
        queued("due@ucsc.edu"),
        next_attempt_at=(NOW - timedelta(minutes=1)).isoformat(),
    )
    later = stored(
        db,
        queued("later@ucsc.edu"),
        next_attempt_at=(NOW + timedelta(minutes=5)).isoformat(),
    )
    done = stored(
        db,
        queued("done@ucsc.edu"),
        status="sent",
        attempts=1,
        sent_at=(NOW - timedelta(hours=1)).isoformat(),
        next_attempt_at=(NOW - timedelta(hours=1)).isoformat(),
    )
    later_before, done_before = dict(later), dict(done)

    assert tick() == {**NO_COUNTS, "claimed": 1, "sent": 1}

    assert [message.to for message in mail.sent] == ["due@ucsc.edu"]
    assert row_of(db, due["id"])["status"] == "sent"
    assert row_of(db, later["id"]) == later_before
    assert row_of(db, done["id"]) == done_before


def test_a_tick_claims_with_the_batch_size_and_the_lease(db, mail):
    tick()
    [claim] = reads_of(db, "rpc:claim_email_outbox")
    assert claim["filters"] == [{"p_limit": outbox.CLAIM_BATCH, "p_lease_seconds": 300}]
    # The lease outlives the slowest send (an SMTP send can take ~90 s of timeouts).
    assert (outbox.CLAIM_BATCH, outbox.LEASE_SECONDS) == (10, 300)


def test_a_row_whose_lease_ran_out_is_claimed_again(db, mail):
    expired = stored(
        db,
        queued("expired@ucsc.edu"),
        status="sending",
        attempts=2,
        locked_until=(NOW - timedelta(seconds=1)).isoformat(),
    )
    held = stored(
        db,
        queued("held@ucsc.edu"),
        status="sending",
        attempts=1,
        locked_until=(NOW + timedelta(seconds=30)).isoformat(),
    )
    held_before = dict(held)
    mail.fail("expired@ucsc.edu", TransientEmailError("provider down"))

    assert tick() == {**NO_COUNTS, "claimed": 1, "retried": 1}

    after = row_of(db, expired["id"])
    # The claim counted this third attempt, so the wait is the third step.
    assert (after["status"], after["attempts"]) == ("pending", 3)
    assert after["next_attempt_at"] == (NOW + timedelta(seconds=1800)).isoformat()
    assert row_of(db, held["id"]) == held_before


def test_each_attempt_is_sent_with_its_own_reference_id(db, mail, clock):
    record = stored(db, queued())
    mail.fail("student@ucsc.edu", TransientEmailError("provider down"))
    assert tick() == {**NO_COUNTS, "claimed": 1, "retried": 1}
    clock.advance(60)
    del mail.failures["student@ucsc.edu"]
    assert tick() == {**NO_COUNTS, "claimed": 1, "sent": 1}

    first, second = (message.reference_id for message in mail.attempts)
    assert (first, second) == (
        reference_id_for(record["id"], 1),
        reference_id_for(record["id"], 2),
    )
    assert first != second
    assert all(re.fullmatch(r"[0-9a-f]{24}", reference) for reference in (first, second))
    assert row_of(db, record["id"])["provider_reference_id"] == "ref-1"


def test_a_tick_that_runs_out_of_time_puts_the_rest_back(db, mail, clock):
    records = [
        stored(
            db,
            queued(f"{name}@ucsc.edu"),
            attempts=attempts,
            next_attempt_at=(NOW - timedelta(seconds=3 - index)).isoformat(),
        )
        for index, (name, attempts) in enumerate([("a", 0), ("b", 0), ("c", 2)])
    ]
    mail.seconds_per_send = 3

    assert tick(budget=5) == {**NO_COUNTS, "claimed": 3, "sent": 2}

    assert [message.to for message in mail.sent] == ["a@ucsc.edu", "b@ucsc.edu"]
    last = row_of(db, records[2]["id"])
    # attempts back to what it was before the claim counted an attempt that never happened
    assert (last["status"], last["attempts"], last["locked_until"]) == ("pending", 2, None)
    assert last["updated_at"] == clock.now().isoformat()
    # Only a pause delays anything: it is due as it was.
    assert (
        last["next_attempt_at"]
        == records[2]["next_attempt_at"]
        == (NOW - timedelta(seconds=1)).isoformat()
    )


def test_a_tick_counts_what_happened(db, mail):
    db.rows("email_suppressions").append({"email": "skip@ucsc.edu", "reason": "complained"})
    for name in ("sent", "retry", "fail", "skip"):
        stored(db, queued(f"{name}@ucsc.edu"))
    mail.fail("retry@ucsc.edu", TransientEmailError("provider down"))
    mail.fail("fail@ucsc.edu", PermanentEmailError("bad address"))

    assert tick() == {
        **NO_COUNTS,
        "claimed": 4,
        "sent": 1,
        "retried": 1,
        "failed": 1,
        "skipped": 1,
    }


def test_a_tick_claims_batch_after_batch_until_nothing_is_due(db, mail, monkeypatch):
    monkeypatch.setattr(outbox, "CLAIM_BATCH", 2)
    for index in range(5):
        stored(db, queued(f"s{index}@ucsc.edu"))

    assert tick() == {**NO_COUNTS, "claimed": 5, "sent": 5}

    claims = reads_of(db, "rpc:claim_email_outbox")
    assert len(claims) == 4  # 2, 2, 1, then nothing
    assert len(reads_of(db, "email_suppressions")) == 3  # one per batch


def test_a_tick_with_nothing_due_claims_once(db, mail):
    assert tick() == NO_COUNTS
    # The scheduled invites are looked at first (one read), then one claim finds nothing.
    assert [query["table"] for query in db.queries] == ["pending_invites", "rpc:claim_email_outbox"]


def test_a_tick_without_time_claims_nothing(db, mail):
    stored(db, queued())
    assert tick(budget=0) == NO_COUNTS
    assert db.executes == 0


@pytest.mark.parametrize("pg_code", sorted(outbox.OUTBOX_MISSING_CODES))
def test_a_tick_before_the_migration_says_the_outbox_is_unavailable(db, mail, pg_code):
    db.rpcs["claim_email_outbox"] = raising(missing(pg_code)("write", "claim_email_outbox"))
    assert tick() == {**NO_COUNTS, "unavailable": True}


@pytest.mark.parametrize("make", [outage, denied], ids=["outage", "denied"])
def test_a_tick_lets_any_other_claim_error_through(db, mail, make):
    db.rpcs["claim_email_outbox"] = raising(make("write", "claim_email_outbox"))
    with pytest.raises(DatabaseError) as caught:
        tick()
    assert caught.value.pg_code == make("write", "x").pg_code


def test_rows_a_producer_queues_go_out_in_the_same_tick(db, mail, monkeypatch):
    row = queued("new@ucsc.edu", key="scheduled:1")
    deadlines = []

    def producer(client, deadline):
        deadlines.append(deadline)
        return len(outbox.enqueue(client, [row]))

    monkeypatch.setattr(outbox, "_producers", lambda: (producer,))

    assert tick(budget=30) == {**NO_COUNTS, "expanded": 1, "claimed": 1, "sent": 1}

    assert deadlines == [START + 30]
    assert [message.to for message in mail.sent] == ["new@ucsc.edu"]


def test_a_broken_producer_holds_up_neither_the_others_nor_delivery(db, mail, monkeypatch, caplog):
    stored(db, queued("waiting@ucsc.edu"))
    row = queued("new@ucsc.edu", key="scheduled:1")

    def broken(client, deadline):
        raise ValueError("a bug in a producer")

    def working(client, deadline):
        return len(outbox.enqueue(client, [row]))

    monkeypatch.setattr(outbox, "_producers", lambda: (broken, working))

    with caplog.at_level(logging.ERROR, logger="app.outbox.controller"):
        counts = tick()

    assert counts == {**NO_COUNTS, "expanded": 1, "claimed": 2, "sent": 2}
    assert [message.to for message in mail.sent] == ["waiting@ucsc.edu", "new@ucsc.edu"]
    [logged] = [
        record
        for record in caplog.records
        if record.name == "app.outbox.controller" and record.levelno >= logging.ERROR
    ]
    assert logged.getMessage() == "email_outbox: producer broken failed"
    assert isinstance(logged.exc_info[1], ValueError)


def test_a_producer_during_a_database_outage_is_a_warning(db, mail, monkeypatch, caplog):
    # The in-process loop runs a tick every few seconds: an outage must not be an ERROR (a
    # Sentry event) each time. Delivery still goes on.
    error = outage("read", "pending_invites")

    def scheduled(client, deadline):
        raise error

    monkeypatch.setattr(outbox, "_producers", lambda: (scheduled,))

    with caplog.at_level(logging.DEBUG, logger="app.outbox.controller"):
        assert tick() == NO_COUNTS

    assert reads_of(db, "rpc:claim_email_outbox") != []
    assert outbox_logs(caplog) == [
        (
            "WARNING",
            f"email_outbox: producer scheduled skipped, the database is unavailable | error={error}",
        )
    ]
    assert all(record.exc_info is None for record in caplog.records)


def test_a_producer_that_finds_no_outbox_ends_the_tick(db, mail, monkeypatch):
    monkeypatch.setattr(
        outbox, "_producers", lambda: (raising(outbox.OutboxUnavailable("no table")),)
    )
    assert tick() == {**NO_COUNTS, "unavailable": True}
    assert reads_of(db, "rpc:claim_email_outbox") == []


def test_the_producers_are_the_invite_jobs_then_the_reminders_and_the_digests():
    # The invite jobs replaced the old pending-invites poller: with both, a job could be sent
    # twice. They go first: an instructor is waiting on them.
    assert tuple(outbox._producers()) == (
        invite_jobs.expand_due_invite_jobs,
        reminders.queue_due_reminders,
        digests.queue_due_digests,
    )


def test_with_both_category_settings_off_a_tick_reads_nothing_for_them(db, mail):
    assert (settings.EMAIL_DEADLINE_REMINDERS, settings.EMAIL_MESSAGE_DIGESTS) == (False, False)

    assert tick() == NO_COUNTS

    assert {query["table"] for query in db.queries} == {
        "pending_invites",
        "rpc:claim_email_outbox",
    }


# -- deliver_now -----------------------------------------------------------------------------


class _NoDatabase:
    """A service client that records any use: ``deliver_now`` must not have one."""

    def __init__(self):
        self.touched: list[str] = []

    def __getattr__(self, name):
        self.touched.append(name)
        raise AssertionError(f"the database was used: {name}")


def test_deliver_now_sends_each_row_without_the_database(monkeypatch, clock, mail):
    database = _NoDatabase()
    monkeypatch.setattr("app.core.db.service_client", database, raising=False)
    ok, rejected, down, unknown, unconfigured = (
        queued("ok@ucsc.edu"),
        queued("rejected@ucsc.edu"),
        queued("down@ucsc.edu"),
        queued("unknown@ucsc.edu", kind="no_such_kind", payload={}),
        queued("unconfigured@ucsc.edu"),
    )
    mail.fail("rejected@ucsc.edu", PermanentEmailError("bad address"))
    mail.fail("down@ucsc.edu", TransientEmailError("provider down"))
    mail.fail("unconfigured@ucsc.edu", EmailNotConfiguredError("nothing set"))

    outcomes = outbox.deliver_now([ok, rejected, down, unknown, unconfigured])

    assert outcomes == {
        ok.id: "sent",
        rejected.id: "failed",
        down.id: "failed",
        unconfigured.id: "failed",
        unknown.id: "failed",
    }
    assert [message.to for message in mail.attempts] == [
        "ok@ucsc.edu",
        "rejected@ucsc.edu",
        "down@ucsc.edu",
        "unconfigured@ucsc.edu",
    ]
    assert database.touched == []


@pytest.mark.parametrize("error", MISCONFIGURED)
def test_deliver_now_stops_trying_once_the_transport_is_misconfigured(
    monkeypatch, clock, mail, caplog, error
):
    monkeypatch.setattr("app.core.db.service_client", _NoDatabase(), raising=False)
    first, second, third = queued("a@ucsc.edu"), queued("b@ucsc.edu"), queued("c@ucsc.edu")
    mail.fail("b@ucsc.edu", error)

    with caplog.at_level(logging.WARNING, logger="app.outbox.controller"):
        outcomes = outbox.deliver_now([first, second, third])

    assert outcomes == {first.id: "sent", second.id: "failed", third.id: "failed"}
    assert [message.to for message in mail.attempts] == ["a@ucsc.edu", "b@ucsc.edu"]
    assert error_logs(caplog) == [f"email_outbox: transport misconfigured, pausing | error={error}"]


def test_deliver_now_sends_the_same_message_as_the_outbox(db, mail):
    row = queued("Student@UCSC.edu")
    assert outbox.deliver_now([row]) == {row.id: "sent"}
    assert db.executes == 0
    assert send_owned(row) == {row.id: "sent"}
    first, second = mail.sent
    assert first == second


def test_deliver_now_marks_a_row_that_cannot_be_rendered_failed(monkeypatch, clock, mail):
    monkeypatch.setattr("app.core.db.service_client", _NoDatabase(), raising=False)
    broken, fine = queued("a@ucsc.edu", payload={}), queued("b@ucsc.edu")
    assert outbox.deliver_now([broken, fine]) == {broken.id: "failed", fine.id: "sent"}


# -- kinds -----------------------------------------------------------------------------------


def test_custom_invite_renders_its_payload():
    payload = {
        "subject": "Welcome to CSE 115C",
        "body_text": "Hello everyone",
        "body_html": "<div>Hello everyone</div><ul><li>one</li></ul>",
        "cc": ["ta@ucsc.edu"],
        "bcc": ["prof@ucsc.edu", "log@ucsc.edu"],
    }
    rendered = get_kind("custom_invite").render(payload, RenderContext())
    assert rendered.subject == "Welcome to CSE 115C"
    assert "Hello everyone" in rendered.text
    assert ">one</li></ul>" in rendered.html
    assert (rendered.cc, rendered.bcc) == (("ta@ucsc.edu",), ("prof@ucsc.edu", "log@ucsc.edu"))


@pytest.mark.parametrize(
    "rest",
    [{}, {"body_html": None, "cc": None, "bcc": None}, {"body_html": "", "cc": [], "bcc": []}],
    ids=["absent", "none", "empty"],
)
def test_custom_invite_without_html_or_copies(rest):
    payload = {"subject": "Welcome", "body_text": "Hello", **rest}
    rendered = get_kind("custom_invite").render(payload, RenderContext())
    assert rendered.subject == "Welcome"
    # With no HTML from the editor, the text is the message in both versions.
    assert ">Hello</p>" in rendered.html and "\nHello\n" in rendered.text
    assert (rendered.cc, rendered.bcc) == ((), ())


def test_a_custom_invite_is_framed_by_its_class_once_the_payload_names_it():
    payload = {
        "subject": "Welcome",
        "body_text": "Hello",
        "body_html": "<div>Hello</div>",
        "class_name": "CSE 115C",
        "course_code": "ABCD1234",
        "instructor_name": "Ina Structor",
    }
    rendered = get_kind("custom_invite").render(
        payload, RenderContext(recipient_email="student@ucsc.edu")
    )
    assert "From Ina Structor about CSE 115C" in rendered.text
    assert "Ina Structor invited student@ucsc.edu to CSE 115C." in rendered.text
    # The message has no sign-up link of its own, so the email adds how to join.
    assert "join with this access code: ABCD1234" in rendered.text


def test_the_class_invite_kind_picks_its_email_by_whether_the_student_has_an_account():
    context = RenderContext(recipient_email="student@ucsc.edu")
    new = get_kind("class_invite").render(INVITE_PAYLOAD, context)
    assert new == render_email(
        "class_invite_new", INVITE_PAYLOAD, recipient_email="student@ucsc.edu"
    )
    assert new.subject == "Join CSE 115C"
    assert "/studentsignup" in new.text and "ABCD1234" in new.text
    member = get_kind("class_invite").render({**INVITE_PAYLOAD, "registered": True}, context)
    assert member.subject == "You've been added to CSE 115C"
    assert "/app/home" in member.text and "ABCD1234" not in member.text
    assert (new.cc, new.bcc) == ((), ())


def test_a_class_invite_says_the_term_and_the_school_once_the_payload_has_them():
    payload = {**INVITE_PAYLOAD, "term_label": "Fall 2026", "school_name": "UC Santa Cruz"}
    rendered = get_kind("class_invite").render(payload, RenderContext())
    assert "Term: Fall 2026" in rendered.text and "School: UC Santa Cruz" in rendered.text
    assert "Term:" not in get_kind("class_invite").render(INVITE_PAYLOAD, RenderContext()).text


#: What each kind stored before its payload gained anything: rows queued then are sent after.
PAYLOADS_BEFORE_THE_TEMPLATES = {
    "class_invite": {
        "class_name": "CSE 115C <Fall>",
        "course_code": "AB&12",
        "instructor_name": "",
        "registered": True,
    },
    "custom_invite": {
        "subject": "Welcome",
        "body_text": "Hello",
        "body_html": "<div>Hello</div>",
        "cc": [],
        "bcc": [],
    },
    "document_finalized": {
        "project_name": "Team Falcon",
        "document_title": "Sprint 2 report",
        "link": "http://localhost:5173/app/projects/p1/documents/d1",
    },
    # The first payloads of the two category kinds, as app/outbox/reminders.py and digests.py
    # write them: a feedback form has no team, and a digest of one conversation no more_count.
    "deadline_reminder": {
        "items": [
            {
                "title": "Midpoint feedback",
                "class_name": "CSE 115A",
                "due_at": "Thursday, Oct 8, 11:59 PM PDT",
                "when": "tonight",
                "link": "http://localhost:5173/app/assignments/a1",
            }
        ]
    },
    "message_digest": {
        "total_unread": 1,
        "conversations": [
            {
                "name": "Team Falcon",
                "kind": "team",
                "unread_count": 1,
                "latest_sender": "Someone",
                "latest_at": "today 4:12 PM PDT",
                "link": "http://localhost:5173/app/messages/c1",
            }
        ],
    },
}


@pytest.mark.parametrize("name", sorted(PAYLOADS_BEFORE_THE_TEMPLATES))
def test_a_row_queued_before_the_templates_still_renders(name):
    assert set(PAYLOADS_BEFORE_THE_TEMPLATES) == set(KINDS)
    rendered = get_kind(name).render(PAYLOADS_BEFORE_THE_TEMPLATES[name], RenderContext())
    assert rendered.subject and rendered.text and rendered.html.startswith("<!doctype html>")


def test_what_a_person_typed_is_escaped_in_the_html_and_plain_in_the_subject():
    rendered = get_kind("class_invite").render(
        PAYLOADS_BEFORE_THE_TEMPLATES["class_invite"], RenderContext()
    )
    assert rendered.subject == "You've been added to CSE 115C <Fall>"
    assert "CSE 115C &lt;Fall&gt;" in rendered.html and "<Fall>" not in rendered.html
    assert "Your instructor added you" in rendered.text


def test_both_invite_kinds_are_transactional_and_report_failures_to_their_creator():
    for name in ("class_invite", "custom_invite"):
        kind = get_kind(name)
        assert (kind.name, kind.category, kind.refresh) == (name, None, None)
        assert kind.notify_creator_on_failure is True


def test_every_kind_is_filed_under_its_name_with_a_known_category():
    assert {"class_invite", "custom_invite"} <= set(KINDS)
    for name, kind in KINDS.items():
        assert kind.name == name
        assert kind.category is None or kind.category in prefs.CATEGORIES


def test_an_unknown_kind_is_none():
    assert get_kind("no_such_kind") is None


def test_rendered_is_one_class_wherever_it_is_imported_from():
    from app.outbox.rendered import Rendered as defined

    assert kinds.Rendered is defined
    assert type(render_email("class_invite_new", INVITE_PAYLOAD)) is defined


# -- notify_email_undeliverable --------------------------------------------------------------


def test_failures_collapse_into_one_unread_notification_per_class(db, mail):
    other_class = "c1a55000-0000-4000-8000-000000000002"
    rows = [queued("a@ucsc.edu"), queued("b@ucsc.edu"), queued("c@ucsc.edu", class_id=other_class)]
    for row in rows:
        mail.fail(row.to_email, PermanentEmailError("bad address"))

    send_owned(*rows)

    # The latest failure of each class is the one the instructor reads.
    assert sorted((note["entity_id"], note["body"]) for note in db.rows("notifications")) == sorted(
        [
            (
                CLASS,
                "Your invite to b@ucsc.edu couldn't be delivered (the mail server refused it).",
            ),
            (
                other_class,
                "Your invite to c@ucsc.edu couldn't be delivered (the mail server refused it).",
            ),
        ]
    )


def test_a_notification_that_was_read_is_not_reused(db):
    notifications.notify_email_undeliverable(
        user_id=INSTRUCTOR,
        to_email="a@ucsc.edu",
        class_id=CLASS,
        reason="the mail server refused it",
    )
    db.rows("notifications")[0]["read_at"] = NOW.isoformat()
    notifications.notify_email_undeliverable(
        user_id=INSTRUCTOR,
        to_email="b@ucsc.edu",
        class_id=CLASS,
        reason="the mail server refused it",
    )
    assert [note["body"] for note in db.rows("notifications")] == [
        "Your invite to a@ucsc.edu couldn't be delivered (the mail server refused it).",
        "Your invite to b@ucsc.edu couldn't be delivered (the mail server refused it).",
    ]


def test_a_notification_without_a_class_is_kept_apart(db):
    for class_id, address in ((CLASS, "a@ucsc.edu"), (None, "b@ucsc.edu"), (None, "c@ucsc.edu")):
        notifications.notify_email_undeliverable(
            user_id=INSTRUCTOR, to_email=address, class_id=class_id, reason="delivery kept failing"
        )
    assert [(note["entity_id"], note["body"]) for note in db.rows("notifications")] == [
        (CLASS, "Your invite to a@ucsc.edu couldn't be delivered (delivery kept failing)."),
        (None, "Your invite to c@ucsc.edu couldn't be delivered (delivery kept failing)."),
    ]


def test_a_notification_the_database_refuses_is_logged_as_an_error(monkeypatch, clock, caplog):
    install(
        monkeypatch,
        clock,
        FailingDb(lambda table, op: table == "notifications", denied, **empty_tables()),
    )

    with caplog.at_level(logging.WARNING, logger="app.notifications.controller"):
        notifications.notify_email_undeliverable(
            user_id=INSTRUCTOR,
            to_email="a@ucsc.edu",
            class_id=CLASS,
            reason="the mail server refused it",
        )

    [logged] = [r for r in caplog.records if r.name == "app.notifications.controller"]
    assert (logged.levelname, logged.getMessage()) == (
        "ERROR",
        f"notify_email_undeliverable: could not save the notification | user_id={INSTRUCTOR}",
    )
    assert isinstance(logged.exc_info[1], DatabaseError)


def test_without_a_service_client_the_notification_is_skipped_quietly(monkeypatch, caplog):
    monkeypatch.setattr("app.core.db.service_client", None, raising=False)

    with caplog.at_level(logging.DEBUG, logger="app.notifications.controller"):
        notifications.notify_email_undeliverable(
            user_id=INSTRUCTOR,
            to_email="a@ucsc.edu",
            class_id=CLASS,
            reason="the mail server refused it",
        )

    [logged] = [r for r in caplog.records if r.name == "app.notifications.controller"]
    assert (logged.levelname, logged.getMessage()) == (
        "WARNING",
        f"notify_email_undeliverable: skipped, no service client | user_id={INSTRUCTOR}",
    )
    assert logged.exc_info is None


def test_email_undeliverable_is_a_notification_type():
    assert "email_undeliverable" in notifications.NOTIFICATION_TYPES


def test_nobody_is_notified_without_a_user(db):
    notifications.notify_email_undeliverable(
        user_id=None, to_email="a@ucsc.edu", class_id=CLASS, reason="the address was rejected"
    )
    assert db.executes == 0


@pytest.mark.parametrize(("class_id", "entity"), [(CLASS, ("class", CLASS)), (None, (None, None))])
def test_the_notification_names_the_address_and_the_reason(db, class_id, entity):
    notifications.notify_email_undeliverable(
        user_id=INSTRUCTOR,
        to_email="a@ucsc.edu",
        class_id=class_id,
        reason="the address was rejected",
    )
    # The class, when there is one, is also recorded as the notice's class.
    assert note_of(db) == {
        "user_id": INSTRUCTOR,
        "type": "email_undeliverable",
        "title": "An email couldn't be delivered",
        "body": "Your invite to a@ucsc.edu couldn't be delivered (the address was rejected).",
        "entity_type": entity[0],
        "entity_id": entity[1],
        **({"class_id": class_id} if class_id else {}),
    }
