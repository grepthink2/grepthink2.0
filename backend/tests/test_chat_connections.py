"""Connecting a team to a chat channel: the routes under ``/api/projects/{id}/chat`` and
``POST /api/chat/connections``.

Every route is for a member of the team: 404 for no such team, 403 for anyone else, the class
instructor and the team's TA included. Discord is mocked
(``tests.chat_support.Discord``), and a stub stands for a second service where one is needed.
"""

from __future__ import annotations

import json
import logging
from datetime import UTC, datetime, timedelta

import httpx2
import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient

from app.chat import controller, state
from app.chat.providers.base import PostResult
from app.config import settings
from app.core import authz
from app.limiter import limiter
from tests.chat_support import (
    CHANNEL,
    CLASS,
    CODE,
    GUILD,
    INSTR,
    MEMBER,
    MEMBER_NULL_ROLE,
    NO_SUCH_PROJECT,
    OLD_WEBHOOK_ID,
    OLD_WEBHOOK_TOKEN,
    OTHER,
    OTHER_CHANNEL,
    OUTSIDER,
    P1,
    P2,
    STUB_CHANNEL,
    STUB_SECRET,
    TA1,
    WEBHOOK_ID,
    WEBHOOK_TOKEN,
    Discord,
    connection,
    register_stub,
    stub_connection,
)
from tests.conftest import header_for
from tests.fake_supabase import FakeSupabase

NOW = datetime(2026, 10, 19, 17, 0, tzinfo=UTC)
ALL_ON = {
    "ta_meetings": True,
    "team_meetings": True,
    "final_review": True,
    "deadlines": True,
    "sprints": True,
}
NOT_CONNECTED = {
    "provider": "discord",
    "project_id": P1,
    "connected": False,
    "state": None,
    "sending": False,
    "channel_url": None,
    "connected_at": None,
    "toggles": ALL_ON,
}
STATE_EXPIRED = "This link has expired. Start again from your team's page."


NOT_ACCEPTED = "Discord did not accept the connection. Start again from your team's page."


@pytest.fixture(autouse=True)
def _settings(monkeypatch):
    monkeypatch.setattr(settings, "DISCORD_CLIENT_ID", "client-123")
    monkeypatch.setattr(settings, "DISCORD_CLIENT_SECRET", "client-secret-456")
    monkeypatch.setattr(settings, "CHAT_STATE_SECRET", "a-state-secret-for-tests")
    monkeypatch.setattr(settings, "CHAT_REMINDERS", frozenset())
    monkeypatch.setattr(settings, "FRONTEND_URL", "https://app.example.org")
    monkeypatch.setattr("app.assignments.deadlines.now_utc", lambda: NOW)
    limiter.reset()
    yield
    limiter.reset()


@pytest.fixture
def db(monkeypatch):
    """P1 has two members (one with no role) and P2 one. Neither is connected."""
    fake = FakeSupabase(
        classes=[{"id": CLASS, "created_by": INSTR}],
        projects=[
            {"id": P1, "class_id": CLASS, "name": "Alpha", "assigned_ta_id": TA1},
            {"id": P2, "class_id": CLASS, "name": "Beta", "assigned_ta_id": None},
        ],
        project_members=[
            {"project_id": P1, "user_id": MEMBER, "role": "member"},
            {"project_id": P1, "user_id": MEMBER_NULL_ROLE, "role": None},
            {"project_id": P2, "user_id": OTHER, "role": "product owner"},
        ],
        chat_connections=[],
        chat_posts=[],
        events=[],
    )
    monkeypatch.setattr("app.core.db.service_client", fake, raising=False)
    return fake


@pytest.fixture
def discord(monkeypatch) -> Discord:
    return Discord(monkeypatch)


def _row(db: FakeSupabase, project_id: str = P1, provider: str = "discord") -> dict | None:
    return next(
        (
            r
            for r in db.rows("chat_connections")
            if (r["project_id"], r["provider"]) == (project_id, provider)
        ),
        None,
    )


def _state(
    user_id: str = MEMBER, project_id: str = P1, at: datetime = NOW, provider: str = "discord"
) -> str:
    return state.make_state(provider, user_id, project_id, at)


