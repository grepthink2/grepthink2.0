# Sentry traces: a sample of API requests, for the Orpheus dashboard

**Date:** 2026-12-09 · **Status:** draft for the maintainer, built on branch `feat/sentry-traces`

## 1. Why

Orpheus, the ops dashboard, wants seven days of request counts and p50 / p95 / p99 durations for a
few named API routes. Sentry computes those from spans, but the backend sends error events only.
This change lets it send a sample of request traces, without loosening what leaves the process and
without leaving traces stranded when Vercel freezes the function.

## 2. What

### Goals

- `SENTRY_TRACES_SAMPLE_RATE`, a number from 0 to 1, turns traces on. Unset, blank, not a number,
  or out of range means 0: no traces, and the backend behaves as today. Suggested PROD value: 0.2.
- Only requests that match an API route are sampled. `/health` (Orpheus probes it about 8,600 times
  a month), CORS preflights, unmatched paths, wrong-method requests and the scrum board connector's
  paths (`/mcp` and its OAuth endpoints) are never traced.
- A request's root span is named by its route template (`/api/projects/{project_id}`), and its HTTP
  method is an attribute (`http.request.method`).
- Spans are scrubbed like error events.
- A traced request's spans reach Sentry before its response completes. An untraced request is not
  delayed.
- No trace headers leave the process (`trace_propagation_targets` stays `[]`). Profiling and
  release-health sessions stay off.

### Non-goals

- Tracing in the web client, or traces that continue into Supabase.
- Choosing the routes Orpheus watches: the maintainer does that after a week of data.
- Setting the variable on Vercel, which is a manual step (section 7).

## 3. What sentry-sdk 3.0.1 does, and what that changes

The pinned SDK differs from the transaction events of older SDKs in four ways that shape the design.

1. **Spans are streamed.** There are no transaction events, so `before_send_transaction` and
   `transaction_style` do not exist. A request's root span (the segment) and its children (each
   Supabase call over httpx) are batched per trace by a background thread and sent as span items.
   `before_send_span` sees each span as a dict and may change only its name and attributes: it
   cannot drop a span, and if it raises, the SDK sends the original span. The FastAPI integration
   already names the segment by its route template (source `route`), so the tests pin that naming
   rather than configure it.
2. **Today's `traces_sample_rate: 0.0` does not stop traces.** With no sampler, the SDK follows an
   incoming `sentry-trace` header that says "sampled". A request that sends
   `sentry-trace: <trace>-<span>-1` makes PROD send that request's spans, and nothing scrubs spans
   today. The SDK filters only a few headers itself, so those spans carry `X-Forwarded-For`,
   `X-Real-Ip`, `X-Vercel-Ip-City`, the `Referer` with its query string, and the request path
   (checked with a recording transport). This change closes that: a sampler always decides, and
   every span is scrubbed.
3. **An incoming header can still choose the sample.** Even with a sampler, the SDK draws its
   decision from the incoming baggage's `sentry-sample_rand`, so `baggage: sentry-sample_rand=0`
   gets any request traced at any rate above 0 (20 of 20 requests at a rate of one in a million, in
   a spike). `strict_trace_continuation: True` stops that: a request continues an incoming trace only
   when the trace's baggage names this Sentry organization, the `o<id>` in the DSN's host. The web
   client sends no trace headers, so no legitimate trace is lost.
4. **The response must wait for spans that end after it.** Holding back only the final
   `http.response.body` message is not enough here, for two reasons:
   - Starlette's BaseHTTPMiddleware (slowapi, the security headers) sends the whole body with
     `more_body: True` and then an empty final message.
   - Vercel's legacy handler returns once it has read Content-Length bytes.

   So what must wait is the last message that carries bytes, and everything after it. And the SDK's
   request span ends inside `Starlette.__call__`, where the SDK patches in its ASGI middleware, after
   the app's last message. So the wait has to wrap the app from outside that call. A wrapper in
   `api/index.py` could do it. A FastAPI subclass whose `__call__` wraps `super().__call__` does the
   same job, and it has three advantages:
   - The exported `app` stays a FastAPI instance, so however Vercel's runtime tells ASGI from WSGI,
     it sees what it sees today.
   - Local runs and the tests go through the same code.
   - `api/index.py` stays a plain re-export.

**Accepted limit.** Two flushes can race. The SDK's batcher thread may take a finished trace's spans
just as the response's flush starts. If it has not yet handed them to the transport, the flush can
return before they are queued, and that trace goes out when the function next runs, or is lost if the
instance is recycled. This is an SDK internal and should be rare. A lost trace only lowers a count
slightly.

