import functools
import logging
from collections.abc import Callable
from concurrent.futures import ThreadPoolExecutor
from typing import TypeVar

# httpx, not the httpx2 the app's own calls use: supabase-py is built on httpx, and neither library's
# errors are caught by the other's classes.
import httpx
from supabase import Client, create_client

from app.config import settings

logger = logging.getLogger(__name__)

T = TypeVar("T")

# Shared executor for fanning independent Supabase queries out in parallel.
# Every client here talks HTTP/1.1 (see _force_http1), whose httpx.Client is
# thread-safe, so issuing several ``.execute()`` calls from different threads
# pulls connections from the same HTTP/1.1 connection pool concurrently. The
# pool size is intentionally small (8 workers) — we just need enough to overlap
# a handful of independent reads on the request hot path; we are not trying to
# parallelize CPU work, only network latency.
query_pool: ThreadPoolExecutor = ThreadPoolExecutor(
    max_workers=8, thread_name_prefix="supabase-query"
)

# app.config loads the repo-root .env and resolves each setting's fallback names.
url: str = settings.SUPABASE_URL
key: str = settings.SUPABASE_KEY

if not url or not key:
    raise ValueError("Supabase URL and Key must be set in .env file")
else:
    logger.info("Supabase URL and Key loaded successfully | url=%s", url)


def _force_http1(client: Client) -> None:
    """Swap PostgREST's HTTP/2 session for an HTTP/1.1 one.

    postgrest-py hardcodes ``http2=True`` (see postgrest/_sync/client.py), and a
    single HTTP/2 ``httpx.Client`` is NOT safe to share across threads: its HPACK
    header encoder mutates a ``deque`` that concurrent requests iterate, raising
    ``RuntimeError: deque mutated during iteration`` / ``ConnectionTerminated``
    (``error_code:1``) -> intermittent 500s. Because ``query_pool`` fans these
    queries out across threads sharing this one client, that race is live. HTTP/1.1
    uses a connection pool (a separate connection per concurrent request) which
    httpx supports safely across threads.

    Applied once at import. We reuse the existing session's base_url/headers (which
    carry the apikey + auth headers PostgREST configured) and only flip the protocol.
    """
    try:
        pg = client.postgrest  # lazily builds + caches the SyncPostgrestClient
        old = pg.session
        pg.session = httpx.Client(
            base_url=old.base_url,
            headers=old.headers,
            timeout=pg.timeout,
            follow_redirects=True,
            http2=False,
        )
        old.close()
    except Exception:  # never let a hardening tweak break startup
        logger.exception("Could not force HTTP/1.1 on PostgREST session")


# Default client (usually anon key)
supabase: Client = create_client(url, key)
_force_http1(supabase)

# Service Role Client (Optional - for admin tasks)
service_key: str = settings.SUPABASE_SERVICE_ROLE_KEY
service_client: Client = None

if service_key:
    try:
        service_client = create_client(url, service_key)
        _force_http1(service_client)
        logger.info("Supabase Service Role Client loaded")
    except Exception:
        logger.exception("Failed to load Service Role Client")
else:
    # WARN: without the service client every controller falls back to the anon client,
    # which is subject to RLS policies. If you're seeing unexpected 401s from the DB,
    # this is probably why.
    logger.warning(
        "SUPABASE_SERVICE_ROLE_KEY not set — falling back to anon client "
        "(RLS policies will be enforced on all queries)"
    )


# Transient errors that mean "the existing connection died, retry once".
# Supabase's edge proxy occasionally drops a pooled keep-alive connection,
# after which the *next* postgrest call on it throws ``RemoteProtocolError:
# Server disconnected``. The bad connection gets evicted from the pool by
# httpcore, so retrying immediately almost always succeeds.
_TRANSIENT_HTTPX_ERRORS = (
    httpx.RemoteProtocolError,
    httpx.ReadError,
    httpx.ConnectError,
    httpx.ReadTimeout,
)


def retry_on_disconnect(retries: int = 1) -> Callable[[Callable[..., T]], Callable[..., T]]:
    """
    Decorator: retry the wrapped function on transient Supabase disconnects.

    Usage::

        @retry_on_disconnect()
        def update_thing(...):
            client.table('thing').update(...).execute()

    The decorated function MUST let the failure propagate. Through the client from
    ``app.core.db.get_client()`` a dropped connection arrives as a retryable
    ``DatabaseUnavailableError``, which is an ``HTTPException``, so the usual
    ``except HTTPException: raise`` passes it; from an unwrapped client it arrives
    as a transient ``httpx`` error. Nothing else is retried.
    """

    def decorator(fn: Callable[..., T]) -> Callable[..., T]:
        @functools.wraps(fn)
        def wrapper(*args, **kwargs) -> T:
            attempt = 0
            while True:
                try:
                    return fn(*args, **kwargs)
                except Exception as exc:
                    if attempt >= retries or not _is_retryable(exc):
                        raise
                    attempt += 1
                    logger.warning(
                        "Supabase disconnect (%s) in %s — retrying %s/%s",
                        type(exc.__cause__ or exc).__name__,
                        fn.__qualname__,
                        attempt,
                        retries,
                    )

        return wrapper

    return decorator


def _is_retryable(exc: BaseException) -> bool:
    """A dropped connection: raw from httpx, or already translated by ``app.core.db``."""
    from app.core.errors import DatabaseUnavailableError  # app.core imports this module

    return isinstance(exc, _TRANSIENT_HTTPX_ERRORS) or (
        isinstance(exc, DatabaseUnavailableError) and exc.retryable
    )


def get_authenticated_client(access_token: str) -> Client:
    """
    Returns a Supabase client authenticated as the user via the provided Bearer token (from Supabase Auth).

    A failure to build it propagates. There is no fallback to the shared anon client: writing as
    anon would defeat the point of writing as the caller, and would turn this error into a
    misleading permission failure later.
    """
    # Create a new client instance sharing the same URL and Key
    # We don't want to use the shared 'supabase' instance as that would mess up headers for everyone
    new_client = create_client(url, key)

    # Manually inject the Authorization header into the Postgrest client
    new_client.postgrest.auth(access_token)

    # Same HTTP/1.1 hardening as the shared clients (see _force_http1).
    _force_http1(new_client)

    logger.debug("Created authenticated Supabase client for request")
    return new_client
