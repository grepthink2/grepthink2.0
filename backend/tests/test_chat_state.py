"""The signed ``state`` of an install (``app.chat.state``): with which service, who started it, for
which team, and until when."""

from __future__ import annotations

import base64
from datetime import UTC, datetime, timedelta

import pytest

from app.chat import state
from app.config import settings

USER = "30000000-0000-0000-0000-000000000001"
PROJECT = "d0000000-0000-0000-0000-000000000001"
NOW = datetime(2026, 10, 19, 17, 0, tzinfo=UTC)


@pytest.fixture(autouse=True)
def _key(monkeypatch):
    monkeypatch.setattr(settings, "CHAT_STATE_SECRET", "a-state-secret-for-tests")


def test_a_state_reads_back_as_its_service_user_and_team():
    value = state.make_state("discord", USER, PROJECT, NOW)

    assert state.read_state(value, NOW) == ("discord", USER, PROJECT)
    assert state.read_state(value, NOW + state.TTL - timedelta(seconds=1)) == (
        "discord",
        USER,
        PROJECT,
    )


def test_a_state_is_two_url_safe_parts_and_shows_no_key():
    value = state.make_state("discord", USER, PROJECT, NOW)

    body, dot, signature = value.partition(".")
    assert dot and body and signature
    assert set(value) <= set("ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_.")
    assert "a-state-secret-for-tests" not in value


def test_ten_minutes_later_it_is_expired():
    value = state.make_state("discord", USER, PROJECT, NOW)

    assert state.TTL.total_seconds() == 600
    assert state.read_state(value, NOW + state.TTL) is None
    assert state.read_state(value, NOW + timedelta(days=1)) is None


def test_a_changed_byte_is_refused():
    value = state.make_state("discord", USER, PROJECT, NOW)
    body, _, signature = value.partition(".")

    other_body = state.make_state(
        "discord", USER, "d0000000-0000-0000-0000-000000000002", NOW
    ).partition(".")[0]
    assert state.read_state(f"{other_body}.{signature}", NOW) is None
    flipped = ("A" if signature[0] != "A" else "B") + signature[1:]
    assert state.read_state(f"{body}.{flipped}", NOW) is None


def test_a_later_expiry_cannot_be_written_in():
    value = state.make_state("discord", USER, PROJECT, NOW)
    _, _, signature = value.partition(".")
    later = int((NOW + timedelta(days=365)).timestamp())
    forged = (
        base64.urlsafe_b64encode(f"discord:{USER}:{PROJECT}:{later}".encode()).decode().rstrip("=")
    )

    assert state.read_state(f"{forged}.{signature}", NOW) is None


def test_another_key_reads_nothing(monkeypatch):
    value = state.make_state("discord", USER, PROJECT, NOW)

    monkeypatch.setattr(settings, "CHAT_STATE_SECRET", "another-secret")
    assert state.read_state(value, NOW) is None


def test_the_key_falls_back_on_one_derived_from_the_jwt_secret(monkeypatch):
    monkeypatch.setattr(settings, "CHAT_STATE_SECRET", "")
    monkeypatch.setattr(settings, "SUPABASE_JWT_SECRET", "a-jwt-secret")
    value = state.make_state("discord", USER, PROJECT, NOW)

    assert state.read_state(value, NOW) == ("discord", USER, PROJECT)
    monkeypatch.setattr(settings, "SUPABASE_JWT_SECRET", "another-jwt-secret")
    assert state.read_state(value, NOW) is None


def test_no_key_makes_and_reads_nothing(monkeypatch):
    value = state.make_state("discord", USER, PROJECT, NOW)
    monkeypatch.setattr(settings, "CHAT_STATE_SECRET", "")
    monkeypatch.setattr(settings, "SUPABASE_JWT_SECRET", "")

    assert state.make_state("discord", USER, PROJECT, NOW) is None
    assert state.read_state(value, NOW) is None


@pytest.mark.parametrize(
    "value",
    [None, 5, b"abc.def", "", ".", "abc", "abc.", ".abc", "a.b.c", "not base64!.sig", "é.é"],
)
def test_what_is_not_a_state_reads_as_none(value):
    assert state.read_state(value, NOW) is None


def test_a_signed_body_of_the_wrong_shape_reads_as_none():
    # Signed with the right key, but not "provider:user:project:expiry".
    key = state._signing_key()
    later = int((NOW + timedelta(minutes=5)).timestamp())
    for text in (
        "only-one-part",
        f"discord:{USER}:{PROJECT}:soon",
        f"{USER}:{PROJECT}:{later}",
        f":{USER}:{PROJECT}:{later}",
    ):
        body = base64.urlsafe_b64encode(text.encode()).decode().rstrip("=")
        assert state.read_state(f"{body}.{state._signature(key, body)}", NOW) is None


def test_the_service_cannot_be_swapped():
    value = state.make_state("discord", USER, PROJECT, NOW)
    other = state.make_state("slack", USER, PROJECT, NOW)
    signature = value.partition(".")[2]

    assert state.read_state(other, NOW) == ("slack", USER, PROJECT)
    assert state.read_state(f"{other.partition('.')[0]}.{signature}", NOW) is None


def test_a_state_signed_for_a_discord_only_install_no_longer_reads():
    # The shape and the label before a state named its service.
    import hashlib
    import hmac

    later = int((NOW + timedelta(minutes=5)).timestamp())
    body = base64.urlsafe_b64encode(f"{USER}:{PROJECT}:{later}".encode()).decode().rstrip("=")
    digest = hmac.new(
        b"a-state-secret-for-tests", f"discord-state:v1:{body}".encode(), hashlib.sha256
    ).digest()
    signature = base64.urlsafe_b64encode(digest).decode().rstrip("=")

    assert state.read_state(f"{body}.{signature}", NOW) is None
