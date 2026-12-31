"""
Pytest fixtures for backend tests.

The tests run fully in-process via FastAPI's TestClient and never reach a real
Supabase project. Three seams stand in for it:

- **Tokens.** ``make_token`` mints a hand-signed HS256 JWT and ``header_for`` wraps one in an
  ``Authorization`` header, so the JWT check runs without a network. Some tests mock the
  ``app.auth.controller.get_user_role`` lookup instead.
- **The database.** A test installs ``tests/fake_supabase.py``'s ``FakeSupabase`` by patching
  ``app.core.db.service_client``. The fake runs queries in memory and counts round trips
  (``executes``); its module docstring lists what it supports and where it differs from PostgREST.
- **The institutions cache.** The autouse ``_known_institutions`` serves UC Santa Cruz from the
  in-process cache, so the first institutions read costs no round trip and a class with no
  ``institution_id`` falls back to ``DEFAULT_TIMEZONE``. ``with_istinye`` adds a non-``.edu``
  school; ``fixed_school`` adds a school on a fixed UTC-8 offset, for a test whose expected
  instants must not depend on daylight-saving rules.
"""

from __future__ import annotations

import logging
import os
import time
from collections.abc import Callable
from datetime import datetime
from typing import Any

# Set env vars BEFORE importing the app so app.config picks them up.
os.environ.setdefault("SUPABASE_URL", "https://test.supabase.co")
os.environ.setdefault("SUPABASE_KEY", "test-anon-key")
os.environ.setdefault("SUPABASE_JWT_SECRET", "test-jwt-secret-please-do-not-use-in-prod")
os.environ.setdefault("CORS_ORIGINS", "http://localhost:5173")
# Never report to a real Sentry project, even when the repo-root .env has a DSN
# (load_dotenv leaves variables that are already set alone), and never trace requests:
# the Sentry tests turn each on themselves (tests/test_core_sentry.py).
os.environ["SENTRY_DSN"] = ""
os.environ["SENTRY_TRACES_SAMPLE_RATE"] = ""
# Never call a real model either, even when the .env has AI keys. Tests that need AI
# configured set it on `settings` themselves (tests/test_scrum_ai_draft.py).
os.environ["AI_API_KEY"] = ""
os.environ["AI_BASE_URL"] = ""
# The check of TSR answers stays off, as it ships (tests/test_tsr_text_checks.py turns it on).
os.environ["TSR_TEXT_CHECKS"] = ""
# The reminder and digest producers stay off, as they ship, whatever the .env says: a tick in any
# test would otherwise read their tables. Their own tests turn them on (tests/test_outbox_*).
os.environ["EMAIL_DEADLINE_REMINDERS"] = ""
os.environ["EMAIL_MESSAGE_DIGESTS"] = ""
# Team chat stays off, as it ships, whatever the .env says: no application and no reminder posts.
# Its own tests set these on `settings` (tests/test_chat_*).
os.environ["DISCORD_CLIENT_ID"] = ""
os.environ["DISCORD_CLIENT_SECRET"] = ""
os.environ["CHAT_STATE_SECRET"] = ""
os.environ["CHAT_REMINDERS"] = ""

import jwt  # noqa: E402
import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from app.core import events  # noqa: E402
from app.core.request_context import _NameTheRequest  # noqa: E402
from app.limiter import limiter  # noqa: E402
from app.main import app  # noqa: E402

# app.main ends each line of the root logger's handlers with the request's id. pytest's own are among
# them by now, and ``caplog`` should hold what was logged (tests/test_request_log.py tests the ids).
for _handler in logging.getLogger().handlers:
    for _filter in [f for f in _handler.filters if isinstance(f, _NameTheRequest)]:
        _handler.removeFilter(_filter)

TEST_SECRET = os.environ["SUPABASE_JWT_SECRET"]


def make_token(
    sub: str | None = "user-abc",
    *,
    expired: bool = False,
    secret: Any = None,
    email: str | None = None,
    algorithm: str = "HS256",
    kid: str | None = None,
) -> str:
    """Mint a JWT that mimics Supabase's access token shape, signed HS256 with the test secret.

    ``email`` is the verified address Supabase puts in every email or OAuth user's token;
    pass it for the endpoints that read it (``/api/create-user``). ``sub=None`` leaves the
    user out. ``algorithm`` and ``secret`` sign it another way: a private key for ES256,
    ``""`` for an unsigned token. ``kid`` names the signing key in the header.
    """
    now = int(time.time())
    payload = {
        "iat": now - 60,
        "exp": (now - 120) if expired else (now + 3600),
        "aud": "authenticated",
        "role": "authenticated",
    }
    if sub is not None:
        payload["sub"] = sub
    if email is not None:
        payload["email"] = email
    return jwt.encode(
        payload,
        TEST_SECRET if secret is None else secret,
        algorithm=algorithm,
        headers={"kid": kid} if kid else None,
    )


