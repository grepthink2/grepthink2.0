"""The signed ``state`` of a Discord install.

Discord returns the browser to one fixed address that names no team, so the ``state`` carries who
started the install, for which team, and until when: ``<base64url of "user:project:expiry">.<base64url
HMAC-SHA256>``. Only this API can write one, so the team an install finishes for is the team it was
started for, by the same signed-in person, within ten minutes.

A ``state`` is a credential while it lives: it is never logged.
"""

from __future__ import annotations

import base64
import binascii
import hashlib
import hmac
from datetime import datetime, timedelta

from app.config import settings

#: How long an install may take, from "Connect Discord" to Discord's return.
TTL = timedelta(minutes=10)

#: What the derived key is for, so it differs from SUPABASE_JWT_SECRET itself and from every other
#: key derived from it, and nothing signed with one can be replayed as another.
_KEY_DERIVATION_LABEL = b"grepthink/discord-state/v1"


def _signing_key() -> bytes | None:
    """``DISCORD_STATE_SECRET``, else a key derived from ``SUPABASE_JWT_SECRET``, else ``None``.

    Read on every call, not at import, so a changed setting takes effect at once.
    """
    if settings.DISCORD_STATE_SECRET:
        return settings.DISCORD_STATE_SECRET.encode()
    if settings.SUPABASE_JWT_SECRET:
        return hmac.new(
            settings.SUPABASE_JWT_SECRET.encode(), _KEY_DERIVATION_LABEL, hashlib.sha256
        ).digest()
    return None


def _b64(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).decode().rstrip("=")


def _signature(key: bytes, body: str) -> str:
    return _b64(hmac.new(key, f"discord-state:v1:{body}".encode(), hashlib.sha256).digest())


def make_state(user_id: str, project_id: str, now: datetime) -> str | None:
    """The ``state`` for ``user_id`` connecting ``project_id``, good for ``TTL`` from ``now``;
    ``None`` when no key is configured."""
    key = _signing_key()
    if key is None:
        return None
    expires = int((now + TTL).timestamp())
    body = _b64(f"{user_id}:{project_id}:{expires}".encode())
    return f"{body}.{_signature(key, body)}"


def read_state(state: object, now: datetime) -> tuple[str, str] | None:
    """``(user_id, project_id)`` of a ``state`` this API signed that has not expired, else ``None``.
    Never raises, whatever it is handed."""
    key = _signing_key()
    if key is None or not isinstance(state, str) or not state.isascii():
        return None
    body, dot, signature = state.partition(".")
    if not dot or not body or not signature:
        return None
    if not hmac.compare_digest(signature, _signature(key, body)):
        return None
    try:
        text = base64.urlsafe_b64decode(body + "=" * (-len(body) % 4)).decode()
    except (binascii.Error, ValueError):
        return None
    parts = text.split(":")
    if len(parts) != 3 or not parts[2].isdigit():
        return None
    user_id, project_id, expires = parts
    if not user_id or not project_id or int(expires) <= now.timestamp():
        return None
    return user_id, project_id
