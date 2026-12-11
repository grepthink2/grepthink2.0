"""Delivering a team's queued Discord posts.

Every dispatch tick calls ``deliver_due`` (``app.discord.tick``). It claims the rows that are due,
soonest window end first, checks each again, and posts each team's rows as one message, a line
per reminder.

**Claiming.** Several ticks can run at once, so a row is claimed before it is posted: one
conditional update moves it from ``pending`` to ``sending`` with a lease (``LEASE``), and only the
tick whose update returns the row posts it. A row left ``sending`` past its lease is claimed
again the same way. A post whose answer never came back is therefore tried again, so a reminder
can, rarely, appear twice; that is better than one that never appears.

**A post is true when sent** (``still_true``): the setting is on, the row's window is still
open, the team's connection is active and the kind's toggle on, the class is still active, and
the row its ``source`` names still holds the fields the reminder was planned from. Anything else
is ``skipped``. A moved meeting has a new key and gets a new reminder from the planner.

**What Discord answers** decides the row: 2xx ``sent``; 404 breaks the connection and skips every
row still queued for the team (a webhook that answers 404 must not be used again); 429, a 5xx or
no answer goes back to ``pending`` for a later tick (after the ``Retry-After``, a minute at
least), up to ``MAX_ATTEMPTS`` and only while the window is open; any other 4xx is ``failed``
with its status code, never Discord's words.

**Text a person typed** (a meeting's title, a room, a sprint's or an assignment's name) reaches
the channel as plain text: its Markdown is made literal, it is one line, and it is cut
(``escape``). A link is the label's target, never printed, and only when it passes the check a
link gets when it is saved (``app.utils.links``). No line names a person.

Logs name ids, counts and status codes: never a webhook's token, a title or a room.
"""

from __future__ import annotations

import logging
import re
import unicodedata
from collections.abc import Mapping
from datetime import datetime, timedelta
from typing import Any

from postgrest.types import ReturnMethod

from app.assignments import deadlines
from app.config import settings
from app.core.db import fan_out
from app.discord import api
from app.discord.controller import TOGGLE_COLUMNS, mark_broken
from app.discord.reminders import KIND_TOGGLE
from app.outbox import controller as outbox
from app.utils.links import is_http_link

logger = logging.getLogger(__name__)

__all__ = [
    "LEASE",
    "MAX_ATTEMPTS",
    "MAX_LINES",
    "RETRY_FLOOR",
    "claim",
    "deliver_due",
    "escape",
    "line",
    "mark_broken",
    "still_true",
]

#: How long a claimed row is one tick's to post.
LEASE = timedelta(seconds=60)
#: How many times a row is tried before it is ``failed``.
MAX_ATTEMPTS = 5
#: The most reminders one message carries; a team's others wait for a later tick.
MAX_LINES = 10
#: The least a row waits before it is tried again, whatever ``Retry-After`` says.
RETRY_FLOOR = timedelta(seconds=60)
#: Discord's limit on a message's content.
MAX_CONTENT = 2000

_POST_COLUMNS = "id, project_id, kind, payload, due_at, expires_at, status, locked_until, attempts"
_CONNECTION_COLUMNS = (
    "project_id, state, webhook_id, webhook_token, "
    + ", ".join(TOGGLE_COLUMNS.values())
    + ", projects(class_id, final_review_at, classes(status))"
)
_SEPARATOR = " · "
#: Every character Discord reads as markup inside a line.
_MARKUP = re.compile(r"([\\*_~`|\[\]()<>#])")
_SPACES = re.compile(r"\s+")
#: What a link's address must not hold to sit inside ``[label](address)``.
_BREAKS_A_LINK = re.compile(r"[<>()\s]")
#: Control, format, surrogate and private-use characters: invisible, or they reorder the line.
_INVISIBLE = frozenset({"Cc", "Cf", "Cs", "Co"})


# -------------------------------------------------------------------- lines ----


def escape(text: object, limit: int = 100) -> str:
    """``text`` as Discord shows it literally: one line, its Markdown and mention markup escaped,
    invisible characters dropped, and cut to ``limit`` characters as a reader counts them."""
    if text is None:
        return ""
    plain = "".join(
        " " if ch.isspace() else ch
        for ch in str(text)
        if ch.isspace() or unicodedata.category(ch) not in _INVISIBLE
    )
    plain = _SPACES.sub(" ", plain).strip()
    if len(plain) > limit:
        plain = plain[: max(limit - 1, 0)].rstrip() + "…"
    return _MARKUP.sub(r"\\\1", plain)


