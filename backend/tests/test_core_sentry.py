"""Error reporting to Sentry (``app/core/sentry.py``).

Sentry is optional: without ``SENTRY_DSN`` nothing starts. With it, every event is
scrubbed of credentials and personal data before it leaves the process, and an event
captured while a request is handled reaches Sentry before that request's response goes
out, because Vercel can freeze the function as soon as the response is done.

Delivery has to happen before the response *starts*, not merely before it ends: Vercel's
legacy Lambda handler returns as soon as it has read Content-Length bytes, and Starlette's
BaseHTTPMiddleware sends the whole body before its empty closing chunk. The delivery tests
execute ``app/main.py`` afresh with a fake DSN and a transport that records instead of
sending, then drive the app the way an ASGI server does, noting when the response starts
and when it completes.

Traces are opt-in (``SENTRY_TRACES_SAMPLE_RATE``). The recording transport keeps span items
too, and the traced tests switch off the SDK's span batching thread, so a request's spans
reach the transport only through the flush under test: the timeline then shows whether a
traced response's last bytes waited for its spans.
"""

from __future__ import annotations

import asyncio
import contextlib
import importlib.util
import inspect
import json
import logging
from pathlib import Path

import httpx
import httpx2
import pytest
import sentry_sdk
from fastapi import Depends, FastAPI, HTTPException, Response
from fastapi.responses import FileResponse, StreamingResponse
from sentry_sdk._span_batcher import SpanBatcher
from sentry_sdk.transport import Transport

import app.core.sentry as sentry_module
import app.main as main_module
from app.core.sentry import (
    SentryFlushMiddleware,
    TracedFastAPI,
    before_send,
    before_send_span,
    init_sentry,
    sample_request,
    traces_sample_rate,
)
from app.dependencies import require_user
from tests.conftest import make_token

FAKE_DSN = "https://public@example.invalid/1"
COMMIT_SHA = "0123456789abcdef0123456789abcdef01234567"

SUPABASE_REST = "https://test.supabase.co/rest/v1/profiles"
SERVICE_KEY = make_token(sub="service-role")  # JWT-shaped, like Supabase's legacy keys
# An incoming trace header that says "sampled", for a trace this backend never started.
FORGED_TRACE_ID = "0123456789abcdef0123456789abcdef"
FORGED_SENTRY_TRACE = f"{FORGED_TRACE_ID}-0123456789abcdef-1".encode()


class RecordingTransport(Transport):
    """Keeps events and spans instead of sending them; notes them and flushes on a timeline."""

    def __init__(self, timeline: list[str], options: dict | None = None) -> None:
        super().__init__(options)
        self.timeline = timeline
        self.events: list[dict] = []
        self.spans: list[dict] = []

    def capture_envelope(self, envelope) -> None:
        event = envelope.get_event()
        if event is not None:
            self.events.append(event)
            self.timeline.append("event")
        spans = [
            s for item in envelope.items if item.type == "span" for s in item.payload.json["items"]
        ]
        if spans:
            self.spans.extend(spans)
            self.timeline.append("spans")

    def flush(self, timeout, callback=None) -> None:
        self.timeline.append("flush")


def _stop_sentry() -> None:
    sentry_sdk.get_client().close()
    sentry_sdk.get_global_scope().set_client(None)


@pytest.fixture
def stop_sentry():
    """Return the SDK to its uninitialised state after the test."""
    yield
    _stop_sentry()


@pytest.fixture(scope="module")
def main_app_with_sentry() -> FastAPI:
    """``app/main.py`` executed afresh with SENTRY_DSN set, plus a few probe routes.

    Built once per module, because FastAPI builds its ~120 routes on the first request,
    which takes a few hundred milliseconds. It is built while the SDK runs, as in
    production; each test then starts the SDK again with its own recording transport.
    """
    with pytest.MonkeyPatch.context() as mp:
        mp.setenv("SENTRY_DSN", FAKE_DSN)
        mp.setenv("VERCEL_GIT_COMMIT_SHA", COMMIT_SHA)
        real_init = sentry_module.init_sentry
        mp.setattr(
            sentry_module, "init_sentry", lambda: real_init(transport=RecordingTransport([]))
        )
        # main.py would put the request's id on every line pytest captures from here on.
        mp.setattr("app.core.request_context.name_requests_in_the_log", lambda: None)
        # Run main.py again under another name: the app.main the other tests share is
        # left alone.
        spec = importlib.util.spec_from_file_location("main_with_sentry", main_module.__file__)
        main = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(main)

        def boom():
            raise RuntimeError("PostgREST said: duplicate key for jane.doe@ucsc.edu")

        def unavailable():
            raise HTTPException(status_code=503, detail="Try again in a moment")

        def logged():
            logging.getLogger("app.classes.controller").error("Could not send the invite email")
            return {"ok": True}

        def streamed():
            def chunks():
                yield b"first chunk\n"
                logging.getLogger("app.classes.controller").error("Lost the invite service")
                yield b"second chunk\n"

            return StreamingResponse(chunks(), media_type="text/plain")

        def fine():
            return {"ok": True}

        def signed_in(user_id: str = Depends(require_user)):
            raise RuntimeError("a bug")

        def look_up(http):
            # An outgoing call shaped like a Supabase query: its span must carry neither the
            # query nor the keys.
            with http.Client(transport=http.MockTransport(lambda r: http.Response(200))) as c:
                c.get(
                    SUPABASE_REST,
                    params={"select": "*", "email": "eq.jane.doe@ucsc.edu"},
                    headers={"apikey": SERVICE_KEY, "Authorization": f"Bearer {SERVICE_KEY}"},
                )

        def probe(item_id: str):
            look_up(httpx)
            return {"ok": True}

        def probe2(item_id: str):
            """The same call through httpx2, which the SDK instruments on its own."""
            look_up(httpx2)
            return {"ok": True}

        def breadcrumbs():
            look_up(httpx)
            look_up(httpx2)
            logging.getLogger("app.classes.controller").error("Could not send the invite email")
            return {"ok": True}

        def empty():
            return Response(status_code=204)

        def file():
            return FileResponse(Path(__file__))

        for endpoint in (boom, unavailable, logged, streamed, fine, empty, file, breadcrumbs):
            main.app.add_api_route(f"/{endpoint.__name__}", endpoint, methods=["GET"])
        main.app.add_api_route("/signed-in", signed_in, methods=["GET"])
        main.app.add_api_route("/api/probe/{item_id}", probe, methods=["GET"])
        main.app.add_api_route("/api/probe2/{item_id}", probe2, methods=["GET"])
        _get(main.app, "/fine", [])  # build the routes now rather than in the first test
    _stop_sentry()
    return main.app


