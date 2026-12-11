"""The check a meeting link a person typed goes through before it is stored or shown.

A team meeting's link, an office hours slot's and a TA slot's are validated with it when they are
saved, and a Discord post applies it again to links saved before there was a check.
"""

from __future__ import annotations

import unicodedata
from urllib.parse import urlsplit

#: What a link can't contain: control and format characters, surrogates, private use and every kind
#: of space (the same set as a class's "Tasks - External" link, ``app.classes.models``). Any of
#: them breaks the link, or the calendar file that will carry it.
REFUSED_CATEGORIES = frozenset({"Cc", "Cf", "Cs", "Co", "Zs", "Zl", "Zp"})

HAS_SPACES = "The link can't contain spaces or control characters"
NOT_A_FULL_LINK = "Enter the full link, like https://ucsc.zoom.us/j/…"


def http_link(url: str | None) -> str | None:
    """A link, kept as typed (the caller has stripped it); blank is none.

    The web client renders it as a link's ``href``, so only a full ``http(s)://`` address with a
    host passes: a ``javascript:`` or ``data:`` URL would run in GrepThink's origin when clicked.
    Raises ``ValueError`` with the message to show for anything else.
    """
    if not url:
        return None
    if any(unicodedata.category(ch) in REFUSED_CATEGORIES for ch in url):
        raise ValueError(HAS_SPACES)
    parts = urlsplit(url)  # raises ValueError for a malformed IPv6 host
    # urlsplit only finds a host after "//", so "https:example.org" has none.
    if parts.scheme not in ("http", "https") or not parts.hostname:
        raise ValueError(NOT_A_FULL_LINK)
    _ = parts.port  # raises ValueError for a port that is not a number up to 65535
    return url


def is_http_link(url: object) -> bool:
    """Whether ``url`` is a link ``http_link`` accepts. Never raises: anything that is not text,
    and a blank, is not a link."""
    if not isinstance(url, str) or not url:
        return False
    try:
        return http_link(url) is not None
    except ValueError:
        return False