def _unix(value: object) -> int | None:
    """A stored instant as Unix seconds, for Discord's timestamp markup; ``None`` if it is none."""
    if not isinstance(value, str):
        return None
    try:
        parsed = deadlines.parse_ts(value)
    except ValueError:
        return None
    return int(parsed.timestamp()) if parsed is not None else None


def _link(label: str, url: object) -> str | None:
    """``[label](url)`` when ``url`` is a full link that cannot break out of the brackets."""
    if not is_http_link(url) or _BREAKS_A_LINK.search(str(url)):
        return None
    return f"[{label}]({url})"


def line(kind: str, payload: Mapping[str, Any]) -> str:
    """One reminder as a line of a post, or ``""`` when the payload cannot be shown."""
    if kind in ("ta_meeting", "meeting", "final_review"):
        start = _unix(payload.get("starts_at"))
        if start is None:
            return ""
        if payload.get("which") == "day":
            parts = [f"**Final review** <t:{start}:F>"]
        else:
            title = escape(payload.get("title")) or "Meeting"
            parts = [f"**{title}** <t:{start}:R>", f"<t:{start}:t>"]
        room = escape(payload.get("location"))
        if room:
            parts.append(room)
        parts.append(_link("Join on Zoom", payload.get("zoom_url")))
        parts.append(_link("Open in GrepThink", payload.get("link")))
        return _SEPARATOR.join(part for part in parts if part)
    if kind == "deadline":
        closes = _unix(payload.get("closes_at"))
        if closes is None:
            return ""
        shown = closes - 60  # one minute before it closes, as the app shows a deadline
        title = escape(payload.get("title")) or "Assignment"
        parts = [
            f"**{title}** closes <t:{shown}:R>",
            f"<t:{shown}:t>",
            _link("Open in GrepThink", payload.get("link")),
        ]
        return _SEPARATOR.join(part for part in parts if part)
    if kind == "sprint":
        words = {"start": "starts today", "end": "ends today"}.get(payload.get("edge"))
        if words is None:
            return ""
        name = escape(payload.get("name")) or "Sprint"
        parts = [f"**{name}** {words}", _link("Open the board", payload.get("link"))]
        return _SEPARATOR.join(part for part in parts if part)
    return ""


# -------------------------------------------------------------------- claim ----


def _due_rows(client, now: datetime, limit: int) -> list[dict]:
    """The rows that may be posted now: pending or being sent, due, soonest window end first."""
    return (
        client.table("discord_posts")
        .select(_POST_COLUMNS)
        .in_("status", ["pending", "sending"])
        .lte("due_at", now.isoformat())
        .order("expires_at")
        .limit(limit)
        .execute()
    ).data or []


def _hold(client, rows: list[dict], now: datetime) -> list[dict]:
    """Claim ``rows`` for this tick: the ones a conditional update returns, in their order.

    A pending row is held by moving it to ``sending``; a row another tick left ``sending`` past
    its lease, by renewing that lease. Each update names the state the row was read in, so of
    two ticks that read the same row only one gets it back.
    """
    lease = {"status": "sending", "locked_until": (now + LEASE).isoformat()}
    pending = [str(r["id"]) for r in rows if r.get("status") == "pending"]
    stale = [
        str(r["id"])
        for r in rows
        if r.get("status") == "sending"
        and (locked := deadlines.parse_ts(r.get("locked_until"))) is not None
        and locked < now
    ]
    jobs = {}
    if pending:
        jobs["pending"] = lambda: (
            (
                client.table("discord_posts")
                .update(lease)
                .in_("id", pending)
                .eq("status", "pending")
                .execute()
            ).data
            or []
        )
    if stale:
        jobs["stale"] = lambda: (
            (
                client.table("discord_posts")
                .update(lease)
                .in_("id", stale)
                .eq("status", "sending")
                .lt("locked_until", now.isoformat())
                .execute()
            ).data
            or []
        )
    if not jobs:
        return []
    held = {str(r["id"]): r for answered in fan_out(jobs).values() for r in answered}
    return [held[str(r["id"])] for r in rows if str(r["id"]) in held]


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
) -> tuple[list[dict], list[tuple[dict, str]], dict[str, dict]]:
    """``(send, skip, connections)``: the rows that are still true, the others each with why,
    and the teams' connections by project id. One wave: the connections, and a read per table
    that has rows."""
    if not settings.DISCORD_REMINDERS:
        return [], [(row, "reminders_off") for row in rows], {}
    if not rows:
        return [], [], {}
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
        "discord_connections": read(
            "discord_connections", _CONNECTION_COLUMNS, "project_id", project_ids
        )
    }
    for table, ids in wanted.items():
        jobs[table] = read(table, _SOURCE_COLUMNS[table], "id", sorted(ids))
    reads = fan_out(jobs)
    connections = {str(c["project_id"]): c for c in reads.pop("discord_connections")}
    found = {table: {str(r["id"]): r for r in answered} for table, answered in reads.items()}

    send: list[dict] = []
    skip: list[tuple[dict, str]] = []
    for row in rows:
        connection = connections.get(str(row["project_id"]))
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
                    client.table("discord_posts")
                    .update(fields, returning=ReturnMethod.minimal)
                    .in_("id", ids)
                    .execute()
                )
            )
            for n, (fields, ids) in enumerate(grouped.values())
        }
    )