@pytest.fixture
def sentry_app(
    main_app_with_sentry, monkeypatch, stop_sentry
) -> tuple[FastAPI, RecordingTransport]:
    """That app with the SDK running and sending to a fresh recording transport."""
    transport = RecordingTransport([])
    monkeypatch.setenv("SENTRY_DSN", FAKE_DSN)
    monkeypatch.setenv("VERCEL_GIT_COMMIT_SHA", COMMIT_SHA)
    assert init_sentry(transport=transport) is True
    return main_app_with_sentry, transport


@pytest.fixture
def traced_app(
    main_app_with_sentry, monkeypatch, stop_sentry
) -> tuple[FastAPI, RecordingTransport]:
    """That app with every routed request traced, sending to a fresh recording transport.

    The SDK's span batcher sends a finished trace from its own thread as well; that loop is
    switched off here, so spans reach the transport only through the flush under test.
    """
    monkeypatch.setattr(SpanBatcher, "_flush_loop", lambda self: None)
    monkeypatch.setenv("SENTRY_DSN", FAKE_DSN)
    monkeypatch.setenv("SENTRY_TRACES_SAMPLE_RATE", "1")
    transport = RecordingTransport([])
    assert init_sentry(transport=transport) is True
    return main_app_with_sentry, transport


def _attr(span: dict, name: str):
    """An attribute's value as sent: each one travels as ``{"type": ..., "value": ...}``."""
    return span.get("attributes", {}).get(name, {}).get("value")


def _segments(transport: RecordingTransport) -> list[dict]:
    return [span for span in transport.spans if span.get("is_segment")]


def _get(app: FastAPI, path: str, timeline: list[str]) -> tuple[int, bytes]:
    """GET ``path`` as an ASGI server would, noting on ``timeline`` when the response starts and completes."""
    return _request(app, path, timeline)


def _request(
    app: FastAPI,
    path: str,
    timeline: list[str],
    *,
    method: str = "GET",
    query: bytes = b"",
    headers: tuple[tuple[bytes, bytes], ...] = (),
    extensions: dict | None = None,
    note_body: bool = False,
) -> tuple[int, bytes]:
    """Send a request as an ASGI server would, noting when the response starts and completes.

    With ``note_body``, every chunk that carries bytes is noted as ``"body"`` too, and so is
    an ``http.response.pathsend`` message, which also completes the response.
    """
    status: list[int] = []
    body = bytearray()
    request_headers = list(headers)
    if not any(name == b"host" for name, _ in request_headers):
        request_headers.insert(0, (b"host", b"testserver"))

    async def serve() -> None:
        finished = asyncio.Event()
        request_sent = False

        async def receive() -> dict:
            nonlocal request_sent
            if not request_sent:
                request_sent = True
                return {"type": "http.request", "body": b"", "more_body": False}
            await finished.wait()
            return {"type": "http.disconnect"}

        async def send(message: dict) -> None:
            if message["type"] == "http.response.start":
                status.append(message["status"])
                timeline.append("response started")
            elif message["type"] == "http.response.body":
                body.extend(message.get("body", b""))
                if note_body and message.get("body"):
                    timeline.append("body")
                if not message.get("more_body", False):
                    timeline.append("response complete")
                    finished.set()
            elif message["type"] == "http.response.pathsend":
                body.extend(Path(message["path"]).read_bytes())
                if note_body:
                    timeline.append("body")
                timeline.append("response complete")
                finished.set()

        scope = {
            "type": "http",
            "asgi": {"version": "3.0"},
            "http_version": "1.1",
            "method": method,
            "scheme": "http",
            "path": path,
            "raw_path": path.encode(),
            "query_string": query,
            "root_path": "",
            "headers": request_headers,
            "client": ("127.0.0.1", 50000),
            "server": ("testserver", 80),
        }
        if extensions is not None:
            scope["extensions"] = extensions
        # Starlette re-raises an unhandled error after sending its 500, for the server to log.
        with contextlib.suppress(RuntimeError):
            await app(scope, receive, send)

    asyncio.run(serve())
    return status[0], bytes(body)


