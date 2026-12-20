"""Deadline reminders: the dispatcher's producer that emails a student before something closes.

Off until ``EMAIL_DEADLINE_REMINDERS`` is on. Then, at most every ``RUN_EVERY_SECONDS``,
``queue_due_reminders`` (a producer of ``app.outbox.controller._producers``) queues a
``deadline_reminder`` row for each student and each *window* whose reminder is due:

* A window is an assignment's deadline (``due_at``, window ``due``) or its late window
  (``accept_until``, window ``late``). Only published TSRs, feedback forms and interest forms of
  an active class (``classes.status``) have them.
* Its reminder is due from ``REMIND_AT`` (9:00 AM) in the school's zone on its last day (the day of
  the minute before it closes): "TSR 3 closes tonight". When it closes less than ``MIN_NOTICE``
  after that, it is due from ``REMIND_AT`` the day before: "... close tomorrow". A late window's
  reminder is due no earlier than the deadline itself, since its words say the item was due.
* It goes at the first run at or after that moment, in the day (``producing.DAY_STARTS`` to
  ``DAY_ENDS`` in the school's zone), while the window is open and at least ``MIN_NOTICE`` is left.
  So a form published in the afternoon and due tonight is reminded at once, a late window that
  opens at midnight is reminded at 8 AM, and a window with no daytime moment that leaves
  ``MIN_NOTICE`` is never reminded.
* It goes to the class's students (``enrollment_role = 'student'``), never its TAs or instructor,
  nor a student the roster marks dropped (``roster_entries.status``: they keep their enrollment),
  who have an email address and have not submitted: for a TSR, the students on a team in the class
  with a team they have not submitted for (a TSR row with no team counts for every team, as the
  Assignments page counts it); for a feedback form, a ``feedback_submissions`` row; for an interest
  form, the class's ``interest_submissions`` row with ``submitted_at`` set.

Each window and student is one row, keyed ``reminder:{assignment}:{user}:{window}:{close}``, so it
is queued once, and a deadline moved after its reminder earns one more at its new time. The
student's rows of one run share a ``batch_id`` and go in one insert. A process remembers the
windows it has queued and reads them again only after ``RECHECK_SECONDS`` (a student who joined
since); until then a run is the two candidate reads.

When a batch is sent (``refresh``), its first live row (the smallest id among the rows still
pending or being sent) sends one email with every item of the batch that still applies. Another row
of the batch waits while that row may still send (``Wait``), and is skipped as sent with it once one
row of the batch is ``sent``. When the first row ends unsent (failed, skipped, cancelled), the next
live row sends the batch instead. So items due together are one email, and an email that failed
takes no other item down with it.

When it is sent, every item is checked again: still published in an active class, the student
still one of its students and not dropped, not submitted, closing when the item says, and at least
``MIN_NOTICE`` before it closes. Kept items are worded for that moment. At night it waits for
``DAY_STARTS`` if an item would still have ``MIN_NOTICE`` left then, else it is skipped.

A payload holds what the template shows and nothing more: each item's title, class, team (a TSR),
deadline and late window as words in the school's zone, and its link, whose last segment is the
assignment's id.

Logs name ids and counts, never a name or an address.
"""

from __future__ import annotations

import logging
import uuid
from collections.abc import Iterable, Mapping
from dataclasses import dataclass
from datetime import UTC, date, datetime, time, timedelta
from typing import Any
from zoneinfo import ZoneInfo

from app.assignments import deadlines
from app.config import settings
from app.core.db import fan_out, paged
from app.emails.render import instant_text
from app.institutions.controller import institution_timezone
from app.outbox import controller as outbox
from app.outbox.kinds import Skip, Wait
from app.outbox.producing import (
    chunks,
    due_to_run,
    id_from_link,
    is_daytime,
    memo,
    next_daytime,
    packed,
)
from app.utils.urls import frontend_url

logger = logging.getLogger(__name__)

