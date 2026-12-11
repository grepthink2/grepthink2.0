"""Discord's HTTP calls: the install's address, the code exchange, and a channel webhook's post
and delete.

A webhook's address holds its token (``/webhooks/<id>/<token>``), and whoever holds it can post to
the channel. So nothing here logs an address, a response body or an exception's text: log lines
carry the webhook's id, a status code and an exception's type. httpx logs each request's address
itself, and a filter on its logger takes the token out (``redact_webhook_token``, which Sentry's
scrubbing applies too).
"""

from __future__ import annotations

import logging
import re
from dataclasses import dataclass
from typing import Literal
from urllib.parse import urlencode

import httpx

from app.config import settings
from app.core.sentry import redact_webhook_token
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

_SNOWFLAKE = re.compile(r"[0-9]{1,32}")
_WEBHOOK_TOKEN = re.compile(r"[A-Za-z0-9_.-]{1,256}")


class _NoWebhookTokens(logging.Filter):
    """Takes a webhook's token out of what httpx logs about a request (its address)."""

    def filter(self, record: logging.LogRecord) -> bool:
        if isinstance(record.msg, str):
            record.msg = redact_webhook_token(record.msg)
        if isinstance(record.args, tuple):
            record.args = tuple(
                redact_webhook_token(str(arg)) if isinstance(arg, (str, httpx.URL)) else arg
                for arg in record.args
            )
        return True


logging.getLogger("httpx").addFilter(_NoWebhookTokens())


def _client() -> httpx.Client:
    return httpx.Client(timeout=TIMEOUT_SECONDS)


def configured() -> bool:
    """Whether the Discord application is set: both its client id and its secret."""
    return bool(settings.DISCORD_CLIENT_ID and settings.DISCORD_CLIENT_SECRET)


def redirect_uri() -> str:
    """Where Discord returns the browser: the web client's callback route."""
    return f"{frontend_url()}/app/discord/callback"


def authorize_url(state: str) -> str:
    """Discord's install screen for this application, carrying ``state`` back to the callback."""
    query = urlencode(
        {
            "client_id": settings.DISCORD_CLIENT_ID,
            "response_type": "code",
            "scope": SCOPES,
            "redirect_uri": redirect_uri(),
            "state": state,
        }
    )
    return f"{AUTHORIZE}?{query}"


@dataclass(frozen=True)
class Webhook:
    """The channel webhook an install made. ``token`` is the secret that posts to the channel."""

    id: str
    token: str
    channel_id: str
    guild_id: str

    def __repr__(self) -> str:  # never the token, wherever a webhook is printed
        return (
            f"Webhook(id={self.id!r}, channel_id={self.channel_id!r}, guild_id={self.guild_id!r})"
        )


class DiscordRefused(Exception):
    """Discord answered the code exchange with a refusal, or with no usable webhook."""


class DiscordUnavailable(Exception):
    """Discord could not be asked: a timeout, no connection, a rate limit or a 5xx."""


def _webhook_from(body: object) -> Webhook | None:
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
    return Webhook(id=ids[0], token=token, channel_id=ids[1], guild_id=ids[2])


def exchange_code(code: str) -> Webhook:
    """Finish an install: trade Discord's ``code`` for the webhook of the channel the person picked.

    Raises ``DiscordRefused`` when Discord does not accept the code (used, expired, another
    redirect address) or answers without a webhook, and ``DiscordUnavailable`` when it cannot be
    asked right now. Neither carries the code or Discord's words.
    """
    try:
        with _client() as http:
            response = http.post(
                f"{API}/oauth2/token",
                data={
                    "grant_type": "authorization_code",
                    "code": code,
                    "redirect_uri": redirect_uri(),
                },
                auth=(settings.DISCORD_CLIENT_ID, settings.DISCORD_CLIENT_SECRET),
            )
    except httpx.HTTPError as exc:
        logger.warning("discord: code exchange failed | %s", type(exc).__name__)
        raise DiscordUnavailable("Discord could not be reached") from None
    status = response.status_code
    if status == 429 or status >= 500:
        logger.warning("discord: code exchange answered %s", status)
        raise DiscordUnavailable(f"Discord answered {status}")
    if status >= 400:
        logger.info("discord: code refused | status=%s", status)
        raise DiscordRefused(f"Discord answered {status}")
    try:
        body = response.json()
    except ValueError:
        body = None
    webhook = _webhook_from(body)
    if webhook is None:
        logger.warning("discord: code exchange answered %s without a webhook", status)
        raise DiscordRefused("Discord answered without a webhook")
    return webhook


@dataclass(frozen=True)
class PostResult:
    """What became of a post. ``sent``; ``gone`` (the webhook no longer exists and must not be used
    again); ``retry`` (try later, after ``retry_after`` seconds when Discord named a wait);
    ``failed`` (Discord refused this message, ``status`` says how)."""

    outcome: Literal["sent", "gone", "retry", "failed"]
    retry_after: float = 0
    status: int = 0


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


def execute_webhook(webhook_id: str, token: str, content: str) -> PostResult:
    """Post ``content`` to the webhook's channel. Never raises.

    The message can ping no one (``allowed_mentions`` parses nothing) and shows no link previews
    (flag 4).
    """
    try:
        with _client() as http:
            response = http.post(
                f"{API}/webhooks/{webhook_id}/{token}",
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


def delete_webhook(webhook_id: str, token: str) -> None:
    """Delete a webhook at Discord, best effort: never raises, and logs how Discord answered."""
    try:
        with _client() as http:
            response = http.delete(f"{API}/webhooks/{webhook_id}/{token}")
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
            "discord: webhook deleted | webhook_id=%s status=%s", webhook_id, response.status_code
        )