@pytest.mark.parametrize("dsn", [None, "", "   "])
def test_without_a_dsn_nothing_starts(monkeypatch, dsn):
    if dsn is None:
        monkeypatch.delenv("SENTRY_DSN", raising=False)
    else:
        monkeypatch.setenv("SENTRY_DSN", dsn)

    assert init_sentry() is False
    assert not sentry_sdk.get_client().is_active()
    # The app the other tests share was built the same way: no delivery middleware either.
    assert SentryFlushMiddleware not in {m.cls for m in main_module.app.user_middleware}


@pytest.mark.parametrize(
    ("environ", "environment"),
    [
        ({"ENVIRONMENT": "Staging", "VERCEL_ENV": "preview"}, "staging"),
        # ENVIRONMENT is not set on Vercel today, so Vercel's own VERCEL_ENV decides.
        ({"VERCEL_ENV": "production"}, "production"),
        ({}, "development"),
    ],
)
def test_events_name_the_environment_and_the_deployed_commit(
    monkeypatch, stop_sentry, environ, environment
):
    for name in ("ENVIRONMENT", "VERCEL_ENV"):
        monkeypatch.delenv(name, raising=False)
    for name, value in environ.items():
        monkeypatch.setenv(name, value)
    monkeypatch.setenv("SENTRY_DSN", FAKE_DSN)
    monkeypatch.setenv("VERCEL_GIT_COMMIT_SHA", COMMIT_SHA)

    assert init_sentry(transport=RecordingTransport([])) is True

    options = sentry_sdk.get_client().options
    assert options["environment"] == environment
    assert options["release"] == COMMIT_SHA


def test_only_errors_are_sent_and_request_data_is_never_collected(monkeypatch, stop_sentry):
    monkeypatch.setenv("SENTRY_DSN", FAKE_DSN)
    monkeypatch.setenv("VERCEL_GIT_COMMIT_SHA", COMMIT_SHA)

    assert init_sentry(transport=RecordingTransport([])) is True

    options = sentry_sdk.get_client().options
    collected = options["data_collection"]
    assert collected["user_info"] is False
    assert collected["cookies"] == {"mode": "off"}
    assert collected["url_query_params"] == {"mode": "off"}
    assert collected["http_bodies"] == []
    assert collected["stack_frame_variables"] is False
    assert collected["database_query_data"] is False
    assert collected["queues"] is False
    for category in ("graphql", "gen_ai", "mcp"):
        assert not any(collected[category].values())
    assert options["traces_sample_rate"] == 0
    assert options["profile_session_sample_rate"] is None
    assert options["max_request_body_size"] == "never"
    assert options["before_send"] is before_send


def test_an_unhandled_exception_is_reported_once_before_the_500_is_sent(sentry_app):
    app, transport = sentry_app

    status, body = _get(app, "/boom", transport.timeline)

    assert status == 500
    assert json.loads(body) == {"detail": "Internal server error", "code": "internal_error"}
    assert transport.timeline == ["event", "flush", "response started", "response complete"]
    (event,) = transport.events
    # Sentry lists an exception chain oldest first; the last entry is the one raised. (The
    # chain also holds the anyio ExceptionGroup that Starlette's BaseHTTPMiddleware
    # re-raised it from.)
    raised = event["exception"]["values"][-1]
    assert raised["type"] == "RuntimeError"
    assert raised["mechanism"]["handled"] is False
    assert "jane.doe@ucsc.edu" not in json.dumps(event)  # before_send ran on the way out


@pytest.mark.parametrize(
    ("path", "status", "timeline"),
    [
        # A 5xx HTTPException: the SDK's Starlette integration captures it.
        ("/unavailable", 503, ["event", "flush", "response started", "response complete"]),
        # An error logged by a route that still succeeds: the logging integration captures it.
        ("/logged", 200, ["event", "flush", "response started", "response complete"]),
        # An error logged while the body streams: delivered before the last chunk.
        ("/streamed", 200, ["response started", "event", "flush", "response complete"]),
        # Nothing captured: the response is not held up.
        ("/fine", 200, ["response started", "response complete"]),
    ],
)
def test_events_a_request_captures_are_delivered_before_its_response_goes_out(
    sentry_app, path, status, timeline
):
    app, transport = sentry_app

    assert _get(app, path, transport.timeline)[0] == status
    assert transport.timeline == timeline


