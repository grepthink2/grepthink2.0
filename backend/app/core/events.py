"""Product events the schema does not record (spec §5, decision 17).

One row per event in ``public.events`` (``2026-10-06_assignment_deadlines_and_events.sql``):
sign-ins, board views, TSR submissions and edits, reopenings. ``actor_id``, ``class_id`` and
``project_id`` are nulled when their row is deleted, so counts survive deletions, which is why the
table exists. ``meta`` holds ids and short enums only — never names, emails, grades or free text
(nothing downstream can recognise those; the Sentry rule applied by construction).

``record`` runs inside the request (Vercel may freeze the function once the response is
complete), costs one round trip, and never raises on a database failure: an analytics row is
not worth failing a submission over. The client from ``get_client()`` sends a ``UUID`` as text
and a date or datetime in ISO form (``app.core.db._jsonable``), so ids and instants may be passed
as they are. A programming error does raise, before anything is written: an unknown ``kind``
(``ValueError``), or a ``meta`` value JSON cannot hold even after that conversion, such as a set
or an object (``TypeError``). The insert would fail on it and lose the event to a warning, and the
fake client does not serialize, so without the check no test would notice.
"""

from __future__ import annotations

import json
import logging
from uuid import UUID

from app.core.db import FOREIGN_KEY_VIOLATION, _jsonable, get_client
from app.core.errors import DatabaseError

logger = logging.getLogger(__name__)

#: Every kind the backend records. Add here before recording a new one; the database CHECK
#: (``^[a-z][a-z0-9_]{1,39}$``) is the shape, this set is the vocabulary.
KINDS = frozenset(
    {
        "login",
        "tsr_submitted",
        "tsr_updated",
        "feedback_submitted",
        "assignment_reopened",
        "late_window_removed",
        "board_viewed",
        "analytics_viewed",
        "board_agent_fill",
        "document_created",
        "document_finalized",
        "discord_connected",
        "slack_connected",
        "form_published",
        "form_submitted",
        "request_failed",
    }
)


def record(
    kind: str,
    *,
    actor_id: str | UUID | None,
    class_id: str | UUID | None = None,
    project_id: str | UUID | None = None,
    meta: dict | None = None,
) -> None:
    """Insert one event. A database failure is logged at WARNING and never raised; a programming
    error raises before anything is written: ``ValueError`` for an unregistered ``kind``,
    ``TypeError`` for a ``meta`` value JSON cannot hold once UUIDs and dates are text.
    """
    if kind not in KINDS:
        raise ValueError(f"unknown event kind {kind!r}; add it to app.core.events.KINDS")
    json.dumps(_jsonable(meta or {}))  # TypeError for a set, an object, ...: the insert would fail
    row = {
        "kind": kind,
        "actor_id": actor_id,
        "class_id": class_id,
        "project_id": project_id,
        "meta": meta or {},
    }
    try:
        get_client().table("events").insert(row).execute()
    except Exception:
        logger.warning("events: could not record %s", kind, exc_info=True)


def record_failed_request(
    *, user_id: str, method: str, route: str, status: int, code: str | None, request_id: str
) -> None:
    """Record a request that was refused or failed, as ``request_failed``. Like ``record``, it never
    raises on a database failure.

    ``route`` is the route's template, never the path. ``actor_id`` references ``profiles``, and a
    person whose sign-up went wrong may have no row there, so theirs is stored without an actor and
    with their id in ``meta.user_id``.
    """
    meta = {
        "method": method,
        "route": route,
        "status": status,
        "code": code,
        "request_id": request_id,
    }
    row = {"kind": "request_failed", "actor_id": user_id, "meta": meta}
    try:
        try:
            get_client().table("events").insert(row).execute()
        except DatabaseError as exc:
            if exc.pg_code != FOREIGN_KEY_VIOLATION:
                raise
            row |= {"actor_id": None, "meta": meta | {"user_id": user_id}}
            get_client().table("events").insert(row).execute()
    except Exception:
        logger.warning("events: could not record request_failed", exc_info=True)