## 4. Design (`backend/app/core/sentry.py`)

### 4.1 Options (`init_sentry`)

- `traces_sampler`: always installed, bound to the rate read from `SENTRY_TRACES_SAMPLE_RATE`. It
  decides even when the rate is 0, which is what closes the hole in section 3.2.
- `traces_sample_rate: 0.0` stays. A sampler overrides it, and the existing options test keeps
  passing unchanged.
- `before_send_span`: the span scrubber (4.3).
- `strict_trace_continuation: True` (section 3.3).
- `StarletteIntegration(middleware_spans=False)` and `FastApiIntegration(middleware_spans=False)`:
  the SDK's default today, set explicitly so that an SDK upgrade cannot multiply the spans per
  request.
- Unchanged: `trace_propagation_targets: []`, `auto_session_tracking: False`, no profile rates, the
  `data_collection` settings.

A non-blank value that is not a number from 0 to 1 logs one WARNING when the SDK starts, and traces
stay off. The value is not echoed.

### 4.2 Sampler

The sampler returns the rate when all of these hold, and 0 otherwise:

- the rate is above 0;
- the span is a request's root span (`transaction_context.op == "http.server"`), not a background
  job's;
- `asgi_scope` is an HTTP request whose method is not `OPTIONS` and whose path is not `/health`;
- the request fully matches one of the app's FastAPI routes (an `APIRoute`, which may sit inside an
  included router):
  - The match runs on a shallow copy of the scope, because FastAPI's included routers write into the
    scope while they match.
  - The app comes from `asgi_scope["app"]`, which the subclass in 4.4 sets before the SDK starts the
    request span (Starlette sets the same key, later).
  - Plain Starlette routes are skipped. These are the connector's paths (`MCP_PATHS`: `/mcp`, its
    OAuth endpoints and their metadata), which Orpheus has no use for: `/mcp` requests carry a
    student's board content, and the OAuth endpoints handle tokens.
  - A wrong method is a partial match (405), so it is not traced.

Any exception returns 0. Matching costs about 0.1 ms, and only when the rate is above 0.

### 4.3 Span scrubbing (`before_send_span`)

These rules apply to each span. The result is the span with a new name and new attributes:

- Every string in the name and in the attribute values, lists of strings included, goes through the
  event redactor. That covers credential-like environment values, URL query strings (cut to
  `?[Filtered]`), emails, IPv4 addresses, JWTs and provider tokens.
- Header attributes (`http.request.header.<name>`, `http.response.header.<name>`) keep their value
  only when `<name>` is in `_SAFE_HEADERS`. Otherwise the value becomes `["[Filtered]"]`, the same
  allowlist events use. Without this rule, the SDK's own filter lets `X-Forwarded-For`, `X-Real-Ip`,
  `X-Vercel-Ip-*`, `Referer`, `baggage` and `sentry-trace` through.
- `url.full` loses its query string and fragment.
- These attributes are dropped: `http.query`, `url.query`, `http.fragment`, `url.fragment`,
  `client.address`, and every `user.*` attribute except `user.id`.
- Any other attribute whose name matches `_SENSITIVE_NAME`, outside `sentry.*`, becomes
  `[Filtered]`.
- A segment whose `sentry.segment.name.source` is not `route` is renamed `<unrouted request>`, along
  with its `sentry.segment.name`. The sampler picks only routed requests, so this only guards
  against a raw path, with its ids, becoming a name.
- If scrubbing fails, the result is `{"name": "[Filtered]", "attributes": {}}`, because the SDK would
  otherwise send the original.

Spans are not counted with error events. So `SentryFlushMiddleware` still waits only when a request
captured an error.

### 4.4 Delivery (`TracedFastAPI`)

`app.main` builds `app = TracedFastAPI(...)`. Lifespan and websocket scopes pass straight through.
For an HTTP request, its `__call__`:

1. sets `scope["app"] = self`, then calls `super().__call__` with its own `send`;
2. on the first message, checks whether the current span is sampled;
3. if it is not, passes every message straight through, untouched and unheld;
4. if it is, holds the latest message that carries bytes (a non-empty `http.response.body`,
   `http.response.pathsend` or `http.response.zerocopysend`) and everything after it. When a new
   message with bytes arrives, everything held before it goes out, so a streamed body still streams;
