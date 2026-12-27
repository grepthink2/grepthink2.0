"""A team's Discord connection: connect one channel, choose the reminders, disconnect, test.

A team member connects the team to one channel of the team's Discord server. "Connect Discord" asks
for Discord's install address (``authorize``), Discord returns the browser to the web client with a
``code``, and the web client posts it back (``connect``) with the signed ``state`` that says which
team the install was started for. Discord's answer to the code is a webhook for the channel the
person picked, which is what posts the team's reminders (``app.discord.posts``).

Permission model (the service-role client bypasses RLS, so every check is here):

* Every route is for a member of the team: a ``project_members`` row, whatever its ``role`` (it is
  nullable). A team that does not exist is 404 (``authz.PROJECT_NOT_FOUND``); anyone else is 403
  (``authz.NOT_PROJECT_MEMBER``), the class instructor and the team's TAs included.
* While the Discord application is not set (``api.configured()``), every route answers the 404
  FastAPI gives a path it does not know.

The webhook's token posts to the channel, so it is a secret: no route returns it, the reads that
answer a route never select it, and nothing logs it. Log lines carry ids and status codes.
"""

from __future__ import annotations

import logging
from datetime import datetime
from uuid import UUID

from fastapi import HTTPException
from postgrest.types import ReturnMethod

from app.assignments import deadlines
from app.chat import providers
from app.core import authz, events
from app.core.db import fan_out, get_client
from app.core.errors import DatabaseConflictError
from app.discord import api
from app.discord import state as install_state

logger = logging.getLogger(__name__)

#: Each reminder kind's name in the API, and its column on ``discord_connections``.
TOGGLE_COLUMNS = {
    "ta_meetings": "remind_ta_meetings",
    "team_meetings": "remind_team_meetings",
    "final_review": "remind_final_review",
    "deadlines": "remind_deadlines",
    "sprints": "remind_sprints",
}

#: What a route's answer is built from: everything but the webhook's id and token.
_PUBLIC_COLUMNS = "project_id, guild_id, channel_id, state, created_at, " + ", ".join(
    TOGGLE_COLUMNS.values()
)
#: What a post or a delete at Discord needs. Read only by the routes that make one.
_WEBHOOK_COLUMNS = _PUBLIC_COLUMNS + ", webhook_id, webhook_token"

TEST_MESSAGE = "GrepThink is connected to this channel."

#: 404 while the Discord application is not set: the answer to a path the API does not know.
NOT_FOUND = "Not Found"
#: 400: the ``state`` is not one we signed for this caller, or its ten minutes are over.
STATE_EXPIRED = "This Discord link has expired. Start again from your team's page."
#: 400: Discord refused the ``code`` (used already, as on a reloaded callback, or expired).
NOT_ACCEPTED = "Discord did not accept the connection. Start again from your team's page."
#: 503: Discord could not be asked.
DISCORD_UNAVAILABLE = "Discord is not answering right now. Try again in a moment."
#: 409: one channel, one team.
CHANNEL_TAKEN = "That channel is already connected to another team."
#: 409: the route needs a connection.
CONNECT_FIRST = "Connect Discord first."
#: 409: Discord answered that the webhook is gone; it must not be used again.
BROKEN = "Discord stopped accepting posts for this channel. Connect again."
#: 502: the test message was not posted, for a reason that may pass.
TEST_FAILED = "Discord did not accept the message. Try again in a moment."
#: 400: a PATCH that names no toggle.
NOTHING_TO_UPDATE = "Provide at least one field to update"

#: The longest ``code`` and ``state`` worth reading: Discord's codes are about 30 characters and
#: our states under 200.
_MAX_CODE_LENGTH = 512
_MAX_STATE_LENGTH = 1024


# ------------------------------------------------------------------- access ----


def _require_configured() -> None:
    if not api.configured():
        raise HTTPException(status_code=404, detail=NOT_FOUND)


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


def _connection(client, project_id, columns: str) -> dict | None:
    rows = (
        client.table("discord_connections")
        .select(columns)
        .eq("project_id", str(project_id))
        .limit(1)
        .execute()
    ).data or []
    return rows[0] if rows else None


def _team_access(
    client, project_id, user_id, *, columns: str | None = _PUBLIC_COLUMNS
) -> tuple[dict, dict | None]:
    """``(project, connection)`` for a member of the team, in one round trip of latency.

    404 when the team does not exist, 403 when the caller is not on it. ``columns`` is what to
    read of the connection (``None``: nothing, and the connection answered is ``None``).
    """
    jobs = {
        "project": lambda: authz.load_project(client, project_id),
        "membership": lambda: _membership(client, project_id, user_id),
    }
    if columns is not None:
        jobs["connection"] = lambda: _connection(client, project_id, columns)
    reads = fan_out(jobs)  # the first failure in key order propagates: a missing team's 404
    if reads["membership"] is None:
        raise HTTPException(status_code=403, detail=authz.NOT_PROJECT_MEMBER)
    return reads["project"], reads.get("connection")


