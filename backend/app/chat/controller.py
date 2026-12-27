"""A team's chat connections: connect a channel of a service, choose the reminders, disconnect, test.

A team member connects the team to one channel of the team's own server or workspace, one per
service. Connecting asks for the service's install address (``authorize``), the service returns the
browser to the web client with a ``code``, and the web client posts it back (``connect``) with the
signed ``state`` that says which service and which team the install was started for. The service's
answer to the code is a webhook for the channel the person picked, which is what posts the team's
reminders.

Permission model (the service-role client bypasses RLS, so every check is here):

* Every route is for a member of the team: a ``project_members`` row, whatever its ``role`` (it is
  nullable). A team that does not exist is 404 (``authz.PROJECT_NOT_FOUND``); anyone else is 403
  (``authz.NOT_PROJECT_MEMBER``), the class instructor and the team's TAs included.
* A route that names a service this server does not have (no such provider, or its application is
  not set) answers the 404 FastAPI gives a path it does not know, before the team is read.

A webhook's secret posts to the channel: no route returns it, the reads that answer a route never
select it, and nothing logs it. Log lines carry ids and status codes. What differs by service is the
provider's (``app.chat.providers``); this module names none.
"""

from __future__ import annotations

import logging
from collections.abc import Callable
from datetime import datetime
from typing import Any
from uuid import UUID

from fastapi import HTTPException
from postgrest.types import ReturnMethod

from app.assignments import deadlines
from app.chat import providers
from app.chat import state as install_state
from app.chat.providers.base import Channel, Provider, ProviderRefused, ProviderUnavailable
from app.core import authz, events
from app.core.db import fan_out, get_client
from app.core.errors import DatabaseConflictError

logger = logging.getLogger(__name__)

#: Each reminder kind's name in the API, and its column on ``chat_connections``.
TOGGLE_COLUMNS = {
    "ta_meetings": "remind_ta_meetings",
    "team_meetings": "remind_team_meetings",
    "final_review": "remind_final_review",
    "deadlines": "remind_deadlines",
    "sprints": "remind_sprints",
}

#: What a route's answer is built from: everything but the webhook's id and secret.
_PUBLIC_COLUMNS = "project_id, provider, workspace_id, channel_id, state, created_at, " + ", ".join(
    TOGGLE_COLUMNS.values()
)
#: What a post or a delete at the service needs. Read only by the routes that make one.
_WEBHOOK_COLUMNS = _PUBLIC_COLUMNS + ", webhook_id, webhook_secret"

TEST_MESSAGE = "GrepThink is connected to this channel."

#: 404 for a service this server does not have: the answer to a path the API does not know.
NOT_FOUND = "Not Found"
#: 400: the ``state`` is not one we signed for this caller, or its ten minutes are over.
STATE_EXPIRED = "This link has expired. Start again from your team's page."
# The words below name the service: ``{label}`` is the provider's (``_words``).
#: 400: it refused the ``code`` (used already, as on a reloaded callback, or expired).
NOT_ACCEPTED = "{label} did not accept the connection. Start again from your team's page."
#: 503: it could not be asked.
UNAVAILABLE = "{label} is not answering right now. Try again in a moment."
#: 409: one channel, one team.
CHANNEL_TAKEN = "That channel is already connected to another team."
#: 409: the route needs a connection.
CONNECT_FIRST = "Connect {label} first."
#: 409: it answered that the webhook is gone; it must not be used again.
BROKEN = "{label} stopped accepting posts for this channel. Connect again."
#: 502: the test message was not posted, for a reason that may pass.
TEST_FAILED = "{label} did not accept the message. Try again in a moment."
#: 400: a PATCH that names no toggle.
NOTHING_TO_UPDATE = "Provide at least one field to update"

#: The longest ``code`` and ``state`` worth reading: a service's codes are well under 200
#: characters, and our states too.
_MAX_CODE_LENGTH = 512
_MAX_STATE_LENGTH = 1024


# ------------------------------------------------------------------- access ----


def _words(text: str, provider: Provider) -> str:
    return text.format(label=provider.label)


def _provider(name: str) -> Provider:
    """The service called ``name``, when this server has it set up; else a 404."""
    provider = providers.get(name)
    if provider is None or not provider.configured():
        raise HTTPException(status_code=404, detail=NOT_FOUND)
    return provider


