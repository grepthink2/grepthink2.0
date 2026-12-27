"""
Tests for the auth dependency layer in ``app.dependencies``.

These tests exercise the dependency contract end-to-end through the real
FastAPI app so we catch regressions in the "dependency -> view -> response"
wiring, not just the dependency in isolation.

``/api/login-check`` is the simplest view that uses ``require_user``, so we
use it as a probe for every positive/negative case around missing headers,
malformed headers, bad signatures, and expired tokens.
"""

from __future__ import annotations

from unittest.mock import patch

import pytest
from cryptography.hazmat.primitives.asymmetric import ec
from fastapi.testclient import TestClient
from jwt import PyJWK, PyJWKClient, PyJWKClientConnectionError
from jwt.algorithms import ECAlgorithm

from app import dependencies
from tests.conftest import make_token
from tests.fake_supabase import FakeSupabase


@pytest.fixture
def login_db(monkeypatch) -> FakeSupabase:
    """What login-check uses once a token has passed: the caller's role, stubbed, and a client
    that takes the login event. A refused request reaches neither."""
    fake = FakeSupabase(events=[])
    monkeypatch.setattr("app.core.db.service_client", fake)
    monkeypatch.setattr("app.auth.views.get_user_role", lambda _user_id: "student")
    return fake


class TestRequireUser:
    """Covers require_user → verify_supabase_token via /api/login-check."""

    @pytest.mark.parametrize(
        ("authorization", "detail"),
        [
            (None, "Authentication required"),
            ("Basic abc", None),
            ("Bearer ", None),
            (
                lambda: f"Bearer {make_token(sub='user-xyz', secret='wrong-secret')}",
                "Invalid authentication token",
            ),
            (lambda: f"Bearer {make_token(sub='user-xyz', expired=True)}", None),
        ],
        ids=["no header", "not a bearer scheme", "empty bearer", "wrong signature", "expired"],
    )
    def test_anything_but_a_valid_bearer_token_answers_401(
        self, client: TestClient, authorization, detail
    ):
        value = authorization() if callable(authorization) else authorization
        r = client.get(
            "/api/login-check", headers={"Authorization": value} if value is not None else {}
        )

        assert r.status_code == 401
        if detail:
            assert r.json()["detail"] == detail

    def test_valid_token_returns_user_id(self, client: TestClient, auth_header, login_db):
        r = client.get("/api/login-check", headers=auth_header)
        assert r.status_code == 200
        body = r.json()
        assert body["user_id"] == "user-abc"
        assert "Hello user-abc" in body["message"]


# ------------------------------------------- tokens signed with the project's ES256 key

KEY = ec.generate_private_key(ec.SECP256R1())
OTHER_KEY = ec.generate_private_key(ec.SECP256R1())
KID = "project-key"
#: How Supabase signs. Every token here names the project's key, a forged one too.
ES256 = {"algorithm": "ES256", "secret": KEY, "kid": KID}


def _jwk(key) -> dict:
    """``key``'s public half, as the project's key server lists it."""
    return {**ECAlgorithm.to_jwk(key.public_key(), as_dict=True), "kid": KID, "alg": "ES256"}


class _KeyServer(PyJWKClient):
    """The project's key server without its network call: it lists ``key``, or is down (``None``)."""

    def __init__(self, key):
        super().__init__("https://keys.invalid/jwks.json")
        self._key = key

    def fetch_data(self):
        if self._key is None:
            raise PyJWKClientConnectionError("unreachable")
        return {"keys": [_jwk(self._key)]}


def _login_check(monkeypatch, client, token: dict, *, served, static=None):
    """login-check's answer to ``make_token(**token)``, with the key server listing ``served`` and
    ``static`` as ``SUPABASE_JWK_JSON``."""
    monkeypatch.setattr(dependencies, "_jwks_client", _KeyServer(served))
    static_jwk = PyJWK.from_dict(_jwk(static)) if static else None
    monkeypatch.setattr(dependencies, "_static_jwk", static_jwk)
    headers = {"Authorization": f"Bearer {make_token(**token)}"}
    return client.get("/api/login-check", headers=headers)