#: Every route for one team, as (method, path, body).
def _team_routes(project_id: str, provider: str = "discord") -> list[tuple[str, str, dict | None]]:
    base = f"/api/projects/{project_id}/chat/{provider}"
    return [
        ("get", f"/api/projects/{project_id}/chat", None),
        ("post", f"{base}/authorize", None),
        ("patch", base, {"toggles": {"deadlines": False}}),
        ("delete", base, None),
        ("post", f"{base}/test", None),
    ]


def _call(client: TestClient, method: str, path: str, body: dict | None, user_id: str):
    kwargs = {"headers": header_for(sub=user_id)}
    if body is not None:
        kwargs["json"] = body
    return getattr(client, method)(path, **kwargs)


# ------------------------------------------------------------- who may ----


@pytest.mark.parametrize(("method", "path", "body"), _team_routes(NO_SUCH_PROJECT))
def test_no_such_team_is_404(client: TestClient, db, discord, method, path, body):
    response = _call(client, method, path, body, MEMBER)

    assert response.status_code == 404
    assert response.json()["detail"] == authz.PROJECT_NOT_FOUND
    assert discord.requests == []


@pytest.mark.parametrize("user_id", [OUTSIDER, OTHER, INSTR, TA1])
@pytest.mark.parametrize(("method", "path", "body"), _team_routes(P1))
def test_anyone_not_on_the_team_is_403_staff_included(
    client: TestClient, db, discord, user_id, method, path, body
):
    db.rows("chat_connections").append(connection())
    before = json.dumps(db.store, sort_keys=True, default=str)

    response = _call(client, method, path, body, user_id)

    assert response.status_code == 403
    assert response.json()["detail"] == authz.NOT_PROJECT_MEMBER
    assert json.dumps(db.store, sort_keys=True, default=str) == before
    assert discord.requests == []


def test_a_member_whose_role_is_null_is_a_member(client: TestClient, db):
    response = client.get(f"/api/projects/{P1}/chat", headers=header_for(sub=MEMBER_NULL_ROLE))

    assert response.status_code == 200


@pytest.mark.parametrize("unset", ["DISCORD_CLIENT_ID", "DISCORD_CLIENT_SECRET"])
def test_every_route_is_404_while_the_application_is_not_set(
    client: TestClient, db, discord, monkeypatch, unset
):
    monkeypatch.setattr(settings, unset, "")
    db.rows("chat_connections").append(connection())
    routes = [
        *_team_routes(P1)[1:],  # all but the list, which is empty then
        ("post", "/api/chat/connections", {"code": CODE, "state": _state()}),
    ]

    for method, path, body in routes:
        response = _call(client, method, path, body, MEMBER)
        assert (response.status_code, response.json()["detail"]) == (404, "Not Found"), path
    assert db.executes == 0
    assert discord.requests == []

    listed = client.get(f"/api/projects/{P1}/chat", headers=header_for(sub=MEMBER))
    assert (listed.status_code, listed.json()) == (200, {"connections": []})


@pytest.mark.parametrize(
    ("method", "path"),
    [(m, p) for m, p, _ in _team_routes(P1)] + [("post", "/api/chat/connections")],
)
def test_every_route_needs_a_signed_in_user(client: TestClient, db, method, path):
    assert getattr(client, method)(path).status_code == 401


# ------------------------------------------------------------ reading ----


def test_a_team_that_is_not_connected(client: TestClient, db):
    response = client.get(f"/api/projects/{P1}/chat", headers=header_for(sub=MEMBER))

    assert response.status_code == 200
    assert response.json() == {"connections": [NOT_CONNECTED]}
    assert db.executes <= 3


def test_a_connected_team_and_never_its_token(client: TestClient, db, monkeypatch):
    monkeypatch.setattr(settings, "CHAT_REMINDERS", frozenset({"discord"}))
    db.rows("chat_connections").append(connection(remind_sprints=False))

    response = client.get(f"/api/projects/{P1}/chat", headers=header_for(sub=MEMBER))

    assert response.status_code == 200
    assert response.json()["connections"] == [
        {
            "provider": "discord",
            "project_id": P1,
            "connected": True,
            "state": "active",
            "sending": True,
            "channel_url": f"https://discord.com/channels/{GUILD}/{CHANNEL}",
            "connected_at": "2026-10-01T17:00:00+00:00",
            "toggles": {**ALL_ON, "sprints": False},
        }
    ]
    assert OLD_WEBHOOK_TOKEN not in response.text
    assert "webhook" not in response.text
    assert db.executes <= 3


