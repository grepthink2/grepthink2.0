"""Institutions: the schools classes belong to.

Maintainers add the rows by hand (``supabase/README.md``, "Institutions"); the app only reads
them. The table is a handful of rows read on hot paths (every class list, every school-email
check), so the list is cached in process for five minutes: a newly added school shows up within
that long.

A database failure keeps serving the last known-good list, or is raised when there is none. It is
never read as "no schools", the same way ``app.auth.controller.get_user_role`` never caches a
failure as "no role": that would answer a whole class of requests wrong.

Each school also has a ``timezone``: the IANA zone its dates are in. One with none gets
``DEFAULT_TIMEZONE``; so does one whose value ``zoneinfo`` does not know, which is logged as an
error.
"""

from __future__ import annotations

import logging
import re
import threading
import time
from uuid import UUID
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from app.core.db import get_client, retry_on_disconnect
from app.core.errors import DatabaseError, DatabaseUnavailableError

logger = logging.getLogger(__name__)

#: The zone a school's dates are in when its row has none (NULL or empty) or names one
#: ``zoneinfo`` does not know. The column's own default (``supabase/schema.sql``) is the same zone.
DEFAULT_TIMEZONE = "America/Los_Angeles"

#: How long a good list is served from memory. A school a maintainer adds appears within this long.
_TTL_SECONDS = 300.0
#: How long a stale-but-good list is re-served after a failed read, before retrying.
_STALE_TTL_SECONDS = 10.0

_lock = threading.Lock()
#: ``(expires_at, institutions)``; ``expires_at`` is on the ``time.monotonic()`` clock.
#: A failure that falls back to the last good list (see ``load_institutions``) re-arms this same
#: entry rather than clearing it, so that list survives until a fetch actually succeeds again.
_cache: tuple[float, list[dict]] | None = None


#: A usable email domain once normalized: two or more dot-separated labels of ASCII letters,
#: digits and hyphens. Anything else (a whole address pasted in, a space inside, a bare TLD
#: like ``com``) could never match an address, or would match far too many.
_HOSTNAME = re.compile(r"[a-z0-9-]+(?:\.[a-z0-9-]+)+")

#: A two-label public suffix: a registry category under a two-letter country code (``edu.tr``,
#: ``ac.uk``, ``co.jp``, ...). A maintainer could paste one meaning "our .edu.tr address", and
#: under the subdomain rule in ``is_school_email`` it would grant every school under it — every
#: Turkish university for ``edu.tr``, not just the one the maintainer meant.
_PUBLIC_SUFFIX = re.compile(r"(?:ac|co|com|edu|gov|net|org|sch|k12)\.[a-z]{2}")


def _normalized_domain(raw: object) -> str | None:
    """A domain the way ``is_school_email`` matches it, or ``None`` when it is not usable.

    Trimmed, lower-cased, and stripped of leading ``@`` and ``.`` characters in any order and of
    trailing dots (someone pastes ``@ucsc.edu``, ``.@ucsc.edu`` or ``ucsc.edu.`` into the
    maintainer's insert). ``None`` when what is left is not hostname-shaped (``_HOSTNAME``) or is
    a bare two-label public suffix (``_PUBLIC_SUFFIX``).
    """
    domain = str(raw).strip().lower().lstrip("@.").rstrip(".")
    if not _HOSTNAME.fullmatch(domain) or _PUBLIC_SUFFIX.fullmatch(domain):
        return None
    return domain


def _normalized_timezone(raw: object, slug: str) -> str:
    """The IANA zone name a school's dates are in: the row's own, or ``DEFAULT_TIMEZONE``.

    Not set (NULL, ``""``) takes the default quietly: that is an ordinary state.
    A name ``zoneinfo`` cannot load is a maintainer's typo (``Europe/Istanbull``, or ``Europe``,
    a region rather than a zone): it takes the default too, but as an ERROR so Sentry reports it
    (it files a WARNING as a breadcrumb only), the same as a bad email domain.
    """
    if raw is None or raw == "":
        return DEFAULT_TIMEZONE
    name = str(raw)
    try:
        ZoneInfo(name)
    except (ZoneInfoNotFoundError, ValueError, OSError):
        # Not found; or a key zoneinfo refuses outright ("../etc", a NUL byte); or a name the
        # file system rejects: one over the file-name limit raises OSError on every Python
        # version, and a directory of the tz database (``Europe``) raises IsADirectoryError on
        # Python 3.12 and older (3.14 reports a not-found instead, gh-85702). Any of them
        # escaping would fail the whole read of the list, for every school, over one row's typo.
        logger.error(
            "institutions: unknown timezone %r for %r; using %s", raw, slug, DEFAULT_TIMEZONE
        )
        return DEFAULT_TIMEZONE
    return name


def _normalized(row: dict) -> dict:
    slug = row.get("slug") or ""
    domains = []
    for raw in row.get("email_domains") or []:
        domain = _normalized_domain(raw)
        if domain is None:
            # A maintainer's typo in the row. It grants nothing (an entry nothing can match, or
            # a public suffix that would match too much), so that school's addresses silently
            # stop counting as school emails: an ERROR, so Sentry reports it (it files a
            # WARNING as a breadcrumb only).
            logger.error(
                "institutions: dropped email domain %r of %r: not one school's own domain",
                raw,
                slug,
            )
            continue
        domains.append(domain)
    return {
        "id": str(row["id"]),
        "name": row.get("name") or "",
        "slug": slug,
        "email_domains": domains,
        "timezone": _normalized_timezone(row.get("timezone"), slug),
    }