def _payload(project_id, row: dict | None) -> dict:
    """A route's answer: the connection (or none), its toggles and its state. Never the webhook."""
    if row is None:
        return {
            "project_id": str(project_id),
            "connected": False,
            "state": None,
            "sending": providers.sending("discord"),
            "channel_url": None,
            "connected_at": None,
            "toggles": dict.fromkeys(TOGGLE_COLUMNS, True),
        }
    return {
        "project_id": str(project_id),
        "connected": True,
        "state": row.get("state") or "active",
        "sending": providers.sending("discord"),
        # A webhook gives no channel name, so the page links to the channel instead.
        "channel_url": f"https://discord.com/channels/{row['guild_id']}/{row['channel_id']}",
        "connected_at": row.get("created_at"),
        # A column the row does not carry is the database's default: on.
        "toggles": {name: row.get(column) is not False for name, column in TOGGLE_COLUMNS.items()},
    }


# ------------------------------------------------------------------- routes ----


def get_connection(project_id: UUID | str, user_id: str) -> dict:
    """The team's connection, or that it has none.

    Who can call: a member of the team.
    Returns: ``{project_id, connected, state, sending, channel_url, connected_at, toggles}``;
    ``sending`` is whether ``CHAT_REMINDERS`` names Discord.
    Raises: 404 (feature off, or no such team), 403 (not on the team).
    """
    _require_configured()
    client = get_client()
    _, row = _team_access(client, project_id, user_id)
    return _payload(project_id, row)


def authorize(project_id: UUID | str, user_id: str) -> dict:
    """Discord's install address for this team, with a ``state`` signed for the caller.

    Who can call: a member of the team.
    Returns: ``{"url": ...}``.
    Raises: 404 (feature off, or no such team), 403 (not on the team), 503 (no signing key).
    """
    _require_configured()
    client = get_client()
    _team_access(client, project_id, user_id, columns=None)
    signed = install_state.make_state(user_id, str(project_id), deadlines.now_utc())
    if signed is None:
        logger.error("discord: no key to sign an install's state")
        raise HTTPException(status_code=503, detail=DISCORD_UNAVAILABLE)
    return {"url": api.authorize_url(signed)}


def _store(client, project_id: str, user_id: str, webhook: api.Webhook) -> dict:
    """Write the team's connection: a new row, or the same row with its new channel and webhook.
    The toggles are not named, so a reconnect keeps them and a new row takes the defaults."""
    res = (
        client.table("discord_connections")
        .upsert(
            {
                "project_id": project_id,
                "guild_id": webhook.guild_id,
                "channel_id": webhook.channel_id,
                "webhook_id": webhook.id,
                "webhook_token": webhook.token,
                "connected_by": user_id,
                "state": "active",
                "broken_at": None,
            },
            on_conflict="project_id",
        )
        .execute()
    )
    return (res.data or [{}])[0]


def _held_by_another_team(client, channel_id: str, project_id: str) -> bool:
    """Whether a team other than ``project_id`` is connected to the channel: one channel, one team."""
    rows = (
        client.table("discord_connections")
        .select("project_id")
        .eq("channel_id", channel_id)
        .neq("project_id", project_id)
        .limit(1)
        .execute()
    ).data or []
    return bool(rows)


def connect(user_id: str, code: object, state: object) -> dict:
    """Finish an install: trade Discord's ``code`` for the channel's webhook and store it.

    The team comes from the signed ``state``, because Discord returns the browser to one address
    for every team. The caller must be the person the ``state`` names and still on that team. A
    channel another team holds is refused and the webhook just made is deleted; a team already
    connected gets its new channel and its old webhook is deleted.

    Who can call: the member of the team who started the install.
    Returns: the connection, as ``get_connection`` answers it.
    Raises: 404 (feature off, or the team is gone), 400 (a ``state`` that is wrong, expired or
    someone else's; a ``code`` Discord refuses), 403 (no longer on the team), 409 (the channel is
    another team's), 503 (Discord cannot be asked).
    """
    _require_configured()
    if not isinstance(state, str) or len(state) > _MAX_STATE_LENGTH:
        raise HTTPException(status_code=400, detail=STATE_EXPIRED)
    named = install_state.read_state(state, deadlines.now_utc())
    if named is None or named[0] != user_id:
        raise HTTPException(status_code=400, detail=STATE_EXPIRED)
    if not isinstance(code, str) or not code or len(code) > _MAX_CODE_LENGTH:
        raise HTTPException(status_code=400, detail=NOT_ACCEPTED)
    project_id = named[1]

    client = get_client()
    project, previous = _team_access(client, project_id, user_id, columns=_WEBHOOK_COLUMNS)

    try:
        webhook = api.exchange_code(code)
    except api.DiscordRefused:
        raise HTTPException(status_code=400, detail=NOT_ACCEPTED) from None
    except api.DiscordUnavailable:
        raise HTTPException(status_code=503, detail=DISCORD_UNAVAILABLE) from None

    # From here on Discord holds a webhook nothing else knows about: whatever stops the connection
    # from being stored (another team's channel, a lost race for it, a database failure) deletes it.
    row = None
    try:
        if not _held_by_another_team(client, webhook.channel_id, project_id):
            row = _store(client, project_id, user_id, webhook)
    except DatabaseConflictError:
        pass  # another team took the channel between the read and the write
    except Exception:
        api.delete_webhook(webhook.id, webhook.token)
        raise
    if row is None:
        api.delete_webhook(webhook.id, webhook.token)
        raise HTTPException(status_code=409, detail=CHANNEL_TAKEN)

    if previous is not None and previous.get("webhook_id") != webhook.id:
        api.delete_webhook(previous["webhook_id"], previous["webhook_token"])
    events.record(
        "discord_connected",
        actor_id=user_id,
        class_id=str(project["class_id"]) if project.get("class_id") else None,
        project_id=project_id,
        meta={"replaced": previous is not None},
    )
    logger.info(
        "discord: team connected | project_id=%s webhook_id=%s replaced=%s",
        project_id,
        webhook.id,
        previous is not None,
    )
    return _payload(project_id, {**(previous or {}), **row})