def test_an_event_names_the_request_and_the_users_id_and_nothing_else_about_them(sentry_app):
    app, transport = sentry_app
    token = make_token(sub="user-abc", email="jane.doe@ucsc.edu")
    vercel_id = "sfo1::iad1::abcde-1767200000000-0123456789ab"

    status, _ = _request(
        app,
        "/signed-in",
        transport.timeline,
        headers=(
            (b"authorization", f"Bearer {token}".encode()),
            (b"x-vercel-id", vercel_id.encode()),
        ),
    )
    _get(app, "/boom", transport.timeline)  # the next request is nobody's

    assert status == 500
    first, second = transport.events
    assert first["user"] == {"id": "user-abc"}
    assert first["tags"]["request_id"] == vercel_id
    assert "jane.doe" not in json.dumps(first)
    assert not second.get("user")
    assert second["tags"]["request_id"] not in ("", vercel_id)


def test_before_send_strips_credentials_and_personal_data(monkeypatch):
    service_role_key = make_token(sub="service-role")  # JWT-shaped, like Supabase's legacy keys
    environment = {
        "SUPABASE_SERVICE_ROLE_KEY": service_role_key,
        "SUPABASE_JWT_SECRET": "plain-jwt-secret-with-no-telltale-shape",
        "SMTP_PASSWORD": "plain-smtp-password-with-no-telltale-shape",
        "OPENAI_API_KEY": "sk-proj-" + "a1B2c3D4e5" * 4,
        "GITHUB_TOKEN": "ghp_" + "Z9y8X7w6V5" * 4,
        "GITLAB_TOKEN": "glpat-" + "Q1w2E3r4T5" * 2,
    }
    for name, value in environment.items():
        monkeypatch.setenv(name, value)
    access_token = make_token(sub="user-abc")
    oidc_token = make_token(sub="vercel-oidc")
    # Not in the environment, so only their shape gives them away.
    fine_grained_github_token = "github_pat_" + "11ABCDEFG0" * 4
    anthropic_key = "sk-ant-api03-" + "k" * 30
    email, encoded_email, ip = "jane.doe@ucsc.edu", "jane.doe%40ucsc.edu", "203.0.113.7"
    supabase_rest = "https://test.supabase.co/rest/v1/profiles"

    event = {
        "message": f"Login failed for {email} with {access_token}",
        "logentry": {
            "message": "SMTP login failed for %s: %s",
            "params": [email, environment["SMTP_PASSWORD"]],
        },
        "exception": {
            "values": [
                {
                    "type": "RuntimeError",
                    "value": f"GitHub rejected {fine_grained_github_token}",
                    "stacktrace": {
                        "frames": [
                            {
                                "function": "send_invite",
                                "vars": {
                                    "service_key": service_role_key,
                                    "recipient": email,
                                    "attempt": 3,
                                },
                            }
                        ]
                    },
                }
            ]
        },
        "breadcrumbs": {
            "values": [
                {
                    "category": "httplib",
                    "data": {
                        "url": supabase_rest,
                        "method": "GET",
                        "http.query": f"select=*&email=eq.{encoded_email}",
                    },
                },
                {
                    "category": "httpx",
                    "message": f'HTTP Request: GET {supabase_rest}?email=eq.{encoded_email} "HTTP/1.1 200 OK"',
                },
                {"category": "slowapi", "message": f"ratelimit 5 per 1 minute ({ip}) exceeded"},
            ]
        },
        "request": {
            "url": f"https://api.grepthink.com/api/check-email?email={encoded_email}",
            "method": "POST",
            "query_string": f"email={encoded_email}",
            "data": {"email": email, "password": "correct horse battery staple"},
            "cookies": {"sb-access-token": access_token},
            "env": {"REMOTE_ADDR": ip},
            "headers": {
                "Authorization": f"Bearer {access_token}",
                "Cookie": f"sb-access-token={access_token}",
                "apikey": service_role_key,
                "X-Vercel-Oidc-Token": oidc_token,
                "X-Forwarded-For": ip,
                "X-Vercel-Ip-City": "Santa%20Cruz",
                "User-Agent": "Mozilla/5.0",
                "Content-Type": "application/json",
            },
        },
        "user": {"id": "user-abc", "email": email, "ip_address": ip},
        "tags": {"user_email": email},
        "extra": {
            "openai_api_key": environment["OPENAI_API_KEY"],
            "note": f"retrying with {anthropic_key}",
            "gitlab": environment["GITLAB_TOKEN"],
            "summary": "Basic settings were saved",
        },
        "contexts": {"runtime": {"name": "CPython", "version": "3.12.4"}},
    }

    scrubbed = before_send(event, {})

    sent = json.dumps(scrubbed)
    for value in [
        *environment.values(),
        access_token,
        oidc_token,
        fine_grained_github_token,
        anthropic_key,
        email,
        encoded_email,
        ip,
        "correct horse battery staple",
        "Santa",
    ]:
        assert value not in sent, value
    # What is needed to debug survives.
    assert scrubbed["message"] == "Login failed for [email] with [Filtered]"
    assert scrubbed["extra"]["summary"] == "Basic settings were saved"  # prose is not a credential
    (exception,) = scrubbed["exception"]["values"]
    assert exception["type"] == "RuntimeError"
    assert exception["stacktrace"]["frames"][0]["vars"]["attempt"] == 3
    assert scrubbed["request"]["method"] == "POST"
    assert scrubbed["request"]["url"] == "https://api.grepthink.com/api/check-email"
    assert scrubbed["request"]["headers"]["User-Agent"] == "Mozilla/5.0"
    assert scrubbed["breadcrumbs"]["values"][0]["data"]["url"] == supabase_rest
    assert scrubbed["user"] == {"id": "user-abc"}
    assert scrubbed["contexts"] == {"runtime": {"name": "CPython", "version": "3.12.4"}}


