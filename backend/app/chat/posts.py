"""Delivering the queued chat posts.

Every dispatch tick calls ``deliver_due`` (``app.chat.tick``). It reads the rows that are due at the
services that post, soonest window end first, checks each again, and posts each connection's rows (a
team at one service) as one message, a line per reminder. A connection's rows are claimed just
before its post and their outcome is written right after it, so a failure part of the way through
leaves the connections already posted as they are, and a row is never claimed without being posted.

**Claiming.** Several ticks can run at once, so a row is claimed before it is posted: one
conditional update moves it from ``pending`` to ``sending`` with a lease (``LEASE``), and only the
tick whose update returns the row posts it. A row left ``sending`` past its lease is claimed
again the same way, and that lost try counts as an attempt: a row whose attempts reach
``MAX_ATTEMPTS`` is ``failed``, so none is posted more than ``MAX_ATTEMPTS`` times. A post whose
answer never came back is therefore tried again, so a reminder can, rarely, appear twice; that is
better than one that never appears. A skip is written the same conditional way, so a row another
tick has taken meanwhile is left to that tick.

**A post is true when sent** (``still_true``): the row's service is set up and named in
``CHAT_REMINDERS``, the row's window is still open, the team's connection is active and the kind's
toggle on, the class is still active, and the row its ``source`` names still holds the fields the
reminder was planned from. Anything else is ``skipped``. A moved meeting has a new key and gets a
new reminder from the planner, which also puts a skipped row back once it is valid again
(``app.chat.reminders``).

**What the service answers** (the provider's ``PostResult``) decides the row: ``sent``; ``gone``
breaks that one connection and skips every row still queued for it (its webhook must not be used
again), and the team's other service goes on; ``retry`` goes back to ``pending`` for a later tick
(after the wait it asked for, a minute at least), up to ``MAX_ATTEMPTS`` and only while the window
is open; ``failed`` is ``failed`` with its status code, never the service's words.

What a line says, and how what a person typed is made plain text, is the provider's (``render``).

Logs name ids, counts and status codes: never a webhook's secret, a title or a room.
"""

from __future__ import annotations

import logging
from collections.abc import Callable, Mapping
from datetime import datetime, timedelta

from postgrest.types import ReturnMethod

from app.assignments import deadlines
from app.chat import providers
from app.chat.controller import TOGGLE_COLUMNS, mark_broken
from app.chat.providers.base import PostResult, Provider
from app.chat.reminders import KIND_TOGGLE
from app.core.db import fan_out
from app.outbox import controller as outbox

logger = logging.getLogger(__name__)

__all__ = [
    "LEASE",
    "MAX_ATTEMPTS",
    "RETRY_FLOOR",
    "claim",
    "deliver_due",
    "mark_broken",
    "still_true",
]

#: How long a claimed row is one tick's to post.
LEASE = timedelta(seconds=60)
#: How many times a row is tried before it is ``failed``.
MAX_ATTEMPTS = 5
#: The least a row waits before it is tried again, whatever ``Retry-After`` says.
RETRY_FLOOR = timedelta(seconds=60)

_POST_COLUMNS = (
    "id, project_id, provider, kind, payload, due_at, expires_at, status, locked_until, attempts"
)
_CONNECTION_COLUMNS = (
    "project_id, provider, state, webhook_id, webhook_secret, "
    + ", ".join(TOGGLE_COLUMNS.values())
    + ", projects(class_id, final_review_at, classes(status))"
)


# -------------------------------------------------------------------- claim ----


def _key(row: Mapping) -> tuple[str, str]:
    """The connection a row belongs to: its team, and the service."""
    return str(row["project_id"]), row["provider"]


def _due_rows(client, now: datetime, limit: int) -> list[dict]:
    """The rows that may be posted now: pending or being sent, due, soonest window end first. Only
    those of the services that post: another's wait where they are, and take no place here."""
    return (
        client.table("chat_posts")
        .select(_POST_COLUMNS)
        .in_("provider", [provider.name for provider in providers.posting()])
        .in_("status", ["pending", "sending"])
        .lte("due_at", now.isoformat())
        .order("expires_at")
        .limit(limit)
        .execute()
    ).data or []


def _lease_is_over(row: Mapping, now: datetime) -> bool:
    """Whether ``row`` was left ``sending`` by a tick whose lease has run out."""
    if row.get("status") != "sending":
        return False
    locked = deadlines.parse_ts(row.get("locked_until"))
    return locked is not None and locked < now


