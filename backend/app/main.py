"""
FastAPI application wiring: middleware, exception handlers, routers, lifespan.

Business logic lives in ``app/<feature>/controller.py``; shared helpers in
``app/core``; background work in ``app/jobs``. Nothing here should need to
change when a feature changes.
"""

import asyncio
import contextlib
import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from slowapi import _rate_limit_exceeded_handler
from slowapi.errors import RateLimitExceeded
from slowapi.middleware import SlowAPIMiddleware
from starlette.routing import Route

from app.analytics.url import router as analytics_router
from app.assignments.url import router as assignments_router
from app.assignments.url import team_router as team_tsrs_router
from app.attendance.url import router as attendance_router
from app.auth.url import router as auth_router
from app.calendar_feed.url import router as calendar_feed_router
from app.chat.url import router as chat_router
from app.classes.url import router as classes_router
from app.config import settings
from app.contact.url import router as contact_router
from app.core.errors import install_exception_handlers
from app.core.request_context import name_requests_in_the_log
from app.core.sentry import SentryFlushMiddleware, TracedFastAPI, init_sentry
from app.documents.url import router as documents_router
from app.forms.url import router as forms_router
from app.health.url import router as health_router
from app.institutions.url import router as institutions_router
from app.issues.url import router as issues_router
from app.jobs.email_dispatch import run_forever as run_email_dispatch
from app.limiter import limiter
from app.mcp.server import MCP_PATHS, mcp_endpoint
from app.mcp.url import router as mcp_router
from app.messages.url import router as messages_router
from app.middleware import RequestLogMiddleware, SecurityHeadersMiddleware
from app.notifications.url import router as notifications_router
from app.office_hours.url import router as office_hours_router
from app.outbox.url import router as email_router
from app.profiles.url import router as profiles_router
from app.projects.url import router as projects_router
from app.schedule.url import router as schedule_router
from app.scrum.url import router as scrum_router
from app.search.url import router as search_router
from app.staffing.url import router as staffing_router
from app.tas.url import router as tas_router
from app.team_meetings.url import router as team_meetings_router
from app.tsr.url import router as tsr_router

logger = logging.getLogger(__name__)

# After the imports: the MCP SDK gives the root logger its handler as app.mcp loads, unless Vercel's
# runtime already has.
name_requests_in_the_log()


@asynccontextmanager
async def lifespan(app: FastAPI):
    # Who dispatches the email outbox: the pg_cron schedule once EMAIL_DISPATCH_SECRET is set;
    # until then this process, where EMAIL_DISPATCH_IN_PROCESS allows it (on by default only on
    # Vercel production); otherwise nobody, and queued emails wait (app/jobs/email_dispatch.py).
    task = None
    if settings.EMAIL_DISPATCH_SECRET:
        logger.info("email dispatcher: the pg_cron schedule (POST /api/email/dispatch)")
    elif settings.EMAIL_DISPATCH_IN_PROCESS:
        logger.info(
            "email dispatcher: in-process, every %s s (EMAIL_DISPATCH_IN_PROCESS)",
            settings.EMAIL_DISPATCH_POLL_SECONDS,
        )
        task = asyncio.create_task(run_email_dispatch(settings.EMAIL_DISPATCH_POLL_SECONDS))
    else:
        logger.warning(
            "no email dispatcher: queued emails wait until EMAIL_DISPATCH_IN_PROCESS=1 or the "
            "pg_cron schedule"
        )
    try:
        # The MCP connector (app/mcp/server.py) and its session manager live as long as this app.
        async with mcp_endpoint.running():
            yield
    finally:
        if task is not None:
            task.cancel()
            with contextlib.suppress(asyncio.CancelledError):
                await task


# Error reporting: a no-op unless SENTRY_DSN is set (app/core/sentry.py). It starts
# before the app is built so the SDK's FastAPI integration can instrument it.
sentry_enabled = init_sentry()

# FastAPI plus one thing: a request traced to Sentry (SENTRY_TRACES_SAMPLE_RATE) completes
# only after its trace is delivered. Untraced requests pass straight through.
app = TracedFastAPI(
    title="GrepThink 2.0 API",
    description="Backend API for GrepThink 2.0",
    version="2.0.0",
    lifespan=lifespan,
    # One log line for each request, and a record of each one a signed-in user was refused.
    outermost=RequestLogMiddleware,
)

# Errors: rate-limit responses from slowapi, and a fixed 500 body for anything
# a route did not translate into an HTTPException (never leaks exception text).
app.state.limiter = limiter
app.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)
install_exception_handlers(app)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.CORS_ORIGINS,
    allow_credentials=settings.CORS_CREDENTIALS,
    allow_methods=settings.CORS_METHODS,
    allow_headers=settings.CORS_HEADERS,
    # A download's file name (a document's Markdown) is readable across origins only when exposed.
    expose_headers=["Content-Disposition"],
)
# Defensive security headers on every response.
app.add_middleware(SecurityHeadersMiddleware)
app.add_middleware(SlowAPIMiddleware)
if sentry_enabled:
    # Added last, so it is outermost and every response passes through it: a response
    # waits until the Sentry events it caused are delivered, because Vercel may freeze
    # the function as soon as the response is complete.
    app.add_middleware(SentryFlushMiddleware)

for router in (
    health_router,
    auth_router,
    classes_router,
    institutions_router,
    projects_router,
    team_meetings_router,
    assignments_router,
    team_tsrs_router,
    tsr_router,
    staffing_router,
    messages_router,
    profiles_router,
    contact_router,
    issues_router,
    notifications_router,
    tas_router,
    analytics_router,
    attendance_router,
    email_router,
    scrum_router,
    documents_router,
    forms_router,
    schedule_router,
    office_hours_router,
    calendar_feed_router,
    chat_router,
    search_router,
    mcp_router,
):
    app.include_router(router)

# The scrum board MCP connector (app/mcp): /mcp and its OAuth protected-resource metadata. Each
# path is routed whole to the MCP app, which carries its own bearer-token middleware; exact paths,
# so FastAPI's 404 and 405 answers for every other path are unchanged.
for path in MCP_PATHS:
    app.router.routes.append(Route(path, endpoint=mcp_endpoint))