def test_before_send_copes_with_unexpected_shapes():
    """If before_send raised, the SDK would drop the event: a bug must not cost the report."""
    event = {
        "request": None,
        "user": "someone",
        "breadcrumbs": {"values": [None, "not a crumb", {"data": None}]},
        "extra": {1: "jane.doe@ucsc.edu", "nested": [("a", b"bytes", None, 2.5)]},
    }

    scrubbed = before_send(event, {})

    assert "jane.doe@ucsc.edu" not in repr(scrubbed)


# --------------------------------------------------------------------------------- traces


@pytest.mark.parametrize(
    ("raw", "rate", "warns"),
    [
        (None, 0.0, False),
        ("", 0.0, False),
        ("  ", 0.0, False),
        ("0", 0.0, False),
        ("abc", 0.0, True),
        ("nan", 0.0, True),
        ("inf", 0.0, True),
        ("-0.1", 0.0, True),
        ("1.01", 0.0, True),
        ("0.2", 0.2, False),
        (" 1 ", 1.0, False),
    ],
)
def test_the_traces_sample_rate_is_off_unless_it_is_a_number_from_0_to_1(
    monkeypatch, caplog, raw, rate, warns
):
    if raw is None:
        monkeypatch.delenv("SENTRY_TRACES_SAMPLE_RATE", raising=False)
    else:
        monkeypatch.setenv("SENTRY_TRACES_SAMPLE_RATE", raw)

    with caplog.at_level(logging.WARNING, logger="app.core.sentry"):
        assert traces_sample_rate() == rate

    warnings = [r for r in caplog.records if r.name == "app.core.sentry"]
    assert len(warnings) == (1 if warns else 0)
    for record in warnings:
        assert record.levelno == logging.WARNING
        assert raw.strip() not in record.getMessage()  # the value is not echoed


def test_the_sampler_and_the_span_scrubber_are_installed_even_with_traces_off(
    monkeypatch, stop_sentry
):
    monkeypatch.setenv("SENTRY_DSN", FAKE_DSN)

    assert init_sentry(transport=RecordingTransport([])) is True

    client = sentry_sdk.get_client()
    options = client.options
    assert callable(options["traces_sampler"])
    assert options["traces_sampler"]({"transaction_context": {"op": "http.server"}}) == 0.0
    assert options["before_send_span"] is before_send_span
    assert options["strict_trace_continuation"] is True
    assert options["trace_propagation_targets"] == []
    assert options["auto_session_tracking"] is False
    assert options["profile_session_sample_rate"] is None
    assert client.integrations["starlette"].middleware_spans is False
    assert client.integrations["fastapi"].middleware_spans is False


def test_with_the_rate_unset_an_incoming_sampled_trace_header_sends_no_spans(sentry_app):
    """Without a sampler, the SDK would follow the header and send this request's spans."""
    app, transport = sentry_app

    status, _ = _request(
        app,
        "/api/probe/abc",
        transport.timeline,
        headers=((b"sentry-trace", FORGED_SENTRY_TRACE),),
        note_body=True,
    )
    sentry_sdk.flush()

    assert status == 200
    assert transport.spans == []
    # Not held either: nothing waited before the response completed.
    assert transport.timeline == ["response started", "body", "response complete", "flush"]


@pytest.mark.parametrize(
    ("path", "name"),
    [
        ("/api/probe/abc", "/api/probe/{item_id}"),
        ("/api/projects/0b5c3e0e-1111-4222-8333-444455556666", "/api/projects/{project_id}"),
    ],
)
def test_a_traced_request_is_named_by_its_route_template(traced_app, path, name):
    app, transport = traced_app

    _request(app, path, transport.timeline)

    (segment,) = _segments(transport)
    assert segment["name"] == name
    assert _attr(segment, "http.route") == name
    assert _attr(segment, "sentry.segment.name") == name
    assert _attr(segment, "sentry.segment.name.source") == "route"
    assert _attr(segment, "http.request.method") == "GET"
    assert _attr(segment, "sentry.op") == "http.server"


