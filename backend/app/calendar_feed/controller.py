"""Calendar feeds: a private link a person subscribes to in Google, Apple or Outlook calendars.

The link is ``/api/calendar/<token>.ics``, the token ``<user id>.<signature>``: the unpadded
URL-safe base64 of HMAC-SHA256 over ``calendar-feed:v1:<user id>:<nonce>``, the nonce being the
person's ``calendar_feeds`` row's. No row, no link. Creating the link again writes a new nonce, so
the old link stops working; turning it off deletes the row. The key is ``CALENDAR_FEED_SECRET``,
else one derived from ``SUPABASE_JWT_SECRET`` (the unsubscribe links' pattern,
``app/outbox/preferences.py``).

What the feed holds: for every active class the person teaches or is enrolled in (at most
``MAX_CLASSES``, newest first), the TA meetings, team meetings, final reviews and office hours that
class's lens gets on Home's schedule (``app.schedule.controller``, whose builder makes the items),
from 30 days before today through the class's last day and ``AFTER_LAST_DAY`` past it. A
called-off office-hours week is left out. Each item is one ``VEVENT`` with a UID that stays the same
from fetch to fetch.

The feed is public: the token is its only credential. Anything wrong with it (malformed, no such
row, a reset link, another key) answers 404 and never says why. The token is kept out of our logs
and out of Sentry (``app.core.sentry.redact_feed_token``).

Round trips for a fetch: the person's row; their classes (created and enrolled, at once); then, all
classes at once, at most six reads per class (``class_reads`` and the people the items name); and
at most one write of ``last_fetched_at``, at most once an hour.
"""

from __future__ import annotations

import base64
import hashlib
import hmac
import logging
import secrets
import uuid
from datetime import datetime, timedelta

from fastapi import HTTPException

from app.assignments import deadlines
from app.attendance.controller import _parse_date
from app.calendar_feed.ics import Event, calendar
from app.classes import terms
from app.config import settings
from app.core.db import fan_out, get_client
from app.institutions.controller import institution_timezone
from app.schedule import controller as schedule
from app.schedule.recurrence import midnight

logger = logging.getLogger(__name__)

TABLE = "calendar_feeds"
#: The feed's path, for a token; the web client puts it on the API's origin.
PATH = "/api/calendar/{token}.ics"
#: The calendar's name in the person's calendar app.
CALENDAR_NAME = "GrepThink"
#: The domain every UID ends in. It is an identifier, not an address: a calendar app matches an
#: event it already holds by its UID, so this stays the same though the site moved to grepthink.com.
UID_DOMAIN = "grepthink2.com"

#: The kinds of schedule item the feed carries: no deadlines and no sprint days.
FEED_KINDS = frozenset({"ta_meeting", "meeting", "final_review", "office_hours"})
#: The most classes one feed covers, the newest first.
MAX_CLASSES = 20
#: How far back the feed reaches.
LOOKBACK = timedelta(days=30)
#: How far past a class's last day of classes the feed reaches, so a final review or a team meeting
#: in finals week stays in it. Weekly items stop at the last day by their own rule.
AFTER_LAST_DAY = timedelta(days=14)
#: The range for a class with neither a start nor an end date (no term to count from).
UNDATED_SPAN = timedelta(days=180)
#: The least time between two writes of ``last_fetched_at``.
FETCH_NOTE_EVERY = timedelta(hours=1)

#: 503: no key to sign links with (neither CALENDAR_FEED_SECRET nor SUPABASE_JWT_SECRET is set).
NOT_AVAILABLE = "Calendar links are not available right now"

_CLASS_COLUMNS = f"{schedule.CLASS_COLUMNS}, name, status, created_at"

# ------------------------------------------------------------------- tokens ----

#: Mixed into the key derived from ``SUPABASE_JWT_SECRET``, so the feed key is not the JWT secret
#: itself and nothing signed with one can be replayed as the other.
_KEY_DERIVATION_LABEL = b"grepthink/calendar-feed/v1"


def _signing_key() -> bytes | None:
    """``CALENDAR_FEED_SECRET``, else a key derived from ``SUPABASE_JWT_SECRET``, else ``None``.

    Read on every call, not at import, so a changed setting takes effect at once.
    """
    if settings.CALENDAR_FEED_SECRET:
        return settings.CALENDAR_FEED_SECRET.encode()
    if settings.SUPABASE_JWT_SECRET:
        return hmac.new(
            settings.SUPABASE_JWT_SECRET.encode(), _KEY_DERIVATION_LABEL, hashlib.sha256
        ).digest()
    return None


def _signature(key: bytes, user_id: str, nonce: str) -> str:
    message = f"calendar-feed:v1:{user_id}:{nonce}".encode()
    digest = hmac.new(key, message, hashlib.sha256).digest()
    return base64.urlsafe_b64encode(digest).decode().rstrip("=")


def _canonical_uuid(value: object) -> str | None:
    try:
        return str(uuid.UUID(str(value)))
    except (ValueError, TypeError, AttributeError):
        return None


