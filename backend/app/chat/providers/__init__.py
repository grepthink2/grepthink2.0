"""The chat services, by name: the only way the rest of the app reaches one.

To add a service: a module here with its ``Provider``, its name in ``ORDER`` and ``_PROVIDERS``, and
its name in the tables' ``provider`` check (docs/agents/chat.md has the whole list).
"""

from __future__ import annotations

import logging

import httpx

from app.chat.providers import discord
from app.chat.providers.base import Provider
from app.config import settings

logger = logging.getLogger(__name__)

#: The order people see the services in.
ORDER: tuple[str, ...] = ("discord",)
_PROVIDERS: dict[str, Provider] = {"discord": discord.provider}


def get(name: str) -> Provider | None:
    """The provider stored as ``name``, or ``None`` when there is none."""
    return _PROVIDERS.get(name)


def configured() -> list[Provider]:
    """The services this server has an application for, in ``ORDER``."""
    return [_PROVIDERS[name] for name in ORDER if _PROVIDERS[name].configured()]


def sending(name: str) -> bool:
    """Whether ``CHAT_REMINDERS`` names this service, so its reminders are posted."""
    return name in _PROVIDERS and name in settings.CHAT_REMINDERS


def posting() -> list[Provider]:
    """The services reminders go out to now: configured, and named in ``CHAT_REMINDERS``."""
    return [provider for provider in configured() if sending(provider.name)]


def redact(text: str) -> str:
    """``text`` with every service's secrets taken out, configured or not."""
    for provider in _PROVIDERS.values():
        text = provider.redact(text)
    return text


def warn_of_unknown_names() -> None:
    """Log the names in ``CHAT_REMINDERS`` that are no service. They are ignored."""
    unknown = sorted(settings.CHAT_REMINDERS - _PROVIDERS.keys())
    if unknown:
        logger.warning("chat: CHAT_REMINDERS names no such service | %s", ", ".join(unknown))


class _NoSecrets(logging.Filter):
    """Takes the services' secrets out of what httpx logs about a request (its address)."""

    def filter(self, record: logging.LogRecord) -> bool:
        if isinstance(record.msg, str):
            record.msg = redact(record.msg)
        if isinstance(record.args, tuple):
            record.args = tuple(
                redact(str(arg)) if isinstance(arg, (str, httpx.URL)) else arg
                for arg in record.args
            )
        return True


logging.getLogger("httpx").addFilter(_NoSecrets())
warn_of_unknown_names()
