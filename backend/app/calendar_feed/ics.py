"""A small iCalendar (RFC 5545) writer: the few lines the calendar feed sends, and nothing more.

Written by hand rather than with a library: the feed sends one calendar of plain events, every
time in UTC (so no VTIMEZONE), every value either text, a UTC date-time or a link. What RFC 5545
asks of that is escaping text (backslash, semicolon, comma, line breaks), lines ending in CRLF,
and lines folded at 75 octets without splitting a character.
"""

from __future__ import annotations

import re
import unicodedata
from collections.abc import Iterable
from dataclasses import dataclass
from datetime import UTC, datetime

CRLF = "\r\n"
#: The longest a line may be, in octets, before it is folded (RFC 5545 3.1).
LINE_OCTETS = 75
PRODID = "-//GrepThink//Calendar feed//EN"
#: How often a calendar app should read the feed again: a hint, which Google ignores.
REFRESH = "PT6H"

#: A link fit for a URL property: http(s), and nothing that would need escaping or break a line.
_SAFE_URL = re.compile(r"https?://[^\s\"<>\\^`{|}]+", re.IGNORECASE)


@dataclass(frozen=True)
class Event:
    """One ``VEVENT``. ``uid`` must stay the same across fetches for the same occurrence."""

    uid: str
    start: datetime
    end: datetime
    summary: str
    location: str | None = None
    description: str | None = None
    url: str | None = None


def escape_text(value: str) -> str:
    """``value`` as a TEXT value: control characters dropped, line breaks as ``\\n``, and
    backslashes, semicolons and commas escaped."""
    value = value.replace("\r\n", "\n").replace("\r", "\n")
    value = "".join(ch for ch in value if ch == "\n" or unicodedata.category(ch) != "Cc")
    return value.replace("\\", "\\\\").replace(";", "\\;").replace(",", "\\,").replace("\n", "\\n")


def fold(line: str) -> str:
    """``line`` folded into pieces of at most 75 octets, each after the first led by a space."""
    if len(line.encode()) <= LINE_OCTETS:
        return line
    pieces, current, size, limit = [], [], 0, LINE_OCTETS
    for ch in line:
        width = len(ch.encode())
        if size + width > limit:
            pieces.append("".join(current))
            # A continuation line starts with the space that marks it, and the space counts.
            current, size, limit = [], 0, LINE_OCTETS - 1
        current.append(ch)
        size += width
    pieces.append("".join(current))
    return (CRLF + " ").join(pieces)


def utc_stamp(instant: datetime) -> str:
    """``instant`` as a UTC DATE-TIME (``20261110T230000Z``)."""
    return instant.astimezone(UTC).strftime("%Y%m%dT%H%M%SZ")


def safe_url(value: str | None) -> str | None:
    """``value`` when it is a plain http(s) link, else ``None``: a URL value is not escaped."""
    if value and _SAFE_URL.fullmatch(value.strip()):
        return value.strip()
    return None


def calendar(events: Iterable[Event], *, name: str, stamp: datetime) -> str:
    """The whole ``VCALENDAR``, with ``stamp`` (when it was made) as every event's DTSTAMP."""
    lines = [
        "BEGIN:VCALENDAR",
        "VERSION:2.0",
        f"PRODID:{PRODID}",
        "CALSCALE:GREGORIAN",
        "METHOD:PUBLISH",
        f"NAME:{escape_text(name)}",
        f"X-WR-CALNAME:{escape_text(name)}",
        f"REFRESH-INTERVAL;VALUE=DURATION:{REFRESH}",
        f"X-PUBLISHED-TTL:{REFRESH}",
    ]
    dtstamp = utc_stamp(stamp)
    for event in events:
        lines += [
            "BEGIN:VEVENT",
            f"UID:{event.uid}",
            f"DTSTAMP:{dtstamp}",
            f"DTSTART:{utc_stamp(event.start)}",
            f"DTEND:{utc_stamp(event.end)}",
            f"SUMMARY:{escape_text(event.summary)}",
        ]
        if event.location:
            lines.append(f"LOCATION:{escape_text(event.location)}")
        if event.description:
            lines.append(f"DESCRIPTION:{escape_text(event.description)}")
        url = safe_url(event.url)
        if url:
            lines.append(f"URL:{url}")
        lines.append("END:VEVENT")
    lines.append("END:VCALENDAR")
    return "".join(fold(line) + CRLF for line in lines)