def make_token(user_id: str, nonce: str) -> str | None:
    """The token for ``user_id``'s link with ``nonce``, or ``None`` when no key is configured."""
    key = _signing_key()
    user = _canonical_uuid(user_id)
    if key is None or user is None:
        return None
    return f"{user}.{_signature(key, user, nonce)}"


def _split(token: object) -> tuple[str, str] | None:
    """``(user_id, signature)`` of a token that is well formed, else ``None``. Nothing verified."""
    if not isinstance(token, str):
        return None
    user, dot, signature = token.partition(".")
    # Only the spelling make_token writes, and an ASCII signature (compare_digest refuses others).
    if not dot or _canonical_uuid(user) != user or not signature or not signature.isascii():
        return None
    return user, signature


def token_user(token: object) -> str | None:
    """The user id a well-formed token names, unverified.

    ``feed_ics`` reads that user's ``calendar_feeds`` row with it, to find the nonce the signature
    is checked against. Not the rate-limit key: ``views._feed_rate_key`` hashes the whole token.
    """
    parts = _split(token)
    return parts[0] if parts else None


def verify_token(token: object, nonce: str | None) -> bool:
    """Whether ``token`` is the link made with ``nonce`` for the user it names. Never raises."""
    key = _signing_key()
    parts = _split(token)
    if key is None or parts is None or not nonce:
        return False
    user, signature = parts
    return hmac.compare_digest(signature, _signature(key, user, nonce))


# ----------------------------------------------------------- account routes ----


def _status(user_id: str, row: dict | None) -> dict:
    token = make_token(user_id, row["nonce"]) if row else None
    return {
        "enabled": token is not None,
        "path": PATH.format(token=token) if token else None,
        "last_fetched_at": row.get("last_fetched_at") if token else None,
    }


def get_feed(user_id: str) -> dict:
    """The caller's link: ``{enabled, path, last_fetched_at}``; ``path`` is ``None`` when off.

    One read.
    """
    client = get_client()
    rows = (
        client.table(TABLE)
        .select("nonce, last_fetched_at")
        .eq("user_id", str(user_id))
        .limit(1)
        .execute()
    ).data or []
    return _status(str(user_id), rows[0] if rows else None)


def create_feed(user_id: str) -> dict:
    """Turn the caller's link on, or give them a new one: the old link stops working.

    One write. 503 when no key is configured.
    """
    if _signing_key() is None:
        raise HTTPException(status_code=503, detail=NOT_AVAILABLE)
    row = {
        "user_id": str(user_id),
        "nonce": secrets.token_urlsafe(32),
        "created_at": deadlines.now_utc().isoformat(),
        "last_fetched_at": None,
    }
    get_client().table(TABLE).upsert(row, on_conflict="user_id").execute()
    return _status(str(user_id), row)


def delete_feed(user_id: str) -> None:
    """Turn the caller's link off. One write; nothing to do when it is off already."""
    get_client().table(TABLE).delete().eq("user_id", str(user_id)).execute()


# --------------------------------------------------------------------- feed ----


def _active_classes(client, user_id: str) -> list[tuple[dict, str]]:
    """``(class row, lens)`` for each active class the person teaches or is enrolled in, newest
    first, at most ``MAX_CLASSES``. A class they created and are enrolled in is theirs to teach."""
    reads = fan_out(
        {
            "owned": lambda: (
                (
                    client.table("classes")
                    .select(_CLASS_COLUMNS)
                    .eq("created_by", user_id)
                    .eq("status", "active")
                    .order("created_at", desc=True)
                    .limit(MAX_CLASSES)
                    .execute()
                ).data
                or []
            ),
            "enrolled": lambda: (
                (
                    client.table("class_enrollments")
                    .select(f"enrollment_role, classes({_CLASS_COLUMNS})")
                    .eq("user_id", user_id)
                    .execute()
                ).data
                or []
            ),
        }
    )
    found: dict[str, tuple[dict, str]] = {}
    for row in reads["owned"]:
        found[str(row["id"])] = (row, schedule.LENS_INSTRUCTOR)
    for enrollment in reads["enrolled"]:
        row = enrollment.get("classes")
        if not row or row.get("status") != "active" or str(row["id"]) in found:
            continue
        found[str(row["id"])] = (
            row,
            schedule.lens_of(row, enrollment.get("enrollment_role") or "student", user_id),
        )
    newest = sorted(found.values(), key=lambda pair: str(pair[0].get("created_at") or ""))
    return newest[::-1][:MAX_CLASSES]


def feed_range(class_row: dict, now: datetime) -> tuple[datetime, datetime] | None:
    """The instants the feed covers in a class, or ``None`` once the class is over.

    From midnight 30 days before today at the school, through ``AFTER_LAST_DAY`` past the term's
    last day (``end_date``, else the term's fixed length from ``start_date``).
    """
    zone = institution_timezone(class_row.get("institution_id"))
    today = now.astimezone(zone).date()
    lo = midnight(today - LOOKBACK, zone)
    last = terms.term_last_day(
        class_row.get("term"),
        _parse_date(class_row.get("start_date")),
        _parse_date(class_row.get("end_date")),
    )
    if last is None:
        hi = midnight(today, zone) + UNDATED_SPAN
    else:
        hi = midnight(last + timedelta(days=1) + AFTER_LAST_DAY, zone)
    return (lo, hi) if hi > lo else None


