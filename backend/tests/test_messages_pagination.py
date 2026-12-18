"""Keyset pagination for thread history."""

from __future__ import annotations

from unittest.mock import MagicMock, patch

import pytest
from fastapi import HTTPException

#: A message id as Postgres returns it (messages.id is a uuid).
MSG_ID = "0f8c1a2b-3c4d-4e5f-8a9b-0c1d2e3f4a5b"


def _msg_id(i: int) -> str:
    return f"00000000-0000-4000-8000-{i:012d}"


def _msgs(n, start=0):
    return [
        {
            "id": _msg_id(i),
            "sender_id": "alice",
            "body": f"b{i}",
            "created_at": f"2026-07-10T00:00:{59 - i:02d}+00:00",
        }
        for i in range(start, start + n)
    ]


def _page_query(client):
    """The mocked chain list_messages ends with: order, order, limit, execute."""
    q = client.table.return_value.select.return_value.eq.return_value
    return q.order.return_value.order.return_value.limit


@patch("app.messages.controller._require_participant")
@patch("app.core.db.service_client")
def test_a_page_with_older_history_returns_a_cursor(client, _auth):
    """One row more than the page is read; when it comes back, the page has a cursor at its
    last message, and the extra row is not part of the page."""
    from app.messages.controller import list_messages

    rows = _msgs(51)
    _page_query(client).return_value.execute.return_value = MagicMock(data=rows)
    result = list_messages(conversation_id="c1", caller_id="alice")
    assert result["messages"] == rows[:50]
    last = rows[49]
    assert result["next_cursor"] == f"{last['created_at']}|{last['id']}"
    _page_query(client).assert_called_once_with(51)


@patch("app.messages.controller._require_participant")
@patch("app.core.db.service_client")
def test_a_page_that_ends_at_the_oldest_message_has_no_cursor(client, _auth):
    """Exactly ``limit`` rows and nothing older: no cursor, so no empty page is fetched next."""
    from app.messages.controller import list_messages

    rows = _msgs(50)
    _page_query(client).return_value.execute.return_value = MagicMock(data=rows)
    result = list_messages(conversation_id="c1", caller_id="alice")
    assert result == {"messages": rows, "next_cursor": None}


@patch("app.messages.controller._require_participant")
@patch("app.core.db.service_client")
def test_short_page_has_no_cursor(client, _auth):
    from app.messages.controller import list_messages

    _page_query(client).return_value.execute.return_value = MagicMock(data=_msgs(3))
    result = list_messages(conversation_id="c1", caller_id="alice")
    assert result["next_cursor"] is None


@pytest.mark.parametrize(
    ("before", "instant", "message_id"),
    [
        pytest.param(
            f"2026-07-10T00:00:30+00:00|{MSG_ID}",
            "2026-07-10T00:00:30+00:00",
            MSG_ID,
            id="as-a-page-returns-it",
        ),
        pytest.param(
            f"2026-07-10T00:00:30.123456+00:00|{MSG_ID}",
            "2026-07-10T00:00:30.123456+00:00",
            MSG_ID,
            id="fractional-seconds",
        ),
        pytest.param(
            f"2026-07-09T17:00:30-07:00|{MSG_ID.upper()}",
            "2026-07-09T17:00:30-07:00",
            MSG_ID,
            id="another-offset-and-an-upper-case-id",
        ),
    ],
)
@patch("app.messages.controller._require_participant")
@patch("app.core.db.service_client")
def test_before_cursor_applies_keyset_filter(client, _auth, before, instant, message_id):
    """The instant is quoted in the filter, so its dot and colons are part of the value."""
    from app.messages.controller import list_messages

    q = client.table.return_value.select.return_value.eq.return_value
    chain = q.or_.return_value
    chain.order.return_value.order.return_value.limit.return_value.execute.return_value = MagicMock(
        data=[]
    )
    list_messages(conversation_id="c1", caller_id="alice", before=before)
    q.or_.assert_called_once_with(
        f'created_at.lt."{instant}",and(created_at.eq."{instant}",id.lt.{message_id})'
    )


@pytest.mark.parametrize(
    "before",
    [
        pytest.param("not-a-cursor", id="no-separator"),
        pytest.param(f"|{MSG_ID}", id="no-instant"),
        pytest.param("2026-07-10T00:00:30+00:00|", id="no-id"),
        pytest.param("2026-07-10T00:00:30+00:00|m29", id="id-not-a-uuid"),
        pytest.param(f"2026-07-10T00:00:30|{MSG_ID}", id="instant-without-an-offset"),
        pytest.param(f"2026-13-45T99:99:99+00:00|{MSG_ID}", id="instant-out-of-range"),
        pytest.param(f"2026-07-10T00:00:30+00:00,id.gt.0|{MSG_ID}", id="filter-in-the-instant"),
        pytest.param("2026-07-10T00:00:30+00:00|m29),or(1.eq.1", id="filter-in-the-id"),
        pytest.param(f"2026-07-10T00:00:30+00:00|{MSG_ID}|x", id="a-third-part"),
    ],
)
def test_malformed_cursor_400(before):
    """A cursor that is not '<instant with offset>|<uuid>' is refused before any query, so
    nothing of it reaches the filter and Postgres never sees a value it cannot parse."""
    from app.messages.controller import list_messages

    with (
        patch("app.messages.controller._require_participant"),
        patch("app.messages.controller.get_client") as get_client,
        pytest.raises(HTTPException) as exc,
    ):
        list_messages(conversation_id="c1", caller_id="alice", before=before)
    assert (exc.value.status_code, exc.value.detail) == (400, "Malformed cursor")
    get_client.assert_not_called()


@pytest.mark.parametrize(("asked", "used"), [(500, 100), (0, 1)], ids=["too high", "too low"])
@patch("app.messages.controller._require_participant")
@patch("app.core.db.service_client")
def test_limit_is_clamped_to_1_through_100(client, _auth, asked, used):
    """The page is clamped; one row more than it is read to tell whether older history exists."""
    from app.messages.controller import list_messages

    _page_query(client).return_value.execute.return_value = MagicMock(data=[])
    list_messages(conversation_id="c1", caller_id="alice", limit=asked)
    _page_query(client).assert_called_once_with(used + 1)
