"""Business logic for office hours: weekly slots the class instructor and the class TAs post.

A slot (``office_hours``) meets every week on its day at its start time in the school's zone, from
the later of the class's ``start_date`` and the day it was created through the term's last day
(``app.schedule.recurrence``, the rule a TA meeting follows). A day in
``office_hour_cancellations`` is a cancelled occurrence: the schedule still lists it, marked
cancelled. Everyone in the class sees every host's slots on the Home schedule (``app/schedule``).

Permission model (the service-role client bypasses RLS, so every check is here):

* Read   -> the class instructor or anyone enrolled.
* Create -> the class instructor or a class TA (``enrollment_role = 'ta'``), as themselves: the
  host is the caller, never a body field. At most ``MAX_SLOTS_PER_HOST`` per host and class (409).
* Update and cancel -> the host.
* Delete -> the host or the class instructor.
* A TA who is demoted, or leaves the class, keeps no office hours there (``app/tas``,
  ``app/classes``).

A request that names a slot by id (``/api/office-hours/{id}``) answers 404 when there is no such
slot, and also when the caller has no tie to the slot's class (neither its instructor nor
enrolled): a slot of another class is not one this caller can find. Someone in the class who may
not do the action gets 403.

Round trips: the list reads the class, the caller's enrollment and the slots (with their hosts and
cancellations embedded) at once. A write by id reads the slot with its class, host and
cancellations embedded (plus the caller's enrollment, only to tell 403 from 404), then writes.
"""

from __future__ import annotations

import logging
from datetime import date, datetime, timedelta
from uuid import UUID
from zoneinfo import ZoneInfo

from fastapi import HTTPException

from app.assignments import deadlines
from app.core import authz
from app.core.db import fan_out, get_client
from app.institutions.controller import institution_timezone
from app.office_hours.models import (
    PLACE_REQUIRED,
    CancellationsUpdate,
    OfficeHoursCreate,
    OfficeHoursUpdate,
)
from app.schedule.recurrence import midnight, occurrence_bounds, weekly_occurrences

logger = logging.getLogger(__name__)

TABLE = "office_hours"
CANCELLATIONS = "office_hour_cancellations"

#: The most slots one host may hold in one class.
MAX_SLOTS_PER_HOST = 10

#: 404: no slot with that id, or one in a class the caller has no tie to.
NOT_FOUND = "Office hours not found"
#: 403: an enrolled student tried to post office hours.
ONLY_STAFF_POST = "Only the instructor and TAs can post office hours"
#: 403: someone other than the host tried to change a slot or its cancelled dates.
ONLY_HOST = "Only the host can change these office hours"
#: 403: someone other than the host or the class instructor tried to remove a slot.
ONLY_HOST_OR_INSTRUCTOR_REMOVES = "Only the host or the class instructor can remove office hours"
#: 409: the host already holds MAX_SLOTS_PER_HOST slots in the class.
TOO_MANY = f"You can post at most {MAX_SLOTS_PER_HOST} office hours in a class"
#: 422: a cancellation that is not one of the slot's occurrences from today on.
NOT_AN_UPCOMING_DAY = "Each date must be one of these office hours' upcoming dates"
#: 400: an edit that names no field the API knows.
NOTHING_TO_UPDATE = "Provide at least one field to update"

#: The class columns a slot's occurrences and its host's role need.
CLASS_COLUMNS = "id, created_by, term, start_date, end_date, institution_id"
_COLUMNS = (
    "id, class_id, host_id, day_of_week, start_time, duration_minutes, location, zoom_url, note, "
    "created_at, updated_at"
)
#: A slot with its host's profile and its cancelled days, in one read.
SELECT = (
    f"{_COLUMNS}, host:profiles!office_hours_host_id_fkey(id, email, first_name, last_name, "
    f"image_url), {CANCELLATIONS}(day)"
)
_SELECT_WITH_CLASS = f"{SELECT}, classes!office_hours_class_id_fkey({CLASS_COLUMNS})"

ROLE_INSTRUCTOR_LABEL = "Instructor"
ROLE_TA_LABEL = "TA"


# ------------------------------------------------------------------ helpers ----


def _parse_day(value) -> date | None:
    try:
        return date.fromisoformat(str(value)[:10]) if value else None
    except ValueError:
        return None


def cancelled_days(row: dict) -> set[date]:
    """The days the slot is called off, from its embedded cancellations."""
    days = (_parse_day(c.get("day")) for c in (row.get(CANCELLATIONS) or []))
    return {d for d in days if d is not None}


def host_role(row: dict, class_row: dict) -> str:
    """ "Instructor" for the class instructor's slots, "TA" for a TA's."""
    is_instructor = str(row.get("host_id")) == str(class_row.get("created_by"))
    return ROLE_INSTRUCTOR_LABEL if is_instructor else ROLE_TA_LABEL


