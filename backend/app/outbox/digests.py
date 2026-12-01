"""Unread message digests: the dispatcher's producer that emails someone whose messages wait.

Off until ``EMAIL_MESSAGE_DIGESTS`` is on. Then, at most every ``RUN_EVERY_SECONDS``,
``queue_due_digests`` (a producer of ``app.outbox.controller._producers``) queues one
``message_digest`` row for each person who is due one:

* Something waits: a conversation they have not read since its newest message, and that message
  is over ``WAITING`` (an hour) old. A conversation still busy waits until it has been quiet that
  long.
* It is new: that message came after their last digest, so a digest never repeats itself.
* At most one a day: no digest in the last ``GAP`` (24 hours).
* Not at night: between ``DAY_STARTS`` and ``DAY_ENDS`` (8 AM to 9 PM) in their zone, the school
  of their newest class (``DEFAULT_TIMEZONE`` with none). One due overnight goes in the morning.

What is unread comes from the ``message`` notifications: each recipient has one unread row per
conversation, rewritten on each message with how many (``message_count``), who sent the newest
(``actor_id``) and when (``created_at``), and read when the conversation is. Each is checked
against the person's read marker (``conversation_reads``), their membership
(``conversation_participants``) and their hides (``conversation_deletes``), so a digest never
names a conversation they have left, read or hidden. A digest lists every such conversation of
the last ``LOOKBACK`` (7 days), newest first, ``SHOWN`` of them and a count of the rest: its
name, how many, who sent the newest and when. No message text.

The row is keyed ``message_digest:{user}:{local date}``. When it is sent, ``refresh`` builds the
digest again for that person, so it counts what is unread then, and skips it when nothing is.

Logs name ids and counts, never a name or an address.
"""

from __future__ import annotations

import logging
import re
from collections.abc import Iterable, Mapping
from dataclasses import dataclass
from datetime import datetime, time, timedelta
from typing import Any
from zoneinfo import ZoneInfo

from app.assignments import deadlines
from app.config import settings
from app.core.db import fan_out
from app.institutions.controller import institution_timezone
from app.outbox import controller as outbox
from app.outbox.kinds import Skip
from app.outbox.producing import chunks, due_to_run, paged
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
#: The local hours a digest may go out in: from DAY_STARTS until DAY_ENDS.
DAY_STARTS = time(8, 0)
DAY_ENDS = time(21, 0)
#: The conversations an email shows; the rest are a count.
SHOWN = 5
#: How often the producer runs in one process (``app.outbox.producing.due_to_run``).
RUN_EVERY_SECONDS = 300

_UUID = re.compile(r"[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}")
#: What a team channel adds to its team's name, as the notifications list says it.
_CHANNEL_SUFFIX = {"team_ta": "TAs", "team_instructor": "Instructor"}
_NOTIFICATION_COLUMNS = "id, user_id, entity_id, message_count, actor_id, created_at"
_CONVERSATION_COLUMNS = (
    "id, type, user_a, user_b, project_id, projects(name), "
    "a:profiles!conversations_user_a_fkey(first_name, last_name), "
    "b:profiles!conversations_user_b_fkey(first_name, last_name)"
)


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

    def build():
        query = (
            client.table("notifications")
            .select(_NOTIFICATION_COLUMNS)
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
    as the first was being read): their counts add up, and the newer names the sender and time."""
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


def _in_chunks(
    client, table: str, columns: str, column: str, values: list[str], order: tuple[str, ...]
) -> dict:
    """One fan-out job per 100 ``values``, each read paged in the unique ``order``:
    ``{name: reader}``, for a caller's wave."""

    def reader(chunk: list[str]):
        def build():
            query = client.table(table).select(columns).in_(column, chunk)
            for name in order:
                query = query.order(name)
            return query

        return lambda: paged(build)

    return {f"{table}:{n}": reader(list(chunk)) for n, chunk in enumerate(chunks(values))}


def _gathered(reads: Mapping[str, Any], table: str) -> list[dict]:
    return [row for name, rows in reads.items() if name.startswith(f"{table}:") for row in rows]


def _zones(classes: Iterable[tuple[str, Any, Any]]) -> dict[str, ZoneInfo]:
    """``{user id: zone}`` from ``(user id, class created_at, institution id)``: the school of
    each person's newest class."""
    newest: dict[str, tuple[str, Any]] = {}
    for user_id, created_at, institution_id in classes:
        stamp = str(created_at or "")
        if user_id not in newest or stamp > newest[user_id][0]:
            newest[user_id] = (stamp, institution_id)
    return {user_id: institution_timezone(found[1]) for user_id, found in newest.items()}


