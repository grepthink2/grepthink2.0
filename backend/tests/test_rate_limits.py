"""Rate limits on signed-in routes count people, and a refusal is one the web app can show.

Every request here comes from one address (TestClient's), as a class on campus Wi-Fi can.
"""

from __future__ import annotations

from unittest.mock import patch

import pytest

from tests.conftest import header_for, make_token
from tests.fake_supabase import FakeSupabase

pytestmark = pytest.mark.usefixtures("fresh_limits")

ANN, BO = "user-ann", "user-bo"


@pytest.fixture
def db(monkeypatch) -> FakeSupabase:
    """Two classmates back from a Google sign-up, with their roles still to choose."""
    fake = FakeSupabase(
        profiles=[
            {
                "id": person,
                "email": f"{person}@gmail.com",
                "edu_email": None,
                "role": None,
                "created_at": "2020-01-01T00:00:00+00:00",
            }
            for person in (ANN, BO)
        ]
    )
    monkeypatch.setattr("app.core.db.service_client", fake, raising=False)
    return fake


def _create_user(client, person: str):
    email = f"{person}@gmail.com"
    return client.post(
        "/api/create-user",
        headers=header_for(email, sub=person),
        json={"email": email, "userId": person, "userType": "student"},
    )


def test_create_user_refuses_one_persons_21st_call_and_not_a_classmates_first(client, db):
    # The role is chosen once, so the calls after the first answer 409; they count all the same.
    spent = [_create_user(client, ANN).status_code for _ in range(21)]

    assert spent == [200] + [409] * 19 + [429]
    assert _create_user(client, BO).status_code == 200


@patch("app.messages.views.controller.send_message")
def test_send_message_refuses_one_persons_31st_and_not_a_classmates_first(send, client):
    send.return_value = {
        "conversation_id": "conv-1",
        "message": {
            "id": "m-1",
            "conversation_id": "conv-1",
            "sender_id": ANN,
            "body": "hi",
            "created_at": "2026-07-09T00:00:00+00:00",
        },
    }

    def post(person: str) -> int:
        body = {"conversation_id": "conv-1", "body": "hi"}
        return client.post("/api/messages", headers=header_for(sub=person), json=body).status_code

    first = post(ANN)
    assert first < 300
    assert [post(ANN) for _ in range(30)] == [first] * 29 + [429]
    assert post(BO) == first


@pytest.mark.parametrize(
    ("path", "allowed"),
    [
        ("/api/login-check", 120),
        ("/api/analytics/scope", 30),
        ("/api/analytics/dashboard?institution_id=00000000-0000-4000-8000-0000000000c5", 30),
    ],
)
def test_the_other_signed_in_routes_count_per_person_too(client, db, path, allowed):
    spent = [client.get(path, headers=header_for(sub=ANN)).status_code for _ in range(allowed + 1)]

    assert 429 not in spent[:-1] and spent[-1] == 429
    assert client.get(path, headers=header_for(sub=BO)).status_code != 429


def test_a_false_token_answers_401_and_spends_nobodys_calls(client, db):
    forged = {
        "Authorization": f"Bearer {make_token(sub=ANN, secret='another-secret-that-is-long-enough')}"
    }

    answers = {
        client.post("/api/create-user", headers=forged, json={}).status_code for _ in range(25)
    }

    assert answers == {401}
    assert _create_user(client, ANN).status_code == 200


def test_a_refusal_says_what_to_do_and_when(client, db):
    for _ in range(20):
        _create_user(client, ANN)

    refused = _create_user(client, ANN)

    assert refused.status_code == 429
    assert refused.json() == {
        "detail": "Too many requests. Please wait a minute and try again.",
        "code": "rate_limited",
    }
    assert refused.headers["Retry-After"] == "60"