def person_name(profile: dict, *, email_fallback: bool = True) -> str | None:
    """A profile's first and last name. Without either: its email when ``email_fallback`` (Home
    names everyone somehow), else ``None`` (the calendar feed, which leaves the app, names no one
    by their address)."""
    first = (profile.get("first_name") or "").strip()
    last = (profile.get("last_name") or "").strip()
    name = f"{first} {last}".strip()
    if name or not email_fallback:
        return name or None
    return profile.get("email") or ""


def host_person(
    row: dict, class_row: dict, viewer: str, *, email_fallback: bool = True
) -> dict | None:
    """The host as the schedule names people, from the embedded profile (``None`` without one).

    ``email_fallback`` as in ``person_name``.
    """
    profile = row.get("host")
    if not profile:
        return None
    return {
        "id": str(row["host_id"]),
        "name": person_name(profile, email_fallback=email_fallback),
        "avatar_url": profile.get("image_url"),
        "you": str(row["host_id"]) == viewer,
        "role": host_role(row, class_row),
    }


def occurrences(
    row: dict, class_row: dict, zone: ZoneInfo, lo: datetime, hi: datetime
) -> list[tuple[date, datetime, datetime]]:
    """``(day, start, end)`` of each meeting of the slot that overlaps ``[lo, hi)``."""
    bounds = occurrence_bounds(class_row, row.get("created_at"), zone)
    if bounds is None:
        return []
    return weekly_occurrences(
        day_of_week=row.get("day_of_week"),
        start_time=row.get("start_time"),
        length_minutes=int(row.get("duration_minutes") or 60),
        first_day=bounds[0],
        last_day=bounds[1],
        zone=zone,
        lo=lo,
        hi=hi,
    )


def _today(zone: ZoneInfo) -> date:
    return deadlines.now_utc().astimezone(zone).date()


def upcoming(row: dict, class_row: dict, zone: ZoneInfo) -> list[tuple[date, datetime, datetime]]:
    """The slot's meetings from today (in the school's zone) through the term's last day."""
    today = _today(zone)
    bounds = occurrence_bounds(class_row, row.get("created_at"), zone)
    if bounds is None or bounds[1] < today:
        return []
    lo, hi = midnight(today, zone), midnight(bounds[1] + timedelta(days=1), zone)
    return [o for o in occurrences(row, class_row, zone, lo, hi) if o[0] >= today]


def _clock(value) -> str | None:
    """``"15:00:00"`` (as PostgREST answers a ``time``) as ``"15:00"``."""
    return str(value)[:5] if value else None


def _out(row: dict, class_row: dict, viewer: str, zone: ZoneInfo) -> dict:
    """A slot as the API shows it, with its meetings from today on, each marked when cancelled."""
    called_off = cancelled_days(row)
    meetings = upcoming(row, class_row, zone)
    return {
        "id": str(row["id"]),
        "class_id": str(row["class_id"]),
        "host": host_person(row, class_row, viewer),
        "day_of_week": row.get("day_of_week"),
        "start_time": _clock(row.get("start_time")),
        "duration_minutes": row.get("duration_minutes"),
        "location": row.get("location"),
        "zoom_url": row.get("zoom_url"),
        "note": row.get("note"),
        # Only days that are still meetings: a cancellation left from an old day of the week or a
        # longer term is not one the host can see or restore.
        "cancelled_days": [day.isoformat() for day, _, _ in meetings if day in called_off],
        "occurrences": [
            {
                "day": day.isoformat(),
                "starts_at": start.isoformat(),
                "ends_at": end.isoformat(),
                "cancelled": day in called_off,
            }
            for day, start, end in meetings
        ],
        "updated_at": row.get("updated_at"),
    }


_WEEKDAY_ORDER = {
    d: i
    for i, d in enumerate(
        ("monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday")
    )
}


def _order(row: dict) -> tuple:
    return (
        _WEEKDAY_ORDER.get(str(row.get("day_of_week") or "").lower(), 7),
        str(row.get("start_time") or ""),
        str(row.get("id")),
    )


# ------------------------------------------------------------------- access ----


def _load(client, office_hour_id) -> dict:
    """The slot with its class, host and cancellations embedded (404 when there is none)."""
    rows = (
        client.table(TABLE)
        .select(_SELECT_WITH_CLASS)
        .eq("id", str(office_hour_id))
        .limit(1)
        .execute()
    ).data or []
    if not rows or not rows[0].get("classes"):
        raise HTTPException(status_code=404, detail=NOT_FOUND)
    return rows[0]


