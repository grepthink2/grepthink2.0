"""Calendar feed views: the caller's link, and the public feed it points to.

``GET /api/calendar/feed`` answers ``{enabled, path, last_fetched_at}``; ``POST`` creates the link
or replaces it (the old one stops working) and answers the same; ``DELETE`` turns it off (204).
``GET /api/calendar/{token}.ics`` is public: the calendar, or 404 for any token that is not a live
link.
"""

from __future__ import annotations

from fastapi import Depends, HTTPException, Request, Response, status
from slowapi.util import get_remote_address

from app.calendar_feed import controller
from app.dependencies import require_user
from app.limiter import limiter

#: What a calendar app is told: private to whoever holds the link, fresh for five minutes.
CACHE_CONTROL = "private, max-age=300"


def get_feed(user_id: str = Depends(require_user)) -> dict:
    return controller.get_feed(user_id)


def create_feed(user_id: str = Depends(require_user)) -> dict:
    return controller.create_feed(user_id)


def delete_feed(user_id: str = Depends(require_user)) -> Response:
    controller.delete_feed(user_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


def _feed_rate_key(request: Request) -> str:
    """The rate-limit bucket of a feed request: the user the token names.

    On Vercel every request arrives from the proxy's address, so a limit keyed by address would
    be one bucket shared by everybody. A token that names no user falls back to the address.
    """
    user = controller.token_user(request.path_params.get("token"))
    return f"calendar-feed:{user}" if user else get_remote_address(request)


@limiter.limit("20/minute", key_func=_feed_rate_key)
def get_feed_ics(request: Request, token: str) -> Response:
    body = controller.feed_ics(token)
    if body is None:
        # The answer FastAPI gives a path it does not know: nothing says what was wrong.
        raise HTTPException(status_code=404, detail="Not Found")
    return Response(
        content=body,
        media_type="text/calendar; charset=utf-8",
        headers={"Cache-Control": CACHE_CONTROL},
    )
