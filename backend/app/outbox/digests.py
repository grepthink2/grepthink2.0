"""Unread message digests: the dispatcher's producer that emails someone whose messages wait.

Off until ``EMAIL_MESSAGE_DIGESTS`` is on. Then, at most every ``RUN_EVERY_SECONDS``,
``queue_due_digests`` (a producer of ``app.outbox.controller._producers``) queues one
``message_digest`` row for each person who is due one:

* Something waits: a conversation they have not read since its newest message, and that message
  is over ``WAITING`` (an hour) old. A conversation still busy waits until it has been quiet that
  long.
* It is new: that message came after their last digest, so a digest never repeats itself.
* At most one a day: no digest queued, being sent or sent in the last ``GAP`` (24 hours); one that
  was skipped or failed does not count. The row is keyed by the reader's day, so after one that did
  not go out, what is new waits for the next day.
* Not at night: between ``producing.DAY_STARTS`` and ``DAY_ENDS`` (8 AM to 9 PM) in their zone, the
  school of their newest class (``DEFAULT_TIMEZONE`` with none). One due overnight goes in the
  morning.

What is unread comes from the ``message`` notifications: each recipient has one unread row per
conversation, rewritten on each message with how many (``message_count``) and who sent the newest
(``actor_id``), and read when the conversation is. Each is checked against the conversation's
newest message (``conversations.last_message_at``), as the inbox counts it: the person's read
marker (``conversation_reads``) and hide (``conversation_deletes``) must be older than that
message, and they must still belong to the conversation (``conversation_participants``). So a
digest never names a conversation they have left, read or hidden, even when they read it before
their notification row was written. A digest lists every such conversation of the last
``LOOKBACK`` (7 days), newest first, ``SHOWN`` of them and a count of the rest: its name, how many,
who sent the newest and when. No message text.

A run reads the unread notifications; for the people with something waiting, their last digests;
for those still due, their addresses and zones; and only for those it is day for, the
conversations. A process remembers whom it has looked at and found nothing to send (at night until
the morning, otherwise for ``HOLD`` or until a new message), and leaves them out of later runs.

The row is keyed ``message_digest:{user}:{local date}``. When it is sent, ``refresh`` builds the
digest again for that person, so it counts what is unread then, skips it when nothing is, and skips
it at night (the next morning's run queues the next).

Logs name ids and counts, never a name or an address.
"""

from __future__ import annotations

import logging
import re
from collections.abc import Iterable, Mapping
from dataclasses import dataclass
from datetime import datetime, timedelta
from typing import Any
from zoneinfo import ZoneInfo

from app.assignments import deadlines
from app.config import settings
from app.core.db import fan_out
from app.institutions.controller import institution_timezone
from app.outbox import controller as outbox
from app.outbox.kinds import Skip
from app.outbox.producing import chunks, due_to_run, is_daytime, memo, next_daytime, paged
from app.utils.profiles import profile_name
from app.utils.urls import frontend_url

logger = logging.getLogger(__name__)

#: The outbox kind (``app.outbox.kinds``), in the ``digests`` category.
KIND = "message_digest"
#: How long a conversation's newest message must have waited.
WAITING = timedelta(hours=1)
#: How far back a digest looks: an older unread conversation is not listed.
LOOKBACK = timedelta(days=7)
#: The least time between two digests to one person.
GAP = timedelta(hours=24)
#: The conversations an email shows; the rest are a count.
SHOWN = 5
#: How often the producer runs in one process (``app.outbox.producing.due_to_run``).
RUN_EVERY_SECONDS = 300
#: How long a process leaves alone someone it found nothing to send to, unless a message comes.
HOLD = timedelta(hours=1)
#: The digest rows that count as a digest: queued, being sent, or sent.
COUNTED = ("pending", "sending", "sent")

_UUID = re.compile(r"[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}")
#: What a team channel adds to its team's name, as the notifications list says it.
_CHANNEL_SUFFIX = {"team_ta": "TAs", "team_instructor": "Instructor"}
#: Each notification with its sender's name (notifications has two keys to profiles; the actor's
#: is named), as the notifications list reads it.
_NOTIFICATION_COLUMNS = (
    "id, user_id, entity_id, message_count, actor_id, created_at, "
    "actor:profiles!notifications_actor_id_fkey(first_name, last_name)"
)
_CONVERSATION_COLUMNS = (
    "id, type, user_a, user_b, project_id, last_message_at, projects(name), "
    "a:profiles!conversations_user_a_fkey(first_name, last_name), "
    "b:profiles!conversations_user_b_fkey(first_name, last_name)"
)