def _refuse(client, row: dict, user_id: str, detail: str) -> None:
    """403 ``detail`` for someone in the slot's class; 404 for anyone else."""
    class_row = row["classes"]
    in_class = str(class_row.get("created_by")) == user_id or (
        authz.get_enrollment_role(client, row["class_id"], user_id) is not None
    )
    if not in_class:
        raise HTTPException(status_code=404, detail=NOT_FOUND)
    raise HTTPException(status_code=403, detail=detail)


def _require_host(client, row: dict, user_id: str) -> None:
    if str(row.get("host_id")) != user_id:
        _refuse(client, row, user_id, ONLY_HOST)


# --------------------------------------------------------------- the endpoints ----


def list_office_hours(class_id: UUID, user_id: str) -> dict:
    """Every slot in the class, by day and time, with its host and its meetings from today on.

    Who can call: the class instructor or anyone enrolled.
    Returns: ``{"office_hours": [<slot>, ...]}``.
    Raises: 404 when the class does not exist; 403 when the caller is neither.
    """
    client = get_client()
    cid, uid = str(class_id), str(user_id)
    reads = fan_out(
        {
            "class": lambda: authz.load_class(client, cid, CLASS_COLUMNS),
            "enrollment_role": lambda: authz.get_enrollment_role(client, cid, uid),
            "slots": lambda: (
                (client.table(TABLE).select(SELECT).eq("class_id", cid).execute()).data or []
            ),
        }
    )
    class_row = reads["class"]
    if class_row is None:
        raise HTTPException(status_code=404, detail=authz.CLASS_NOT_FOUND)
    if str(class_row.get("created_by")) != uid and reads["enrollment_role"] is None:
        raise HTTPException(status_code=403, detail=authz.NOT_CLASS_MEMBER)
    zone = institution_timezone(class_row.get("institution_id"))
    return {
        "office_hours": [
            _out(row, class_row, uid, zone) for row in sorted(reads["slots"], key=_order)
        ]
    }


def create_office_hours(class_id: UUID, user_id: str, data: OfficeHoursCreate) -> dict:
    """Post a weekly slot, hosted by the caller.

    Who can call: the class instructor or a class TA.
    Returns: the new slot.
    Raises: 422 with neither a room nor a Zoom link (before anything is read, the same detail an
    edit answers); 404 no such class; 403 a student of the class (``ONLY_STAFF_POST``) or someone
    not in it; 409 when the caller already holds ``MAX_SLOTS_PER_HOST`` slots in the class.
    """
    if data.location is None and data.zoom_url is None:
        raise HTTPException(status_code=422, detail=PLACE_REQUIRED)
    client = get_client()
    cid, uid = str(class_id), str(user_id)
    reads = fan_out(
        {
            "class": lambda: authz.load_class(client, cid, CLASS_COLUMNS),
            "enrollment_role": lambda: authz.get_enrollment_role(client, cid, uid),
            "mine": lambda: (
                (
                    client.table(TABLE)
                    .select("id")
                    .eq("class_id", cid)
                    .eq("host_id", uid)
                    .execute()
                ).data
                or []
            ),
        }
    )
    class_row = reads["class"]
    if class_row is None:
        raise HTTPException(status_code=404, detail=authz.CLASS_NOT_FOUND)
    if str(class_row.get("created_by")) != uid:
        role = reads["enrollment_role"]
        if role is None:
            raise HTTPException(status_code=403, detail=authz.NOT_CLASS_MEMBER)
        if role != authz.ROLE_TA:
            raise HTTPException(status_code=403, detail=ONLY_STAFF_POST)
    if len(reads["mine"]) >= MAX_SLOTS_PER_HOST:
        raise HTTPException(status_code=409, detail=TOO_MANY)

    now = deadlines.now_utc().isoformat()
    row = (
        client.table(TABLE)
        .insert(
            {
                "class_id": cid,
                "host_id": uid,
                "day_of_week": data.day_of_week,
                "start_time": data.start_time.isoformat(timespec="minutes"),
                "duration_minutes": data.duration_minutes,
                "location": data.location,
                "zoom_url": data.zoom_url,
                "note": data.note,
                "created_at": now,
                "updated_at": now,
            }
        )
        .select(SELECT)
        .execute()
    ).data[0]
    logger.info("Office hours posted | class_id=%s office_hour_id=%s", cid, row["id"])
    zone = institution_timezone(class_row.get("institution_id"))
    return _out(row, class_row, uid, zone)


