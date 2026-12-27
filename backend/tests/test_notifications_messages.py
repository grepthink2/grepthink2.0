"""Message notifications reach TAs and instructors too (group channels), and reading a
conversation reads its notices."""

from __future__ import annotations

from datetime import UTC, datetime
from unittest.mock import patch

import pytest
from fastapi import HTTPException

from app.core.errors import DatabaseUnavailableError
from app.notifications import controller as notifications
from tests.conftest import header_for
from tests.fake_supabase import FakeSupabase


@patch("app.notifications.controller._upsert_unread_notification")
def test_notifies_non_students(upsert):
    from app.notifications.controller import notify_new_message

    notify_new_message(
        recipient_id="ta-1",
        sender_name="Alice A",
        conversation_id="conv-t",
        body="hello team",
    )
    upsert.assert_called_once()
    _, kwargs = upsert.call_args
    assert kwargs["user_id"] == "ta-1"
    assert kwargs["type"] == "message"
    assert kwargs["title"] == "New message from Alice A"


@pytest.mark.parametrize("sender_name", [None, ""])
@patch("app.notifications.controller._upsert_unread_notification")
def test_a_sender_without_a_name_is_someone(upsert, sender_name):
    from app.notifications.controller import notify_new_message

    notify_new_message(
        recipient_id="ta-1", sender_name=sender_name, conversation_id="conv-t", body="hi"
    )
    assert upsert.call_args.kwargs["title"] == "New message from Someone"


def test_message_notification_goes_through_the_core_db_client(monkeypatch):
    """notifications._client() reads the service client through app.core.db — the
    one point tests patch — so a client injected there receives the reads and writes."""
    fake = FakeSupabase(notifications=[])
    monkeypatch.setattr("app.core.db.service_client", fake, raising=False)
    from app.notifications.controller import notify_new_message

    notify_new_message(
        recipient_id="ta-1",
        sender_name="Alice A",
        conversation_id="conv-t",
        body="hello team",
    )
    [row] = fake.rows("notifications")
    assert {key: row.get(key) for key in ("user_id", "type", "title", "body", "entity_id")} == {
        "user_id": "ta-1",
        "type": "message",
        "title": "New message from Alice A",
        "body": "hello team",
        "entity_id": "conv-t",
    }


def test_notifications_answer_503_without_a_service_client(monkeypatch):
    """Unlike get_client(), notifications never fall back to the anon client."""
    monkeypatch.setattr("app.core.db.service_client", None, raising=False)
    from app.notifications.controller import mark_all_read

    with pytest.raises(HTTPException) as exc:
        mark_all_read("alice")
    assert (exc.value.status_code, exc.value.detail) == (503, "Service unavailable")


# --------------------------------------------- reading a conversation reads its notices

ME, FRIEND = "user-me", "user-friend"
NOW = datetime(2026, 10, 20, 18, 0, tzinfo=UTC)
EARLIER = "2026-10-19T09:00:00+00:00"


@pytest.fixture
def conversation_db(monkeypatch):
    """ME and FRIEND share conv-1. ME has an unread notice of it, and each other notice differs
    from that one in a single way."""

    def notice(name, **differs):
        same = {"user_id": ME, "type": "message", "entity_id": "conv-1", "read_at": None}
        return {"id": name, **same, **differs}

    fake = FakeSupabase(
        conversations=[{"id": "conv-1", "type": "dm", "user_a": ME, "user_b": FRIEND}],
        conversation_participants=[
            {"conversation_id": "conv-1", "user_id": uid, "role": "member"} for uid in (ME, FRIEND)
        ],
        notifications=[
            notice("mine"),
            notice("a friend's", user_id=FRIEND),
            notice("another conversation's", entity_id="conv-2"),
            notice("a mention", type="mention"),
            notice("already read", read_at=EARLIER),
        ],
        relations={("conversations", "projects"): ("project_id", "id", False)},
    )
    monkeypatch.setattr("app.core.db.service_client", fake)
    monkeypatch.setattr(notifications, "_now", lambda: NOW)
    return fake


def _read_conversation(client) -> int:
    path = "/api/messages/conversations/conv-1/read"
    return client.post(path, headers=header_for(sub=ME)).status_code


def test_reading_a_conversation_reads_its_message_notices_only(conversation_db, client):
    assert _read_conversation(client) == 204
    assert {n["id"]: n["read_at"] for n in conversation_db.rows("notifications")} == {
        "mine": NOW.isoformat(),
        "a friend's": None,
        "another conversation's": None,
        "a mention": None,
        "already read": EARLIER,
    }


def test_a_conversation_is_read_even_when_its_notices_cannot_be(
    conversation_db, client, monkeypatch
):
    table = conversation_db.table

    def table_without_notifications(name):
        if name == "notifications":
            raise DatabaseUnavailableError(operation="write", target=name)
        return table(name)

    monkeypatch.setattr(conversation_db, "table", table_without_notifications)
    conversation_db.rows("conversation_reads").append(
        {"conversation_id": "conv-1", "user_id": ME, "last_read_at": EARLIER}
    )
    assert _read_conversation(client) == 204
    [marker] = conversation_db.rows("conversation_reads")
    assert marker["last_read_at"] > EARLIER