5. when the app returns or raises an `Exception`, runs `sentry_sdk.flush(FLUSH_TIMEOUT_SECONDS)` in
   a worker thread, then sends the held messages in order, each exactly once. By that point the
   request span has ended and its spans are batched. A failed flush is ignored, because it must not
   cost the response. Cancellation is not caught.

On a traced request, then:

- A JSON response starts, and its body waits for the trace.
- A 204 waits whole.
- An unhandled error waits once for its event, in the catch-all handler, and once for its trace.
  That double wait is kept on purpose: errors on traced requests are rare, and the error path should
  not depend on tracing.

## 5. Tests (`backend/tests/test_core_sentry.py`)

The recording transport also records span items, and the SDK's batcher thread is switched off in the
traced tests, so that spans reach the transport only through the flush under test. The tests cover:

- **No change with the rate unset.** The existing suite passes unchanged. A request with a "sampled"
  incoming `sentry-trace` header sends no spans and is not held.
- **Rate parsing.** Unset, blank, `abc`, `nan`, `inf`, `-0.1` and `1.01` all mean 0, with a warning
  for the non-blank ones. `0.2` and ` 1 ` are accepted.
- **Options.** The sampler and the scrubber are installed even with traces off. Also checked: strict
  continuation, `trace_propagation_targets == []`, no middleware spans, no sessions, no profiling.
- **Naming.** The segment's name and `http.route` are the template, its `http.request.method` is the
  method, and its source is `route`, for a probe route and for `/api/projects/{project_id}`.
- **Sampler zero cases at rate 1.** `/health`, a preflight, an unmatched path, a wrong method and
  the connector's paths produce no segment, no flush and no held message.
- **Delivery order.** Covered for a JSON response, a 204, an unhandled error, a streamed response and
  a file response sent with `pathsend`: each response's last bytes go out after its spans are flushed.
  A failing flush still sends the whole response.
- **End-to-end scrubbing.** A traced request carries a private query string, private headers, an
  email in the path, and a Supabase-style httpx call with a query and auth headers. None of it
  appears in any recorded span.
- **`before_send_span` on its own.** Each rule, odd shapes, and the filtered result when scrubbing
  fails, both directly and through the SDK.
- **Strict continuation.** With an organization in the DSN, a forged `sentry-trace` and `baggage` do
  not set the recorded trace id.
- **Exported app.** `app` is a `TracedFastAPI` and a `FastAPI`, its `__call__` is a coroutine
  function, and `api/index.py` exports that same object.

## 6. Docs

- `DEPLOY.md`:
  - the `SENTRY_TRACES_SAMPLE_RATE` row in the backend variables;
  - "Error tracking (Sentry)" covers traces: what is traced, naming, scrubbing, delivery, and quota;
  - the preview check extends to a traced route;
  - a procedure for measuring the added delay, whose result is written in after the preview check.
- `.env.example`: the new variable.
- The `core/sentry.py` lines in `AGENTS.md` and `backend/README.md`.
- `docs/agents/backend.md`: the Sentry bullet, which also notes that `app` must stay a
  `TracedFastAPI`.
- The module docstring.

## 7. Rollout, by hand (the maintainer)

1. **Agree with the team.** This reverses "errors only".
2. **Check on Preview.** Scope these to Preview: `SENTRY_DSN`, the dev project's `SUPABASE_URL` and
   `SUPABASE_KEY`, and `SENTRY_TRACES_SAMPLE_RATE=1`. Signed in to Vercel, open
   `<preview URL>/api/institutions?email=someone%40example.com`. In Sentry (Explore → Traces), expect:
   - a segment `/api/institutions`, with method `GET`, environment `preview`, and child spans for its
     Supabase calls;
   - no `someone`, no `example.com` and no query string;
   - `X-Forwarded-For` shown as filtered.

   Then measure the added delay (`DEPLOY.md`) and write it in.
3. **Production.** Set `SENTRY_TRACES_SAMPLE_RATE=0.2`. Watch span usage for the first week (the
   organization's 5M spans a month is shared), and lower the rate if usage nears it.
4. **Orpheus.** After a week, choose three routes for Orpheus as `{ label, transaction, method }`.

## 8. What Orpheus should query

- Each request is one segment span: `is_segment: true`, op `http.server`. Its name (also
  `sentry.segment.name` and `http.route`) is the route template.
- The method is in `http.request.method`, not in the name.
- The environment is `production`.
- In Sentry's queries the segment name is expected to surface as `transaction`. The preview check
  confirms this, and the confirmed attribute names go to the Orpheus session.