@pytest.mark.parametrize(
    ("served", "static"),
    [(KEY, None), (None, KEY), (KEY, OTHER_KEY)],
    ids=["key server", "static key, the key server down", "key server, not an outdated static key"],
)
def test_an_es256_token_is_checked_with_the_projects_key(
    monkeypatch, client, login_db, served, static
):
    token = {**ES256, "sub": "user-xyz"}
    r = _login_check(monkeypatch, client, token, served=served, static=static)
    assert r.status_code == 200
    assert r.json()["user_id"] == "user-xyz"


@pytest.mark.filterwarnings("ignore::jwt.InsecureKeyLengthWarning")
@pytest.mark.parametrize(
    ("served", "static", "token"),
    [
        (KEY, None, {**ES256, "expired": True}),
        (KEY, None, {**ES256, "secret": OTHER_KEY}),
        (None, OTHER_KEY, ES256),
        (None, None, ES256),
        (KEY, None, {**ES256, "sub": None}),
        (KEY, None, {"algorithm": "HS384"}),
        (KEY, None, {"algorithm": "none", "secret": ""}),
    ],
    ids=[
        "expired",
        "another key",
        "another key than the static one",
        "no key to check it with",
        "no user",
        "HS384 with our own secret",
        "unsigned",
    ],
)
def test_a_token_that_proves_nothing_answers_401(
    monkeypatch, client, login_db, served, static, token
):
    r = _login_check(monkeypatch, client, token, served=served, static=static)
    assert (r.status_code, r.json().get("detail")) == (401, "Invalid authentication token")
    assert login_db.queries == []


class TestRequireInstructor:
    """Covers require_instructor via /api/classes (POST) which requires it. Its refusal of
    any other account role is pinned in test_authz_status_policy.py, and through this route
    in test_class_scoped_roles.py."""

    @patch("app.classes.controller.create_class")
    @patch("app.auth.controller.get_user_role")
    def test_instructor_can_create_class(
        self,
        mock_get_role,
        mock_create_class,
        client: TestClient,
        auth_header,
    ):
        mock_get_role.return_value = "instructor"
        mock_create_class.return_value = {"id": "cls-1", "name": "115C"}
        r = client.post(
            "/api/classes",
            headers=auth_header,
            json={
                "name": "115C",
                "description": "Soft Eng",
                "term": "Spring",
                "start_date": "2026-04-01",
                "sprint_count": 5,
                "sprint_frequency": "biweekly",
            },
        )
        assert r.status_code == 200
        assert r.json() == {"id": "cls-1", "name": "115C"}
        mock_create_class.assert_called_once()


def test_login_check_records_a_login_event(client, auth_header, monkeypatch):
    fake = FakeSupabase(profiles=[{"id": "user-abc", "role": "student"}], events=[])
    monkeypatch.setattr("app.core.db.service_client", fake, raising=False)
    from app.auth.controller import invalidate_user_role

    invalidate_user_role("user-abc")
    r = client.get("/api/login-check", headers=auth_header)
    assert r.status_code == 200
    assert [(e["kind"], e["actor_id"]) for e in fake.rows("events")] == [("login", "user-abc")]


def test_login_check_records_nothing_before_the_profile_exists(client, auth_header, monkeypatch):
    # A first sign-in reaches login-check before POST /api/create-user has made the profiles row;
    # events.actor_id references profiles(id), so recording then would only log a warning.
    fake = FakeSupabase(profiles=[], events=[])
    monkeypatch.setattr("app.core.db.service_client", fake, raising=False)
    from app.auth.controller import invalidate_user_role

    invalidate_user_role("user-abc")
    r = client.get("/api/login-check", headers=auth_header)
    assert r.status_code == 200 and r.json()["role"] is None
    assert fake.rows("events") == []