def update_office_hours(office_hour_id: UUID, user_id: str, data: OfficeHoursUpdate) -> dict:
    """Change the fields ``data`` names on one of the caller's slots.

    A new day of the week drops the slot's cancellations from today on: they were days of the old
    one. Earlier ones stay as they were.

    Who can call: the host.
    Returns: the slot as it is now.
    Raises: 400 when the request names no field (before anything is read); 404 no such slot, or
    the caller has no tie to its class; 403 someone else in the class; 422 when the edit would
    leave the slot with neither a room nor a Zoom link.
    """
    changes = data.model_dump(exclude_unset=True)
    if not changes:
        raise HTTPException(status_code=400, detail=NOTHING_TO_UPDATE)
    if "start_time" in changes:
        changes["start_time"] = changes["start_time"].isoformat(timespec="minutes")
    client = get_client()
    uid = str(user_id)
    row = _load(client, office_hour_id)
    _require_host(client, row, uid)
    merged = {**row, **changes}
    if merged.get("location") is None and merged.get("zoom_url") is None:
        raise HTTPException(status_code=422, detail=PLACE_REQUIRED)

    class_row = row["classes"]
    zone = institution_timezone(class_row.get("institution_id"))
    oid = str(row["id"])
    client.table(TABLE).update({**changes, "updated_at": deadlines.now_utc().isoformat()}).eq(
        "id", oid
    ).execute()
    new_day = changes.get("day_of_week")
    if new_day is not None and new_day != str(row.get("day_of_week") or "").lower():
        today = _today(zone)
        if any(d >= today for d in cancelled_days(row)):
            client.table(CANCELLATIONS).delete().eq("office_hour_id", oid).gte(
                "day", today.isoformat()
            ).execute()
        merged[CANCELLATIONS] = [
            c for c in (row.get(CANCELLATIONS) or []) if (_parse_day(c.get("day")) or today) < today
        ]
    merged["updated_at"] = deadlines.now_utc().isoformat()
    logger.info("Office hours updated | office_hour_id=%s", oid)
    return _out(merged, class_row, uid, zone)


def delete_office_hours(office_hour_id: UUID, user_id: str) -> None:
    """Remove a slot, and with it every cancellation it had.

    Who can call: the host or the class instructor.
    Raises: 404 no such slot, or the caller has no tie to its class; 403 anyone else in the class.
    """
    client = get_client()
    uid = str(user_id)
    row = _load(client, office_hour_id)
    if uid not in (str(row.get("host_id")), str(row["classes"].get("created_by"))):
        _refuse(client, row, uid, ONLY_HOST_OR_INSTRUCTOR_REMOVES)
    client.table(TABLE).delete().eq("id", str(row["id"])).execute()
    logger.info("Office hours removed | office_hour_id=%s by=%s", row["id"], uid)


def set_cancellations(office_hour_id: UUID, user_id: str, data: CancellationsUpdate) -> dict:
    """Make ``data.days`` the slot's cancelled days from today on (in the school's zone).

    Each day being added must be one of the slot's meetings from today through the term's last day.
    A day cancelled from today on and not named is restored, a stale one too (a day that is no
    longer a meeting, left by an old day of the week or a longer term); days before today are left
    as they are. At most one delete and one upsert, which skips a day another request called off
    meanwhile.

    Who can call: the host.
    Returns: the slot as it is now.
    Raises: 404 no such slot, or the caller has no tie to its class; 403 someone else in the class;
    422 for a day that is not an upcoming meeting of the slot.
    """
    client = get_client()
    uid = str(user_id)
    row = _load(client, office_hour_id)
    _require_host(client, row, uid)
    class_row = row["classes"]
    zone = institution_timezone(class_row.get("institution_id"))
    today = _today(zone)

    wanted = set(data.days)
    current = {d for d in cancelled_days(row) if d >= today}
    cancel = sorted(wanted - current)
    meeting_days = {day for day, _, _ in upcoming(row, class_row, zone)}
    if not set(cancel) <= meeting_days:
        raise HTTPException(status_code=422, detail=NOT_AN_UPCOMING_DAY)
    restore = sorted(current - wanted)

    oid = str(row["id"])
    if restore:
        client.table(CANCELLATIONS).delete().eq("office_hour_id", oid).in_(
            "day", [d.isoformat() for d in restore]
        ).execute()
    if cancel:
        client.table(CANCELLATIONS).upsert(
            [{"office_hour_id": oid, "day": d.isoformat()} for d in cancel],
            on_conflict="office_hour_id,day",
            ignore_duplicates=True,
        ).execute()
    kept = [c for c in (row.get(CANCELLATIONS) or []) if _parse_day(c.get("day")) not in restore]
    row = {**row, CANCELLATIONS: kept + [{"day": d.isoformat()} for d in cancel]}
    logger.info(
        "Office hours dates set | office_hour_id=%s cancelled=%d restored=%d",
        oid,
        len(cancel),
        len(restore),
    )
    return _out(row, class_row, uid, zone)