def _membership(client, project_id, user_id) -> dict | None:
    """The caller's ``project_members`` row, or ``None``. A row, not ``authz.get_project_role``:
    ``role`` is nullable, and that function answers ``None`` for a member whose role is NULL."""
    rows = (
        client.table("project_members")
        .select("role")
        .eq("project_id", str(project_id))
        .eq("user_id", str(user_id))
        .limit(1)
        .execute()
    ).data or []
    return rows[0] if rows else None


def _connection(client, project_id, provider: Provider, columns: str) -> dict | None:
    rows = (
        client.table("chat_connections")
        .select(columns)
        .eq("project_id", str(project_id))
        .eq("provider", provider.name)
        .limit(1)
        .execute()
    ).data or []
    return rows[0] if rows else None


def _team_access(
    client, project_id, user_id, read: Callable[[], Any] | None = None
) -> tuple[dict, Any]:
    """``(project, what read answered)`` for a member of the team, in one round trip of latency.

    404 when the team does not exist, 403 when the caller is not on it. ``read`` is a read of the
    team's connections to make in the same wave; ``None`` for a route that needs none.
    """
    jobs = {
        "project": lambda: authz.load_project(client, project_id),
        "membership": lambda: _membership(client, project_id, user_id),
    }
    if read is not None:
        jobs["read"] = read
    reads = fan_out(jobs)  # the first failure in key order propagates: a missing team's 404
    if reads["membership"] is None:
        raise HTTPException(status_code=403, detail=authz.NOT_PROJECT_MEMBER)
    return reads["project"], reads.get("read")


def _payload(project_id, provider: Provider, row: dict | None) -> dict:
    """A route's answer: the connection (or none), its toggles and its state. Never the webhook."""
    if row is None:
        return {
            "provider": provider.name,
            "project_id": str(project_id),
            "connected": False,
            "state": None,
            "sending": providers.sending(provider.name),
            "channel_url": None,
            "connected_at": None,
            "toggles": dict.fromkeys(TOGGLE_COLUMNS, True),
        }
    return {
        "provider": provider.name,
        "project_id": str(project_id),
        "connected": True,
        "state": row.get("state") or "active",
        "sending": providers.sending(provider.name),
        # A webhook gives no channel name, so the page links to the channel instead.
        "channel_url": provider.channel_url(row),
        "connected_at": row.get("created_at"),
        # A column the row does not carry is the database's default: on.
        "toggles": {name: row.get(column) is not False for name, column in TOGGLE_COLUMNS.items()},
    }


# ------------------------------------------------------------------- routes ----


def list_connections(project_id: UUID | str, user_id: str) -> dict:
    """The team's connection to each service this server has, in the order people see them.

    Who can call: a member of the team.
    Returns: ``{"connections": [...]}``, each ``{provider, project_id, connected, state, sending,
    channel_url, connected_at, toggles}``; ``sending`` is whether ``CHAT_REMINDERS`` names the
    service. With no service set up the list is empty.
    Raises: 404 (no such team), 403 (not on the team).
    """
    client = get_client()
    shown = providers.configured()

    def read() -> list[dict]:
        return (
            client.table("chat_connections")
            .select(_PUBLIC_COLUMNS)
            .eq("project_id", str(project_id))
            .execute()
        ).data or []

    _, rows = _team_access(client, project_id, user_id, read if shown else None)
    by_name = {row["provider"]: row for row in rows or []}
    return {"connections": [_payload(project_id, p, by_name.get(p.name)) for p in shown]}


def authorize(project_id: UUID | str, provider_name: str, user_id: str) -> dict:
    """The service's install address for this team, with a ``state`` signed for the caller.

    Who can call: a member of the team.
    Returns: ``{"url": ...}``.
    Raises: 404 (no such service, or no such team), 403 (not on the team), 503 (no signing key).
    """
    provider = _provider(provider_name)
    client = get_client()
    _team_access(client, project_id, user_id)
    signed = install_state.make_state(provider.name, user_id, str(project_id), deadlines.now_utc())
    if signed is None:
        logger.error("chat: no key to sign an install's state")
        raise HTTPException(status_code=503, detail=_words(UNAVAILABLE, provider))
    return {"url": provider.authorize_url(signed)}


