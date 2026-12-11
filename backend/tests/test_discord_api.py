"""Discord's HTTP calls (``app.discord.api``), against a mocked transport: nothing here reaches
the network."""

from __future__ import annotations

import base64
import contextlib
import json
import logging
from urllib.parse import parse_qs, urlsplit

import httpx
import pytest

from app.config import settings
from app.core.sentry import before_send, redact_webhook_token
from app.discord import api

WEBHOOK_ID = "1100000000000000001"
TOKEN = "wh-token_SECRET-abcdefghijklmnopqrstuvwxyz0123456789"
CODE = "an-oauth-code-from-discord"
WEBHOOK = {
    "id": WEBHOOK_ID,
    "token": TOKEN,
    "channel_id": "2200000000000000002",
    "guild_id": "3300000000000000003",
    "name": "GrepThink",
    "type": 1,
}


@pytest.fixture(autouse=True)
def _configured(monkeypatch):
    monkeypatch.setattr(settings, "DISCORD_CLIENT_ID", "client-123")
    monkeypatch.setattr(settings, "DISCORD_CLIENT_SECRET", "client-secret-456")
    monkeypatch.setattr(settings, "FRONTEND_URL", "https://app.example.org")


def _discord(monkeypatch, handler) -> list[httpx.Request]:
    """Answer Discord's calls with ``handler``; the requests made, in order."""
    seen: list[httpx.Request] = []

    def record(request: httpx.Request) -> httpx.Response:
        seen.append(request)
        return handler(request)

    monkeypatch.setattr(api, "_client", lambda: httpx.Client(transport=httpx.MockTransport(record)))
    return seen


def _answer(status: int, body: object = None, **headers: str):
    def handler(_request: httpx.Request) -> httpx.Response:
        if body is None:
            return httpx.Response(status, headers=headers)
        return httpx.Response(status, json=body, headers=headers)

    return handler


# ------------------------------------------------------------------- settings ----


def test_configured_needs_both_the_id_and_the_secret(monkeypatch):
    assert api.configured()
    monkeypatch.setattr(settings, "DISCORD_CLIENT_SECRET", "")
    assert not api.configured()
    monkeypatch.setattr(settings, "DISCORD_CLIENT_SECRET", "x")
    monkeypatch.setattr(settings, "DISCORD_CLIENT_ID", "")
    assert not api.configured()


def test_the_redirect_address_is_the_web_clients_callback():
    assert api.redirect_uri() == "https://app.example.org/app/discord/callback"


def test_the_authorize_url_holds_the_client_both_scopes_the_redirect_and_the_state():
    url = urlsplit(api.authorize_url("signed.state"))

    assert f"{url.scheme}://{url.netloc}{url.path}" == "https://discord.com/oauth2/authorize"
    query = parse_qs(url.query)
    assert query == {
        "client_id": ["client-123"],
        "response_type": ["code"],
        "scope": ["webhook.incoming applications.commands"],
        "redirect_uri": ["https://app.example.org/app/discord/callback"],
        "state": ["signed.state"],
    }
    assert "client-secret-456" not in url.query


# -------------------------------------------------------------- exchange_code ----


def test_exchange_code_sends_basic_auth_and_the_redirect_and_answers_the_webhook(monkeypatch):
    seen = _discord(
        monkeypatch, _answer(200, {"access_token": "x", "token_type": "Bearer", "webhook": WEBHOOK})
    )

    webhook = api.exchange_code(CODE)

    assert webhook == api.Webhook(
        id=WEBHOOK_ID,
        token=TOKEN,
        channel_id="2200000000000000002",
        guild_id="3300000000000000003",
    )
    assert TOKEN not in repr(webhook)  # a webhook printed in a log or a traceback shows no token
    (request,) = seen
    assert request.method == "POST"
    assert str(request.url) == "https://discord.com/api/v10/oauth2/token"
    basic = base64.b64encode(b"client-123:client-secret-456").decode()
    assert request.headers["Authorization"] == f"Basic {basic}"
    assert request.headers["Content-Type"] == "application/x-www-form-urlencoded"
    assert parse_qs(request.content.decode()) == {
        "grant_type": ["authorization_code"],
        "code": [CODE],
        "redirect_uri": ["https://app.example.org/app/discord/callback"],
    }