#: The outbox kind (``app.outbox.kinds``), in the ``reminders`` category.
KIND = "deadline_reminder"
#: The kinds of assignment a student is reminded of.
REMINDED_TYPES = ("tsr", "feedback", "interest_form")
#: The local time a window's reminder is due from, on its last day (or the day before).
REMIND_AT = time(9, 0)
#: No reminder goes in a window's last this-long; a window that closes sooner than this after
#: ``REMIND_AT`` on its last day is reminded the day before.
MIN_NOTICE = timedelta(hours=2)
#: How far ahead the windows are read: a reminder is never due more than a day and a half early.
HORIZON = timedelta(hours=48)
#: A window that closes at or after this local time on the day it is reminded closes "tonight".
EVENING = time(18, 0)
#: How often the producer runs in one process (``app.outbox.producing.due_to_run``).
RUN_EVERY_SECONDS = 300
#: How long a process leaves a window it has queued before reading it again.
RECHECK_SECONDS = 3600
#: How long after its first row is due again a row of the batch looks again.
LEADER_MARGIN = timedelta(minutes=1)
#: The statuses of a row that may still send.
_LIVE = frozenset({"pending", "sending"})

DUE = "due"
LATE = "late"

_ASSIGNMENT_COLUMNS = (
    "id, Title, assignment_type, status, class_id, open_date, due_at, accept_until, "
    "classes(name, institution_id, status)"
)

#: The windows this process has queued: ``(assignment id, window, close)`` -> when (``_monotonic``).
_queued_windows: dict[tuple[str, str, str], float] = memo()


@dataclass(frozen=True)
class Window:
    """A deadline or a late window of one assignment, in its school's zone."""

    assignment: Mapping[str, Any]
    kind: str  # DUE or LATE
    closes: datetime
    due_at: datetime
    zone: ZoneInfo

    @property
    def assignment_id(self) -> str:
        return str(self.assignment["id"]).lower()

    @property
    def class_id(self) -> str:
        return str(self.assignment.get("class_id"))

    @property
    def type(self) -> str | None:
        return self.assignment.get("assignment_type")

    @property
    def key(self) -> tuple[str, str, str]:
        return (self.assignment_id, self.kind, self.closes.astimezone(UTC).isoformat())


# -- the calendar ----------------------------------------------------------------------------


def last_day(closes: datetime, zone: ZoneInfo) -> date:
    """The local date of the last minute a window is open: a midnight deadline's is the day before."""
    return (closes - timedelta(minutes=1)).astimezone(zone).date()


def _at(day: date, clock: time, zone: ZoneInfo) -> datetime:
    return datetime.combine(day, clock, tzinfo=zone).astimezone(UTC)


def remind_from(
    closes: datetime, zone: ZoneInfo, *, not_before: datetime | None = None
) -> datetime:
    """When a window closing at ``closes`` is reminded: ``REMIND_AT`` on its last day, or the day
    before when that leaves less than ``MIN_NOTICE``; never before ``not_before``."""
    day = last_day(closes, zone)
    moment = _at(day, REMIND_AT, zone)
    if closes - moment < MIN_NOTICE:
        moment = _at(day - timedelta(days=1), REMIND_AT, zone)
    return max(moment, not_before) if not_before is not None else moment


def day_word(closes: datetime, zone: ZoneInfo, now: datetime) -> str:
    """When a window closes, said from ``now``: "tonight", "today", "tomorrow", "Saturday", or
    "on Oct 12"."""
    last = (closes - timedelta(minutes=1)).astimezone(zone)
    days = (last.date() - now.astimezone(zone).date()).days
    if days <= 0:
        return "tonight" if last.time() >= EVENING else "today"
    if days == 1:
        return "tomorrow"
    if days < 7:
        return f"{last:%A}"
    return f"on {last:%b} {last.day}"


def deadline_text(due_at: datetime, zone: ZoneInfo) -> str:
    """A deadline as the app shows it, one minute before ``due_at``: "Thursday, Oct 8, 11:59 PM PDT"."""
    return instant_text(due_at - timedelta(minutes=1), zone.key)


def late_text(accept_until: datetime, zone: ZoneInfo) -> str:
    """A late window's end as the app shows it, as set."""
    return instant_text(accept_until, zone.key)


