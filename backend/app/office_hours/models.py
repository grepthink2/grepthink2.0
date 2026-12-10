"""Request models for office hours.

The limits are the ones the database holds a slot to (``office_hours_duration_valid``,
``office_hours_location_length``, ``office_hours_zoom_url_valid`` and ``office_hours_note_length``
in 2026-12-09_office_hours.sql), so a request these models accept satisfies those CHECKs. Text is
stripped before it is measured and stored, and a blank optional field means none. Whether a slot
has a room or a Zoom link (``office_hours_place_given``) is checked here for a new slot and by the
controller for an edit, which can only tell once it has the stored row.
"""

from __future__ import annotations

import unicodedata
from datetime import date, time
from typing import Annotated, Literal
from urllib.parse import urlsplit

from pydantic import (
    AfterValidator,
    BaseModel,
    BeforeValidator,
    Field,
    StringConstraints,
    field_validator,
)

LOCATION_MAX_LENGTH = 120
ZOOM_URL_MAX_LENGTH = 500
NOTE_MAX_LENGTH = 500
MIN_DURATION_MINUTES = 15
MAX_DURATION_MINUTES = 240
DEFAULT_DURATION_MINUTES = 60
#: The most days one cancellations request may name: more than any term has weeks.
MAX_CANCELLED_DAYS = 60

#: 422: a slot needs somewhere to be.
PLACE_REQUIRED = "Give a room or a Zoom link"

Weekday = Literal["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"]

#: What a link can't contain: control and format characters, surrogates, private use and every kind
#: of space. Any of them breaks the link, or the calendar file that will carry it.
_REFUSED_CATEGORIES = frozenset({"Cc", "Cf", "Cs", "Co", "Zs", "Zl", "Zp"})


def _blank_to_none(value: str | None) -> str | None:
    return value or None


def _lower(value):
    return value.strip().lower() if isinstance(value, str) else value


def _zoom_url(url: str | None) -> str | None:
    """A Zoom link, kept as typed (stripped) but for its scheme, which is stored lower case (the
    table's CHECK reads ``https://`` exactly); blank is none.

    The web client renders it as a link's ``href``, so only a full ``https://`` address with a host
    passes: a ``javascript:`` or ``data:`` URL would run in GrepThink's origin when clicked.
    """
    if not url:
        return None
    if any(unicodedata.category(ch) in _REFUSED_CATEGORIES for ch in url):
        raise ValueError("The link can't contain spaces or control characters")
    parts = urlsplit(url)  # raises ValueError for a malformed IPv6 host
    if parts.scheme != "https" or not parts.hostname:
        raise ValueError("Enter the full link, like https://ucsc.zoom.us/j/…")
    _ = parts.port  # raises ValueError for a port that is not a number up to 65535
    return parts.scheme + url[len(parts.scheme) :]


def _on_the_minute(value: time) -> time:
    """A wall-clock time in the school's zone: no offset of its own, and no seconds."""
    if value.tzinfo is not None:
        raise ValueError("Give the time without a time zone: it is the campus time")
    if value.second or value.microsecond:
        raise ValueError("Give the time in hours and minutes")
    return value


Day = Annotated[Weekday, BeforeValidator(_lower)]
StartTime = Annotated[time, AfterValidator(_on_the_minute)]
Duration = Annotated[int, Field(ge=MIN_DURATION_MINUTES, le=MAX_DURATION_MINUTES)]
Location = Annotated[
    str | None,
    StringConstraints(strip_whitespace=True, max_length=LOCATION_MAX_LENGTH),
    AfterValidator(_blank_to_none),
]
ZoomUrl = Annotated[
    str | None,
    StringConstraints(strip_whitespace=True, max_length=ZOOM_URL_MAX_LENGTH),
    AfterValidator(_zoom_url),
]
Note = Annotated[
    str | None,
    StringConstraints(strip_whitespace=True, max_length=NOTE_MAX_LENGTH),
    AfterValidator(_blank_to_none),
]


class OfficeHoursCreate(BaseModel):
    """A new weekly slot. ``start_time`` is campus time (the school's zone), ``HH:MM``."""

    day_of_week: Day
    start_time: StartTime
    duration_minutes: Duration = DEFAULT_DURATION_MINUTES
    location: Location = None
    zoom_url: ZoomUrl = None
    note: Note = None

    # Neither a room nor a Zoom link is refused by the controller, with the same plain 422 detail
    # an edit answers, so the web form shows the message either way.


class OfficeHoursUpdate(BaseModel):
    """Changes to a slot: a field left out is unchanged.

    ``location``, ``zoom_url`` and ``note`` are cleared by null or a blank, as long as the slot keeps
    a room or a Zoom link. A slot always has a day, a time and a length, so sending one of those as
    null is a 422.
    """

    day_of_week: Day | None = None
    start_time: StartTime | None = None
    duration_minutes: Duration | None = None
    location: Location = None
    zoom_url: ZoomUrl = None
    note: Note = None

    @field_validator("day_of_week", "start_time", "duration_minutes")
    @classmethod
    def _is_not_cleared(cls, value):
        # Validators don't run on a default, so this sees only a null the request sent.
        if value is None:
            raise ValueError("Office hours always have one")
        return value


class CancellationsUpdate(BaseModel):
    """``{"days": ["YYYY-MM-DD", ...]}``: every day called off from today on."""

    days: Annotated[list[date], Field(max_length=MAX_CANCELLED_DAYS)]