@retry_on_disconnect()
def _fetch_institutions() -> list[dict]:
    """One read of the institutions table, normalized. Retried once on a dropped connection.

    Names the columns the app uses, so one added to the table later does not end up in the cache.
    """
    rows = (
        get_client()
        .table("institutions")
        .select("id, name, slug, email_domains, timezone")
        .order("name")
        .execute()
    ).data or []
    return [_normalized(row) for row in rows]


def load_institutions() -> list[dict]:
    """Every institution as ``{id, name, slug, email_domains, timezone}``.

    A failure — a timeout, a dropped connection (retried once), a missing grant — keeps serving
    the last known-good list, even one whose TTL already expired; with no previous list to fall
    back to, it re-raises the ``DatabaseError``, so the caller answers 503/500 like any other
    failed read instead of a wrong "no institutions".

    The returned list, and every dict in it, is shared with the cache and every other caller:
    treat it as read-only.
    """
    global _cache
    now = time.monotonic()
    with _lock:
        if _cache is not None and _cache[0] > now:
            return _cache[1]

    try:
        value = _fetch_institutions()
    except DatabaseError as exc:
        with _lock:
            previous = _cache[1] if _cache is not None else None
        if previous is None:
            raise
        # Same split as ``app.core.errors._app_error``: a dropped connection is expected to
        # clear on its own, but anything else (a missing grant, a bad query) is a standing
        # misconfiguration that should page someone even though a stale list is still served.
        log = logger.warning if isinstance(exc, DatabaseUnavailableError) else logger.error
        log("institutions: read failed, serving the last known list", exc_info=True)
        with _lock:
            _cache = (now + _STALE_TTL_SECONDS, previous)
        return previous

    with _lock:
        _cache = (now + _TTL_SECONDS, value)
    return value


def clear_institutions_cache() -> None:
    """Forget the cached list, so the next read goes to the database."""
    global _cache
    with _lock:
        _cache = None


def institution_summaries(institutions: list[dict]) -> dict[str, dict]:
    """``{id: {id, name, slug}}`` for every institution: what a class row embeds.

    Takes a ``load_institutions()`` list rather than loading one itself, so a caller that already
    has one (``get_classes_for_user``) is not charged a second cache lookup.
    """
    return {i["id"]: {"id": i["id"], "name": i["name"], "slug": i["slug"]} for i in institutions}


def _normalized_id(institution_id: object) -> str | None:
    """``institution_id`` spelled the way ``load_institutions`` spells ids, or ``None``.

    A ``UUID``, or an upper-case (or otherwise re-cased) string, of a known id still matches it;
    anything that is not a UUID at all (``None``, ``"not-a-uuid"``) is ``None``, not an error.
    """
    try:
        return str(UUID(str(institution_id)))
    except (ValueError, TypeError, AttributeError):
        return None


def is_known_institution(institution_id) -> bool:
    """True when ``institution_id`` names an existing institution.

    Normalized through ``uuid.UUID`` first, so an upper-case (or otherwise re-cased) form of a
    known id still matches; anything that is not a UUID at all is false, not an error.

    Can raise ``DatabaseError`` (see ``load_institutions``) when the list can't be read and
    nothing is cached.
    """
    normalized = _normalized_id(institution_id)
    return normalized is not None and normalized in {i["id"] for i in load_institutions()}


def institution_timezone(institution_id: UUID | str | None) -> ZoneInfo:
    """The time zone a school's dates are in, for reminder scheduling.

    ``assignments.open_date`` and ``close_date`` are bare dates in the school's own zone, so "due
    tomorrow" is only right when worked out there. ``DEFAULT_TIMEZONE`` for a class with no school
    (``None``) and for an id that names none.

    ``institution_id`` is matched the way ``is_known_institution`` matches it: a ``UUID``, or a
    string in any case, finds its school.

    Can raise ``DatabaseError`` (see ``load_institutions``) when the list can't be read and
    nothing is cached: an outage must not pass for "unknown school" and schedule in the wrong
    zone. ``None``, or anything else that is not a UUID, needs no lookup, so it never raises.
    """
    wanted = _normalized_id(institution_id)
    if wanted is not None:
        for institution in load_institutions():
            if institution["id"] == wanted:
                return ZoneInfo(institution["timezone"])
    return ZoneInfo(DEFAULT_TIMEZONE)


def institution_name(institution_id: UUID | str | None) -> str | None:
    """A school's name, for words about a class (an invite email). ``None`` for a class with no
    school, for an id that names none, and whenever the list can't be read: a name is never
    worth failing for."""
    wanted = _normalized_id(institution_id)
    if wanted is None:
        return None
    try:
        institutions = load_institutions()
    except DatabaseError:
        return None
    return next((i["name"] for i in institutions if i["id"] == wanted), None)


def email_domain(email: str | None) -> str:
    """The lower-cased part after the last ``@``, or ``""`` when there is none."""
    address = (email or "").strip().lower()
    return address.rsplit("@", 1)[1] if "@" in address else ""


def is_school_email(email: str | None) -> bool:
    """True for an address at a school.

    Its domain ends in ``.edu`` (so US schools that have not been added still count), or is one
    of an institution's ``email_domains``, or a subdomain of one: ``stu.istinye.edu.tr`` matches
    ``istinye.edu.tr``; ``evil-istinye.edu.tr`` does not.

    Can raise ``DatabaseError`` (see ``load_institutions``) when the list can't be read and
    nothing is cached. A caller on a hot path should run the free checks that make a lookup
    unnecessary — the role, an already-verified roster email — first (see
    ``app.utils.profiles.needs_roster_email``).
    """
    domain = email_domain(email)
    if not domain:
        return False
    if domain.endswith(".edu"):
        return True
    return any(
        domain == allowed or domain.endswith(f".{allowed}")
        for institution in load_institutions()
        for allowed in institution["email_domains"]
    )