@pytest.mark.parametrize(
    ("method", "path", "headers"),
    [
        ("GET", "/health", ()),
        (
            "OPTIONS",
            "/api/probe/abc",
            (
                (b"origin", b"http://localhost:5173"),
                (b"access-control-request-method", b"GET"),
            ),
        ),
        ("GET", "/api/nope", ()),  # no route: 404
        ("DELETE", "/api/probe/abc", ()),  # the route, not with this method: 405
        # The scrum board connector's paths (plain Starlette routes).
        ("POST", "/mcp", ()),
        ("GET", "/.well-known/oauth-protected-resource/mcp", ()),
    ],
)
def test_only_requests_that_match_an_api_route_are_traced(traced_app, method, path, headers):
    app, transport = traced_app

    _request(app, path, transport.timeline, method=method, headers=headers, note_body=True)

    # Not held: the response went out as the app sent it.
    assert transport.timeline == ["response started", "body", "response complete"]
    sentry_sdk.flush()
    assert transport.spans == []


@pytest.mark.parametrize(
    ("path", "extensions", "timeline"),
    [
        # A JSON response starts, and its body waits for the trace.
        (
            "/api/probe/abc",
            None,
            ["response started", "spans", "flush", "body", "response complete"],
        ),
        # A response without a body waits whole.
        ("/empty", None, ["spans", "flush", "response started", "response complete"]),
        # An unhandled error waits once for its event (the 500 handler) and once for its trace.
        (
            "/boom",
            None,
            ["event", "flush", "response started", "spans", "flush", "body", "response complete"],
        ),
        # A streamed body still streams: only the last chunk waits. The error logged between
        # the chunks is delivered by SentryFlushMiddleware before the closing message.
        (
            "/streamed",
            None,
            [
                "response started",
                "event",
                "body",
                "flush",
                "spans",
                "flush",
                "body",
                "response complete",
            ],
        ),
        # A file the server sends itself (pathsend) waits for the trace too.
        (
            "/file",
            {"http.response.pathsend": {}},
            ["response started", "spans", "flush", "body", "response complete"],
        ),
        ("/file", None, ["response started", "spans", "flush", "body", "response complete"]),
    ],
)
def test_a_traced_response_completes_only_after_its_spans_are_delivered(
    traced_app, path, extensions, timeline
):
    app, transport = traced_app

    status, body = _request(app, path, transport.timeline, extensions=extensions, note_body=True)

    assert transport.timeline == timeline
    (segment,) = _segments(transport)
    assert _attr(segment, "http.route") == path.replace("abc", "{item_id}")
    if path == "/boom":
        assert status == 500
        assert json.loads(body) == {"detail": "Internal server error", "code": "internal_error"}
        assert len(transport.events) == 1
    elif path == "/file":
        assert body == Path(__file__).read_bytes()


def test_a_failed_delivery_still_sends_the_whole_response(traced_app, monkeypatch):
    app, transport = traced_app

    def flush(*args, **kwargs):
        raise RuntimeError("Sentry is unreachable")

    monkeypatch.setattr(sentry_sdk, "flush", flush)

    status, body = _request(app, "/api/probe/abc", transport.timeline, note_body=True)

    assert status == 200
    assert json.loads(body) == {"ok": True}
    assert transport.timeline == ["response started", "body", "response complete"]


@pytest.mark.parametrize("message_type", ["http.response.pathsend", "http.response.zerocopysend"])
def test_a_file_sent_by_the_server_counts_as_the_bytes_that_wait(message_type):
    assert sentry_module._carries_bytes({"type": message_type})
    assert not sentry_module._carries_bytes({"type": "http.response.body", "body": b""})
    assert not sentry_module._carries_bytes({"type": "http.response.start", "status": 200})


def test_spans_carry_no_credentials_and_no_personal_data(traced_app):
    app, transport = traced_app
    access_token = make_token(sub="user-abc")
    oidc_token = make_token(sub="vercel-oidc")

    status, _ = _request(
        app,
        "/api/probe/jane.doe@ucsc.edu",
        transport.timeline,
        query=b"email=someone%40example.com&token=letmein-123456",
        headers=(
            (b"host", b"api.grepthink.com"),
            (b"authorization", f"Bearer {access_token}".encode()),
            (b"cookie", f"sb-access-token={access_token}".encode()),
            (b"apikey", SERVICE_KEY.encode()),
            (b"x-forwarded-for", b"198.51.100.9"),
            (b"x-real-ip", b"198.51.100.9"),
            (b"x-vercel-ip-city", b"Santa%20Cruz"),
            (b"x-vercel-oidc-token", oidc_token.encode()),
            (b"referer", b"https://www.grepthink.com/app?email=jane%40ucsc.edu"),
            (b"baggage", b"sentry-user=jane%40ucsc.edu"),
            (b"user-agent", b"Mozilla/5.0"),
        ),
    )

    assert status == 200
    sent = json.dumps(transport.spans)
    for value in [
        "jane.doe",
        "jane%40",
        "someone",
        "example.com",
        "198.51.100.9",
        "127.0.0.1",
        "Santa",
        access_token,
        oidc_token,
        SERVICE_KEY,
        "letmein",
        "eq.",
    ]:
        assert value not in sent, value
    # What a dashboard needs survives.
    (segment,) = _segments(transport)
    assert segment["name"] == "/api/probe/{item_id}"
    assert _attr(segment, "url.full") == "http://api.grepthink.com/api/probe/[email]"
    assert _attr(segment, "http.request.header.user-agent") == ["Mozilla/5.0"]
    assert _attr(segment, "http.request.header.x-forwarded-for") == ["[Filtered]"]
    (call,) = [span for span in transport.spans if not span.get("is_segment")]
    assert call["name"] == f"GET {SUPABASE_REST}"
    assert _attr(call, "sentry.op") == "http.client"
    assert call["trace_id"] == segment["trace_id"]


