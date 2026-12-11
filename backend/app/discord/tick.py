"""Discord's two steps of the dispatch tick: plan the reminders, then deliver what is due.

``app.outbox.controller.dispatch_tick`` calls ``run`` first, before the email producers, and adds
its counts to the tick's answer. The steps run whatever the email producers do, and a failure here
is logged by the dispatch run and never stops email.

* Nothing at all while the Discord application is not set or ``DISCORD_REMINDERS`` is off: no
  read, and rows still queued stay where they are until their window passes.
* Plan (``reminders.plan_due``) at most every ``PLAN_EVERY_SECONDS`` per process; a reminder is
  queued ten minutes before its window opens, so a run that is skipped or fails loses nothing.
* Deliver (``posts.deliver_due``) every tick, at most ``TICK_POSTS`` messages.
* Both end ``TICK_SECONDS`` after the steps began, or at the dispatch run's own deadline if that
  is sooner, so email delivery keeps its budget.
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

#: The seconds of a dispatch run the two steps may use.
TICK_SECONDS = 2.0
#: The most messages one tick posts.
TICK_POSTS = 10
#: How often the plan step runs in one process (``producing.due_to_run``).
PLAN_EVERY_SECONDS = 300

_NAME = "discord"


def _nothing() -> dict[str, int]:
    return {"discord_planned": 0, "discord_posted": 0}


def run(client, tick_deadline: float) -> dict[str, int]:
    """Plan and deliver; answers ``{"discord_planned": n, "discord_posted": n}``: the rows
    queued and the messages posted. ``tick_deadline`` is the dispatch run's, on the
    ``outbox._monotonic`` clock."""
    counts = _nothing()
    if not api.configured() or not settings.DISCORD_REMINDERS:
        return counts
    stop_at = min(tick_deadline, outbox._monotonic() + TICK_SECONDS)
    now = deadlines.now_utc()
    try:
        if producing.due_to_run(_NAME, PLAN_EVERY_SECONDS):
            try:
                counts["discord_planned"] = reminders.plan_due(client, now, stop_at=stop_at)
            except DatabaseUnavailableError as err:
                # An outage is no bug: the next run plans again, and delivery still tries.
                logger.warning(
                    "discord: planning skipped, the database is unavailable | pg_code=%s",
                    err.pg_code,
                )
            except DatabaseError:
                raise
            except Exception:
                # What is already queued must still go out.
                logger.exception("discord: planning failed")
        counts["discord_posted"] = posts.deliver_due(
            client, now, max_posts=TICK_POSTS, stop_at=stop_at
        )
    except DatabaseError as exc:
        if exc.pg_code in MISSING_TABLE_CODES:
            logger.debug("discord: not migrated yet, nothing planned or posted")
            return _nothing() | {"discord_planned": counts["discord_planned"]}
        raise
    return counts