def _zone_of(assignment: Mapping[str, Any]) -> ZoneInfo:
    return institution_timezone((assignment.get("classes") or {}).get("institution_id"))


def _open_to_students(assignment: Mapping[str, Any]) -> bool:
    """Published, of a type students are reminded of, in a class that is still active."""
    return (
        assignment.get("status") == "publish"
        and assignment.get("assignment_type") in REMINDED_TYPES
        and (assignment.get("classes") or {}).get("status") == "active"
    )


def windows_due(assignment: Mapping[str, Any], now: datetime) -> list[Window]:
    """The windows of ``assignment`` whose reminder is due at ``now`` (see the module docstring)."""
    if not _open_to_students(assignment):
        return []
    due_at = deadlines.parse_ts(assignment.get("due_at"))
    if due_at is None:
        return []
    zone = _zone_of(assignment)
    if not is_daytime(zone, now):
        return []
    open_date = assignment.get("open_date")
    opens = deadlines.opens_at(date.fromisoformat(open_date), zone) if open_date else None
    if opens is not None and now < opens:
        return []
    found = []
    if now <= due_at - MIN_NOTICE and now >= remind_from(due_at, zone):
        found.append(Window(assignment, DUE, due_at, due_at, zone))
    accept_until = deadlines.parse_ts(assignment.get("accept_until"))
    if (
        accept_until is not None
        and accept_until > due_at
        and now <= accept_until - MIN_NOTICE
        and now >= remind_from(accept_until, zone, not_before=due_at)
    ):
        found.append(Window(assignment, LATE, accept_until, due_at, zone))
    return found


def dedupe_key(window: Window, user_id: str) -> str:
    close = window.closes.astimezone(UTC).strftime("%Y%m%dT%H%MZ")
    return f"reminder:{window.assignment_id}:{str(user_id).lower()}:{window.kind}:{close}"


def assignment_link(assignment_id: str) -> str:
    return f"{frontend_url()}/app/assignments/{assignment_id}"


def item_for(window: Window, now: datetime, team_name: str | None, link: str) -> dict:
    """What the template shows for one window: words only, in the school's zone."""
    assignment = window.assignment
    item = {
        "title": (assignment.get("Title") or "").strip() or "Assignment",
        "class_name": (assignment.get("classes") or {}).get("name") or "",
        "due_at": deadline_text(window.due_at, window.zone),
        "link": link,
    }
    if team_name:
        item["team_name"] = team_name
    if window.kind == LATE:
        item["late_until"] = late_text(window.closes, window.zone)
        item["late_when"] = day_word(window.closes, window.zone, now)
    else:
        item["when"] = day_word(window.closes, window.zone, now)
    return item


# -- who is owed one -------------------------------------------------------------------------


def _unsubmitted_team(
    assignment_id: str,
    user_id: str,
    teams: Iterable[Mapping[str, Any]],
    submitted: set[tuple[str, str, str | None]],
) -> str | None:
    """The name of the first team (by name) of ``teams`` that ``user_id`` has not submitted this
    TSR for, or ``None``. A row with no team counts for every team."""
    if (assignment_id, user_id, None) in submitted:
        return None
    open_teams = sorted(
        (team.get("name") or "")
        for team in teams
        if (assignment_id, user_id, str(team["id"]).lower()) not in submitted
    )
    return open_teams[0] if open_teams else None


