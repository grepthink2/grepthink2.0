"""Planning a team's Discord reminders from its schedule.

At most every five minutes the dispatch tick calls ``plan_due`` (``app.discord.tick``). It pages the
active connections, groups them by class, and for each active class builds the connected teams'
items with the schedule's builder (``app.schedule.controller.team_items``), so a reminder never
disagrees with Home or a person's calendar. Every reminder whose window is open, or opens in the
next ``PLAN_AHEAD``, becomes a ``discord_posts`` row; delivery (``app.discord.posts``) posts it.

Each reminder has a window, and the first tick inside it posts it; after the window it is dropped:

==============================  =========  ==========================  ===========================
kind                            which      due                         expires
==============================  =========  ==========================  ===========================
ta_meeting, meeting,            hour       1 hour before the start     the start
final_review
final_review                    day        9:00 AM school time, the    9:00 PM school time that day
                                           local day before the start
sprint                          start/end  9:00 AM school time on the  9:00 PM school time that day
                                           sprint's first or last day
deadline                        morning    9:00 AM school time on the  9:00 PM that day, or two
                                           deadline's last day (the    hours before it closes if
                                           day before when it closes   that is sooner
                                           before 11:00 AM)
==============================  =========  ==========================  ===========================

A row's ``dedupe_key`` names the team, the item, the instant it is about and which reminder, so
planning twice queues once and a moved meeting, review or deadline gets a new reminder. Its
``payload`` holds what the line shows and ``source``, the stored fields it was planned from, which
delivery reads again before posting.

A deadline's line goes to every connected team of the class, whoever has submitted: nothing here
reads submissions, so no post can say who has not. Late windows get no reminder.

Logs name ids and counts, never a title.
"""

from __future__ import annotations

import logging
from collections.abc import Collection, Iterable, Mapping
from dataclasses import dataclass
from datetime import UTC, date, datetime, time, timedelta
from typing import Any
from zoneinfo import ZoneInfo

from app.assignments import deadlines
from app.core.db import fan_out
from app.discord.controller import TOGGLE_COLUMNS
from app.institutions.controller import institution_timezone
from app.outbox import controller as outbox
from app.outbox.producing import DAY_ENDS, chunks, paged
from app.outbox.reminders import MIN_NOTICE, assignment_link, remind_from
from app.schedule import controller as schedule
from app.utils.urls import frontend_url

logger = logging.getLogger(__name__)

#: How long before a meeting or a review its reminder is due.
HOUR_BEFORE = timedelta(hours=1)
#: The school time a day's reminder is due from.
MORNING = time(9, 0)
#: A reminder is queued this long before its window opens, so the tick that opens it posts it.
PLAN_AHEAD = timedelta(minutes=10)
#: How far ahead a class's items are read: a review's day-before reminder is due at most 39 hours
#: before it starts.
LOOK_AHEAD = timedelta(hours=48)
#: Each post kind's toggle, as the API names it (``controller.TOGGLE_COLUMNS``).
KIND_TOGGLE = {
    "ta_meeting": "ta_meetings",
    "meeting": "team_meetings",
    "final_review": "final_review",
    "deadline": "deadlines",
    "sprint": "sprints",
}

_MEETING_KINDS = frozenset({"ta_meeting", "meeting", "final_review"})
_CONNECTION_COLUMNS = "project_id, " + ", ".join(TOGGLE_COLUMNS.values()) + ", projects(class_id)"


@dataclass(frozen=True)
class Reminder:
    """One post to queue for one team: a ``discord_posts`` row before it is stored."""

    project_id: str
    kind: str
    dedupe_key: str
    due_at: datetime
    expires_at: datetime
    payload: dict


def _at(day: date, clock: time, zone: ZoneInfo) -> datetime:
    return datetime.combine(day, clock, tzinfo=zone).astimezone(UTC)


def _iso(instant: datetime) -> str:
    return instant.astimezone(UTC).isoformat()


def _key(kind: str, project_id: str, ref: object, instant: datetime, which: str) -> str:
    return f"{kind}:{project_id}:{ref}:{_iso(instant)}:{which}"