def _claimable(rows: list[dict], now: datetime) -> list[dict]:
    """The rows this tick may take: pending, or left ``sending`` past their lease. A row another
    tick holds is not ours to post, to skip or to fail."""
    return [r for r in rows if r.get("status") == "pending" or _lease_is_over(r, now)]


def _take(client, rows: list[dict], now: datetime, change: Callable[[dict], dict]) -> list[dict]:
    """Write ``change(row)`` to each of ``rows``, but only to a row still as it was read: pending,
    or ``sending`` past its lease. Answers the rows written, as written, in their order.

    Each update names the state the row was read in, so of two ticks that read the same row only
    one gets it back. Rows with the same change share one update.
    """
    groups: dict[tuple, tuple[dict, bool, list[str]]] = {}
    for row in rows:
        fields = change(row)
        stale = row.get("status") == "sending"
        key = (stale, *sorted((name, str(value)) for name, value in fields.items()))
        groups.setdefault(key, (fields, stale, []))[2].append(str(row["id"]))
    if not groups:
        return []

    def write(fields: dict, stale: bool, ids: list[str]):
        def run() -> list[dict]:
            query = client.table("chat_posts").update(fields).in_("id", ids)
            if stale:
                query = query.eq("status", "sending").lt("locked_until", now.isoformat())
            else:
                query = query.eq("status", "pending")
            return query.execute().data or []

        return run

    answered = fan_out({str(n): write(*group) for n, group in enumerate(groups.values())})
    taken = {str(r["id"]): r for written in answered.values() for r in written}
    return [taken[str(r["id"])] for r in rows if str(r["id"]) in taken]


def _spent(row: Mapping, now: datetime) -> bool:
    """Whether taking ``row`` again would pass ``MAX_ATTEMPTS``: its lease ran out, and the try
    that lost it was its last."""
    return _lease_is_over(row, now) and int(row.get("attempts") or 0) + 1 >= MAX_ATTEMPTS


def _hold(client, rows: list[dict], now: datetime) -> list[dict]:
    """Claim ``rows`` for this tick: the ones a conditional update returns, in their order.

    A pending row is held by moving it to ``sending``. A row another tick left ``sending`` past
    its lease is held by renewing the lease, and the try that lost it counts as an attempt; when
    that was its last, the row is ``failed`` instead and is not held.
    """
    lease = (now + LEASE).isoformat()

    def change(row: dict) -> dict:
        if row.get("status") == "pending":
            return {"status": "sending", "locked_until": lease}
        attempts = int(row.get("attempts") or 0) + 1
        if attempts >= MAX_ATTEMPTS:
            return {
                "status": "failed",
                "attempts": attempts,
                "last_error": "lease_expired",
                "locked_until": None,
            }
        return {"status": "sending", "locked_until": lease, "attempts": attempts}

    taken = _take(client, _claimable(rows, now), now, change)
    return [row for row in taken if row.get("status") == "sending"]


def claim(client, now: datetime, limit: int) -> list[dict]:
    """Claim up to ``limit`` due rows for this tick. Only rows an update returns are held, so a
    row is posted by one tick. One read when nothing is due."""
    return _hold(client, _due_rows(client, now, limit), now)


# ------------------------------------------------------ the checks before a post ----


def _same_instant(stored: object, planned: object) -> bool:
    try:
        left = deadlines.parse_ts(stored) if isinstance(stored, str) else None
        right = deadlines.parse_ts(planned) if isinstance(planned, str) else None
    except ValueError:
        return False
    return left is not None and left == right


def _source_stands(row: Mapping, connection: Mapping, found: Mapping[str, dict[str, dict]]) -> bool:
    """Whether the stored row ``row`` was planned from still holds the planned fields."""
    kind = row.get("kind")
    source = (row.get("payload") or {}).get("source") or {}
    if kind == "final_review":
        project = connection.get("projects") or {}
        return _same_instant(project.get("final_review_at"), source.get("final_review_at"))
    stored = found.get(_SOURCE_TABLE.get(kind, ""), {}).get(str(source.get("id")))
    if stored is None:
        return False
    if kind == "ta_meeting":
        # TA code reads weekly rows only: a slot is one.
        return (
            stored.get("cadence") == "weekly"
            and stored.get("day_of_week") == source.get("day_of_week")
            and str(stored.get("start_time")) == str(source.get("start_time"))
        )
    if kind == "meeting":
        return _same_instant(stored.get("scheduled_at"), source.get("scheduled_at"))
    if kind == "deadline":
        return stored.get("status") == "publish" and _same_instant(
            stored.get("due_at"), source.get("due_at")
        )
    if kind == "sprint":
        column = "starts_at" if "starts_at" in source else "ends_at"
        return source.get(column) is not None and str(stored.get(column)) == str(source[column])
    return False