def _owed(client, windows: list[Window]) -> list[tuple[Window, str, str | None]]:
    """``(window, user id, team name)`` for every student each window's reminder is owed to.

    One wave of reads: the classes' students and the roster's dropped students, and per type the
    teams and the submissions.
    """
    class_ids = sorted({w.class_id for w in windows})
    tsr = [w for w in windows if w.type == "tsr"]
    feedback = [w for w in windows if w.type == "feedback"]
    interest = [w for w in windows if w.type == "interest_form"]
    jobs = {
        "students": lambda: paged(
            lambda count: (
                client.table("class_enrollments")
                .select("id, class_id, user_id", count=count)
                .in_("class_id", class_ids)
                .eq("enrollment_role", "student")
                .order("id")
            )
        ),
        "dropped": lambda: paged(
            lambda count: (
                client.table("roster_entries")
                .select("id, course_id, matched_profile_id", count=count)
                .in_("course_id", class_ids)
                .eq("status", "dropped")
                .order("id")
            )
        ),
    }
    if tsr:
        tsr_classes = sorted({w.class_id for w in tsr})
        tsr_ids = sorted({w.assignment_id for w in tsr})
        jobs["teams"] = lambda: paged(
            lambda count: (
                client.table("projects")
                .select("id, name, class_id, project_members(user_id)", count=count)
                .in_("class_id", tsr_classes)
                .order("id")
            )
        )
        jobs["tsrs"] = lambda: paged(
            lambda count: (
                client.table("TSRs")
                .select("id, assignment_id, project_id, evaluator_id", count=count)
                .in_("assignment_id", tsr_ids)
                .order("id")
            )
        )
    if feedback:
        feedback_ids = sorted({w.assignment_id for w in feedback})
        jobs["feedback"] = lambda: paged(
            lambda count: (
                client.table("feedback_submissions")
                .select("id, assignment_id, student_id", count=count)
                .in_("assignment_id", feedback_ids)
                .order("id")
            )
        )
    if interest:
        interest_classes = sorted({w.class_id for w in interest})
        jobs["interest"] = lambda: paged(
            lambda count: (
                client.table("interest_submissions")
                .select("id, class_id, user_id", count=count)
                .in_("class_id", interest_classes)
                .not_.is_("submitted_at", "null")
                .order("id")
            )
        )
    reads = fan_out(jobs)

    dropped = {
        (str(row["course_id"]), str(row["matched_profile_id"]).lower())
        for row in reads["dropped"]
        if row.get("matched_profile_id")
    }
    students: dict[str, set[str]] = {}
    for row in reads["students"]:
        user_id = str(row.get("user_id") or "").lower()
        if user_id and (str(row["class_id"]), user_id) not in dropped:
            students.setdefault(str(row["class_id"]), set()).add(user_id)
    teams_of: dict[tuple[str, str], list[dict]] = {}
    for team in reads.get("teams", []):
        for member in team.get("project_members") or []:
            if member.get("user_id"):
                key = (str(team["class_id"]), str(member["user_id"]).lower())
                teams_of.setdefault(key, []).append(team)
    tsr_done = {
        (
            str(row["assignment_id"]).lower(),
            str(row["evaluator_id"]).lower(),
            str(row["project_id"]).lower() if row.get("project_id") else None,
        )
        for row in reads.get("tsrs", [])
        if row.get("assignment_id") and row.get("evaluator_id")
    }
    feedback_done = {
        (str(row["assignment_id"]).lower(), str(row["student_id"]).lower())
        for row in reads.get("feedback", [])
        if row.get("assignment_id") and row.get("student_id")
    }
    interest_done = {
        (str(row["class_id"]), str(row["user_id"]).lower())
        for row in reads.get("interest", [])
        if row.get("user_id")
    }

    owed = []
    for window in windows:
        for user_id in sorted(students.get(window.class_id, ())):
            team_name = None
            if window.type == "tsr":
                teams = teams_of.get((window.class_id, user_id), [])
                team_name = _unsubmitted_team(window.assignment_id, user_id, teams, tsr_done)
                if team_name is None:
                    continue
            elif window.type == "feedback":
                if (window.assignment_id, user_id) in feedback_done:
                    continue
            elif (window.class_id, user_id) in interest_done:
                continue
            owed.append((window, user_id, team_name))
    return owed


def _addresses(client, user_ids: list[str]) -> dict[str, str]:
    """``{user id: login email}`` for the users who have one, 100 ids a read, side by side."""
    jobs = {
        f"profiles:{n}": (
            lambda ids=ids: (
                (client.table("profiles").select("id, email").in_("id", list(ids)).execute()).data
                or []
            )
        )
        for n, ids in enumerate(chunks(user_ids))
    }
    found = fan_out(jobs) if jobs else {}
    return {
        str(row["id"]).lower(): row["email"].strip()
        for rows in found.values()
        for row in rows
        if (row.get("email") or "").strip()
    }