def project_link(project_id: str) -> str:
    return f"{frontend_url()}/app/projects/{project_id}"


def board_link(project_id: str) -> str:
    return f"{frontend_url()}/app/projects/{project_id}/board"


def item_reminders(item: Mapping[str, Any], zone: ZoneInfo) -> list[Reminder]:
    """The reminders of one ``team_items`` item, whenever they are due: an hour before a meeting
    or a review, the day before a review, and the morning of a sprint's first or last day."""
    kind = item.get("kind")
    project_id = item.get("project_id")
    source = item.get("source") or {}
    if not project_id or kind not in KIND_TOGGLE:
        return []
    try:
        start = deadlines.parse_ts(item.get("starts_at"))
    except (AttributeError, ValueError):
        return []
    if start is None:
        return []
    project_id = str(project_id)

    if kind in _MEETING_KINDS:
        ref = project_id if kind == "final_review" else source.get("id")
        shown = {
            "title": item.get("title"),
            "starts_at": _iso(start),
            "location": item.get("location"),
            "zoom_url": item.get("zoom_url"),
            "link": project_link(project_id),
            "source": dict(source),
        }
        found = [
            Reminder(
                project_id=project_id,
                kind=kind,
                dedupe_key=_key(kind, project_id, ref, start, "hour"),
                due_at=start - HOUR_BEFORE,
                expires_at=start,
                payload={"which": "hour", **shown},
            )
        ]
        if kind == "final_review":
            day_before = start.astimezone(zone).date() - timedelta(days=1)
            found.append(
                Reminder(
                    project_id=project_id,
                    kind=kind,
                    dedupe_key=_key(kind, project_id, ref, start, "day"),
                    due_at=_at(day_before, MORNING, zone),
                    expires_at=_at(day_before, DAY_ENDS, zone),
                    payload={"which": "day", **shown},
                )
            )
        return found

    if kind == "sprint":
        edge = (item.get("sprint") or {}).get("edge")
        try:
            day = date.fromisoformat(str(item.get("date")))
        except ValueError:
            return []
        if edge not in ("start", "end"):
            return []
        return [
            Reminder(
                project_id=project_id,
                kind="sprint",
                dedupe_key=_key("sprint", project_id, source.get("id"), start, edge),
                due_at=_at(day, MORNING, zone),
                expires_at=_at(day, DAY_ENDS, zone),
                payload={
                    "name": (item.get("sprint") or {}).get("name") or item.get("title"),
                    "edge": edge,
                    "link": board_link(project_id),
                    "source": dict(source),
                },
            )
        ]
    return []


def deadline_reminders(
    assignment: Mapping[str, Any], project_ids: Collection[str], zone: ZoneInfo, now: datetime
) -> list[Reminder]:
    """One reminder per team for an assignment's deadline, or none: the assignment must be
    published, have a deadline, and have opened by ``now``. Every type counts."""
    if assignment.get("status", "publish") != "publish":
        return []
    due_at = deadlines.parse_ts(assignment.get("due_at"))
    if due_at is None:
        return []
    open_date = assignment.get("open_date")
    opens = deadlines.opens_at(date.fromisoformat(str(open_date)), zone) if open_date else None
    if opens is not None and now < opens:
        return []
    # The email reminder's arithmetic: 9:00 AM on the last day, or the day before when that
    # leaves less than two hours.
    remind_at = remind_from(due_at, zone)
    until = min(_at(remind_at.astimezone(zone).date(), DAY_ENDS, zone), due_at - MIN_NOTICE)
    if until <= remind_at:
        return []
    assignment_id = str(assignment["id"])
    payload = {
        "title": (assignment.get("Title") or "").strip() or "Assignment",
        "closes_at": _iso(due_at),
        "link": assignment_link(assignment_id),
        "source": {"id": assignment_id, "due_at": _iso(due_at)},
    }
    return [
        Reminder(
            project_id=str(project_id),
            kind="deadline",
            dedupe_key=_key("deadline", str(project_id), assignment_id, due_at, "morning"),
            due_at=remind_at,
            expires_at=until,
            payload=dict(payload),
        )
        for project_id in project_ids
    ]