#: Whom this process leaves out of its runs: user id -> (what they had unread when it looked, or
#: ``None`` for "whatever comes", and until when).
_held: dict[str, tuple[str | None, datetime]] = memo()


@dataclass(frozen=True)
class Waiting:
    """One unread conversation of one person, as their digest lists it."""

    conversation_id: str
    name: str
    kind: str  # "direct" or "team"
    unread_count: int
    latest_sender: str
    latest_at: datetime


@dataclass(frozen=True)
class Person:
    """A reader's login email (``None`` without one) and the zone of their newest class's school."""

    email: str | None
    zone: ZoneInfo


@dataclass(frozen=True)
class Digest:
    """What one person's digest says, before it is worded."""

    user_id: str
    email: str | None
    zone: ZoneInfo
    conversations: list[Waiting]


def _parse(value: Any) -> datetime | None:
    return deadlines.parse_ts(value) if isinstance(value, str) else None


def _key(value: Any) -> str:
    return str(value).lower()


# -- reading what is unread ------------------------------------------------------------------


def _unread_notifications(client, now: datetime, user_id: str | None = None) -> list[dict]:
    """The unread ``message`` notifications of the last ``LOOKBACK``: everyone's, or one person's."""

    def build(count):
        query = (
            client.table("notifications")
            .select(_NOTIFICATION_COLUMNS, count=count)
            .eq("type", "message")
            .is_("read_at", "null")
            .gte("created_at", (now - LOOKBACK).isoformat())
        )
        if user_id is not None:
            query = query.eq("user_id", user_id)
        return query.order("id")

    return [
        row
        for row in paged(build)
        if _UUID.fullmatch(_key(row.get("user_id")))
        and _UUID.fullmatch(_key(row.get("entity_id")))
        and _parse(row.get("created_at"))
    ]


def _merged(notifications: list[dict]) -> list[dict]:
    """One row per person and conversation. Two unread rows can exist for one (a message written
    as the first was being read): their counts add up, and the newer names the sender."""
    merged: dict[tuple[str, str], dict] = {}
    for row in notifications:
        key = (_key(row["user_id"]), _key(row["entity_id"]))
        found = merged.get(key)
        if found is None:
            merged[key] = dict(row)
            continue
        count = int(found.get("message_count") or 1) + int(row.get("message_count") or 1)
        if _parse(row["created_at"]) > _parse(found["created_at"]):
            found.update(row)
        found["message_count"] = count
    return list(merged.values())


def _signature(notifications: Iterable[Mapping[str, Any]]) -> str:
    """What someone has unread, as far as a new message changes it: their newest notification."""
    return max((str(row.get("created_at")) for row in notifications), default="")


def _in_chunks(
    client, table: str, columns: str, column: str, values: list[str], order: tuple[str, ...]
) -> dict:
    """One fan-out job per 100 ``values``, each read paged in the unique ``order``:
    ``{name: reader}``, for a caller's wave."""

    def reader(chunk: list[str]):
        def build(count):
            query = client.table(table).select(columns, count=count).in_(column, chunk)
            for name in order:
                query = query.order(name)
            return query

        return lambda: paged(build)

    return {f"{table}:{n}": reader(list(chunk)) for n, chunk in enumerate(chunks(values))}


def _gathered(reads: Mapping[str, Any], table: str) -> list[dict]:
    return [row for name, rows in reads.items() if name.startswith(f"{table}:") for row in rows]


def _people_jobs(client, users: list[str]) -> dict:
    """The reads ``_people_from`` needs, 100 people a read: addresses and classes."""
    jobs: dict[str, Any] = {}
    for n, ids in enumerate(chunks(users)):
        jobs[f"addresses:{n}"] = lambda ids=list(ids): (
            (client.table("profiles").select("id, email").in_("id", ids).execute()).data or []
        )
        jobs[f"enrolled:{n}"] = lambda ids=list(ids): (
            (
                client.table("class_enrollments")
                .select(
                    "user_id, classes!class_enrollments_class_id_fkey(created_at, institution_id)"
                )
                .in_("user_id", ids)
                .execute()
            ).data
            or []
        )
        jobs[f"owned:{n}"] = lambda ids=list(ids): (
            (
                client.table("classes")
                .select("created_by, created_at, institution_id")
                .in_("created_by", ids)
                .execute()
            ).data
            or []
        )
    return jobs