def test_the_read_never_asks_the_database_for_the_token(db):
    db.rows("chat_connections").append(connection())
    selected: list[str] = []
    real_table = db.table

    def table(name):
        query = real_table(name)
        if name == "chat_connections":
            real_select = query.select

            def select(columns="*", **kwargs):
                selected.append(columns)
                return real_select(columns, **kwargs)

            query.select = select
        return query

    db.table = table
    controller.list_connections(P1, MEMBER)

    assert selected
    assert all("webhook_secret" not in columns and "*" not in columns for columns in selected)


def test_a_broken_connection_says_so(client: TestClient, db):
    db.rows("chat_connections").append(
        connection(state="broken", broken_at="2026-10-10T00:00:00+00:00")
    )

    body = client.get(f"/api/projects/{P1}/chat", headers=header_for(sub=MEMBER)).json()[
        "connections"
    ][0]

    assert (body["connected"], body["state"]) == (True, "broken")


# -------------------------------------------------------- authorizing ----


def test_authorize_answers_discords_install_address_with_a_state_for_the_caller(
    client: TestClient, db
):
    response = client.post(
        f"/api/projects/{P1}/chat/discord/authorize", headers=header_for(sub=MEMBER)
    )

    assert response.status_code == 200
    url = httpx2.URL(response.json()["url"])
    assert f"{url.scheme}://{url.host}{url.path}" == "https://discord.com/oauth2/authorize"
    assert url.params["client_id"] == "client-123"
    assert url.params["scope"] == "webhook.incoming applications.commands"
    assert url.params["redirect_uri"] == "https://app.example.org/app/discord/callback"
    assert state.read_state(url.params["state"], NOW) == ("discord", MEMBER, P1)
    assert "client-secret-456" not in response.text
    assert db.executes <= 2
    assert db.rows("chat_connections") == []


def test_authorize_is_limited_per_signed_in_user(client: TestClient, db):
    path = f"/api/projects/{P1}/chat/discord/authorize"

    statuses = [client.post(path, headers=header_for(sub=MEMBER)).status_code for _ in range(11)]

    assert statuses == [200] * 10 + [429]
    assert client.post(path, headers=header_for(sub=MEMBER_NULL_ROLE)).status_code == 200


# --------------------------------------------------------- connecting ----


def _connect(client: TestClient, user_id: str = MEMBER, **body):
    body = {"code": CODE, "state": _state(user_id), **body}
    return client.post("/api/chat/connections", json=body, headers=header_for(sub=user_id))


def test_connecting_stores_the_webhook_and_who_connected(client: TestClient, db, discord):
    response = _connect(client)

    assert response.status_code == 201
    assert response.json() == {
        "provider": "discord",
        "project_id": P1,
        "connected": True,
        "state": "active",
        "sending": False,
        "channel_url": f"https://discord.com/channels/{GUILD}/{CHANNEL}",
        "connected_at": response.json()["connected_at"],
        "toggles": ALL_ON,
    }
    assert WEBHOOK_TOKEN not in response.text
    row = _row(db)
    assert {k: row[k] for k in ("workspace_id", "channel_id", "webhook_id", "webhook_secret")} == {
        "workspace_id": GUILD,
        "channel_id": CHANNEL,
        "webhook_id": WEBHOOK_ID,
        "webhook_secret": WEBHOOK_TOKEN,
    }
    assert (row["connected_by"], row["state"], row["broken_at"]) == (MEMBER, "active", None)
    assert len(discord.exchanges) == 1
    assert discord.made("DELETE") == []  # nothing to replace
    assert db.executes <= 6


def test_connecting_records_one_event_with_ids_only(client: TestClient, db, discord):
    _connect(client)

    [event] = db.rows("events")
    assert event == {
        "id": event["id"],
        "kind": "discord_connected",
        "actor_id": MEMBER,
        "class_id": CLASS,
        "project_id": P1,
        "meta": {"replaced": False},
    }


