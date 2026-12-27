"""Discord, as a chat provider: the install's address, the code exchange, a channel webhook's post
and delete, and a reminder in Discord's markup.

A webhook's address holds its token (``/webhooks/<id>/<token>``), and whoever holds it can post to
the channel. So nothing here logs an address, a response body or an exception's text: log lines
carry the webhook's id, a status code and an exception's type. httpx logs each request's address
itself, and a filter on its logger takes the token out (``app.chat.providers``, with ``redact``,
which Sentry's scrubbing applies too).
"""

from __future__ import annotations

import logging
import re
from collections.abc import Mapping
from typing import Any
from urllib.parse import urlencode

import httpx

from app.assignments import deadlines
from app.chat.providers.base import (
    FILTERED,
    Channel,
    PostResult,
    ProviderRefused,
    ProviderUnavailable,
    one_line,
)
from app.config import settings
from app.utils.links import is_http_link
from app.utils.urls import frontend_url

logger = logging.getLogger(__name__)

API = "https://discord.com/api/v10"
AUTHORIZE = "https://discord.com/oauth2/authorize"
#: One install screen: a webhook for the channel the person picks, and the server's slash commands.
SCOPES = "webhook.incoming applications.commands"
#: Each call's budget. Posts happen inside the dispatch tick, which has seconds in all.
TIMEOUT_SECONDS = 3.0
#: The longest wait a 429 can ask of us; a longer one is read as this.
MAX_RETRY_AFTER_SECONDS = 3600.0

#: The longest address a line links to. A stored link may be far longer (a class's review link has
#: no limit of its own), and one that long would take the line past ``max_content``.
MAX_LINK_LENGTH = 500

_SNOWFLAKE = re.compile(r"[0-9]{1,32}")
_WEBHOOK_TOKEN = re.compile(r"[A-Za-z0-9_.-]{1,256}")
#: A webhook's address, .../webhooks/<id>/<token>, wherever it is written.
_WEBHOOK_ADDRESS = re.compile(r"(/webhooks/\d+/)[^/\s\"'<>?#]+")
_SEPARATOR = " · "
#: Every character Discord reads as markup inside a line.
_MARKUP = re.compile(r"([\\*_~`|\[\]()<>#])")
#: What a link's address must not hold to sit inside ``[label](address)``.
_BREAKS_A_LINK = re.compile(r"[<>()\s]")


def _client() -> httpx.Client:
    return httpx.Client(timeout=TIMEOUT_SECONDS)


# -------------------------------------------------------------------- lines ----


def escape(text: object, limit: int = 100) -> str:
    """``text`` as Discord shows it literally: one line, its Markdown and mention markup escaped,
    invisible characters dropped, and cut to ``limit`` characters as a reader counts them."""
    return _MARKUP.sub(r"\\\1", one_line(text, limit))


def _unix(value: object) -> int | None:
    """A stored instant as Unix seconds, for Discord's timestamp markup; ``None`` if it is none."""
    if not isinstance(value, str):
        return None
    try:
        parsed = deadlines.parse_ts(value)
    except ValueError:
        return None
    return int(parsed.timestamp()) if parsed is not None else None


def _link(label: str, url: object) -> str | None:
    """``[label](url)`` when ``url`` is a full link, short enough for a line, that cannot break
    out of the brackets."""
    if not is_http_link(url) or len(str(url)) > MAX_LINK_LENGTH or _BREAKS_A_LINK.search(str(url)):
        return None
    return f"[{label}]({url})"


# -------------------------------------------------------------- the answers ----


def _channel_from(body: object) -> Channel | None:
    """The webhook in a token response, when it has the four fields in the shape Discord documents.
    The ids are digits and the token is URL-safe, so each is safe in an address."""
    raw = body.get("webhook") if isinstance(body, dict) else None
    if not isinstance(raw, dict):
        return None
    ids = [raw.get("id"), raw.get("channel_id"), raw.get("guild_id")]
    token = raw.get("token")
    if not all(isinstance(value, str) and _SNOWFLAKE.fullmatch(value) for value in ids):
        return None
    if not isinstance(token, str) or not _WEBHOOK_TOKEN.fullmatch(token):
        return None
    return Channel(workspace_id=ids[2], channel_id=ids[1], webhook_id=ids[0], webhook_secret=token)