def _store(client, provider: Provider, project_id: str, user_id: str, channel: Channel) -> dict:
    """Write the team's connection: a new row, or the same row with its new channel and webhook.
    The toggles are not named, so a reconnect keeps them and a new row takes the defaults."""
    res = (
        client.table("chat_connections")
        .upsert(
            {
                "project_id": project_id,
                "provider": provider.name,
                **channel.columns(),
                "connected_by": user_id,
                "state": "active",
                "broken_at": None,
            },
            on_conflict="project_id,provider",
        )
        .execute()
    )
    return (res.data or [{}])[0]


def _held_by_another_team(client, provider: Provider, channel: Channel, project_id: str) -> bool:
    """Whether a team other than ``project_id`` is connected to the channel: one channel, one team."""
    rows = (
        client.table("chat_connections")
        .select("project_id")
        .eq("provider", provider.name)
        .eq("workspace_id", channel.workspace_id)
        .eq("channel_id", channel.channel_id)
        .neq("project_id", project_id)
        .limit(1)
        .execute()
    ).data or []
    return bool(rows)


def connect(user_id: str, code: object, state: object) -> dict:
    """Finish an install: trade the service's ``code`` for the channel's webhook and store it.

    The service and the team come from the signed ``state``, because a service returns the browser
    to one address for every team. The caller must be the person the ``state`` names and still on
    that team. A channel another team holds is refused and the webhook just made is removed; a team
    already connected gets its new channel and its old webhook is removed.

    Who can call: the member of the team who started the install.
    Returns: the connection, as an entry of ``list_connections``.
    Raises: 400 (a ``state`` that is wrong, expired or someone else's; a ``code`` the service
    refuses), 404 (the service is off, or the team is gone), 403 (no longer on the team), 409 (the
    channel is another team's), 503 (the service cannot be asked).
    """
    if not isinstance(state, str) or len(state) > _MAX_STATE_LENGTH:
        raise HTTPException(status_code=400, detail=STATE_EXPIRED)
    named = install_state.read_state(state, deadlines.now_utc())
    if named is None or named[1] != user_id:
        raise HTTPException(status_code=400, detail=STATE_EXPIRED)
    provider, project_id = _provider(named[0]), named[2]
    if not isinstance(code, str) or not code or len(code) > _MAX_CODE_LENGTH:
        raise HTTPException(status_code=400, detail=_words(NOT_ACCEPTED, provider))

    client = get_client()
    project, previous = _team_access(
        client,
        project_id,
        user_id,
        lambda: _connection(client, project_id, provider, _WEBHOOK_COLUMNS),
    )

    try:
        channel = provider.exchange_code(code)
    except ProviderRefused:
        raise HTTPException(status_code=400, detail=_words(NOT_ACCEPTED, provider)) from None
    except ProviderUnavailable:
        raise HTTPException(status_code=503, detail=_words(UNAVAILABLE, provider)) from None

    # From here on the service holds a webhook nothing else knows about: whatever stops the
    # connection from being stored (another team's channel, a lost race for it, a database failure)
    # removes it.
    row = None
    try:
        if not _held_by_another_team(client, provider, channel, project_id):
            row = _store(client, provider, project_id, user_id, channel)
    except DatabaseConflictError:
        pass  # another team took the channel between the read and the write
    except Exception:
        provider.forget(channel.columns())
        raise
    if row is None:
        provider.forget(channel.columns())
        raise HTTPException(status_code=409, detail=CHANNEL_TAKEN)

    if previous is not None and not _same_webhook(previous, channel):
        provider.forget(previous)
    events.record(
        f"{provider.name}_connected",
        actor_id=user_id,
        class_id=str(project["class_id"]) if project.get("class_id") else None,
        project_id=project_id,
        meta={"replaced": previous is not None},
    )
    logger.info(
        "chat: team connected | provider=%s project_id=%s webhook_id=%s replaced=%s",
        provider.name,
        project_id,
        channel.webhook_id,
        previous is not None,
    )
    return _payload(project_id, provider, {**(previous or {}), **row})


def _same_webhook(row: dict, channel: Channel) -> bool:
    """Whether ``row`` already held the webhook an install answered: by its id, or by its secret
    for a service that gives no id."""
    if channel.webhook_id is not None:
        return row.get("webhook_id") == channel.webhook_id
    return row.get("webhook_secret") == channel.webhook_secret


