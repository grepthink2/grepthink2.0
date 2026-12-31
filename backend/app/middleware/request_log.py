"""One log line for each request, and a record of each one a signed-in user was refused.

The line says whose request it was, what it asked for and how it ended. The record is a
``request_failed`` event (``app.core.events``): Vercel keeps logs for an hour or a day, and somebody
who cannot tell us about a problem is usually found later than that. How to look somebody up:
docs/agents/backend.md, "Finding one person's problem".

Both name the route by its template (``/api/projects/{project_id}``), never by its path or query,
which can hold a token or an email.

An error raised after an answer has started cannot change its status: the line says the status that
was sent and nothing is recorded, but the traceback in the log ends with the same request id.
"""

from __future__ import annotations

import logging
import threading
import time
from collections import Counter

import anyio
import anyio.to_thread
from starlette.datastructures import Headers, MutableHeaders
from starlette.routing import Route
from starlette.types import ASGIApp, Message, Receive, Scope, Send

from app.core import events, request_context

logger = logging.getLogger(__name__)

#: The name of a request that matched no route. Its path is anybody's text.
UNMATCHED = "<no route>"

#: The longest a refused answer waits for its record. While the database is down, each try would
#: otherwise hold the answer for as long as the client's own timeout.
RECORD_TIMEOUT_SECONDS = 2.0

#: So that a page asking in a loop cannot fill the table. Counted in each server process.
RECORDS_PER_MINUTE = 30

#: Refusals the web app meets when nothing is wrong: (method, route, status, code).
EXPECTED: frozenset[tuple[str, str, int, str | None]] = frozenset(
    {
        # Asked again after every email confirmation; the sign-up trigger has made the profile.
        ("POST", "/api/create-user", 409, "profile_exists"),
        # A project's page asks for both and hides the card, whenever somebody looks at a team they
        # are not on.
        ("GET", "/api/projects/{project_id}/meetings", 403, None),
        ("GET", "/api/projects/{project_id}/scrum/summary", 403, None),
    }
)


class _MinuteCount:
    """How often each user was counted in the current minute. It forgets them all at the next one."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._minute = 0
        self._counts: Counter[str] = Counter()

    def allows(self, user_id: str) -> bool:
        """Count one more, and say whether it is within ``RECORDS_PER_MINUTE``."""
        minute = int(time.monotonic() // 60)
        with self._lock:
            if minute != self._minute:
                self._minute = minute
                self._counts.clear()
            self._counts[user_id] += 1
            return self._counts[user_id] <= RECORDS_PER_MINUTE


_records = _MinuteCount()


class RequestLogMiddleware:
    """Outside every other middleware and the handler that answers an unhandled error, so it sees
    each answer as it is sent (``app.main`` adds it through ``TracedFastAPI``)."""

    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return

        started = time.monotonic()
        info, token = request_context.begin(Headers(scope=scope).get("x-vercel-id"))
        status: int | None = None
        left: int | None = None  # bytes of the body still to come, when the answer says how many
        logged = False

        def log_once() -> None:
            nonlocal logged
            if logged:
                return
            logged = True
            logger.info(
                "request | request_id=%s user_id=%s method=%s route=%s status=%s code=%s ms=%d",
                info.request_id,
                info.user_id,
                scope["method"],
                _route(scope),
                status,
                info.error_code,
                round((time.monotonic() - started) * 1000),
            )

        async def send_and_note(message: Message) -> None:
            nonlocal status, left
            if message["type"] == "http.response.start":
                status = message["status"]
                MutableHeaders(scope=message)["X-Request-Id"] = info.request_id
                # Before the answer starts: Vercel may freeze the process once it is complete.
                if info.user_id and _is_a_problem(scope, status, info.error_code):
                    await _record(scope, status, info)
                length = Headers(raw=message["headers"]).get("content-length")
                left = 0 if status in (204, 304) else int(length) if length else None
            else:
                if left is not None:
                    left -= len(message.get("body", b""))
                if not message.get("more_body", False):
                    left = 0
            # Before the last bytes go out, for the same reason. A body of a known length ends with
            # its last byte, not with the empty message Starlette may send after it.
            if left is not None and left <= 0:
                log_once()
            await send(message)

        try:
            await self.app(scope, receive, send_and_note)
        finally:
            log_once()  # an answer that never completed: the client left
            request_context.end(token)


def _route(scope: Scope) -> str:
    """The matched route's whole template. FastAPI keeps the one with an included router's prefix
    beside ``scope["route"]``, whose own path may lack it. A plain Starlette route (the scrum board
    connector's, whose paths are fixed) leaves neither, so it is looked up by its exact path."""
    included = scope.get("fastapi", {}).get("effective_route_context")
    path = getattr(included, "path", None) or getattr(scope.get("route"), "path", None)
    if path:
        return path
    routes = getattr(getattr(scope.get("app"), "router", None), "routes", ())
    fixed = {route.path for route in routes if isinstance(route, Route)}
    return scope["path"] if scope["path"] in fixed else UNMATCHED


def _is_a_problem(scope: Scope, status: int, code: str | None) -> bool:
    """401 is left out: it is a session that ended, and the web app signs the person out."""
    if status < 400 or status == 401:
        return False
    return (scope["method"], _route(scope), status, code) not in EXPECTED


async def _record(scope: Scope, status: int, info: request_context.RequestInfo) -> None:
    """Record the refusal. Whatever goes wrong here, the person gets the answer they were due."""
    if not _records.allows(info.user_id):
        return

    def write() -> None:
        events.record_failed_request(
            user_id=info.user_id,
            method=scope["method"],
            route=_route(scope),
            status=status,
            code=info.error_code,
            request_id=info.request_id,
        )

    try:
        with anyio.move_on_after(RECORD_TIMEOUT_SECONDS) as waiting:
            await anyio.to_thread.run_sync(write, abandon_on_cancel=True)
        if waiting.cancelled_caught:
            logger.warning("request: gave up waiting to record a refusal")
    except Exception:
        logger.warning("request: could not record a refusal", exc_info=True)