@pytest.mark.parametrize(
    ("path", "origin"), [("/api/probe/a", "auto.http.httpx"), ("/api/probe2/a", "auto.http.httpx2")]
)
def test_a_call_through_either_http_client_is_a_span_without_its_query_or_its_keys(
    traced_app, path, origin
):
    app, transport = traced_app

    assert _get(app, path, transport.timeline)[0] == 200

    (call,) = [span for span in transport.spans if not span.get("is_segment")]
    assert _attr(call, "sentry.origin") == origin
    assert call["name"] == f"GET {SUPABASE_REST}"
    sent = json.dumps(call)
    for value in ("jane.doe", "eq.", "select=", SERVICE_KEY):
        assert value not in sent, value


def test_the_breadcrumbs_of_both_http_clients_lose_their_query(sentry_app):
    app, transport = sentry_app

    assert _get(app, "/breadcrumbs", transport.timeline)[0] == 200

    (event,) = transport.events
    crumbs = [c for c in event["breadcrumbs"]["values"] if c.get("type") == "http"]
    assert [crumb["data"]["url"] for crumb in crumbs] == [SUPABASE_REST] * 2  # httpx, then httpx2
    sent = json.dumps(event)
    for value in ("jane.doe", "eq.", "select=", SERVICE_KEY):
        assert value not in sent, value


def test_before_send_span_strips_credentials_and_personal_data(monkeypatch):
    monkeypatch.setenv("SUPABASE_SERVICE_ROLE_KEY", SERVICE_KEY)
    span = {
        "trace_id": FORGED_TRACE_ID,
        "span_id": "0123456789abcdef",
        "is_segment": False,
        "name": f"GET {SUPABASE_REST}?email=eq.jane.doe%40ucsc.edu",
        "attributes": {
            "http.request.header.user-agent": ["Mozilla/5.0"],
            "http.request.header.apikey": [SERVICE_KEY],
            "http.request.header.X-Forwarded-For": ["198.51.100.9"],
            "http.response.header.content-type": ["application/json"],
            "http.response.header.set-cookie": ["sb-access-token=abc"],
            "url.full": f"{SUPABASE_REST}?email=eq.jane.doe%40ucsc.edu#top",
            "http.query": "email=eq.jane.doe%40ucsc.edu",
            "url.query": "email=eq.jane.doe%40ucsc.edu",
            "http.fragment": "top",
            "url.fragment": "top",
            "client.address": "198.51.100.9",
            "user.id": "user-abc",
            "user.email": "jane.doe@ucsc.edu",
            "user.ip_address": "198.51.100.9",
            "db.password": "correct horse battery staple",
            "sentry.environment": "production",
            "note": f"retrying with {SERVICE_KEY}",
            "recipients": ["jane.doe@ucsc.edu", "the team"],
            "http.response.status_code": 200,
            "sentry.is_localhost": False,
            "ports": [80, 443],
        },
    }

    scrubbed = before_send_span(span, {})

    attributes = scrubbed["attributes"]
    assert scrubbed["name"] == f"GET {SUPABASE_REST}?[Filtered]"
    assert attributes["http.request.header.user-agent"] == ["Mozilla/5.0"]
    assert attributes["http.request.header.apikey"] == ["[Filtered]"]
    assert attributes["http.request.header.X-Forwarded-For"] == ["[Filtered]"]
    assert attributes["http.response.header.content-type"] == ["application/json"]
    assert attributes["http.response.header.set-cookie"] == ["[Filtered]"]
    assert attributes["url.full"] == SUPABASE_REST
    for dropped in (
        "http.query",
        "url.query",
        "http.fragment",
        "url.fragment",
        "client.address",
        "user.email",
        "user.ip_address",
    ):
        assert dropped not in attributes, dropped
    assert attributes["user.id"] == "user-abc"
    assert attributes["db.password"] == "[Filtered]"
    assert attributes["sentry.environment"] == "production"
    assert attributes["note"] == "retrying with [Filtered]"
    assert attributes["recipients"] == ["[email]", "the team"]
    assert attributes["http.response.status_code"] == 200
    assert attributes["sentry.is_localhost"] is False
    assert attributes["ports"] == [80, 443]
    assert (scrubbed["trace_id"], scrubbed["span_id"], scrubbed["is_segment"]) == (
        FORGED_TRACE_ID,
        "0123456789abcdef",
        False,
    )