_RELEASED = {"status": "pending", "locked_until": None}


def _after(row: dict, result: api.PostResult, now: datetime) -> dict:
    """What a posted row becomes, by Discord's answer (``gone`` is the whole team's: see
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


def _message(rows: list[dict]) -> tuple[str, list[dict], list[dict], list[dict]]:
    """``(content, posted, waiting, unshowable)`` for one team's rows: at most ``MAX_LINES``
    lines and ``MAX_CONTENT`` characters in the message; the rest wait for a later tick."""
    lines: list[str] = []
    posted: list[dict] = []
    waiting: list[dict] = []
    unshowable: list[dict] = []
    length = 0
    for row in rows:
        text = line(row.get("kind"), row.get("payload") or {})
        if not text or len(text) > MAX_CONTENT:
            unshowable.append(row)
            continue
        longer = length + len(text) + (1 if lines else 0)
        if len(lines) >= MAX_LINES or longer > MAX_CONTENT:
            waiting.append(row)
            continue
        lines.append(text)
        posted.append(row)
        length = longer
    return "\n".join(lines), posted, waiting, unshowable


def deliver_due(client, now: datetime, *, max_posts: int, stop_at: float) -> int:
    """Post the reminders that are due; returns how many messages were sent.

    One message per team, a line per reminder. Stops starting posts at ``max_posts`` messages or
    once the budget clock (``outbox._monotonic``) reaches ``stop_at``: what it claimed and did
    not post goes back to ``pending``, its attempts not spent. With nothing due this is one read.
    """
    rows = claim(client, now, max_posts * MAX_LINES)
    if not rows:
        return 0
    send, skip, connections = _checked(client, rows, now)
    changes: list[tuple[dict, dict]] = [
        (row, {"status": "skipped", "last_error": reason, "locked_until": None})
        for row, reason in skip
    ]
    by_team: dict[str, list[dict]] = {}
    for row in send:  # in claim order: the team whose window ends soonest goes first
        by_team.setdefault(str(row["project_id"]), []).append(row)

    sent = attempted = 0
    counts = {"sent": 0, "gone": 0, "retry": 0, "failed": 0}
    for project_id, team_rows in by_team.items():
        if attempted >= max_posts or outbox._monotonic() >= stop_at:
            changes += [(row, _RELEASED) for row in team_rows]
            continue
        content, posted, waiting, unshowable = _message(team_rows)
        changes += [(row, _RELEASED) for row in waiting]
        changes += [
            (row, {"status": "failed", "last_error": "bad_payload", "locked_until": None})
            for row in unshowable
        ]
        if not posted:
            continue
        connection = connections[project_id]
        attempted += 1
        result = api.execute_webhook(connection["webhook_id"], connection["webhook_token"], content)
        counts[result.outcome] += 1
        if result.outcome == "gone":
            # The webhook must not be used again: the team's rows, these and any others still
            # queued, are skipped with the connection.
            changes = [
                (row, fields) for row, fields in changes if str(row["project_id"]) != project_id
            ]
            mark_broken(client, project_id, now)
            continue
        if result.outcome == "sent":
            sent += 1
        changes += [(row, _after(row, result, now)) for row in posted]
    _write(client, changes)
    logger.info(
        "discord: delivered | claimed=%d skipped=%d sent=%d gone=%d retry=%d failed=%d",
        len(rows),
        len(skip),
        counts["sent"],
        counts["gone"],
        counts["retry"],
        counts["failed"],
    )
    return sent