def _retry_after(response: httpx.Response) -> float:
    """The wait a 429 asks for, in seconds: its ``Retry-After`` header, else its body's
    ``retry_after``; 0 when neither reads as a number."""
    raw = response.headers.get("Retry-After")
    if raw is None:
        try:
            body = response.json()
        except ValueError:
            body = None
        raw = body.get("retry_after") if isinstance(body, dict) else None
    if isinstance(raw, bool) or not isinstance(raw, (str, int, float)):
        return 0.0
    try:
        seconds = float(raw)
    except ValueError:
        return 0.0
    if seconds != seconds:  # NaN
        return 0.0
    return min(max(seconds, 0.0), MAX_RETRY_AFTER_SECONDS)


# ----------------------------------------------------------------- provider ----


class Discord:
    """``base.Provider`` for Discord."""

    name = "discord"
    label = "Discord"
    callback_path = "/app/discord/callback"
    max_lines = 10
    #: Discord's limit on a message's content.
    max_content = 2000

    def configured(self) -> bool:
        """Whether the Discord application is set: both its client id and its secret."""
        return bool(settings.DISCORD_CLIENT_ID and settings.DISCORD_CLIENT_SECRET)

    def _redirect_uri(self) -> str:
        """Where Discord returns the browser: the web client's callback route."""
        return f"{frontend_url()}{self.callback_path}"

    def authorize_url(self, state: str) -> str:
        """Discord's install screen for this application, carrying ``state`` back to the callback."""
        query = urlencode(
            {
                "client_id": settings.DISCORD_CLIENT_ID,
                "response_type": "code",
                "scope": SCOPES,
                "redirect_uri": self._redirect_uri(),
                "state": state,
            }
        )
        return f"{AUTHORIZE}?{query}"

    def exchange_code(self, code: str) -> Channel:
        """Finish an install: trade Discord's ``code`` for the webhook of the channel the person picked.

        Raises ``ProviderRefused`` when Discord does not accept the code (used, expired, another
        redirect address) or answers without a webhook, and ``ProviderUnavailable`` when it cannot be
        asked right now. Neither carries the code or Discord's words.
        """
        try:
            with _client() as http:
                response = http.post(
                    f"{API}/oauth2/token",
                    data={
                        "grant_type": "authorization_code",
                        "code": code,
                        "redirect_uri": self._redirect_uri(),
                    },
                    auth=(settings.DISCORD_CLIENT_ID, settings.DISCORD_CLIENT_SECRET),
                )
        except httpx.HTTPError as exc:
            logger.warning("discord: code exchange failed | %s", type(exc).__name__)
            raise ProviderUnavailable("Discord could not be reached") from None
        status = response.status_code
        if status == 429 or status >= 500:
            logger.warning("discord: code exchange answered %s", status)
            raise ProviderUnavailable(f"Discord answered {status}")
        if status >= 400:
            logger.info("discord: code refused | status=%s", status)
            raise ProviderRefused(f"Discord answered {status}")
        try:
            body = response.json()
        except ValueError:
            body = None
        channel = _channel_from(body)
        if channel is None:
            logger.warning("discord: code exchange answered %s without a webhook", status)
            raise ProviderRefused("Discord answered without a webhook")
        return channel

    def channel_url(self, connection: Mapping[str, Any]) -> str:
        """The channel in Discord's own client. A webhook gives no channel name to show instead."""
        return (
            f"https://discord.com/channels/{connection['workspace_id']}/{connection['channel_id']}"
        )

    def render(self, kind: str, payload: Mapping[str, Any]) -> str:
        """One reminder as a line of a post, or ``""`` when the payload cannot be shown."""
        if kind in ("ta_meeting", "meeting", "final_review"):
            start = _unix(payload.get("starts_at"))
            if start is None:
                return ""
            if payload.get("which") == "day":
                parts = [f"**Final review** <t:{start}:F>"]
            else:
                title = escape(payload.get("title")) or "Meeting"
                parts = [f"**{title}** <t:{start}:R>", f"<t:{start}:t>"]
            room = escape(payload.get("location"))
            if room:
                parts.append(room)
            parts.append(_link("Join on Zoom", payload.get("zoom_url")))
            parts.append(_link("Open in GrepThink", payload.get("link")))
            return _SEPARATOR.join(part for part in parts if part)
        if kind == "deadline":
            closes = _unix(payload.get("closes_at"))
            if closes is None:
                return ""
            shown = closes - 60  # one minute before it closes, as the app shows a deadline
            title = escape(payload.get("title")) or "Assignment"
            parts = [
                f"**{title}** closes <t:{shown}:R>",
                f"<t:{shown}:t>",
                _link("Open in GrepThink", payload.get("link")),
            ]
            return _SEPARATOR.join(part for part in parts if part)
        if kind == "sprint":
            words = {"start": "starts today", "end": "ends today"}.get(payload.get("edge"))
            if words is None:
                return ""
            name = escape(payload.get("name")) or "Sprint"
            parts = [f"**{name}** {words}", _link("Open the board", payload.get("link"))]
            return _SEPARATOR.join(part for part in parts if part)
        return ""

    def post(self, connection: Mapping[str, Any], content: str) -> PostResult:
        """Post ``content`` to the webhook's channel. Never raises.

        The message can ping no one (``allowed_mentions`` parses nothing) and shows no link previews
        (flag 4).
        """
        webhook_id = connection["webhook_id"]
        try:
            with _client() as http:
                response = http.post(
                    f"{API}/webhooks/{webhook_id}/{connection['webhook_secret']}",
                    params={"wait": "true"},
                    json={"content": content, "allowed_mentions": {"parse": []}, "flags": 4},
                )
        except httpx.HTTPError as exc:
            logger.warning(
                "discord: post failed | webhook_id=%s error=%s", webhook_id, type(exc).__name__
            )
            return PostResult("retry")
        status = response.status_code
        if 200 <= status < 300:
            return PostResult("sent", status=status)
        logger.warning("discord: post refused | webhook_id=%s status=%s", webhook_id, status)
        if status == 404:
            return PostResult("gone", status=status)
        if status == 429:
            return PostResult("retry", retry_after=_retry_after(response), status=status)
        if status >= 500:
            return PostResult("retry", status=status)
        return PostResult("failed", status=status)

    def forget(self, connection: Mapping[str, Any]) -> None:
        """Delete the webhook at Discord, best effort: never raises, and logs how Discord answered."""
        webhook_id = connection["webhook_id"]
        try:
            with _client() as http:
                response = http.delete(
                    f"{API}/webhooks/{webhook_id}/{connection['webhook_secret']}"
                )
        except httpx.HTTPError as exc:
            logger.warning(
                "discord: webhook delete failed | webhook_id=%s error=%s",
                webhook_id,
                type(exc).__name__,
            )
            return
        if response.status_code >= 300 and response.status_code != 404:
            logger.warning(
                "discord: webhook delete refused | webhook_id=%s status=%s",
                webhook_id,
                response.status_code,
            )
        else:
            logger.info(
                "discord: webhook deleted | webhook_id=%s status=%s",
                webhook_id,
                response.status_code,
            )

    def redact(self, text: str) -> str:
        """``text`` with the token of any Discord webhook address in it filtered."""
        if "/webhooks/" not in text:
            return text
        return _WEBHOOK_ADDRESS.sub(rf"\1{FILTERED}", text)


provider = Discord()