@pytest.mark.parametrize(
    "bad_state",
    [
        "",
        "not-a-state",
        "abc.def",
        pytest.param(lambda: _state(OTHER), id="another person's"),
        pytest.param(lambda: _state(at=NOW - timedelta(minutes=11)), id="expired"),
        pytest.param(lambda: _state() + "x", id="tampered"),
    ],
)
def test_a_wrong_expired_or_other_persons_state_stores_nothing(
    client: TestClient, db, discord, bad_state
):
    value = bad_state() if callable(bad_state) else bad_state

    response = _connect(client, state=value)

    assert (response.status_code, response.json()["detail"]) == (400, STATE_EXPIRED)
    assert db.rows("chat_connections") == []
    assert db.rows("events") == []
    assert discord.requests == []  # the code is never sent for a state we did not sign
    assert db.executes == 0


@pytest.mark.parametrize("body", [{}, {"code": ""}, {"code": None}, {"code": "x" * 2000}])
def test_a_missing_or_absurd_code_is_refused_without_asking_discord(
    client: TestClient, db, discord, body
):
    response = client.post(
        "/api/chat/connections", json={"state": _state(), **body}, headers=header_for(sub=MEMBER)
    )

    assert response.status_code == 400
    assert response.json()["detail"] == NOT_ACCEPTED
    assert discord.requests == []
    assert db.rows("chat_connections") == []


def test_a_caller_who_left_the_team_stores_nothing(client: TestClient, db, discord):
    value = _state()
    db.store["project_members"] = [m for m in db.rows("project_members") if m["user_id"] != MEMBER]

    response = _connect(client, state=value)

    assert (response.status_code, response.json()["detail"]) == (403, authz.NOT_PROJECT_MEMBER)
    assert db.rows("chat_connections") == []
    assert discord.requests == []


def test_a_team_deleted_since_is_404(client: TestClient, db, discord):
    value = _state()
    db.store["projects"] = [p for p in db.rows("projects") if p["id"] != P1]

    response = _connect(client, state=value)

    assert response.status_code == 404
    assert discord.requests == []


def test_a_code_discord_refuses_is_400(client: TestClient, db, discord):
    # A reloaded callback sends a code that was already used.
    discord.token = httpx2.Response(400, json={"error": "invalid_grant"})

    response = _connect(client)

    assert (response.status_code, response.json()["detail"]) == (400, NOT_ACCEPTED)
    assert db.rows("chat_connections") == []
    assert db.rows("events") == []


def test_discord_being_down_is_503(client: TestClient, db, discord):
    discord.token = httpx2.Response(503)

    response = _connect(client)

    assert response.status_code == 503
    assert response.json()["detail"] == "Discord is not answering right now. Try again in a moment."
    assert db.rows("chat_connections") == []


def test_a_channel_another_team_holds_is_409_and_the_new_webhook_is_deleted(
    client: TestClient, db, discord
):
    db.rows("chat_connections").append(connection(P2))

    response = _connect(client)

    assert response.status_code == 409
    assert response.json()["detail"] == "That channel is already connected to another team."
    assert _row(db, P1) is None
    assert _row(db, P2)["webhook_id"] == OLD_WEBHOOK_ID  # the other team's connection is untouched
    [deleted] = discord.made("DELETE")
    assert deleted.url.path == f"/api/v10/webhooks/{WEBHOOK_ID}/{WEBHOOK_TOKEN}"
    assert db.rows("events") == []


def test_reconnecting_replaces_the_channel_keeps_toggles_and_deletes_the_old_webhook(
    client: TestClient, db, discord
):
    db.rows("chat_connections").append(
        connection(
            channel_id=OTHER_CHANNEL,
            remind_deadlines=False,
            state="broken",
            broken_at="2026-10-10T00:00:00+00:00",
        )
    )

    response = _connect(client, user_id=MEMBER_NULL_ROLE)

    assert response.status_code == 201
    body = response.json()
    assert body["channel_url"] == f"https://discord.com/channels/{GUILD}/{CHANNEL}"
    assert body["state"] == "active"
    assert body["toggles"] == {**ALL_ON, "deadlines": False}
    [row] = db.rows("chat_connections")
    assert (row["webhook_id"], row["webhook_secret"]) == (WEBHOOK_ID, WEBHOOK_TOKEN)
    assert (row["connected_by"], row["broken_at"]) == (MEMBER_NULL_ROLE, None)
    [deleted] = discord.made("DELETE")
    assert deleted.url.path == f"/api/v10/webhooks/{OLD_WEBHOOK_ID}/{OLD_WEBHOOK_TOKEN}"
    assert db.rows("events")[0]["meta"] == {"replaced": True}