@pytest.mark.parametrize("status", [400, 401, 403])
def test_a_refused_code_raises_discord_refused(monkeypatch, status):
    _discord(monkeypatch, _answer(status, {"error": "invalid_grant"}))

    with pytest.raises(api.DiscordRefused) as raised:
        api.exchange_code(CODE)
    assert CODE not in str(raised.value)


@pytest.mark.parametrize(
    "body",
    [
        {"access_token": "x"},
        {"webhook": None},
        {"webhook": {**WEBHOOK, "token": ""}},
        {"webhook": {**WEBHOOK, "id": "not-a-number"}},
        {"webhook": {**WEBHOOK, "channel_id": None}},
        {"webhook": {**WEBHOOK, "guild_id": "33/../44"}},
        {"webhook": {**WEBHOOK, "token": "has/slash"}},
        ["not", "an", "object"],
    ],
)
def test_an_answer_without_a_usable_webhook_raises_discord_refused(monkeypatch, body):
    _discord(monkeypatch, _answer(200, body))

    with pytest.raises(api.DiscordRefused):
        api.exchange_code(CODE)


def test_an_answer_that_is_not_json_raises_discord_refused(monkeypatch):
    _discord(monkeypatch, lambda _r: httpx.Response(200, text="<html>"))

    with pytest.raises(api.DiscordRefused):
        api.exchange_code(CODE)


@pytest.mark.parametrize("status", [429, 500, 502, 503])
def test_an_outage_or_a_rate_limit_raises_discord_unavailable(monkeypatch, status):
    _discord(monkeypatch, _answer(status))

    with pytest.raises(api.DiscordUnavailable):
        api.exchange_code(CODE)


@pytest.mark.parametrize("error", [httpx.ReadTimeout, httpx.ConnectError])
def test_a_timeout_or_no_connection_raises_discord_unavailable(monkeypatch, error):
    def handler(request: httpx.Request) -> httpx.Response:
        raise error("no answer", request=request)

    _discord(monkeypatch, handler)

    with pytest.raises(api.DiscordUnavailable) as raised:
        api.exchange_code(CODE)
    assert CODE not in str(raised.value)


# ------------------------------------------------------------ execute_webhook ----


def test_execute_webhook_posts_plain_content_that_can_ping_no_one(monkeypatch):
    seen = _discord(monkeypatch, _answer(200, {"id": "1"}))

    result = api.execute_webhook(WEBHOOK_ID, TOKEN, "**TA meeting** in 1 hour @everyone")

    assert result == api.PostResult("sent", status=200)
    (request,) = seen
    assert request.method == "POST"
    assert request.url.path == f"/api/v10/webhooks/{WEBHOOK_ID}/{TOKEN}"
    assert request.url.params["wait"] == "true"
    body = json.loads(request.content)
    assert body == {
        "content": "**TA meeting** in 1 hour @everyone",
        "allowed_mentions": {"parse": []},
        "flags": 4,
    }


@pytest.mark.parametrize(
    ("status", "headers", "expected"),
    [
        (204, {}, api.PostResult("sent", status=204)),
        (404, {}, api.PostResult("gone", status=404)),
        (429, {"Retry-After": "7"}, api.PostResult("retry", retry_after=7.0, status=429)),
        (429, {"Retry-After": "soon"}, api.PostResult("retry", retry_after=0.0, status=429)),
        (429, {}, api.PostResult("retry", retry_after=0.0, status=429)),
        (500, {}, api.PostResult("retry", status=500)),
        (503, {}, api.PostResult("retry", status=503)),
        (400, {}, api.PostResult("failed", status=400)),
        (401, {}, api.PostResult("failed", status=401)),
        (403, {}, api.PostResult("failed", status=403)),
    ],
)
def test_each_answer_has_its_outcome(monkeypatch, status, headers, expected):
    _discord(monkeypatch, _answer(status, None, **headers))

    assert api.execute_webhook(WEBHOOK_ID, TOKEN, "hello") == expected


