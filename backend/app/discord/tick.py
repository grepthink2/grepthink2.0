"""Discord's two steps of the dispatch tick: deliver what is due, then plan the reminders.

``app.outbox.controller.dispatch_tick`` calls ``run`` first, before the email producers, and adds
its counts to the tick's answer. The steps run whatever the email producers do, and nothing that
goes wrong here stops email.

* Nothing at all while the Discord application is not set or ``DISCORD_REMINDERS`` is off: no
  read, and rows still queued stay where they are until their window passes.
* Deliver first (``posts.deliver_due``), every tick, at most ``TICK_POSTS`` messages and within
  half of ``TICK_SECONDS``: what is already queued goes out before anything new is looked for.
* Then plan (``reminders.plan_due``), until ``TICK_SECONDS`` are up, when the last run that got
  through every class was ``PLAN_EVERY_SECONDS`` ago or more. A run that was cut short by its time,
  or that failed, is not stamped, so the next tick plans again, and each minute's run starts
  with another class. A reminder is queued ten minutes before its window opens, so what one tick
  plans the next ones post in time.
* Both end at the dispatch run's own deadline if that is sooner, so email keeps its budget.
* The two steps are independent: whatever stops one is logged, and the other still runs.
* Before the tables exist (their migration not applied) the steps do nothing, quietly.
"""

from __future__ import annotations

import logging

from app.assignments import deadlines
from app.config import settings
from app.core.db import MISSING_TABLE_CODES
from app.core.errors import DatabaseError, DatabaseUnavailableError
from app.discord import api, posts, reminders
from app.outbox import controller as outbox
from app.outbox import producing

logger = logging.getLogger(__name__)

#: The seconds of a dispatch run the two steps may use; delivery, the first half at most.
TICK_SECONDS = 2.0
#: The most messages one tick posts.
TICK_POSTS = 10
#: How long after a planning run that finished the next one starts.
PLAN_EVERY_SECONDS = 300

#: When this process last got through every class, on the ``outbox._monotonic`` clock (under
#: ``"at"``). A ``producing.memo``, so ``producing.forget_runs`` clears it.
_planned: dict[str, float] = producing.memo()


def _plan_is_due() -> bool:
    at = _planned.get("at")
    return at is None or outbox._monotonic() - at >= PLAN_EVERY_SECONDS


def _report(step: str, error: Exception) -> None:
    """Log what stopped ``step``: nothing for tables that are not there yet, a warning for an
    outage (the next tick tries again), and anything else as an error, with no row's data."""
    if isinstance(error, DatabaseError) and error.pg_code in MISSING_TABLE_CODES:
        logger.debug("discord: not migrated yet, %s skipped", step)
    elif isinstance(error, DatabaseUnavailableError):
        logger.warning(
            "discord: %s skipped, the database is unavailable | pg_code=%s", step, error.pg_code
        )
    else:
        logger.error("discord: %s failed", step, exc_info=error)


def run(client, tick_deadline: float) -> dict[str, int]:
    """Deliver, then plan; answers ``{"discord_planned": n, "discord_posted": n}``: the rows
    queued (inserted, or put back after a skip) and the messages posted. ``tick_deadline`` is the
    dispatch run's, on the ``outbox._monotonic`` clock. Never raises."""
    counts = {"discord_planned": 0, "discord_posted": 0}
    if not api.configured() or not settings.DISCORD_REMINDERS:
        return counts
    start = outbox._monotonic()
    deliver_by = min(tick_deadline, start + TICK_SECONDS / 2)
    plan_by = min(tick_deadline, start + TICK_SECONDS)
    now = deadlines.now_utc()

    try:
        counts["discord_posted"] = posts.deliver_due(
            client, now, max_posts=TICK_POSTS, stop_at=deliver_by
        )
    except Exception as error:
        _report("delivery", error)

    if _plan_is_due():
        try:
            planned = reminders.plan_due(client, now, stop_at=plan_by)
        except Exception as error:
            _report("planning", error)
        else:
            counts["discord_planned"] = planned.queued
            if planned.finished:
                _planned["at"] = outbox._monotonic()
    return counts
