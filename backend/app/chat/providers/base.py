"""What a chat service looks like to the rest of ``app.chat``.

The core owns every rule (who may, the queue, the claim, when a reminder is still true) and names no
service. A provider owns what differs by service (its install, its markup, its answers) and holds no
rule. ``Provider`` is the whole seam between them.
"""

from __future__ import annotations

import re
import unicodedata
from collections.abc import Mapping
from dataclasses import dataclass, field
from typing import Any, Literal, Protocol

#: What stands in for a secret in a log line or a Sentry event.
FILTERED = "[Filtered]"

#: Control, format, surrogate and private-use characters: invisible, or they reorder the line.
_INVISIBLE = frozenset({"Cc", "Cf", "Cs", "Co"})
_SPACES = re.compile(r"\s+")


@dataclass(frozen=True)
class Channel:
    """The channel an install was given. ``webhook_secret`` is what posts to it; ``webhook_id`` is
    ``None`` for a service that names its webhooks no other way."""

    workspace_id: str
    channel_id: str
    webhook_id: str | None
    webhook_secret: str = field(repr=False)  # never printed, wherever a channel is

    def columns(self) -> dict[str, str | None]:
        """The channel as its ``chat_connections`` columns."""
        return {
            "workspace_id": self.workspace_id,
            "channel_id": self.channel_id,
            "webhook_id": self.webhook_id,
            "webhook_secret": self.webhook_secret,
        }


@dataclass(frozen=True)
class PostResult:
    """What became of a post. ``sent``; ``gone`` (the webhook no longer exists and must not be used
    again); ``retry`` (try later, after ``retry_after`` seconds when the service named a wait);
    ``failed`` (the service refused this message). ``status`` is its HTTP status, 0 for no answer."""

    outcome: Literal["sent", "gone", "retry", "failed"]
    status: int = 0
    retry_after: float = 0


class ProviderRefused(Exception):
    """The service answered the code exchange with a refusal, or with no usable webhook."""


class ProviderUnavailable(Exception):
    """The service could not be asked: a timeout, no connection, a rate limit or a 5xx."""


class Provider(Protocol):
    """One chat service. ``connection`` is a ``chat_connections`` row, or the columns of one."""

    #: The stored value (``discord``) and the word people read (``Discord``).
    name: str
    label: str
    #: The web client's route the service returns the browser to.
    callback_path: str
    #: What one message may hold.
    max_lines: int
    max_content: int

    def configured(self) -> bool:
        """Whether this server has the service's application set up."""

    def authorize_url(self, state: str) -> str:
        """The service's install screen, carrying ``state`` back to the callback."""

    def exchange_code(self, code: str) -> Channel:
        """Finish an install. Raises ``ProviderRefused`` or ``ProviderUnavailable``, and neither
        carries the code or the service's words."""

    def channel_url(self, connection: Mapping[str, Any]) -> str:
        """A link that opens the channel."""

    def render(self, kind: str, payload: Mapping[str, Any]) -> str:
        """One reminder as a line in the service's markup, or ``""`` when it cannot be shown. What a
        person typed shows literally: it can ping no one, link nothing and break no line."""

    def post(self, connection: Mapping[str, Any], content: str) -> PostResult:
        """Post ``content`` to the channel. Never raises."""

    def forget(self, connection: Mapping[str, Any]) -> None:
        """Remove the webhook at the service, best effort. Never raises."""

    def redact(self, text: str) -> str:
        """``text`` with the service's secrets taken out, for a log line or a Sentry event."""


def one_line(text: object, limit: int) -> str:
    """``text`` as one line, its invisible characters dropped, cut to ``limit`` characters. Every
    provider starts from this and then escapes its own markup, so a cut never splits an escape."""
    if text is None:
        return ""
    plain = "".join(
        " " if ch.isspace() else ch
        for ch in str(text)
        if ch.isspace() or unicodedata.category(ch) not in _INVISIBLE
    )
    plain = _SPACES.sub(" ", plain).strip()
    if len(plain) > limit:
        plain = plain[: max(limit - 1, 0)].rstrip() + "…"
    return plain