def test_reconnecting_the_same_channel_is_not_a_conflict(client: TestClient, db, discord):
    db.rows("chat_connections").append(connection())

    response = _connect(client)

    assert response.status_code == 201
    assert _row(db)["webhook_id"] == WEBHOOK_ID


def test_the_same_webhook_again_is_not_deleted(client: TestClient, db, discord):
    db.rows("chat_connections").append(
        connection(webhook_id=WEBHOOK_ID, webhook_secret=WEBHOOK_TOKEN)
    )

    assert _connect(client).status_code == 201
    assert discord.made("DELETE") == []


def test_losing_a_race_for_the_channel_is_the_same_409(
    client: TestClient, db, discord, monkeypatch
):
    from app.core.errors import DatabaseConflictError

    def conflict(*_args, **_kwargs):
        raise DatabaseConflictError(operation="write", target="chat_connections")

    monkeypatch.setattr(controller, "_store", conflict)

    response = _connect(client)

    assert response.status_code == 409
    assert response.json()["detail"] == controller.CHANNEL_TAKEN
    assert len(discord.made("DELETE")) == 1


def test_a_database_failure_while_looking_for_the_channels_holder_deletes_the_new_webhook(
    client: TestClient, db, discord, monkeypatch
):
    from app.core.errors import DatabaseError

    real_table = db.table

    def table(name):
        query = real_table(name)
        if name == "chat_connections":
            real_neq = query.neq

            def neq(column, value):  # only the read for another team's hold on the channel
                raise DatabaseError(operation="read", target=name, pg_code="57014")

            query.neq = neq
            del real_neq
        return query

    monkeypatch.setattr(db, "table", table)

    response = _connect(client)

    assert response.status_code == 500
    assert db.rows("chat_connections") == []
    [deleted] = discord.made("DELETE")
    assert deleted.url.path == f"/api/v10/webhooks/{WEBHOOK_ID}/{WEBHOOK_TOKEN}"
    assert db.rows("events") == []


def test_a_database_failure_while_storing_deletes_the_new_webhook(
    client: TestClient, db, discord, monkeypatch
):
    def lost(*_args, **_kwargs):
        raise RuntimeError("the database went away")

    monkeypatch.setattr(controller, "_store", lost)

    with pytest.raises(RuntimeError):
        _connect(client)

    [deleted] = discord.made("DELETE")
    assert deleted.url.path == f"/api/v10/webhooks/{WEBHOOK_ID}/{WEBHOOK_TOKEN}"


def test_connecting_logs_no_code_state_or_token(client: TestClient, db, discord, caplog):
    caplog.set_level(logging.DEBUG)
    value = _state()

    _connect(client, state=value)
    db.rows("chat_connections").clear()
    db.rows("chat_connections").append(connection(P2))
    _connect(client, state=value)  # a taken channel
    discord.token = httpx2.Response(400)
    _connect(client, state=value)

    logged = "\n".join(record.getMessage() for record in caplog.records)
    for secret in (CODE, value, WEBHOOK_TOKEN, "client-secret-456"):
        assert secret not in logged


# ------------------------------------------------------------ toggles ----


def test_patch_flips_one_toggle_and_leaves_the_others(client: TestClient, db):
    db.rows("chat_connections").append(connection(remind_sprints=False))

    response = client.patch(
        f"/api/projects/{P1}/chat/discord",
        json={"toggles": {"deadlines": False}},
        headers=header_for(sub=MEMBER),
    )

    assert response.status_code == 200
    assert response.json()["toggles"] == {**ALL_ON, "deadlines": False, "sprints": False}
    row = _row(db)
    assert (row["remind_deadlines"], row["remind_sprints"], row["remind_ta_meetings"]) == (
        False,
        False,
        True,
    )
    assert row["webhook_secret"] == OLD_WEBHOOK_TOKEN
    assert OLD_WEBHOOK_TOKEN not in response.text
    assert db.executes <= 4