def _people_from(reads: Mapping[str, Any], users: Iterable[str]) -> dict[str, Person]:
    """Each of ``users``' address and zone: the school of their newest class, taught or taken."""
    emails = {
        _key(row["id"]): (row.get("email") or "").strip() or None
        for row in _gathered(reads, "addresses")
    }
    newest: dict[str, tuple[str, Any]] = {}
    classes = [
        (_key(r["user_id"]), (r.get("classes") or {}).get("created_at"), r.get("classes") or {})
        for r in _gathered(reads, "enrolled")
        if r.get("classes")
    ] + [(_key(r["created_by"]), r.get("created_at"), r) for r in _gathered(reads, "owned")]
    for user_id, created_at, row in classes:
        stamp = str(created_at or "")
        if user_id not in newest or stamp > newest[user_id][0]:
            newest[user_id] = (stamp, row.get("institution_id"))
    return {
        user_id: Person(
            email=emails.get(user_id),
            zone=institution_timezone(newest[user_id][1] if user_id in newest else None),
        )
        for user_id in users
    }


def people(client, users: list[str]) -> dict[str, Person]:
    """``users``' addresses and zones: one wave of reads."""
    return _people_from(fan_out(_people_jobs(client, users)), users) if users else {}


def build_digests(
    client, notifications: list[dict], known: Mapping[str, Person] | None = None
) -> dict[str, Digest]:
    """The digest of each person ``notifications`` (their unread ``message`` rows) belong to.

    One wave of reads: the conversations (100 ids a read), the people's memberships, read markers
    and hides, and, for the people ``known`` does not hold, their addresses and zones. A
    conversation is listed only for a participant who has neither read nor hidden it since its
    newest message (``last_message_at``). A person left with none has no digest.
    """
    notifications = _merged(notifications)
    users = sorted({_key(row["user_id"]) for row in notifications})
    if not users:
        return {}
    conversation_ids = sorted({_key(row["entity_id"]) for row in notifications})
    unknown = [user for user in users if known is None or user not in known]
    pair = ("conversation_id", "user_id")  # each of these tables' primary key
    jobs: dict[str, Any] = {}
    for table, columns, order in (
        ("conversations", _CONVERSATION_COLUMNS, ("id",)),
        ("conversation_participants", "conversation_id, user_id", pair),
        ("conversation_reads", "conversation_id, user_id, last_read_at", pair),
        ("conversation_deletes", "conversation_id, user_id, deleted_at", pair),
    ):
        column = "id" if table == "conversations" else "conversation_id"
        jobs.update(_in_chunks(client, table, columns, column, conversation_ids, order))
    jobs.update(_people_jobs(client, unknown))
    reads = fan_out(jobs)

    found = {**(known or {}), **_people_from(reads, unknown)}
    conversations = {_key(c["id"]): c for c in _gathered(reads, "conversations")}
    members = {
        (_key(r["conversation_id"]), _key(r["user_id"]))
        for r in _gathered(reads, "conversation_participants")
    }
    read_at = {
        (_key(r["conversation_id"]), _key(r["user_id"])): _parse(r.get("last_read_at"))
        for r in _gathered(reads, "conversation_reads")
    }
    hidden_at = {
        (_key(r["conversation_id"]), _key(r["user_id"])): _parse(r.get("deleted_at"))
        for r in _gathered(reads, "conversation_deletes")
    }

    listed: dict[str, list[Waiting]] = {}
    for row in notifications:
        user_id, conversation_id = _key(row["user_id"]), _key(row["entity_id"])
        conversation = conversations.get(conversation_id)
        if conversation is None or (conversation_id, user_id) not in members:
            continue
        newest = _parse(conversation.get("last_message_at"))
        seen = read_at.get((conversation_id, user_id))
        hidden = hidden_at.get((conversation_id, user_id))
        if newest is None or (seen is not None and seen >= newest):
            continue
        if hidden is not None and hidden >= newest:
            continue
        listed.setdefault(user_id, []).append(
            Waiting(
                conversation_id=conversation_id,
                name=_conversation_name(conversation, user_id),
                kind="direct" if conversation.get("type") == "dm" else "team",
                unread_count=max(int(row.get("message_count") or 1), 1),
                latest_sender=profile_name(row.get("actor")) or "Someone",
                latest_at=newest,
            )
        )
    digests = {}
    for user_id, waiting in listed.items():
        waiting.sort(key=lambda c: (c.latest_at, c.conversation_id), reverse=True)
        person = found.get(user_id) or Person(email=None, zone=institution_timezone(None))
        digests[user_id] = Digest(
            user_id=user_id, email=person.email, zone=person.zone, conversations=waiting
        )
    return digests


