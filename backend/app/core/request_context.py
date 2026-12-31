"""Whose request this is, for the log, for Sentry and for the record of a refused request.

``RequestLogMiddleware`` (``app.middleware.request_log``) starts a ``RequestInfo`` for each request.
What happens further in is noted on it: the user where the token is verified
(``app.dependencies``), the error's code where the error is answered (``app.core.errors``).

The context variable holds one object that is changed in place, because a route and its
dependencies run in worker threads, on a copy of the context: a value set there would not come
back. ``app.core.db.fan_out`` hands its threads a copy as well.
"""

from __future__ import annotations

import copy
import logging
import re
import uuid
from contextvars import ContextVar, Token
from dataclasses import dataclass

import sentry_sdk

#: Vercel's own id for a request, such as ``sfo1::iad1::abcde-1700000000000-0123456789ab``. Anything
#: of another shape is not used: off Vercel, whoever sends the request writes this header.
_VERCEL_ID = re.compile(r"[A-Za-z0-9:_-]{8,128}")


@dataclass
class RequestInfo:
    request_id: str
    user_id: str | None = None
    error_code: str | None = None


_current: ContextVar[RequestInfo | None] = ContextVar("grepthink_request", default=None)


def current() -> RequestInfo | None:
    """The request being answered, or ``None`` outside one (start-up, the email dispatch loop)."""
    return _current.get()


def begin(vercel_id: str | None) -> tuple[RequestInfo, Token]:
    """Start a request: Vercel's id for it when there is one, else a new one."""
    known = vercel_id is not None and _VERCEL_ID.fullmatch(vercel_id)
    info = RequestInfo(vercel_id if known else str(uuid.uuid4()))
    if sentry_sdk.get_client().is_active():
        sentry_sdk.set_tag("request_id", info.request_id)
    return info, _current.set(info)


def end(token: Token) -> None:
    _current.reset(token)


def note_user(user_id: str | None) -> None:
    """The request is this user's. Call it with a verified token's ``sub`` only."""
    info = _current.get()
    if info is None or not user_id:
        return
    info.user_id = str(user_id)
    if sentry_sdk.get_client().is_active():
        sentry_sdk.set_user({"id": info.user_id})  # the id and nothing else


def note_error_code(code: str) -> None:
    """The request is answered with this ``code``."""
    info = _current.get()
    if info is not None:
        info.error_code = code


class _NameTheRequest(logging.Filter):
    """Ends each line written during a request with ``| request_id=...``.

    A handler's filter that answers a copy, not a formatter: Vercel's handler prints
    ``record.getMessage()`` and never formats. And not a change to the record itself: Sentry groups
    errors by its message, which has to stay the same from one request to the next.
    """

    def filter(self, record: logging.LogRecord) -> bool | logging.LogRecord:
        info = _current.get()
        if info is None:
            return True
        try:
            message = record.getMessage()
        except Exception:
            return True  # the arguments do not fit the message: the handler reports that itself
        named = f"request_id={info.request_id}"
        if named in message:
            return True
        line = copy.copy(record)
        line.msg, line.args = f"{message} | {named}", None
        return line


def name_requests_in_the_log() -> None:
    """Add the request's id to what the root logger's handlers write. ``app.main`` calls this once
    everything that sets logging up has been imported."""
    for handler in logging.getLogger().handlers:
        if not any(isinstance(known, _NameTheRequest) for known in handler.filters):
            handler.addFilter(_NameTheRequest())