# -- the producer ----------------------------------------------------------------------------


def _candidates(client, now: datetime) -> list[dict]:
    """The published assignments with a deadline or a late window closing in the next
    ``HORIZON``: two reads side by side, each paged (they span every class)."""
    lo, hi = (now + MIN_NOTICE).isoformat(), (now + HORIZON).isoformat()

    def closing(column: str):
        return lambda: paged(
            lambda count: (
                client.table("assignments")
                .select(_ASSIGNMENT_COLUMNS, count=count)
                .eq("status", "publish")
                .gte(column, lo)
                .lte(column, hi)
                .order("id")
            )
        )

    reads = fan_out({"due": closing("due_at"), "late": closing("accept_until")})
    by_id = {str(row["id"]): row for row in [*reads["due"], *reads["late"]]}
    return list(by_id.values())


def _queued_lately(window: Window) -> bool:
    """Whether this process queued ``window`` within the last ``RECHECK_SECONDS``."""
    at = _queued_windows.get(window.key)
    return at is not None and outbox._monotonic() - at < RECHECK_SECONDS


def _remember(windows: Iterable[Window]) -> None:
    """Note that ``windows`` are queued, and forget the ones noted too long ago."""
    now = outbox._monotonic()
    for key in [key for key, at in _queued_windows.items() if now - at >= RECHECK_SECONDS]:
        _queued_windows.pop(key, None)
    for window in windows:
        _queued_windows[window.key] = now


def queue_due_reminders(client, deadline: float) -> int:
    """Queue the reminders due now (see the module docstring). Returns how many rows it queued.

    Nothing while ``EMAIL_DEADLINE_REMINDERS`` is off, more often than ``RUN_EVERY_SECONDS``, or
    once the tick's ``deadline`` has passed. Round trips: the two candidate reads, and when a
    window is due that this process has not queued in the last ``RECHECK_SECONDS``, one wave for
    the students and their submissions, one for their addresses, and an insert per 100 rows.
    """
    if not settings.EMAIL_DEADLINE_REMINDERS or outbox._monotonic() >= deadline:
        return 0
    if not due_to_run(KIND, RUN_EVERY_SECONDS):
        return 0
    now = deadlines.now_utc()
    windows = [w for assignment in _candidates(client, now) for w in windows_due(assignment, now)]
    windows = [w for w in windows if not _queued_lately(w)]
    if not windows or outbox._monotonic() >= deadline:
        return 0
    owed = _owed(client, windows)
    if not owed:
        _remember(windows)
        return 0
    addresses = _addresses(client, sorted({user_id for _, user_id, _ in owed}))

    rows_of: dict[str, list[outbox.OutboxRow]] = {}
    batch_of: dict[str, str] = {}
    for window, user_id, team_name in owed:
        address = addresses.get(user_id)
        if not address:
            continue
        batch = batch_of.setdefault(user_id, str(uuid.uuid4()))
        item = item_for(window, now, team_name, assignment_link(window.assignment_id))
        rows_of.setdefault(user_id, []).append(
            outbox.OutboxRow(
                kind=KIND,
                to_email=address,
                payload={"items": [item]},
                user_id=user_id,
                class_id=window.class_id,
                batch_id=batch,
                dedupe_key=dedupe_key(window, user_id),
            )
        )
    queued = 0
    # A student's rows go in one request, so no dispatcher can claim part of a batch.
    for rows in packed(rows_of.values()):
        queued += len(outbox.enqueue(client, rows))
    _remember(windows)
    if queued:
        logger.info(
            "reminders: queued | windows=%d students=%d rows=%d",
            len(windows),
            len(rows_of),
            queued,
        )
    return queued


# -- when one is sent ------------------------------------------------------------------------


