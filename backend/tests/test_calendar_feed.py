"""The calendar subscription link: its token, and the signed-in routes that turn it on, reset it
and turn it off (``app/calendar_feed``). What the feed holds is in tests/test_calendar_feed_ics.py.
"""

from __future__ import annotations

import re
from datetime import UTC, datetime

import pytest
from fastapi.testclient import TestClient

from app.assignments import deadlines
from app.calendar_feed import controller as feed
from app.config import settings
from app.limiter import limiter
from app.main import app
from tests.conftest import make_token
from tests.fake_supabase import FakeSupabase

USER = "3a000000-0000-4000-8000-000000000001"
OTHER = "3a000000-0000-4000-8000-000000000002"
NOW = datetime(2026, 11, 10, 20, tzinfo=UTC)
PATH = re.compile(r"/api/calendar/([0-9a-f-]{36})\.([A-Za-z0-9_-]{43})\.ics")


@pytest.fixture
def db(monkeypatch):
    fake = FakeSupabase(
        relations={("class_enrollments", "classes"): ("class_id", "id", False)},
        calendar_feeds=[],
        classes=[],
        class_enrollments=[],
    )
    monkeypatch.setattr("app.core.db.service_client", fake, raising=False)
    monkeypatch.setattr(deadlines, "now_utc", lambda: NOW)
    monkeypatch.setattr(settings, "CALENDAR_FEED_SECRET", "")
    limiter.reset()
    yield fake
    limiter.reset()


@pytest.fixture
def client():
    return TestClient(app)


def _auth(user: str = USER) -> dict[str, str]:
    return {"Authorization": f"Bearer {make_token(sub=user)}"}


# ------------------------------------------------------------------- tokens ----


def test_a_token_verifies_with_its_own_nonce_only(db):
    token = feed.make_token(USER, "nonce-one")
    assert token.startswith(f"{USER}.")
    assert feed.token_user(token) == USER
    assert feed.verify_token(token, "nonce-one")
    assert not feed.verify_token(token, "nonce-two")
    assert not feed.verify_token(token, None)


@pytest.mark.parametrize(
    "tamper",
    [
        lambda t: t[:-1] + ("A" if t[-1] != "A" else "B"),  # one character of the signature
        lambda t: t[:-4],  # truncated
        lambda t: t.split(".")[0],  # no signature
        lambda t: t.split(".")[0] + ".",  # an empty signature
        lambda t: t.upper(),  # the user id spelled another way
        lambda t: OTHER + "." + t.split(".")[1],  # another user's id
        lambda t: t + ".extra",
        lambda t: t[:-1] + "é",  # not ASCII
        lambda t: "",
    ],
)
def test_a_tampered_or_truncated_token_does_not_verify(db, tamper):
    token = feed.make_token(USER, "nonce-one")
    assert not feed.verify_token(tamper(token), "nonce-one")


def test_tokens_are_signed_with_the_feed_secret_when_one_is_set(db, monkeypatch):
    derived = feed.make_token(USER, "n")
    monkeypatch.setattr(settings, "CALENDAR_FEED_SECRET", "a-separate-calendar-feed-secret")
    assert feed.make_token(USER, "n") != derived
    assert not feed.verify_token(derived, "n")


def test_no_key_makes_no_token(db, monkeypatch):
    monkeypatch.setattr(settings, "SUPABASE_JWT_SECRET", "")
    assert feed.make_token(USER, "n") is None
    assert feed.token_user(f"{USER}.abc") == USER  # well formed, though nothing can verify it
    assert not feed.verify_token(f"{USER}.abc", "n")


# ---------------------------------------------------------- account routes ----


def test_the_link_is_off_until_it_is_created(db, client):
    response = client.get("/api/calendar/feed", headers=_auth())
    assert response.status_code == 200
    assert response.json() == {"enabled": False, "path": None, "last_fetched_at": None}
    assert db.executes == 1


def test_creating_the_link_answers_its_path_and_the_feed_answers_it(db, client):
    created = client.post("/api/calendar/feed", headers=_auth())
    assert created.status_code == 200
    body = created.json()
    assert body["enabled"] is True and body["last_fetched_at"] is None
    match = PATH.fullmatch(body["path"])
    assert match and match.group(1) == USER
    assert db.executes == 1
    assert client.get("/api/calendar/feed", headers=_auth()).json() == body

    response = client.get(body["path"])
    assert response.status_code == 200
    assert response.text.startswith("BEGIN:VCALENDAR\r\n")


def test_a_reset_gives_a_new_link_and_the_old_one_stops_working(db, client):
    old = client.post("/api/calendar/feed", headers=_auth()).json()["path"]
    new = client.post("/api/calendar/feed", headers=_auth()).json()["path"]
    assert new != old
    assert len(db.rows("calendar_feeds")) == 1
    assert client.get(old).status_code == 404
    assert client.get(new).status_code == 200


def test_a_reset_clears_when_the_feed_was_last_checked(db, client):
    path = client.post("/api/calendar/feed", headers=_auth()).json()["path"]
    client.get(path)
    assert client.get("/api/calendar/feed", headers=_auth()).json()["last_fetched_at"]
    client.post("/api/calendar/feed", headers=_auth())
    assert client.get("/api/calendar/feed", headers=_auth()).json()["last_fetched_at"] is None


def test_turning_the_link_off_kills_it(db, client):
    path = client.post("/api/calendar/feed", headers=_auth()).json()["path"]
    response = client.delete("/api/calendar/feed", headers=_auth())
    assert response.status_code == 204
    assert db.rows("calendar_feeds") == []
    assert client.get("/api/calendar/feed", headers=_auth()).json()["enabled"] is False
    assert client.get(path).status_code == 404
    # Off already: nothing to do, and no error.
    assert client.delete("/api/calendar/feed", headers=_auth()).status_code == 204


def test_each_person_has_their_own_link(db, client):
    mine = client.post("/api/calendar/feed", headers=_auth(USER)).json()["path"]
    theirs = client.post("/api/calendar/feed", headers=_auth(OTHER)).json()["path"]
    client.delete("/api/calendar/feed", headers=_auth(OTHER))
    assert client.get(mine).status_code == 200
    assert client.get(theirs).status_code == 404


def test_the_routes_that_answer_the_link_are_never_cached(db, client):
    for response in (
        client.get("/api/calendar/feed", headers=_auth()),
        client.post("/api/calendar/feed", headers=_auth()),
        client.delete("/api/calendar/feed", headers=_auth()),
    ):
        assert response.headers["cache-control"] == "no-store"


def test_without_a_key_the_link_cannot_be_created(db, client, monkeypatch):
    # The sign-in still verifies: only the feed has no key.
    monkeypatch.setattr(feed, "_signing_key", lambda: None)
    response = client.post("/api/calendar/feed", headers=_auth())
    assert response.status_code == 503
    assert response.json()["detail"] == feed.NOT_AVAILABLE
    assert db.rows("calendar_feeds") == []