def header_for(email: str | None = None, sub: str = "user-abc") -> dict[str, str]:
    """An Authorization header for ``sub``, with an email claim when supplied."""
    return {"Authorization": f"Bearer {make_token(sub=sub, email=email)}"}


@pytest.fixture
def clock(monkeypatch) -> Callable[[datetime], None]:
    """Set the instant read by the assignment and scheduling rules."""
    from app.assignments import deadlines

    def set_now(value: datetime) -> None:
        monkeypatch.setattr(deadlines, "now_utc", lambda: value)

    return set_now


@pytest.fixture
def client() -> TestClient:
    return TestClient(app)


@pytest.fixture(autouse=True)
def _no_records_of_refusals(request, monkeypatch):
    """Refusals are not recorded in ``events``, unless a test is marked ``records_refusals``.

    The record is one more round trip after the answer is decided. A test that counts a route's
    round trips or its events means the route's own, and a test with no fake database would try the
    network.
    """
    if request.node.get_closest_marker("records_refusals") is None:
        monkeypatch.setattr(events, "record_failed_request", lambda **_: None)


@pytest.fixture
def fresh_limits():
    """Start and end with every rate limit unspent, for a test whose requests count against one."""
    limiter.reset()
    yield
    limiter.reset()


@pytest.fixture
def valid_token() -> str:
    return make_token(sub="user-abc")


@pytest.fixture
def auth_header(valid_token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {valid_token}"}


#: The institution list every test starts from (see ``_known_institutions``).
UCSC_INSTITUTION = {
    "id": "00000000-0000-4000-8000-0000000000c5",
    "name": "UC Santa Cruz",
    "slug": "ucsc",
    "email_domains": ["ucsc.edu"],
    "timezone": "America/Los_Angeles",
}

# Contains a hex letter on purpose: some tests check that a differently-cased form of this id
# still matches, which an all-digit id ("1111...") could not exercise.
ISTINYE_INSTITUTION = {
    "id": "1a111111-1111-4111-8111-111111111111",
    "name": "İstinye University",
    "slug": "istinye",
    "email_domains": ["istinye.edu.tr"],
    "timezone": "Europe/Istanbul",
}


@pytest.fixture(autouse=True)
def _known_institutions(monkeypatch):
    """Serve a fixed institution list (UC Santa Cruz) from the in-process cache.

    ``load_institutions`` caches for minutes. Without this, whichever test ran first would
    decide what later tests see, and the first read in each test would cost a round trip that
    no budget expects. Tests of the loader itself call ``clear_institutions_cache()``.
    """
    from app.institutions import controller as institutions

    monkeypatch.setattr(institutions, "_cache", (float("inf"), [dict(UCSC_INSTITUTION)]))


@pytest.fixture
def with_istinye(monkeypatch):
    """Add İstinye (a non-``.edu`` school domain) to the cached institution list.

    For a test that needs an address at an institution's domain to count as a school email
    (``is_school_email``) without a real institutions-table round trip.
    """
    from app.institutions import controller as institutions

    monkeypatch.setattr(
        institutions,
        "_cache",
        (float("inf"), [dict(UCSC_INSTITUTION), dict(ISTINYE_INSTITUTION)]),
    )


#: A school on a fixed UTC-8 offset. ``Etc/GMT+8`` has no daylight-saving rules for a tzdata
#: release to change: the POSIX sign is inverted, so ``+8`` is eight hours behind UTC.
FIXED_SCHOOL = {
    "id": "00000000-0000-4000-8000-0000000000f8",
    "name": "Fixed Offset College",
    "slug": "fixed",
    "email_domains": ["fixed.example.edu"],
    "timezone": "Etc/GMT+8",
}


@pytest.fixture
def fixed_school(monkeypatch) -> dict:
    """Add ``FIXED_SCHOOL`` to the cached institution list and return its row.

    Point a class at it (``institution_id = fixed_school["id"]``) so the class's calendar days
    end at 08:00 UTC all year. Real zones stay in the tests of the daylight-saving arithmetic
    itself (``tests/test_assignment_deadlines.py``).
    """
    from app.institutions import controller as institutions

    cached = institutions._cache[1] if institutions._cache is not None else None
    rows = [dict(row) for row in (cached or [UCSC_INSTITUTION])]
    monkeypatch.setattr(institutions, "_cache", (float("inf"), [*rows, dict(FIXED_SCHOOL)]))
    return dict(FIXED_SCHOOL)
