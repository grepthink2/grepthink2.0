"""What a FakeSupabase needs to hold office hours: the embeds ``app.office_hours`` reads them
with, and a row as PostgREST stores one."""

from __future__ import annotations

#: Each slot's host profile, its cancelled days and its class, as the foreign keys name them.
RELATIONS = {
    ("office_hours", "profiles!office_hours_host_id_fkey"): ("host_id", "id", False),
    ("office_hours", "office_hour_cancellations"): ("id", "office_hour_id", True),
    ("office_hours", "classes!office_hours_class_id_fkey"): ("class_id", "id", False),
}


def office_hours_row(
    oid: str,
    class_id: str,
    host_id: str,
    day: str,
    at: str,
    *,
    minutes: int = 60,
    location: str | None = None,
    zoom_url: str | None = None,
    note: str | None = None,
    created_at: str = "2026-09-20T18:00:00+00:00",
) -> dict:
    """An ``office_hours`` row; ``at`` is the campus time as PostgREST answers a ``time``."""
    return {
        "id": oid,
        "class_id": class_id,
        "host_id": host_id,
        "day_of_week": day,
        "start_time": at,
        "duration_minutes": minutes,
        "location": location,
        "zoom_url": zoom_url,
        "note": note,
        "created_at": created_at,
        "updated_at": created_at,
    }