def build_digests(client, notifications: list[dict]) -> dict[str, Digest]:
    """The digest of each person ``notifications`` (their unread ``message`` rows) belong to.

    One wave of reads, for the conversations, the people's memberships, read markers and hides,
    their names and addresses, and their classes; each read of conversations by 100 ids. A
    conversation is listed only for a participant who has neither read it nor hidden it since
    its newest message. A person left with none has no digest.
    """
    notifications = _merged(notifications)
    users = sorted({_key(row["user_id"]) for row in notifications})
    conversation_ids = sorted({_key(row["entity_id"]) for row in notifications})
    if not users:
        return {}
    people = sorted(users + [_key(r["actor_id"]) for r in notifications if r.get("actor_id")])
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
    for n, ids in enumerate(chunks(sorted(set(people)))):
        jobs[f"profiles:{n}"] = lambda ids=list(ids): (
            (
                client.table("profiles")
                .select("id, email, first_name, last_name")
                .in_("id", ids)
                .execute()
            ).data
            or []
        )
    for n, ids in enumerate(chunks(users)):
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
    reads = fan_out(jobs)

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
    profiles = {_key(p["id"]): p for p in _gathered(reads, "profiles")}
    classes = [
        (
            _key(r["user_id"]),
            (r.get("classes") or {}).get("created_at"),
            (r.get("classes") or {}).get("institution_id"),
        )
        for r in _gathered(reads, "enrolled")
        if r.get("classes")
    ]
    classes += [
        (_key(r["created_by"]), r.get("created_at"), r.get("institution_id"))
        for r in _gathered(reads, "owned")
    ]
    zones = _zones(classes)

    listed: dict[str, list[Waiting]] = {}
    for row in notifications:
        user_id, conversation_id = _key(row["user_id"]), _key(row["entity_id"])
        newest = _parse(row["created_at"])
        conversation = conversations.get(conversation_id)
        if conversation is None or (conversation_id, user_id) not in members:
            continue
        seen = read_at.get((conversation_id, user_id))
        hidden = hidden_at.get((conversation_id, user_id))
        if (seen is not None and seen >= newest) or (hidden is not None and hidden >= newest):
            continue
        sender = profiles.get(_key(row.get("actor_id")))
        listed.setdefault(user_id, []).append(
            Waiting(
                conversation_id=conversation_id,
                name=_conversation_name(conversation, user_id),
                kind="direct" if conversation.get("type") == "dm" else "team",
                unread_count=max(int(row.get("message_count") or 1), 1),
                latest_sender=profile_name(sender) or "Someone",
                latest_at=newest,
            )
        )
    digests = {}
    for user_id, waiting in listed.items():
        waiting.sort(key=lambda c: (c.latest_at, c.conversation_id), reverse=True)
        email = ((profiles.get(user_id) or {}).get("email") or "").strip() or None
        digests[user_id] = Digest(
            user_id=user_id,
            email=email,
            zone=zones.get(user_id) or institution_timezone(None),
            conversations=waiting,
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


def _daytime(zone: ZoneInfo, now: datetime) -> bool:
    return DAY_STARTS <= now.astimezone(zone).time() < DAY_ENDS


# -- the producer ----------------------------------------------------------------------------


def _last_digests(client, users: list[str], now: datetime) -> dict[str, datetime]:
    """When each of ``users`` was last queued a digest, within ``LOOKBACK``: 100 ids a read."""
    jobs = {
        f"digests:{n}": (
            lambda ids=list(ids): (
                (
                    client.table("email_outbox")
                    .select("user_id, created_at")
                    .eq("kind", KIND)
                    .in_("user_id", ids)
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


def queue_due_digests(client, deadline: float) -> int:
    """Queue the digests due now (see the module docstring). Returns how many it queued.

    Nothing while ``EMAIL_MESSAGE_DIGESTS`` is off, more often than ``RUN_EVERY_SECONDS``, or
    once the tick's ``deadline`` has passed. Round trips: the unread notifications; when someone
    has a message waiting, their last digests; when someone is due, one wave for the
    conversations, people and classes (``build_digests``), and an insert per 100 rows.
    """
    if not settings.EMAIL_MESSAGE_DIGESTS or outbox._monotonic() >= deadline:
        return 0
    if not due_to_run(KIND, RUN_EVERY_SECONDS):
        return 0
    now = deadlines.now_utc()
    notifications = _unread_notifications(client, now)
    newest_by_user: dict[str, list[datetime]] = {}
    for row in notifications:
        newest_by_user.setdefault(_key(row["user_id"]), []).append(_parse(row["created_at"]))
    waiting = sorted(
        user_id
        for user_id, newest in newest_by_user.items()
        if any(at <= now - WAITING for at in newest)
    )
    if not waiting or outbox._monotonic() >= deadline:
        return 0
    last = _last_digests(client, waiting, now)
    owed = _owed_now({u: newest_by_user[u] for u in waiting}, last, now)
    if not owed or outbox._monotonic() >= deadline:
        return 0

    digests = build_digests(client, [r for r in notifications if _key(r["user_id"]) in owed])
    rows = []
    for user_id in sorted(owed):
        digest = digests.get(user_id)
        if digest is None or not digest.email or not _daytime(digest.zone, now):
            continue
        # The checks again, on what is still unread once read markers and membership are known.
        if user_id not in _owed_now(
            {user_id: [c.latest_at for c in digest.conversations]}, last, now
        ):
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

    "turned off" while the setting is off; "no longer relevant" when nothing is unread any more.
    Round trips: their unread notifications, then ``build_digests``'s wave.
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
    return payload_of(digest, now)
