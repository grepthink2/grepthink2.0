"""Discord connection views: parameters, the caller, and the answers.

Starting an install, finishing one and the test message are limited per signed-in user
(``_discord_rate_key``): each asks Discord for something.
"""

from __future__ import annotations

from uuid import UUID

from fastapi import Depends, Request, Response, status
from slowapi.util import get_remote_address

from app.dependencies import require_user
from app.discord import controller
from app.discord.models import ConnectRequest, UpdateTogglesRequest
from app.limiter import limiter


def _caller(request: Request, user_id: str = Depends(require_user)) -> str:
    """The signed-in user, also kept on the request as its rate-limit key."""
    request.state.discord_rate_key = user_id
    return user_id


def _discord_rate_key(request: Request) -> str:
    """A limited request's bucket: the signed-in user's own. On Vercel every request arrives from
    the proxy's address, so a limit keyed by address would be one bucket for everybody; the address
    is only a fallback (the limit is checked after ``_caller`` has run)."""
    return getattr(request.state, "discord_rate_key", None) or get_remote_address(request)


def get_connection(project_id: UUID, user_id: str = Depends(require_user)) -> dict:
    return controller.get_connection(project_id, user_id)


@limiter.limit("10/minute", key_func=_discord_rate_key)
def authorize(request: Request, project_id: UUID, user_id: str = Depends(_caller)) -> dict:
    return controller.authorize(project_id, user_id)


@limiter.limit("10/minute", key_func=_discord_rate_key)
def connect(request: Request, data: ConnectRequest, user_id: str = Depends(_caller)) -> dict:
    return controller.connect(user_id, data.code, data.state)


def update_toggles(
    project_id: UUID, data: UpdateTogglesRequest, user_id: str = Depends(require_user)
) -> dict:
    return controller.update_toggles(project_id, user_id, dict(data.toggles))


def disconnect(project_id: UUID, user_id: str = Depends(require_user)) -> Response:
    controller.disconnect(project_id, user_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@limiter.limit("10/minute", key_func=_discord_rate_key)
def send_test(request: Request, project_id: UUID, user_id: str = Depends(_caller)) -> dict:
    return controller.send_test(project_id, user_id)