@pytest.mark.parametrize(
    "body",
    [
        {"toggles": {"everything": False}},
        {"toggles": {"deadlines": "no"}},
        {"toggles": {"deadlines": None}},
        {"toggles": {"webhook_secret": True}},
        {"toggles": ["deadlines"]},
        {},
    ],
)
def test_patch_refuses_an_unknown_name_or_a_value_that_is_not_a_boolean(
    client: TestClient, db, body
):
    db.rows("chat_connections").append(connection())

    response = client.patch(
        f"/api/projects/{P1}/chat/discord", json=body, headers=header_for(sub=MEMBER)
    )

    assert response.status_code == 422
    assert db.executes == 0


def test_patch_with_no_toggle_is_400(client: TestClient, db):
    db.rows("chat_connections").append(connection())

    response = client.patch(
        f"/api/projects/{P1}/chat/discord", json={"toggles": {}}, headers=header_for(sub=MEMBER)
    )

    assert response.status_code == 400


def test_patch_before_connecting_is_409(client: TestClient, db):
    response = client.patch(
        f"/api/projects/{P1}/chat/discord",
        json={"toggles": {"deadlines": False}},
        headers=header_for(sub=MEMBER),
    )

    assert (response.status_code, response.json()["detail"]) == (409, "Connect Discord first.")


# --------------------------------------------------------- disconnect ----


def test_delete_removes_the_row_and_asks_discord_once(client: TestClient, db, discord):
    db.rows("chat_connections").extend([connection(), connection(P2, channel_id=OTHER_CHANNEL)])

    response = client.delete(f"/api/projects/{P1}/chat/discord", headers=header_for(sub=MEMBER))

    assert (response.status_code, response.content) == (204, b"")
    assert [r["project_id"] for r in db.rows("chat_connections")] == [P2]
    [deleted] = discord.made("DELETE")
    assert deleted.url.path == f"/api/v10/webhooks/{OLD_WEBHOOK_ID}/{OLD_WEBHOOK_TOKEN}"
    assert db.executes <= 4


def test_delete_succeeds_when_discord_does_not_answer(client: TestClient, db, discord):
    db.rows("chat_connections").append(connection())
    discord.delete = httpx2.Response(500)

    response = client.delete(f"/api/projects/{P1}/chat/discord", headers=header_for(sub=MEMBER))

    assert response.status_code == 204
    assert db.rows("chat_connections") == []


def test_delete_when_not_connected_is_204_and_asks_discord_nothing(client: TestClient, db, discord):
    response = client.delete(f"/api/projects/{P1}/chat/discord", headers=header_for(sub=MEMBER))

    assert response.status_code == 204
    assert discord.requests == []


# ------------------------------------------------------- test message ----


def test_the_test_message_posts_whatever_the_reminders_setting_says(
    client: TestClient, db, discord
):
    db.rows("chat_connections").append(connection())
    assert frozenset() == settings.CHAT_REMINDERS

    response = client.post(f"/api/projects/{P1}/chat/discord/test", headers=header_for(sub=MEMBER))

    assert (response.status_code, response.json()) == (200, {"sent": True})
    [post] = discord.made("POST")
    assert post.url.path == f"/api/v10/webhooks/{OLD_WEBHOOK_ID}/{OLD_WEBHOOK_TOKEN}"
    assert json.loads(post.content) == {
        "content": "GrepThink is connected to this channel.",
        "allowed_mentions": {"parse": []},
        "flags": 4,
    }
    assert db.executes <= 3


def test_the_test_message_before_connecting_is_409(client: TestClient, db, discord):
    response = client.post(f"/api/projects/{P1}/chat/discord/test", headers=header_for(sub=MEMBER))

    assert (response.status_code, response.json()["detail"]) == (409, "Connect Discord first.")
    assert discord.requests == []


