"""What the scheduled email producers share: spacing their runs, what they remember, paging
reads, packing rows, and the hours they may email in.

The deadline reminders (``app.outbox.reminders``) and the message digests (``app.outbox.digests``)
run at the start of every dispatch tick (``app.outbox.controller._producers``). A tick comes every
minute from the ``pg_cron`` schedule, or every few seconds from the in-process loop, and neither
producer needs to look that often, so each runs at most once per ``every_seconds`` in a process.
Each also remembers, in the process (``memo``), what it has dealt with lately, so a run reads only
what may have changed. A process that starts (a cold Vercel instance) remembers nothing and looks
at everything once; the dedupe keys make a repeat harmless.

Neither emails at night: only from ``DAY_STARTS`` until ``DAY_ENDS`` (8 AM to 9 PM) in the zone of
the school the email is about.
"""

from __future__ import annotations

import re
import threading
from collections.abc import Callable, Iterable, Sequence
from datetime import UTC, datetime, time, timedelta
from typing import Any, TypeVar
from zoneinfo import ZoneInfo

from app.outbox import controller as outbox

T = TypeVar("T")

#: Rows asked for per page of a paged read. The server may answer fewer (PostgREST's cap, the API's
#: "Max rows" setting), so a short page is never taken for the last: see ``paged``.
PAGE_ROWS = 1000
#: The local hours a reminder or a digest may go out in: from DAY_STARTS until DAY_ENDS.
DAY_STARTS = time(8, 0)
DAY_ENDS = time(21, 0)
#: Rows per insert request, and ids per ``in`` filter: the outbox's own chunk size.
CHUNK = 100

_UUID = re.compile(r"[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}")

_lock = threading.Lock()
#: When each producer last ran in this process, on the outbox's ``_monotonic`` clock.
_last_run: dict[str, float] = {}
#: The memos the producers keep (``memo``), so ``forget_runs`` can clear them.
_memos: list[dict] = []


def due_to_run(name: str, every_seconds: float) -> bool:
    """Whether the producer ``name`` may run now, at most once per ``every_seconds``; if so, the
    run is stamped. Two threads asking at once get one yes."""
    now = outbox._monotonic()
    with _lock:
        last = _last_run.get(name)
        if last is not None and now - last < every_seconds:
            return False
        _last_run[name] = now
        return True


def memo() -> dict:
    """A dict a producer keeps for the life of the process; ``forget_runs`` empties it."""
    store: dict = {}
    with _lock:
        _memos.append(store)
    return store


def forget_runs() -> None:
    """Let every producer run at its next tick, remembering nothing (tests)."""
    with _lock:
        _last_run.clear()
        for store in _memos:
            store.clear()


def paged(build: Callable[[str | None], Any]) -> list[dict]:
    """Every row a read matches, at most ``PAGE_ROWS`` a request.

    ``build(count)`` makes the query afresh, its select written ``select(columns, count=count)``,
    ordered by something unique (``id``), or a page could repeat or skip a row. The first request
    counts the rows (``exact``); each next one starts after the rows read so far, until all the
    counted rows are read or a page comes back empty. So a server that answers fewer rows than
    asked for is read to the end, and a read that fits in one answer is one request.
    """
    rows: list[dict] = []
    total: int | None = None
    while True:
        first = not rows and total is None
        result = (
            build("exact" if first else None).range(len(rows), len(rows) + PAGE_ROWS - 1).execute()
        )
        page = result.data or []
        if first:
            total = result.count
        rows.extend(page)
        if not page or (total is not None and len(rows) >= total):
            return rows


def chunks(items: Sequence[T], size: int | None = None) -> list[Sequence[T]]:
    """``items`` in runs of at most ``size`` (``CHUNK``), in order."""
    size = size or CHUNK
    return [items[start : start + size] for start in range(0, len(items), size)]


def packed(groups: Iterable[list[T]], size: int | None = None) -> list[list[T]]:
    """The ``groups`` in lists of at most ``size`` (``CHUNK``) items, never splitting a group
    across two (a group larger than ``size`` is a list of its own)."""
    size = size or CHUNK
    out: list[list[T]] = []
    current: list[T] = []
    for group in groups:
        if current and len(current) + len(group) > size:
            out.append(current)
            current = []
        current.extend(group)
    if current:
        out.append(current)
    return out


def id_from_link(link: Any, segment: str) -> str | None:
    """The id at the end of an app link ``…/<segment>/<id>``, lower-cased, or ``None``.

    An email's payload holds only what its template shows, and its links are what name the
    assignment or conversation an item is about.
    """
    if not isinstance(link, str):
        return None
    head, _, tail = link.rstrip("/").rpartition("/")
    candidate = tail.lower()
    if not head.endswith(f"/{segment}") or not _UUID.fullmatch(candidate):
        return None
    return candidate


def is_daytime(zone: ZoneInfo, now: datetime) -> bool:
    """Whether ``now`` is between ``DAY_STARTS`` and ``DAY_ENDS`` in ``zone``."""
    return DAY_STARTS <= now.astimezone(zone).time() < DAY_ENDS


def next_daytime(zone: ZoneInfo, now: datetime) -> datetime:
    """``now`` in the day; at night, the next ``DAY_STARTS`` in ``zone`` (in UTC)."""
    if is_daytime(zone, now):
        return now
    local = now.astimezone(zone)
    day = local.date() if local.time() < DAY_STARTS else local.date() + timedelta(days=1)
    return datetime.combine(day, DAY_STARTS, tzinfo=zone).astimezone(UTC)