def update_toggles(
    project_id: UUID | str, provider_name: str, user_id: str, toggles: dict[str, bool]
) -> dict:
    """Switch one service's reminder kinds on or off; a kind not named stays as it is.

    Who can call: a member of the team.
    Returns: the connection, as an entry of ``list_connections``.
    Raises: 404, 403, 400 (no toggle named), 409 (not connected).
    """
    provider = _provider(provider_name)
    if not toggles:
        raise HTTPException(status_code=400, detail=NOTHING_TO_UPDATE)
    client = get_client()
    _, row = _team_access(
        client,
        project_id,
        user_id,
        lambda: _connection(client, project_id, provider, _PUBLIC_COLUMNS),
    )
    if row is None:
        raise HTTPException(status_code=409, detail=_words(CONNECT_FIRST, provider))
    changes = {TOGGLE_COLUMNS[name]: bool(value) for name, value in toggles.items()}
    res = (
        client.table("chat_connections")
        .update(changes)
        .eq("project_id", str(project_id))
        .eq("provider", provider.name)
        .select(_PUBLIC_COLUMNS)
        .execute()
    )
    if not res.data:  # disconnected between the read and the write
        raise HTTPException(status_code=409, detail=_words(CONNECT_FIRST, provider))
    return _payload(project_id, provider, res.data[0])


def disconnect(project_id: UUID | str, provider_name: str, user_id: str) -> None:
    """Disconnect the team from one service: delete its row (its queued posts go with it), then its
    webhook at the service, best effort. A team that is not connected is left as it is.

    Who can call: a member of the team.
    Raises: 404, 403.
    """
    provider = _provider(provider_name)
    client = get_client()
    _, row = _team_access(
        client,
        project_id,
        user_id,
        lambda: _connection(client, project_id, provider, _WEBHOOK_COLUMNS),
    )
    if row is None:
        return
    (
        client.table("chat_connections")
        .delete()
        .eq("project_id", str(project_id))
        .eq("provider", provider.name)
        .execute()
    )
    provider.forget(row)
    logger.info(
        "chat: team disconnected | provider=%s project_id=%s webhook_id=%s",
        provider.name,
        project_id,
        row["webhook_id"],
    )


def mark_broken(client, provider_name: str, project_id: str, now: datetime) -> None:
    """The service answered that the team's webhook is gone: that connection is ``broken`` and every
    post still queued for it is skipped. Nothing posts there until the team connects again; the
    team's other service is left as it is."""
    fan_out(
        {
            "connection": lambda: (
                client.table("chat_connections")
                .update(
                    {"state": "broken", "broken_at": now.isoformat()},
                    returning=ReturnMethod.minimal,
                )
                .eq("project_id", str(project_id))
                .eq("provider", provider_name)
                .execute()
            ),
            "posts": lambda: (
                client.table("chat_posts")
                .update(
                    {"status": "skipped", "last_error": "connection_broken"},
                    returning=ReturnMethod.minimal,
                )
                .eq("project_id", str(project_id))
                .eq("provider", provider_name)
                .in_("status", ["pending", "sending"])
                .execute()
            ),
        }
    )
    logger.warning("chat: connection broken | provider=%s project_id=%s", provider_name, project_id)


def send_test(project_id: UUID | str, provider_name: str, user_id: str) -> dict:
    """Post the test message to the team's channel. It is the person's own click, so it posts
    whether or not ``CHAT_REMINDERS`` names the service.

    Who can call: a member of the team.
    Returns: ``{"sent": true}``.
    Raises: 404, 403, 409 (not connected, or the service says the webhook is gone: the connection
    is then ``broken``), 502 (the service did not take the message).
    """
    provider = _provider(provider_name)
    client = get_client()
    _, row = _team_access(
        client,
        project_id,
        user_id,
        lambda: _connection(client, project_id, provider, _WEBHOOK_COLUMNS),
    )
    if row is None:
        raise HTTPException(status_code=409, detail=_words(CONNECT_FIRST, provider))
    if row.get("state") == "broken":
        raise HTTPException(status_code=409, detail=_words(BROKEN, provider))
    result = provider.post(row, TEST_MESSAGE)
    if result.outcome == "sent":
        return {"sent": True}
    if result.outcome == "gone":
        mark_broken(client, provider.name, str(project_id), deadlines.now_utc())
        raise HTTPException(status_code=409, detail=_words(BROKEN, provider))
    raise HTTPException(status_code=502, detail=_words(TEST_FAILED, provider))