def test_a_404_from_discord_breaks_the_connection_and_skips_its_queue(
    client: TestClient, db, discord
):
    db.rows("chat_connections").extend([connection(), connection(P2, channel_id=OTHER_CHANNEL)])
    db.rows("chat_posts").extend(
        [
            {"id": "a", "project_id": P1, "provider": "discord", "status": "pending"},
            {"id": "b", "project_id": P1, "provider": "discord", "status": "sending"},
            {"id": "c", "project_id": P1, "provider": "discord", "status": "sent"},
            {"id": "d", "project_id": P2, "provider": "discord", "status": "pending"},
        ]
    )
    discord.post = httpx2.Response(404, json={"message": "Unknown Webhook", "code": 10015})

    response = client.post(f"/api/projects/{P1}/chat/discord/test", headers=header_for(sub=MEMBER))

    assert response.status_code == 409
    assert response.json()["detail"] == (
        "Discord stopped accepting posts for this channel. Connect again."
    )
    row = _row(db)
    assert (row["state"], row["broken_at"]) == ("broken", NOW.isoformat())
    assert _row(db, P2)["state"] == "active"
    assert {p["id"]: p["status"] for p in db.rows("chat_posts")} == {
        "a": "skipped",
        "b": "skipped",
        "c": "sent",
        "d": "pending",
    }


def test_a_broken_connection_is_not_posted_to_again(client: TestClient, db, discord):
    db.rows("chat_connections").append(connection(state="broken"))

    response = client.post(f"/api/projects/{P1}/chat/discord/test", headers=header_for(sub=MEMBER))

    assert (response.status_code, response.json()["detail"]) == (
        409,
        "Discord stopped accepting posts for this channel. Connect again.",
    )
    assert discord.requests == []


@pytest.mark.parametrize(
    "answer",
    [
        httpx2.Response(429, headers={"Retry-After": "3"}),
        httpx2.Response(500),
        httpx2.Response(400),
    ],
)
def test_any_other_failure_of_the_test_message_is_502(client: TestClient, db, discord, answer):
    db.rows("chat_connections").append(connection())
    discord.post = answer

    response = client.post(f"/api/projects/{P1}/chat/discord/test", headers=header_for(sub=MEMBER))

    assert response.status_code == 502
    assert response.json()["detail"] == (
        "Discord did not accept the message. Try again in a moment."
    )
    assert _row(db)["state"] == "active"


def test_the_test_message_is_limited_per_signed_in_user(client: TestClient, db, discord):
    db.rows("chat_connections").append(connection())
    path = f"/api/projects/{P1}/chat/discord/test"

    statuses = [client.post(path, headers=header_for(sub=MEMBER)).status_code for _ in range(11)]

    assert statuses == [200] * 10 + [429]
    assert client.post(path, headers=header_for(sub=MEMBER_NULL_ROLE)).status_code == 200


# ------------------------------------------------- the tables are missing ----


def test_with_the_tables_missing_a_route_answers_the_database_error(db, monkeypatch):
    from app.core.errors import DatabaseError

    real_table = db.table

    def table(name):
        if name == "chat_connections":
            raise DatabaseError(operation="read", target=name, pg_code="PGRST205")
        return real_table(name)

    monkeypatch.setattr(db, "table", table)

    with pytest.raises(HTTPException) as raised:
        controller.list_connections(P1, MEMBER)
    assert raised.value.status_code == 500


# --------------------------------------------- a service that is not here ----


@pytest.mark.parametrize("name", ["teams", "Discord", "slack"])
def test_a_service_this_server_does_not_have_is_404_before_the_team_is_read(
    client: TestClient, db, discord, monkeypatch, name
):
    register_stub(monkeypatch).on = False  # slack: known, and not configured

    for method, path, body in _team_routes(P1, name)[1:]:
        response = _call(client, method, path, body, OUTSIDER)
        assert (response.status_code, response.json()["detail"]) == (404, "Not Found"), path
    assert db.executes == 0
    assert discord.requests == []


@pytest.mark.parametrize("name", ["teams", "slack"])
def test_an_install_with_a_service_switched_off_since_is_404(
    client: TestClient, db, discord, monkeypatch, name
):
    stub = register_stub(monkeypatch)
    stub.on = False

    response = _connect(client, state=_state(provider=name))

    assert (response.status_code, response.json()["detail"]) == (404, "Not Found")
    assert db.executes == 0
    assert stub.codes == [] and discord.requests == []


