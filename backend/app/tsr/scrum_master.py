"""Who answers a TSR's Scrum Master step: whoever held the team's scrum master role when the TSR
opened, read from ``scrum_master_terms``.

Only a trigger on ``project_members`` writes the terms. Callers embed them in a ``projects`` read
they already make (``TERMS_EMBED``) and pass the assignment's window from ``tsr_bounds``. Pure.
"""

from __future__ import annotations

from datetime import date, datetime
from zoneinfo import ZoneInfo

from app.assignments import deadlines

#: The embed that reads a team's terms, inside a ``projects`` select.
TERMS_EMBED = "scrum_master_terms(user_id, started_at, ended_at)"

#: 403: Scrum Master answers from anyone but the TSR's scrum master.
NOT_TSR_SCRUM_MASTER = "Only this TSR's scrum master can answer the Scrum Master step"


def tsr_bounds(assignment: dict, tz: ZoneInfo) -> tuple[datetime | None, datetime | None]:
    """When the TSR opened (the start of ``open_date`` in ``tz``, the school's zone) and when it
    closes (``accept_until``, else ``due_at``); ``None`` for a bound the assignment lacks."""
    open_date = assignment.get("open_date")
    opens = deadlines.opens_at(date.fromisoformat(open_date) if open_date else None, tz)
    closes = deadlines.closes_at(
        deadlines.parse_ts(assignment.get("due_at")),
        deadlines.parse_ts(assignment.get("accept_until")),
    )
    return opens, closes


def tsr_scrum_master(
    terms: list[dict], opens: datetime | None, closes: datetime | None
) -> str | None:
    """The user id of the TSR's scrum master, or ``None`` when it has none.

    1. The term that covers ``opens`` (``started_at <= opens < ended_at``, an open term still
       running); of two, the one that started last.
    2. Else the first term that started after ``opens`` and before ``closes``: a team that got its
       scrum master while the TSR was open.
    3. With no ``opens`` (an assignment with no open date), today's holder: the open term that
       started last.
    4. Else nobody.
    """
    spans = [
        (
            deadlines.parse_ts(t["started_at"]),
            deadlines.parse_ts(t.get("ended_at")),
            str(t["user_id"]),
        )
        for t in terms
        if t.get("user_id") and t.get("started_at")
    ]
    if opens is None:
        current = [(start, user) for start, end, user in spans if end is None]
        return max(current)[1] if current else None
    covering = [
        (start, user)
        for start, end, user in spans
        if start <= opens and (end is None or opens < end)
    ]
    if covering:
        return max(covering)[1]
    later = [
        (start, user)
        for start, _end, user in spans
        if opens < start and (closes is None or start < closes)
    ]
    return min(later)[1] if later else None
