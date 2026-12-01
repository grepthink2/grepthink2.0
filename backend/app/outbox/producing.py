"""What the scheduled email producers share: spacing their runs, paging reads, packing rows.

The deadline reminders (``app.outbox.reminders``) and the message digests (``app.outbox.digests``)
run at the start of every dispatch tick (``app.outbox.controller._producers``). A tick comes every
minute from the ``pg_cron`` schedule, or every few seconds from the in-process loop, and neither
producer needs to look that often, so each runs at most once per ``every_seconds`` in a process.
A process that starts (a cold Vercel instance) runs it at once; the dedupe keys make a repeat
harmless.
"""

from __future__ import annotations

import re
import threading
from collections.abc import Callable, Iterable, Sequence
from typing import Any, TypeVar

from app.outbox import controller as outbox

T = TypeVar("T")

#: Rows per page of a paged read: PostgREST's own cap on Supabase (the API's "Max rows" setting,
#: 1 000 unless someone lowers it). A page shorter than this is the last one.
PAGE_ROWS = 1000
#: Rows per insert request, and ids per ``in`` filter: the outbox's own chunk size.
CHUNK = 100

_UUID = re.compile(r"[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}")

_lock = threading.Lock()
#: When each producer last ran in this process, on the outbox's ``_monotonic`` clock.
_last_run: dict[str, float] = {}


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


def forget_runs() -> None:
    """Let every producer run at its next tick (tests)."""
    with _lock:
        _last_run.clear()


def paged(build: Callable[[], Any]) -> list[dict]:
    """Every row a read matches, ``PAGE_ROWS`` at a time.

    ``build()`` makes the query afresh each time; it must order by something unique (``id``), or a
    page could repeat or skip a row. One request when the rows fit in a page.
    """
    rows: list[dict] = []
    start = 0
    while True:
        page = build().range(start, start + PAGE_ROWS - 1).execute().data or []
        rows.extend(page)
        if len(page) < PAGE_ROWS:
            return rows
        start += PAGE_ROWS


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