def test_a_429_without_the_header_reads_the_bodys_retry_after(monkeypatch):
    _discord(monkeypatch, _answer(429, {"message": "rate limited", "retry_after": 2.5}))

    assert api.execute_webhook(WEBHOOK_ID, TOKEN, "hello") == api.PostResult(
        "retry", retry_after=2.5, status=429
    )


def test_a_retry_after_is_never_negative_nor_longer_than_an_hour(monkeypatch):
    _discord(monkeypatch, _answer(429, None, **{"Retry-After": "-5"}))
    assert api.execute_webhook(WEBHOOK_ID, TOKEN, "hello").retry_after == 0.0

    _discord(monkeypatch, _answer(429, None, **{"Retry-After": "999999"}))
    assert api.execute_webhook(WEBHOOK_ID, TOKEN, "hello").retry_after == 3600.0


@pytest.mark.parametrize("error", [httpx.ReadTimeout, httpx.ConnectTimeout, httpx.ConnectError])
def test_a_timeout_or_no_connection_is_tried_again(monkeypatch, error):
    def handler(request: httpx.Request) -> httpx.Response:
        raise error("no answer", request=request)

    _discord(monkeypatch, handler)

    assert api.execute_webhook(WEBHOOK_ID, TOKEN, "hello") == api.PostResult("retry")


def test_the_real_client_has_the_short_timeout():
    with api._client() as http:
        assert http.timeout == httpx.Timeout(api.TIMEOUT_SECONDS)
    assert api.TIMEOUT_SECONDS == 3.0


# ------------------------------------------------------------- delete_webhook ----


def test_delete_webhook_asks_discord_once(monkeypatch):
    seen = _discord(monkeypatch, _answer(204))

    assert api.delete_webhook(WEBHOOK_ID, TOKEN) is None

    (request,) = seen
    assert request.method == "DELETE"
    assert request.url.path == f"/api/v10/webhooks/{WEBHOOK_ID}/{TOKEN}"


@pytest.mark.parametrize("status", [404, 429, 500])
def test_delete_webhook_never_raises_on_a_refusal(monkeypatch, status):
    _discord(monkeypatch, _answer(status))

    assert api.delete_webhook(WEBHOOK_ID, TOKEN) is None


def test_delete_webhook_never_raises_on_a_timeout(monkeypatch):
    def handler(request: httpx.Request) -> httpx.Response:
        raise httpx.ReadTimeout("no answer", request=request)

    _discord(monkeypatch, handler)

    assert api.delete_webhook(WEBHOOK_ID, TOKEN) is None


# ------------------------------------------------------ the token stays ours ----


def test_no_log_record_holds_the_token_the_code_or_the_secret(monkeypatch, caplog):
    caplog.set_level(logging.DEBUG)  # every logger: ours, httpx's and httpcore's

    def failing(request: httpx.Request) -> httpx.Response:
        raise httpx.ReadTimeout("no answer", request=request)

    for handler in (_answer(204), _answer(404), _answer(429), _answer(500), _answer(400), failing):
        _discord(monkeypatch, handler)
        api.execute_webhook(WEBHOOK_ID, TOKEN, "hello")
        api.delete_webhook(WEBHOOK_ID, TOKEN)
        with contextlib.suppress(api.DiscordRefused, api.DiscordUnavailable):
            api.exchange_code(CODE)

    assert caplog.records  # httpx logs each request, and we log each refusal
    logged = "\n".join(record.getMessage() for record in caplog.records)
    assert TOKEN not in logged
    assert CODE not in logged
    assert "client-secret-456" not in logged
    assert f"/webhooks/{WEBHOOK_ID}/[Filtered]" in logged


def test_a_webhook_address_is_filtered_wherever_it_is_written():
    url = f"https://discord.com/api/v10/webhooks/{WEBHOOK_ID}/{TOKEN}?wait=true"

    assert TOKEN not in redact_webhook_token(f"POST {url}")
    assert redact_webhook_token("no address here") == "no address here"
    # Sentry: an HTTP breadcrumb, a span's description, a message.
    event = {
        "message": f"request to {url} failed",
        "breadcrumbs": {"values": [{"category": "httplib", "data": {"url": url}}]},
    }
    scrubbed = repr(before_send(event, {}))
    assert TOKEN not in scrubbed
    assert WEBHOOK_ID in scrubbed