def open_now(reminders: Iterable[Reminder], now: datetime) -> list[Reminder]:
    """The reminders to queue at ``now``: the window is open, or opens within ``PLAN_AHEAD``."""
    return [r for r in reminders if r.due_at <= now + PLAN_AHEAD and r.expires_at > now]


def _connections(client) -> list[dict]:
    """Every active connection with its toggles and its team's class."""
    return paged(
        lambda count: (
            client.table("discord_connections")
            .select(_CONNECTION_COLUMNS, count=count)
            .eq("state", "active")
            .order("project_id")
        )
    )


def _active_classes(client, class_ids: list[str]) -> list[dict]:
    """The classes open to students among ``class_ids``, with the columns the items need."""
    rows: list[dict] = []
    for ids in chunks(class_ids):
        rows += (
            client.table("classes")
            .select(f"{schedule.CLASS_COLUMNS}, status")
            .in_("id", list(ids))
            .execute()
        ).data or []
    return [row for row in rows if row.get("status") == "active"]


def _class_reminders(
    client, class_row: dict, connections: list[dict], now: datetime
) -> list[Reminder]:
    """The reminders to queue now for one class's connected teams, their off toggles dropped."""
    class_id = str(class_row["id"])
    lo, hi = now, now + LOOK_AHEAD
    reads = fan_out(
        schedule.class_reads(client, class_id, lo, hi, schedule.TEAM_KINDS | {"deadline"})
    )
    zone = institution_timezone(class_row.get("institution_id"))
    project_ids = sorted(str(c["project_id"]) for c in connections)
    found: list[Reminder] = []
    for item in schedule.team_items(client, class_row, project_ids, lo, hi, reads):
        found += item_reminders(item, zone)
    for assignment in reads.get("assignments", []):
        found += deadline_reminders(assignment, project_ids, zone, now)
    on = {
        (str(c["project_id"]), kind)
        for c in connections
        for kind, toggle in KIND_TOGGLE.items()
        if c.get(TOGGLE_COLUMNS[toggle]) is not False
    }
    return [r for r in open_now(found, now) if (r.project_id, r.kind) in on]


def plan_due(client, now: datetime, *, stop_at: float | None = None) -> int:
    """Queue the reminders whose window is open or opens in the next ``PLAN_AHEAD``; returns how
    many rows were inserted (a reminder queued before is not inserted again).

    Round trips: the connections (paged), their classes, then per active class its five reads
    and its teams' sprints, and one insert for everything. No class is started once the clock
    (``outbox._monotonic``) passes ``stop_at``; the next run picks up what this one left.
    """
    connections = _connections(client)
    if not connections:
        return 0
    by_class: dict[str, list[dict]] = {}
    for row in connections:
        class_id = (row.get("projects") or {}).get("class_id")
        if class_id:
            by_class.setdefault(str(class_id), []).append(row)
    classes = _active_classes(client, sorted(by_class))

    found: list[Reminder] = []
    planned = 0
    for class_row in sorted(classes, key=lambda row: str(row["id"])):
        if stop_at is not None and outbox._monotonic() >= stop_at:
            logger.warning(
                "discord: planning ran out of time | classes=%d planned=%d", len(classes), planned
            )
            break
        found += _class_reminders(client, class_row, by_class[str(class_row["id"])], now)
        planned += 1
    if not found:
        return 0
    rows = [
        {
            "project_id": r.project_id,
            "kind": r.kind,
            "dedupe_key": r.dedupe_key,
            "payload": r.payload,
            "due_at": _iso(r.due_at),
            "expires_at": _iso(r.expires_at),
            "status": "pending",
            "attempts": 0,
        }
        for r in found
    ]
    res = (
        client.table("discord_posts")
        .upsert(rows, on_conflict="dedupe_key", ignore_duplicates=True)
        .execute()
    )
    inserted = len(res.data or [])
    if inserted:
        logger.info(
            "discord: queued | classes=%d teams=%d rows=%d", planned, len(connections), inserted
        )
    return inserted
