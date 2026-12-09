"""Calendar arithmetic for weekly slots, shared by the schedule and office hours.

A weekly slot (a team's TA meeting, a host's office hours) meets on one day of the week at a
wall-clock time in the school's zone, every week from the later of the class's ``start_date`` and
the day the slot was created, through the term's last day. Nothing here reads the database.
"""

from __future__ import annotations

from datetime import UTC, date, datetime, time, timedelta
from zoneinfo import ZoneInfo

from app.assignments import deadlines
from app.attendance.controller import _parse_date, _parse_time
from app.classes import terms

WEEKDAYS = ("monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday")
WEEKDAY_SHORT = ("Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun")


def midnight(day: date, zone: ZoneInfo) -> datetime:
    """The first instant of ``day`` in ``zone``, in UTC."""
    return datetime(day.year, day.month, day.day, tzinfo=zone).astimezone(UTC)


def overlaps(start: datetime, end: datetime | None, lo: datetime, hi: datetime) -> bool:
    """Whether an item overlaps the range ``[lo, hi)``.

    A timed item does when it starts before ``hi`` and ends after ``lo``. A point in time (no
    end, or an end at its start) does when it falls inside the range.
    """
    if end is None or end <= start:
        return lo <= start < hi
    return start < hi and end > lo


def occurrence_bounds(class_row: dict, slot_created_at, zone: ZoneInfo) -> tuple[date, date] | None:
    """The first and last day a weekly slot meets, or ``None`` when it never does.

    From the later of the class's ``start_date`` and the day the slot was created (in the school's
    zone), so a slot set in week 4 has no earlier meetings, through the term's last day. A class
    with no ``start_date`` has no term weeks to key attendance to, so its slots never meet here.
    """
    start = _parse_date(class_row.get("start_date"))
    if start is None:
        return None
    last = terms.term_last_day(class_row.get("term"), start, _parse_date(class_row.get("end_date")))
    created = deadlines.parse_ts(slot_created_at) if slot_created_at else None
    first = max(start, created.astimezone(zone).date()) if created else start
    if last is None or first > last:
        return None
    return first, last


def weekly_occurrences(
    *,
    day_of_week: str | None,
    start_time: str | None,
    length_minutes: int,
    first_day: date,
    last_day: date,
    zone: ZoneInfo,
    lo: datetime,
    hi: datetime,
) -> list[tuple[date, datetime, datetime]]:
    """``(day, start, end)`` of each meeting of a weekly slot that overlaps ``[lo, hi)``.

    The slot meets on ``day_of_week`` at the wall-clock ``start_time`` in the school's ``zone``,
    every week from ``first_day`` through ``last_day``. A slot with no day or no time has none.
    """
    name = (day_of_week or "").strip().lower()
    weekday = WEEKDAYS.index(name) if name in WEEKDAYS else None
    clock = _parse_time(start_time)
    if weekday is None or clock is None:
        return []
    at = time.fromisoformat(clock)
    length = timedelta(minutes=max(int(length_minutes), 1))
    # Only the days the range can reach: a meeting that starts the day before `lo` may run into it.
    day = max(first_day, lo.astimezone(zone).date() - timedelta(days=1))
    stop = min(last_day, hi.astimezone(zone).date())
    out = []
    while day <= stop:
        if day.weekday() == weekday:
            start = datetime.combine(day, at, tzinfo=zone).astimezone(UTC)
            if overlaps(start, start + length, lo, hi):
                out.append((day, start, start + length))
        day += timedelta(days=1)
    return out