def update_toggles(project_id: UUID | str, user_id: str, toggles: dict[str, bool]) -> dict:
    """Switch reminder kinds on or off; a kind not named stays as it is.

    Who can call: a member of the team.
    Returns: the connection, as ``get_connection`` answers it.
    Raises: 404, 403, 400 (no toggle named), 409 (not connected).
    """
    _require_configured()
    if not toggles:
        raise HTTPException(status_code=400, detail=NOTHING_TO_UPDATE)
    client = get_client()
    _, row = _team_access(client, project_id, user_id)
    if row is None:
        raise HTTPException(status_code=409, detail=CONNECT_FIRST)
    changes = {TOGGLE_COLUMNS[name]: bool(value) for name, value in toggles.items()}
    res = (
        client.table("discord_connections")
        .update(changes)
        .eq("project_id", str(project_id))
        .select(_PUBLIC_COLUMNS)
        .execute()
    )
    if not res.data:  # disconnected between the read and the write
        raise HTTPException(status_code=409, detail=CONNECT_FIRST)
    return _payload(project_id, res.data[0])


def disconnect(project_id: UUID | str, user_id: str) -> None:
    """Disconnect the team: delete its row (its queued posts go with it), then its webhook at
    Discord, best effort. A team that is not connected is left as it is.

    Who can call: a member of the team.
    Raises: 404, 403.
    """
    _require_configured()
    client = get_client()
    _, row = _team_access(client, project_id, user_id, columns=_WEBHOOK_COLUMNS)
    if row is None:
        return
    client.table("discord_connections").delete().eq("project_id", str(project_id)).execute()
    api.delete_webhook(row["webhook_id"], row["webhook_token"])
    logger.info(
        "discord: team disconnected | project_id=%s webhook_id=%s", project_id, row["webhook_id"]
    )


def mark_broken(client, project_id: str, now: datetime) -> None:
    """Discord answered that the team's webhook is gone: the connection is ``broken`` and every
    post still queued for the team is skipped. Nothing posts until the team connects again."""
    fan_out(
        {
            "connection": lambda: (
                client.table("discord_connections")
                .update(
                    {"state": "broken", "broken_at": now.isoformat()},
                    returning=ReturnMethod.minimal,
                )
                .eq("project_id", str(project_id))
                .execute()
            ),
            "posts": lambda: (
                client.table("discord_posts")
                .update(
                    {"status": "skipped", "last_error": "connection_broken"},
                    returning=ReturnMethod.minimal,
                )
                .eq("project_id", str(project_id))
                .in_("status", ["pending", "sending"])
                .execute()
            ),
        }
    )
    logger.warning("discord: connection broken | project_id=%s", project_id)


def send_test(project_id: UUID | str, user_id: str) -> dict:
    """Post the test message to the team's channel. It is the person's own click, so it posts
    whether or not ``CHAT_REMINDERS`` names Discord.

    Who can call: a member of the team.
    Returns: ``{"sent": true}``.
    Raises: 404, 403, 409 (not connected, or Discord says the webhook is gone: the connection
    is then ``broken``), 502 (Discord did not take the message).
    """
    _require_configured()
    client = get_client()
    _, row = _team_access(client, project_id, user_id, columns=_WEBHOOK_COLUMNS)
    if row is None:
        raise HTTPException(status_code=409, detail=CONNECT_FIRST)
    if row.get("state") == "broken":
        raise HTTPException(status_code=409, detail=BROKEN)
    result = api.execute_webhook(row["webhook_id"], row["webhook_token"], TEST_MESSAGE)
    if result.outcome == "sent":
        return {"sent": True}
    if result.outcome == "gone":
        mark_broken(client, str(project_id), deadlines.now_utc())
        raise HTTPException(status_code=409, detail=BROKEN)
    raise HTTPException(status_code=502, detail=TEST_FAILED)
