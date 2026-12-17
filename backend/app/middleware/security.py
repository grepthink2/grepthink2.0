"""
Security headers middleware.

Adds a conservative set of defensive response headers to every API
response. These headers do nothing for ``/api/*`` JSON payloads on their
own, but browsers apply them to any HTML the API host returns.

The Content-Security-Policy here is intentionally minimal: ``default-src
'none'`` lets an API response load nothing. The frontend SPA is a separate
Vercel deployment, and its headers come from ``frontend/vercel.json``
(which sets only ``frame-ancestors``), not from this middleware. The policy
also applies to FastAPI's ``/docs`` (Swagger) and ``/redoc`` pages, which
load their scripts and CSS from cdn.jsdelivr.net and run an inline script,
so a browser shows them blank; ``/openapi.json`` is unaffected. Do not relax
it to allow scripts — the FastAPI host should never serve executable JS.
"""

from __future__ import annotations

from starlette.middleware.base import BaseHTTPMiddleware
from starlette.requests import Request
from starlette.responses import Response


class SecurityHeadersMiddleware(BaseHTTPMiddleware):
    """Attach defensive headers to every outgoing response."""

    async def dispatch(self, request: Request, call_next) -> Response:
        response: Response = await call_next(request)
        # Strict transport security: tell browsers to only ever hit us
        # over HTTPS for the next year, including subdomains. Safe to
        # set unconditionally — browsers ignore it on http:// origins.
        response.headers.setdefault(
            "Strict-Transport-Security",
            "max-age=31536000; includeSubDomains",
        )
        # Block MIME sniffing — prevents a browser from treating a JSON
        # response as HTML if an attacker can coerce a Content-Type
        # mismatch upstream.
        response.headers.setdefault("X-Content-Type-Options", "nosniff")
        # Clickjacking defense for any HTML surface the API might render.
        response.headers.setdefault("X-Frame-Options", "DENY")
        # Don't leak referring URLs to third parties.
        response.headers.setdefault("Referrer-Policy", "no-referrer")
        # Disable powerful browser APIs that API responses never need.
        response.headers.setdefault(
            "Permissions-Policy",
            "camera=(), microphone=(), geolocation=(), payment=()",
        )
        # Nothing may load. This blanks the /docs and /redoc pages (their scripts come from a
        # CDN); /openapi.json still answers. The SPA's headers are set in frontend/vercel.json.
        response.headers.setdefault(
            "Content-Security-Policy",
            "default-src 'none'; frame-ancestors 'none'",
        )
        return response