#: The table each kind's ``source`` row lives in (a final review's is the team itself).
_SOURCE_TABLE = {
    "ta_meeting": "meetings",
    "meeting": "meetings",
    "deadline": "assignments",
    "sprint": "sprints",
}
_SOURCE_COLUMNS = {
    "meetings": "id, kind, cadence, day_of_week, start_time, scheduled_at",
    "assignments": "id, status, due_at",
    "sprints": "id, starts_at, ends_at",
}


def _checked(
    client, rows: list[dict], now: datetime
) -> tuple[list[dict], list[tuple[dict, str]], dict[tuple[str, str], dict]]:
    """``(send, skip, connections)``: the rows that are still true, the others each with why,
    and the connections by ``_key``. One wave: the connections, and a read per table
    that has rows."""
    on = {provider.name for provider in providers.posting()}
    off = [(row, "reminders_off") for row in rows if row["provider"] not in on]
    rows = [row for row in rows if row["provider"] in on]
    if not rows:
        return [], off, {}
    project_ids = sorted({str(r["project_id"]) for r in rows})
    wanted: dict[str, set[str]] = {}
    for row in rows:
        table = _SOURCE_TABLE.get(row.get("kind"))
        source_id = ((row.get("payload") or {}).get("source") or {}).get("id")
        if table and source_id:
            wanted.setdefault(table, set()).add(str(source_id))

    def read(table: str, columns: str, column: str, ids: list[str]):
        return lambda: (client.table(table).select(columns).in_(column, ids).execute()).data or []

    jobs = {
        "chat_connections": read("chat_connections", _CONNECTION_COLUMNS, "project_id", project_ids)
    }
    for table, ids in wanted.items():
        jobs[table] = read(table, _SOURCE_COLUMNS[table], "id", sorted(ids))
    reads = fan_out(jobs)
    connections = {_key(c): c for c in reads.pop("chat_connections")}
    found = {table: {str(r["id"]): r for r in answered} for table, answered in reads.items()}

    send: list[dict] = []
    skip = off
    for row in rows:
        connection = connections.get(_key(row))
        expires = deadlines.parse_ts(row.get("expires_at"))
        toggle = TOGGLE_COLUMNS.get(KIND_TOGGLE.get(row.get("kind"), ""))
        project = (connection or {}).get("projects") or {}
        if expires is None or expires <= now:
            skip.append((row, "expired"))
        elif connection is None or connection.get("state") != "active":
            skip.append((row, "not_connected"))
        elif toggle is None or connection.get(toggle) is False:
            skip.append((row, "toggle_off"))
        elif (project.get("classes") or {}).get("status") != "active":
            skip.append((row, "class_closed"))
        elif not _source_stands(row, connection, found):
            skip.append((row, "changed"))
        else:
            send.append(row)
    return send, skip, connections


def still_true(client, rows: list[dict], now: datetime) -> tuple[list[dict], list[dict]]:
    """``(send, skip)``: the claimed rows that are still true at ``now``, and the rest (see the
    module docstring). Nothing is written."""
    send, skip, _ = _checked(client, rows, now)
    return send, [row for row, _ in skip]


# ----------------------------------------------------------------- delivery ----


def _write(client, changes: list[tuple[dict, dict]]) -> None:
    """Apply each row's ``changes``: rows with the same changes share one update."""
    grouped: dict[tuple, tuple[dict, list[str]]] = {}
    for row, fields in changes:
        key = tuple(sorted((name, str(value)) for name, value in fields.items()))
        grouped.setdefault(key, (fields, []))[1].append(str(row["id"]))
    if not grouped:
        return
    fan_out(
        {
            str(n): (
                lambda fields=fields, ids=ids: (
                    client.table("chat_posts")
                    .update(fields, returning=ReturnMethod.minimal)
                    .in_("id", ids)
                    .execute()
                )
            )
            for n, (fields, ids) in enumerate(grouped.values())
        }
    )


def _after(row: dict, result: PostResult, now: datetime) -> dict:
    """What a posted row becomes, by the service's answer (``gone`` is the whole connection's: see
    ``deliver_due``)."""
    if result.outcome == "sent":
        return {"status": "sent", "sent_at": now.isoformat(), "locked_until": None}
    error = f"http_{result.status}" if result.status else "unreachable"
    if result.outcome == "failed":
        return {"status": "failed", "last_error": error, "locked_until": None}
    attempts = int(row.get("attempts") or 0) + 1
    again = now + max(timedelta(seconds=result.retry_after), RETRY_FLOOR)
    expires = deadlines.parse_ts(row.get("expires_at"))
    if attempts >= MAX_ATTEMPTS or expires is None or again >= expires:
        return {"status": "failed", "attempts": attempts, "last_error": error, "locked_until": None}
    return {
        "status": "pending",
        "attempts": attempts,
        "due_at": again.isoformat(),
        "last_error": error,
        "locked_until": None,
    }