@pytest.mark.parametrize(
    ("is_segment", "source", "name"),
    [
        (True, "url", "<unrouted request>"),
        (True, None, "<unrouted request>"),
        (True, "route", "/api/probe/{item_id}"),
        (False, "url", "/api/probe/{item_id}"),
    ],
)
def test_a_segment_not_named_by_its_route_is_renamed(is_segment, source, name):
    attributes = {"sentry.segment.name": "/api/probe/{item_id}"}
    if source is not None:
        attributes["sentry.segment.name.source"] = source
    span = {"is_segment": is_segment, "name": "/api/probe/{item_id}", "attributes": attributes}

    scrubbed = before_send_span(span, {})

    assert scrubbed["name"] == name
    if is_segment:
        assert scrubbed["attributes"]["sentry.segment.name"] == name


def test_before_send_span_copes_with_unexpected_shapes():
    assert before_send_span({"name": None, "attributes": None}, {}) == {
        "name": None,
        "attributes": {},
    }
    # A failure sends the span with nothing in it: the SDK would send the original otherwise.
    span = {"name": "jane.doe@ucsc.edu", "attributes": {1: "jane.doe@ucsc.edu"}}
    assert before_send_span(span, {}) == {"name": "[Filtered]", "attributes": {}}


def test_a_span_that_cannot_be_scrubbed_is_sent_empty(traced_app, monkeypatch):
    app, transport = traced_app

    def broken(environ):
        raise RuntimeError("scrubbing failed")

    monkeypatch.setattr(sentry_module, "_redactor", broken)

    _request(app, "/api/probe/jane.doe@ucsc.edu", transport.timeline)

    assert len(transport.spans) == 2
    for span in transport.spans:
        assert span["name"] == "[Filtered]"
        assert "attributes" not in span  # an empty attribute dict is not sent at all
    assert "jane.doe" not in json.dumps(transport.spans)


def test_a_forged_incoming_trace_is_not_continued(main_app_with_sentry, monkeypatch, stop_sentry):
    """Only a trace whose baggage names this organization (the DSN's o<id>) is continued."""
    dsn = "https://public@o1.ingest.example.invalid/1"
    monkeypatch.setattr(SpanBatcher, "_flush_loop", lambda self: None)
    monkeypatch.setenv("SENTRY_DSN", dsn)
    monkeypatch.setenv("SENTRY_TRACES_SAMPLE_RATE", "1")
    transport = RecordingTransport([], options={"dsn": dsn})
    assert init_sentry(transport=transport) is True

    _request(
        main_app_with_sentry,
        "/fine",
        transport.timeline,
        headers=(
            (b"sentry-trace", FORGED_SENTRY_TRACE),
            (b"baggage", f"sentry-trace_id={FORGED_TRACE_ID},sentry-sample_rand=0.000001".encode()),
        ),
    )

    (segment,) = _segments(transport)
    assert segment["trace_id"] != FORGED_TRACE_ID


class _RoutesThatRaise:
    def __iter__(self):
        raise RuntimeError("routes unavailable")


class _Explodes(dict):
    def get(self, *args, **kwargs):
        raise AssertionError("read the sampling context")


@pytest.mark.parametrize(
    "sampling_context",
    [
        {},
        {"transaction_context": {"op": "queue.task"}, "asgi_scope": {"type": "http"}},
        {"transaction_context": {"op": "http.server"}},
        {"transaction_context": {"op": "http.server"}, "asgi_scope": {"type": "websocket"}},
        {
            "transaction_context": {"op": "http.server"},
            "asgi_scope": {"type": "http", "method": "GET", "path": "/fine"},
        },
        {
            "transaction_context": {"op": "http.server"},
            "asgi_scope": {
                "type": "http",
                "method": "GET",
                "path": "/fine",
                "app": type("App", (), {"router": type("R", (), {"routes": _RoutesThatRaise()})}),
            },
        },
        _Explodes(),
    ],
)
def test_the_sampler_traces_nothing_it_cannot_match_to_a_route(sampling_context):
    assert sample_request(sampling_context, rate=1.0) == 0.0


def test_the_sampler_reads_nothing_with_the_rate_at_0():
    assert sample_request(_Explodes(), rate=0.0) == 0.0


def test_the_exported_app_is_a_traced_fastapi():
    app = main_module.app
    assert isinstance(app, TracedFastAPI)
    assert isinstance(app, FastAPI)
    assert inspect.iscoroutinefunction(app.__call__)
    # Vercel serves backend/api/index.py's app: the same object.
    index = Path(main_module.__file__).parents[1] / "api" / "index.py"
    spec = importlib.util.spec_from_file_location("vercel_index", index)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    assert module.app is app


def test_a_calendar_feed_nonce_is_filtered_by_its_name():
    # A frame's locals or an extra carrying the row: the nonce alone re-signs the feed's link.
    event = {
        "extra": {"nonce": "a-calendar-feed-nonce-value", "row": {"nonce": "another-nonce-value"}},
        "exception": {
            "values": [{"stacktrace": {"frames": [{"vars": {"nonce": "frame-nonce-value"}}]}}]
        },
    }
    scrubbed = repr(before_send(event, {}))
    assert "nonce-value" not in scrubbed
    assert scrubbed.count("[Filtered]") == 3