def _conversation_name(conversation: Mapping[str, Any], user_id: str) -> str:
    """A conversation as its reader knows it: the other person's name for a direct message
    (never their address), the team's name for a team channel."""
    if conversation.get("type") == "dm":
        other = "b" if _key(conversation.get("user_a")) == user_id else "a"
        return profile_name(conversation.get(other)) or "Direct message"
    team = (conversation.get("projects") or {}).get("name") or "Your team"
    suffix = _CHANNEL_SUFFIX.get(conversation.get("type"))
    return f"{team} · {suffix}" if suffix else team


# -- wording ---------------------------------------------------------------------------------


def when_text(moment: datetime, zone: ZoneInfo, now: datetime) -> str:
    """When a message came, from ``now`` in ``zone``: "today 4:12 PM PST", "yesterday …", a
    weekday within the week, else "Nov 23, …"."""
    local, today = moment.astimezone(zone), now.astimezone(zone).date()
    clock = f"{local.hour % 12 or 12}:{local:%M} {local:%p} {local:%Z}"
    days = (today - local.date()).days
    if days <= 0:
        return f"today {clock}"
    if days == 1:
        return f"yesterday {clock}"
    if days < 7:
        return f"{local:%A} {clock}"
    return f"{local:%b} {local.day}, {clock}"


def payload_of(digest: Digest, now: datetime) -> dict:
    """What the template shows: the total, the first ``SHOWN`` conversations, how many more."""
    app = frontend_url()
    shown = [
        {
            "name": c.name,
            "kind": c.kind,
            "unread_count": c.unread_count,
            "latest_sender": c.latest_sender,
            "latest_at": when_text(c.latest_at, digest.zone, now),
            "link": f"{app}/app/messages/{c.conversation_id}",
        }
        for c in digest.conversations[:SHOWN]
    ]
    payload: dict[str, Any] = {
        "total_unread": sum(c.unread_count for c in digest.conversations),
        "conversations": shown,
    }
    more = len(digest.conversations) - len(shown)
    if more > 0:
        payload["more_count"] = more
    return payload


# -- the producer ----------------------------------------------------------------------------


def _last_digests(client, users: list[str], now: datetime) -> dict[str, datetime]:
    """When each of ``users`` was last queued a digest that counts (``COUNTED``: queued, being
    sent or sent; not one skipped or failed), within ``LOOKBACK``: 100 ids a read."""
    jobs = {
        f"digests:{n}": (
            lambda ids=list(ids): (
                (
                    client.table("email_outbox")
                    .select("user_id, created_at")
                    .eq("kind", KIND)
                    .in_("user_id", ids)
                    .in_("status", list(COUNTED))
                    .gte("created_at", (now - LOOKBACK).isoformat())
                    .execute()
                ).data
                or []
            )
        )
        for n, ids in enumerate(chunks(users))
    }
    last: dict[str, datetime] = {}
    for rows in (fan_out(jobs) if jobs else {}).values():
        for row in rows:
            user_id, at = _key(row.get("user_id")), _parse(row.get("created_at"))
            if at is not None and (user_id not in last or at > last[user_id]):
                last[user_id] = at
    return last


def _owed_now(newest_by_user: Mapping[str, list[datetime]], last, now: datetime) -> set[str]:
    """The people with a message waiting over ``WAITING`` that came after their last digest, and
    no digest in the last ``GAP``."""
    owed = set()
    for user_id, newest in newest_by_user.items():
        previous = last.get(user_id)
        if previous is not None and now - previous < GAP:
            continue
        if any(at <= now - WAITING and (previous is None or at > previous) for at in newest):
            owed.add(user_id)
    return owed


def _is_held(user_id: str, signature: str, now: datetime) -> bool:
    found = _held.get(user_id)
    if found is None:
        return False
    held_for, until = found
    if now >= until or (held_for is not None and held_for != signature):
        _held.pop(user_id, None)
        return False
    return True


def _hold(user_id: str, signature: str | None, until: datetime) -> None:
    """Leave ``user_id`` out of this process's runs until ``until``, or until what they have unread
    changes from ``signature`` (``None``: whatever comes)."""
    _held[user_id] = (signature, until)