def _message(
    provider: Provider, rows: list[dict]
) -> tuple[str, list[dict], list[dict], list[dict]]:
    """``(content, posted, waiting, unshowable)`` for one connection's rows: at most the provider's
    ``max_lines`` and ``max_content`` in the message; the rest wait for a later tick. A row whose
    payload gives no line can never be posted."""
    lines: list[str] = []
    posted: list[dict] = []
    waiting: list[dict] = []
    unshowable: list[dict] = []
    length = 0
    for row in rows:
        text = provider.render(row.get("kind"), row.get("payload") or {})
        if not text or len(text) > provider.max_content:
            unshowable.append(row)
            continue
        longer = length + len(text) + (1 if lines else 0)
        if len(lines) >= provider.max_lines or longer > provider.max_content:
            waiting.append(row)
            continue
        lines.append(text)
        posted.append(row)
        length = longer
    return "\n".join(lines), posted, waiting, unshowable


def deliver_due(client, now: datetime, *, max_posts: int, stop_at: float) -> int:
    """Post the reminders that are due; returns how many messages were sent.

    One message per connection, a line per reminder, the one whose window ends soonest first.
    Nothing is read once the budget clock (``outbox._monotonic``) has reached ``stop_at``, and none is
    started after it or after ``max_posts`` messages. A connection's rows are claimed just before its
    post, so what this run does not post is never claimed, and written right after it, so a
    failure later in the run (which stops it) leaves that one as it is. With nothing due this is
    one read.
    """
    services = providers.posting()
    if not services or max_posts <= 0 or outbox._monotonic() >= stop_at:
        return 0
    most_lines = max(provider.max_lines for provider in services)
    rows = _claimable(_due_rows(client, now, max_posts * most_lines), now)
    if not rows:
        return 0

    # What will not be posted, whatever happens next: a row whose lease was lost for the last
    # time, and a row that is no longer true.
    spent = [row for row in rows if _spent(row, now)]
    send, skip, connections = _checked(client, [r for r in rows if not _spent(r, now)], now)
    reasons = {str(row["id"]): reason for row, reason in skip}
    if spent:
        _hold(client, spent, now)
    if skip:
        _take(
            client,
            [row for row, _ in skip],
            now,
            lambda row: {
                "status": "skipped",
                "last_error": reasons[str(row["id"])],
                "locked_until": None,
            },
        )

    queued: dict[tuple[str, str], list[dict]] = {}
    for row in send:  # in the read's order: the connection whose window ends soonest goes first
        queued.setdefault(_key(row), []).append(row)

    sent = attempted = 0
    counts = {"sent": 0, "gone": 0, "retry": 0, "failed": 0}
    for (project_id, service), its_rows in queued.items():
        if attempted >= max_posts or outbox._monotonic() >= stop_at:
            break
        provider = providers.get(service)
        # The lines that fit one message; the others wait, unclaimed, for a later tick.
        _, chosen, _waiting, unshowable = _message(provider, its_rows)
        if unshowable:
            _take(
                client,
                unshowable,
                now,
                lambda _row: {
                    "status": "failed",
                    "last_error": "bad_payload",
                    "locked_until": None,
                },
            )
        held = _hold(client, chosen, now)
        if not held:
            continue
        content, posted, _, _ = _message(provider, held)
        attempted += 1
        result = provider.post(connections[project_id, service], content)
        counts[result.outcome] += 1
        if result.outcome == "gone":
            # The webhook must not be used again: the connection's rows, these and any others
            # still queued, are skipped with it.
            mark_broken(client, service, project_id, now)
            continue
        if result.outcome == "sent":
            sent += 1
        # Written before the next one is posted. If this fails the run stops here: the rows stay
        # claimed, and the tick that takes them after their lease counts the lost try.
        _write(client, [(row, _after(row, result, now)) for row in posted])
    logger.info(
        "chat: delivered | services=%s due=%d skipped=%d spent=%d sent=%d gone=%d retry=%d failed=%d",
        ",".join(provider.name for provider in services),
        len(rows),
        len(skip),
        len(spent),
        counts["sent"],
        counts["gone"],
        counts["retry"],
        counts["failed"],
    )
    return sent