# ------------------------------------------------------------ two services ----


@pytest.fixture
def stub(monkeypatch):
    return register_stub(monkeypatch)


def test_the_list_has_an_entry_per_service_in_order_and_one_read_for_all(
    client: TestClient, db, stub
):
    db.rows("chat_connections").extend(
        [stub_connection(remind_sprints=False), stub_connection(P2, channel_id="C2")]
    )

    response = client.get(f"/api/projects/{P1}/chat", headers=header_for(sub=MEMBER))

    first, second = response.json()["connections"]
    assert first == NOT_CONNECTED
    assert (second["provider"], second["connected"]) == ("slack", True)
    assert second["channel_url"] == "https://stub.example/T1/C1"
    assert second["toggles"] == {**ALL_ON, "sprints": False}
    assert STUB_SECRET not in response.text
    assert db.executes <= 3


def test_an_install_finishes_only_with_the_service_it_was_started_with(
    client: TestClient, db, discord, stub
):
    response = _connect(client, state=_state(provider="slack"))

    assert (response.status_code, response.json()["provider"]) == (201, "slack")
    assert stub.codes == [CODE]
    assert discord.requests == []  # the code never reaches the other service
    row = _row(db, provider="slack")
    assert {k: row[k] for k in STUB_CHANNEL.columns()} == STUB_CHANNEL.columns()
    assert _row(db) is None
    assert db.rows("events")[0]["kind"] == "slack_connected"


def test_connecting_a_second_service_leaves_the_first(client: TestClient, db, discord, stub):
    db.rows("chat_connections").append(connection(remind_deadlines=False))
    before = dict(_row(db))

    assert _connect(client, state=_state(provider="slack")).status_code == 201

    assert _row(db) == before
    assert len(db.rows("chat_connections")) == 2
    assert discord.requests == [] and stub.forgotten == []


def test_the_same_ids_at_two_services_are_two_channels(client: TestClient, db, discord, stub):
    db.rows("chat_connections").append(stub_connection(P2, workspace_id=GUILD, channel_id=CHANNEL))

    assert _connect(client).status_code == 201


def test_a_service_without_webhook_ids_replaces_by_secret(client: TestClient, db, stub):
    db.rows("chat_connections").append(stub_connection(webhook_secret="an-older-secret"))

    assert _connect(client, state=_state(provider="slack")).status_code == 201
    assert stub.forgotten == ["an-older-secret"]

    stub.forgotten.clear()
    assert _connect(client, state=_state(provider="slack")).status_code == 201
    assert stub.forgotten == []  # the same webhook again


def test_toggles_disconnect_and_broken_touch_one_service_only(
    client: TestClient, db, discord, stub
):
    db.rows("chat_connections").extend([connection(), stub_connection()])
    db.rows("chat_posts").extend(
        [
            {"id": "a", "project_id": P1, "provider": "discord", "status": "pending"},
            {"id": "b", "project_id": P1, "provider": "slack", "status": "pending"},
        ]
    )
    untouched = dict(_row(db))
    base = f"/api/projects/{P1}/chat/slack"

    _call(client, "patch", base, {"toggles": {"deadlines": False}}, MEMBER)
    assert _row(db, provider="slack")["remind_deadlines"] is False
    assert _row(db) == untouched

    stub.result = PostResult("gone", status=404)
    response = _call(client, "post", f"{base}/test", None, MEMBER)
    assert (response.status_code, response.json()["detail"]) == (
        409,
        "Slack stopped accepting posts for this channel. Connect again.",
    )
    assert _row(db, provider="slack")["state"] == "broken"
    assert _row(db) == untouched
    assert {p["id"]: p["status"] for p in db.rows("chat_posts")} == {"a": "pending", "b": "skipped"}

    assert _call(client, "delete", base, None, MEMBER).status_code == 204
    assert [r["provider"] for r in db.rows("chat_connections")] == ["discord"]
    assert _row(db) == untouched
    assert stub.forgotten == [STUB_SECRET]
    assert discord.requests == []