def queue_due_digests(client, deadline: float) -> int:
    """Queue the digests due now (see the module docstring). Returns how many it queued.

    Nothing while ``EMAIL_MESSAGE_DIGESTS`` is off, more often than ``RUN_EVERY_SECONDS``, or
    once the tick's ``deadline`` has passed. Round trips: the unread notifications; when someone
    not held has a message waiting, their last digests; when someone is due, their addresses and
    zones; when it is day for one of them, one wave for the conversations (``build_digests``), and
    an insert per 100 rows.
    """
    if not settings.EMAIL_MESSAGE_DIGESTS or outbox._monotonic() >= deadline:
        return 0
    if not due_to_run(KIND, RUN_EVERY_SECONDS):
        return 0
    now = deadlines.now_utc()
    notifications = _unread_notifications(client, now)
    by_user: dict[str, list[dict]] = {}
    for row in notifications:
        by_user.setdefault(_key(row["user_id"]), []).append(row)
    signatures = {user_id: _signature(rows) for user_id, rows in by_user.items()}
    newest_by_user = {
        user_id: [_parse(row["created_at"]) for row in rows] for user_id, rows in by_user.items()
    }
    waiting = sorted(
        user_id
        for user_id, newest in newest_by_user.items()
        if any(at <= now - WAITING for at in newest)
        and not _is_held(user_id, signatures[user_id], now)
    )
    if not waiting or outbox._monotonic() >= deadline:
        return 0
    last = _last_digests(client, waiting, now)
    owed = _owed_now({u: newest_by_user[u] for u in waiting}, last, now)
    for user_id in set(waiting) - owed:
        previous = last.get(user_id)
        if previous is not None and now - previous < GAP:
            _hold(user_id, None, previous + GAP)  # nothing can make it due before then
        else:
            _hold(user_id, signatures[user_id], now + HOLD)  # nothing new since the last one
    if not owed or outbox._monotonic() >= deadline:
        return 0

    found = people(client, sorted(owed))
    ready = []
    for user_id in sorted(owed):
        person = found[user_id]
        if not person.email:
            _hold(user_id, signatures[user_id], now + HOLD)
        elif not is_daytime(person.zone, now):
            _hold(user_id, None, next_daytime(person.zone, now))
        else:
            ready.append(user_id)
    if not ready or outbox._monotonic() >= deadline:
        return 0

    digests = build_digests(
        client, [row for user_id in ready for row in by_user[user_id]], known=found
    )
    rows = []
    for user_id in ready:
        digest = digests.get(user_id)
        # The checks again, on what is still unread once the conversations are known.
        latest = [c.latest_at for c in digest.conversations] if digest else []
        if digest is None or user_id not in _owed_now({user_id: latest}, last, now):
            _hold(user_id, signatures[user_id], now + HOLD)
            continue
        rows.append(
            outbox.OutboxRow(
                kind=KIND,
                to_email=digest.email,
                payload=payload_of(digest, now),
                user_id=user_id,
                dedupe_key=f"{KIND}:{user_id}:{now.astimezone(digest.zone).date().isoformat()}",
            )
        )
    queued = 0
    for chunk in chunks(rows):
        queued += len(outbox.enqueue(client, list(chunk)))
    if queued:
        logger.info("digests: queued | waiting=%d due=%d rows=%d", len(waiting), len(owed), queued)
    return queued


# -- when one is sent ------------------------------------------------------------------------


def refresh(client, row: Mapping[str, Any]) -> dict | Skip:
    """The digest to send now for ``row``'s person, built afresh, or why it is not sent.

    "turned off" while the setting is off; "no longer relevant" when nothing is unread any more;
    "quiet hours" at night in their zone (the next morning's run queues the next digest, since a
    skipped one does not count). Round trips: their unread notifications, then
    ``build_digests``'s wave.
    """
    if not settings.EMAIL_MESSAGE_DIGESTS:
        return Skip("turned off")
    user_id = _key(row.get("user_id") or "")
    if not user_id:
        return Skip("no longer relevant")
    now = deadlines.now_utc()
    notifications = _unread_notifications(client, now, user_id)
    digest = build_digests(client, notifications).get(user_id) if notifications else None
    if digest is None:
        return Skip("no longer relevant")
    if not is_daytime(digest.zone, now):
        return Skip("quiet hours")
    return payload_of(digest, now)
