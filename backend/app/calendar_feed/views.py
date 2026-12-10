"""Calendar feed views: the caller's link, and the public feed it points to.

``GET /api/calendar/feed`` answers ``{enabled, path, last_fetched_at}``; ``POST`` creates the link
or replaces it (the old one stops working) and answers the same; ``DELETE`` turns it off (204).
``GET /api/calendar/{token}.ics`` is public: the calendar, or 404 for any token that is not a live
link.
"""

from __future__ import annotations

import hashlib

from fastapi import Depends, HTTPException, Request, Response, status
from slowapi.util import get_remote_address

from app.calendar_feed import controller
from app.dependencies import require_user
from app.limiter import limiter

#: What a calendar app is told: private to whoever holds the link, fresh for five minutes.
CACHE_CONTROL = "private, max-age=300"


#: The account routes answer the link itself: no cache keeps a copy.
NO_STORE = "no-store"


def get_feed(response: Response, user_id: str = Depends(require_user)) -> dict:
    response.headers["Cache-Control"] = NO_STORE
    return controller.get_feed(user_id)


def create_feed(response: Response, user_id: str = Depends(require_user)) -> dict:
    response.headers["Cache-Control"] = NO_STORE
    return controller.create_feed(user_id)


def delete_feed(user_id: str = Depends(require_user)) -> Response:
    controller.delete_feed(user_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT, headers={"Cache-Control": NO_STORE})


def _feed_rate_key(request: Request) -> str:
    """The rate-limit bucket of a feed request: a hash of the whole token.

    Not the user the token names, which anyone who knows a classmate's id could spend with forged
    tokens; and not the address, which on Vercel is the proxy's for every request. A digest, so the
    token is neither stored as a key nor written in slowapi's "exceeded" log line. The address only
    when there is no token at all.
    """
    token = request.path_params.get("token")
    if not token:
        return get_remote_address(request)
    return "calendar-feed:" + hashlib.sha256(token.encode()).hexdigest()[:32]


# One fixed scope for every link: slowapi's default scope is the request's path, the token itself.
@limiter.shared_limit("20/minute", scope="calendar-feed", key_func=_feed_rate_key)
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