def _batch_payloads(client, row: Mapping[str, Any], now: datetime) -> list[Mapping] | Skip | Wait:
    """The payloads of ``row``'s batch when ``row`` is to send it, or why it does not.

    Read with each row's status: once a row of the batch is ``sent``, the others are skipped as
    sent with it. Otherwise the batch's first live row (the smallest id still ``pending`` or
    ``sending``, ``row`` among them) sends; another row waits until a minute after that row is due
    again. A row that ended unsent (failed, skipped, cancelled) leaves the batch to the next one,
    which sends its items too.
    """
    batch_id = row.get("batch_id")
    if not batch_id:
        return [row.get("payload") or {}]
    user = str(row.get("user_id")).lower()
    mates = [
        mate
        for mate in (
            client.table("email_outbox")
            .select("id, kind, user_id, status, next_attempt_at, payload")
            .eq("batch_id", str(batch_id))
            .execute()
        ).data
        or []
        if mate.get("kind") == KIND
        and str(mate.get("user_id")).lower() == user
        and str(mate["id"]) != str(row["id"])
    ]
    sent = sorted(str(mate["id"]) for mate in mates if mate.get("status") == "sent")
    if sent:
        return Skip(f"sent with {sent[0]}")
    live = [mate for mate in mates if mate.get("status") in _LIVE]
    leader = min(live, key=lambda mate: str(mate["id"]), default=None)
    if leader is not None and str(leader["id"]) < str(row["id"]):
        due = leader.get("next_attempt_at") if leader.get("status") == "pending" else None
        due = deadlines.parse_ts(due) or now
        return Wait(max(due, now) + LEADER_MARGIN, f"waiting for {leader['id']}")
    return [row.get("payload") or {}, *(mate.get("payload") or {} for mate in mates)]


def _items_of(payloads: Iterable[Mapping[str, Any]]) -> list[tuple[str, str, Mapping]]:
    """``(assignment id, window, stored item)`` for each item, each window once."""
    seen = set()
    out = []
    for payload in payloads:
        for item in payload.get("items") or []:
            if not isinstance(item, Mapping):
                continue
            assignment_id = id_from_link(item.get("link"), "assignments")
            window = LATE if item.get("late_until") else DUE
            if assignment_id is None or (assignment_id, window) in seen:
                continue
            seen.add((assignment_id, window))
            out.append((assignment_id, window, item))
    return out