def _uid(item: dict) -> str:
    kind = item["kind"]
    if kind == "ta_meeting":
        _, slot_id, day = item["id"].split(":")
        return f"ta-{slot_id}-{day.replace('-', '')}@{UID_DOMAIN}"
    if kind == "office_hours":
        _, office_hour_id, day = item["id"].split(":")
        return f"office-hours-{office_hour_id}-{day.replace('-', '')}@{UID_DOMAIN}"
    if kind == "meeting":
        return f"team-meeting-{item['id'].split(':', 1)[1]}@{UID_DOMAIN}"
    return f"final-review-{item['project_id']}@{UID_DOMAIN}"


def _lines(*parts: str | None) -> str | None:
    text = "\n".join(p for p in parts if p)
    return text or None


def _name(person: dict | None) -> str | None:
    return (person or {}).get("name") or None


def _with(prefix: str, value: str | None) -> str | None:
    return f"{prefix}{value}" if value else None


def to_event(item: dict, class_name: str) -> Event:
    """A schedule item as the ``VEVENT`` the feed sends."""
    kind = item["kind"]
    team = item.get("team_name")
    zoom = item.get("zoom_url")
    place = item.get("location") or zoom
    if kind == "ta_meeting":
        summary = f"TA meeting · {team}" if team else "TA meeting"
        description = _lines(
            class_name, _with("TA: ", _name(item.get("host"))), _with("Zoom: ", zoom)
        )
    elif kind == "meeting":
        summary = item.get("title") or "Team meeting"
        description = _lines(
            " · ".join(p for p in (class_name, team) if p), item.get("note"), _with("Zoom: ", zoom)
        )
    elif kind == "final_review":
        summary = f"Final review · {team}" if team else "Final review"
        reviewers = ", ".join(r["name"] for r in item.get("reviewers") or [] if r.get("name"))
        description = _lines(
            " · ".join(p for p in (class_name, team) if p),
            _with("Reviewers: ", reviewers),
            _with("Zoom: ", zoom),
        )
    else:  # office_hours
        host = _name(item.get("host"))
        summary = f"Office hours · {host}" if host else "Office hours"
        description = _lines(class_name, item.get("note"), _with("Zoom: ", zoom))
    return Event(
        uid=_uid(item),
        start=deadlines.parse_ts(item["starts_at"]),
        end=deadlines.parse_ts(item["ends_at"]),
        summary=summary,
        location=place,
        description=description,
        url=zoom,
    )


def _note_fetch(client, user_id: str, row: dict, now: datetime) -> None:
    """Record when a calendar app read the feed, at most once an hour. Never raises: the feed is
    sent whether or not this is written."""
    last = deadlines.parse_ts(row.get("last_fetched_at"))
    if last is not None and now - last < FETCH_NOTE_EVERY:
        return
    try:
        (
            client.table(TABLE)
            .update({"last_fetched_at": now.isoformat()})
            .eq("user_id", user_id)
            .eq("nonce", row["nonce"])  # a link reset meanwhile keeps its own, empty, record
            .execute()
        )
    except Exception as exc:  # the feed is answered either way
        logger.warning("Calendar feed fetch not recorded (%s)", type(exc).__name__)


def feed_ics(token: str) -> str | None:
    """The calendar for ``token``, or ``None`` (the route's 404) when it is not a live link."""
    user = token_user(token)
    if user is None or _signing_key() is None:
        return None
    client = get_client()
    rows = (
        client.table(TABLE).select("nonce, last_fetched_at").eq("user_id", user).limit(1).execute()
    ).data or []
    if not rows or not verify_token(token, rows[0].get("nonce")):
        return None

    now = deadlines.now_utc()
    jobs = {}
    for class_row, lens in _active_classes(client, user):
        bounds = feed_range(class_row, now)
        if bounds is None:
            continue
        jobs[str(class_row["id"])] = lambda row=class_row, lens=lens, lo=bounds[0], hi=bounds[1]: (
            row,
            schedule.class_items(
                client,
                row,
                lens,
                user,
                lo,
                hi,
                kinds=FEED_KINDS,
                attendance=False,
                # A name only from first and last name: the file leaves the app.
                email_fallback=False,
            ),
        )
    events = []
    for class_row, items in (fan_out(jobs) if jobs else {}).values():
        class_name = (class_row.get("name") or "").strip()
        events += [
            to_event(item, class_name) for item in items if item.get("status") != "cancelled"
        ]
    events.sort(key=lambda e: (e.start, e.uid))

    _note_fetch(client, user, rows[0], now)
    return calendar(events, name=CALENDAR_NAME, stamp=now)