def refresh(client, row: Mapping[str, Any]) -> dict | Skip | Wait:
    """The reminder to send now for ``row``, or why not (``app.outbox.kinds.Skip``, ``Wait``).

    "turned off" while the setting is off. The batch decides who sends (``_batch_payloads``). The
    row that sends keeps each item that still applies: the assignment published in an active class,
    the student still one of its students and not dropped on the roster, not submitted, closing
    when the item says (a moved deadline drops it; its new one is reminded on its own), and at least
    ``MIN_NOTICE`` before it closes. Kept items are worded for now. None left: "no longer
    relevant". At night it waits for the morning when an item would still have ``MIN_NOTICE``
    left then, and is skipped otherwise ("quiet hours").

    Round trips: the batch, then one wave for the assignments, the student's enrollments, roster
    rows, teams and submissions.
    """
    if not settings.EMAIL_DEADLINE_REMINDERS:
        return Skip("turned off")
    user_id = str(row.get("user_id") or "").lower()
    if not user_id:
        return Skip("no longer relevant")
    now = deadlines.now_utc()
    payloads = _batch_payloads(client, row, now)
    if isinstance(payloads, Skip | Wait):
        return payloads
    stored = _items_of(payloads)
    if not stored:
        return Skip("no longer relevant")
    ids = sorted({assignment_id for assignment_id, _, _ in stored})

    def mine(table: str, columns: str, column: str):
        return lambda: (
            (client.table(table).select(columns).eq(column, user_id).execute()).data or []
        )

    reads = fan_out(
        {
            "assignments": lambda: (
                (
                    client.table("assignments").select(_ASSIGNMENT_COLUMNS).in_("id", ids).execute()
                ).data
                or []
            ),
            "enrolled": lambda: (
                (
                    client.table("class_enrollments")
                    .select("class_id")
                    .eq("user_id", user_id)
                    .eq("enrollment_role", "student")
                    .execute()
                ).data
                or []
            ),
            "dropped": lambda: (
                (
                    client.table("roster_entries")
                    .select("course_id")
                    .eq("matched_profile_id", user_id)
                    .eq("status", "dropped")
                    .execute()
                ).data
                or []
            ),
            "teams": mine("project_members", "project_id, projects(id, name, class_id)", "user_id"),
            "tsrs": lambda: (
                (
                    client.table("TSRs")
                    .select("assignment_id, project_id")
                    .eq("evaluator_id", user_id)
                    .in_("assignment_id", ids)
                    .execute()
                ).data
                or []
            ),
            "feedback": lambda: (
                (
                    client.table("feedback_submissions")
                    .select("assignment_id")
                    .eq("student_id", user_id)
                    .in_("assignment_id", ids)
                    .execute()
                ).data
                or []
            ),
            "interest": lambda: (
                (
                    client.table("interest_submissions")
                    .select("class_id")
                    .eq("user_id", user_id)
                    .not_.is_("submitted_at", "null")
                    .execute()
                ).data
                or []
            ),
        }
    )
    assignments = {str(a["id"]).lower(): a for a in reads["assignments"]}
    dropped = {str(r["course_id"]) for r in reads["dropped"] if r.get("course_id")}
    enrolled = {str(r["class_id"]) for r in reads["enrolled"] if r.get("class_id")} - dropped
    teams = [r["projects"] for r in reads["teams"] if r.get("projects")]
    tsr_done = {
        (
            str(r["assignment_id"]).lower(),
            user_id,
            str(r["project_id"]).lower() if r.get("project_id") else None,
        )
        for r in reads["tsrs"]
        if r.get("assignment_id")
    }
    feedback_done = {str(r["assignment_id"]).lower() for r in reads["feedback"]}
    interest_done = {str(r["class_id"]) for r in reads["interest"] if r.get("class_id")}

    kept: list[tuple[Window, dict]] = []
    for assignment_id, kind, item in stored:
        assignment = assignments.get(assignment_id)
        if assignment is None or not _open_to_students(assignment):
            continue
        if str(assignment.get("class_id")) not in enrolled:
            continue
        window = _window_now(assignment, kind)
        if window is None or now > window.closes - MIN_NOTICE:
            continue
        said = item.get("late_until") if kind == LATE else item.get("due_at")
        if said != (late_text if kind == LATE else deadline_text)(window.closes, window.zone):
            continue  # the deadline moved: its new one is reminded on its own
        team_name = None
        if window.type == "tsr":
            class_teams = [t for t in teams if str(t.get("class_id")) == window.class_id]
            team_name = _unsubmitted_team(assignment_id, user_id, class_teams, tsr_done)
            if team_name is None:
                continue
        elif window.type == "feedback":
            if assignment_id in feedback_done:
                continue
        elif window.class_id in interest_done:
            continue
        kept.append((window, item_for(window, now, team_name, item["link"])))
    if not kept:
        return Skip("no longer relevant")
    kept.sort(key=lambda entry: (entry[0].closes, entry[1]["title"]))

    zone = kept[0][0].zone
    if not is_daytime(zone, now):
        morning = next_daytime(zone, now)
        if any(morning <= window.closes - MIN_NOTICE for window, _ in kept):
            return Wait(morning, "quiet hours")
        return Skip("quiet hours")
    return {"items": [item for _, item in kept]}


def _window_now(assignment: Mapping[str, Any], kind: str) -> Window | None:
    """The window ``kind`` of ``assignment`` as it stands, or ``None`` when it has none."""
    due_at = deadlines.parse_ts(assignment.get("due_at"))
    if due_at is None:
        return None
    zone = _zone_of(assignment)
    if kind == DUE:
        return Window(assignment, DUE, due_at, due_at, zone)
    accept_until = deadlines.parse_ts(assignment.get("accept_until"))
    if accept_until is None or accept_until <= due_at:
        return None
    return Window(assignment, LATE, accept_until, due_at, zone)
