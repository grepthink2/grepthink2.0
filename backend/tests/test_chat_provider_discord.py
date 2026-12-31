"""Discord as a chat provider (``app.chat.providers.discord``), against a mocked transport: nothing here reaches
the network."""

from __future__ import annotations

import base64
import contextlib
import json
import logging
from datetime import UTC, datetime
from urllib.parse import parse_qs, urlsplit

import httpx2
import pytest

from app.chat.providers import discord
from app.chat.providers.base import Channel, PostResult, ProviderRefused, ProviderUnavailable
from app.chat.providers.discord import provider
from app.config import settings
from app.core.sentry import before_send
from tests.chat_support import APP, P1, START, ZOOM, post_payload

TSR = "a0000000-0000-0000-0000-000000000001"
START_UNIX = int(datetime.fromisoformat(START).timestamp())  # 1 762 815 600
DEADLINE = {
    "title": "TSR 4",
    "closes_at": "2026-11-14T08:00:00+00:00",
    "link": f"{APP}/app/assignments/{TSR}",
    "source": {"id": TSR, "due_at": "2026-11-14T08:00:00+00:00"},
}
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

CONNECTION = {"webhook_id": WEBHOOK_ID, "webhook_secret": TOKEN}


@pytest.fixture(autouse=True)
def _configured(monkeypatch):
    monkeypatch.setattr(settings, "DISCORD_CLIENT_ID", "client-123")
    monkeypatch.setattr(settings, "DISCORD_CLIENT_SECRET", "client-secret-456")
    monkeypatch.setattr(settings, "FRONTEND_URL", "https://app.example.org")


def _discord(monkeypatch, handler) -> list[httpx2.Request]:
    """Answer Discord's calls with ``handler``; the requests made, in order."""
    seen: list[httpx2.Request] = []

    def record(request: httpx2.Request) -> httpx2.Response:
        seen.append(request)
        return handler(request)

    monkeypatch.setattr(
        discord, "_client", lambda: httpx2.Client(transport=httpx2.MockTransport(record))
    )
    return seen


def _answer(status: int, body: object = None, **headers: str):
    def handler(_request: httpx2.Request) -> httpx2.Response:
        if body is None:
            return httpx2.Response(status, headers=headers)
        return httpx2.Response(status, json=body, headers=headers)

    return handler


# ------------------------------------------------------------------- settings ----


def test_configured_needs_both_the_id_and_the_secret(monkeypatch):
    assert provider.configured()
    monkeypatch.setattr(settings, "DISCORD_CLIENT_SECRET", "")
    assert not provider.configured()
    monkeypatch.setattr(settings, "DISCORD_CLIENT_SECRET", "x")
    monkeypatch.setattr(settings, "DISCORD_CLIENT_ID", "")
    assert not provider.configured()


def test_the_redirect_address_is_the_web_clients_callback():
    assert provider._redirect_uri() == "https://app.example.org/app/discord/callback"


def test_the_authorize_url_holds_the_client_both_scopes_the_redirect_and_the_state():
    url = urlsplit(provider.authorize_url("signed.state"))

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

    channel = provider.exchange_code(CODE)

    assert channel == Channel(
        workspace_id="3300000000000000003",
        channel_id="2200000000000000002",
        webhook_id=WEBHOOK_ID,
        webhook_secret=TOKEN,
    )
    assert TOKEN not in repr(channel)  # a channel printed in a log or a traceback shows no token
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
def test_a_refused_code_raises_provider_refused(monkeypatch, status):
    _discord(monkeypatch, _answer(status, {"error": "invalid_grant"}))

    with pytest.raises(ProviderRefused) as raised:
        provider.exchange_code(CODE)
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
def test_an_answer_without_a_usable_webhook_raises_provider_refused(monkeypatch, body):
    _discord(monkeypatch, _answer(200, body))

    with pytest.raises(ProviderRefused):
        provider.exchange_code(CODE)


def test_an_answer_that_is_not_json_raises_provider_refused(monkeypatch):
    _discord(monkeypatch, lambda _r: httpx2.Response(200, text="<html>"))

    with pytest.raises(ProviderRefused):
        provider.exchange_code(CODE)


@pytest.mark.parametrize("status", [429, 500, 502, 503])
def test_an_outage_or_a_rate_limit_raises_provider_unavailable(monkeypatch, status):
    _discord(monkeypatch, _answer(status))

    with pytest.raises(ProviderUnavailable):
        provider.exchange_code(CODE)


@pytest.mark.parametrize("error", [httpx2.ReadTimeout, httpx2.ConnectError])
def test_a_timeout_or_no_connection_raises_provider_unavailable(monkeypatch, error):
    def handler(request: httpx2.Request) -> httpx2.Response:
        raise error("no answer", request=request)

    _discord(monkeypatch, handler)

    with pytest.raises(ProviderUnavailable) as raised:
        provider.exchange_code(CODE)
    assert CODE not in str(raised.value)


# ------------------------------------------------------------ post ----


def test_post_posts_plain_content_that_can_ping_no_one(monkeypatch):
    seen = _discord(monkeypatch, _answer(200, {"id": "1"}))

    result = provider.post(CONNECTION, "**TA meeting** in 1 hour @everyone")

    assert result == PostResult("sent", status=200)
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
        (204, {}, PostResult("sent", status=204)),
        (404, {}, PostResult("gone", status=404)),
        (429, {"Retry-After": "7"}, PostResult("retry", retry_after=7.0, status=429)),
        (429, {"Retry-After": "soon"}, PostResult("retry", retry_after=0.0, status=429)),
        (429, {}, PostResult("retry", retry_after=0.0, status=429)),
        (500, {}, PostResult("retry", status=500)),
        (503, {}, PostResult("retry", status=503)),
        (400, {}, PostResult("failed", status=400)),
        (401, {}, PostResult("failed", status=401)),
        (403, {}, PostResult("failed", status=403)),
    ],
)
def test_each_answer_has_its_outcome(monkeypatch, status, headers, expected):
    _discord(monkeypatch, _answer(status, None, **headers))

    assert provider.post(CONNECTION, "hello") == expected


def test_a_429_without_the_header_reads_the_bodys_retry_after(monkeypatch):
    _discord(monkeypatch, _answer(429, {"message": "rate limited", "retry_after": 2.5}))

    assert provider.post(CONNECTION, "hello") == PostResult("retry", retry_after=2.5, status=429)


def test_a_retry_after_is_never_negative_nor_longer_than_an_hour(monkeypatch):
    _discord(monkeypatch, _answer(429, None, **{"Retry-After": "-5"}))
    assert provider.post(CONNECTION, "hello").retry_after == 0.0

    _discord(monkeypatch, _answer(429, None, **{"Retry-After": "999999"}))
    assert provider.post(CONNECTION, "hello").retry_after == 3600.0


@pytest.mark.parametrize("error", [httpx2.ReadTimeout, httpx2.ConnectTimeout, httpx2.ConnectError])
def test_a_timeout_or_no_connection_is_tried_again(monkeypatch, error):
    def handler(request: httpx2.Request) -> httpx2.Response:
        raise error("no answer", request=request)

    _discord(monkeypatch, handler)

    assert provider.post(CONNECTION, "hello") == PostResult("retry")


def test_the_real_client_has_the_short_timeout():
    with discord._client() as http:
        assert http.timeout == httpx2.Timeout(discord.TIMEOUT_SECONDS)
    assert discord.TIMEOUT_SECONDS == 3.0


# ------------------------------------------------------------- forget ----


def test_forget_asks_discord_once(monkeypatch):
    seen = _discord(monkeypatch, _answer(204))

    assert provider.forget(CONNECTION) is None

    (request,) = seen
    assert request.method == "DELETE"
    assert request.url.path == f"/api/v10/webhooks/{WEBHOOK_ID}/{TOKEN}"


@pytest.mark.parametrize("status", [404, 429, 500])
def test_forget_never_raises_on_a_refusal(monkeypatch, status):
    _discord(monkeypatch, _answer(status))

    assert provider.forget(CONNECTION) is None


def test_forget_never_raises_on_a_timeout(monkeypatch):
    def handler(request: httpx2.Request) -> httpx2.Response:
        raise httpx2.ReadTimeout("no answer", request=request)

    _discord(monkeypatch, handler)

    assert provider.forget(CONNECTION) is None


# ------------------------------------------------------ the token stays ours ----


def test_no_log_record_holds_the_token_the_code_or_the_secret(monkeypatch, caplog):
    caplog.set_level(logging.DEBUG)  # every logger that has no level of its own

    def failing(request: httpx2.Request) -> httpx2.Response:
        raise httpx2.ReadTimeout("no answer", request=request)

    for handler in (_answer(204), _answer(404), _answer(429), _answer(500), _answer(400), failing):
        _discord(monkeypatch, handler)
        provider.post(CONNECTION, "hello")
        provider.forget(CONNECTION)
        with contextlib.suppress(ProviderRefused, ProviderUnavailable):
            provider.exchange_code(CODE)

    assert any(record.name == discord.logger.name for record in caplog.records)  # each refusal
    assert not any(record.name.startswith("httpx") for record in caplog.records)
    logged = "\n".join(record.getMessage() for record in caplog.records)
    assert TOKEN not in logged
    assert CODE not in logged
    assert "client-secret-456" not in logged
    assert "/webhooks/" not in logged  # no request line at all


def test_a_webhook_address_is_filtered_wherever_it_is_written():
    url = f"https://discord.com/api/v10/webhooks/{WEBHOOK_ID}/{TOKEN}?wait=true"

    assert TOKEN not in provider.redact(f"POST {url}")
    assert provider.redact("no address here") == "no address here"
    # Sentry: an HTTP breadcrumb, a span's description, a message.
    event = {
        "message": f"request to {url} failed",
        "breadcrumbs": {"values": [{"category": "httplib", "data": {"url": url}}]},
    }
    scrubbed = repr(before_send(event, {}))
    assert TOKEN not in scrubbed
    assert WEBHOOK_ID in scrubbed


# -------------------------------------------------------------- escape ----


def test_escape_makes_markdown_and_mentions_literal():
    assert (
        discord.escape("**@everyone** [x](http://e.vil)")
        == r"\*\*@everyone\*\* \[x\]\(http://e.vil\)"
    )


@pytest.mark.parametrize(
    ("text", "expected"),
    [
        ("_under_ ~strike~ `code` ||spoiler||", r"\_under\_ \~strike\~ \`code\` \|\|spoiler\|\|"),
        ("<@123> <@&456> <#789> <t:1:R>", r"\<@123\> \<@&456\> \<\#789\> \<t:1:R\>"),
        ("# heading > quote", r"\# heading \> quote"),
        ("back\\slash", "back\\\\slash"),
        ("Sprint 3 planning", "Sprint 3 planning"),
        ("", ""),
        (None, ""),
        (5, "5"),
    ],
)
def test_escape_leaves_no_markup_standing(text, expected):
    assert discord.escape(text) == expected


def test_escape_cuts_long_text_and_joins_lines():
    assert discord.escape("a\nb\r\n\tc   d") == "a b c d"
    cut = discord.escape("x" * 2000)
    assert len(cut) == 100
    assert cut.startswith("x" * 99)
    assert len(discord.escape("x" * 100)) == 100
    assert discord.escape("abcdef", limit=4) == "abc…"
    # The cut counts what a reader sees, and never splits an escape.
    stars = discord.escape("*" * 2000)
    assert stars == "\\*" * 99 + "…"


def test_escape_drops_invisible_characters():
    zero_width, right_to_left, bell = chr(0x200B), chr(0x202E), chr(0x07)

    assert discord.escape(f"Stand{zero_width}up{right_to_left}{bell}") == "Standup"


# --------------------------------------------------------------- lines ----


def test_the_hour_line_has_the_title_both_times_the_room_and_both_links():
    assert provider.render("ta_meeting", post_payload()) == (
        f"**TA meeting** <t:{START_UNIX}:R> · <t:{START_UNIX}:t> · E2-506"
        f" · [Join on Zoom]({ZOOM}) · [Open in GrepThink]({APP}/app/projects/{P1})"
    )


def test_hour_line_has_zoom_only_for_a_real_link():
    without = (
        f"**TA meeting** <t:{START_UNIX}:R> · <t:{START_UNIX}:t> · E2-506"
        f" · [Open in GrepThink]({APP}/app/projects/{P1})"
    )
    for stored in (
        "zoom room 5",
        "ucsc.zoom.us/j/1",
        "javascript:alert(1)",
        "https://a b.org",
        "https://example.org/a)b",
        "https://example.org/(a",
        "https://example.org/<a>",
        "",
        None,
        5,
    ):
        assert provider.render("ta_meeting", post_payload(zoom_url=stored)) == without, stored


def test_a_link_too_long_for_a_line_is_left_off():
    long_link = "https://ucsc.zoom.us/j/" + "9" * (1968 - len("https://ucsc.zoom.us/j/"))
    assert len(long_link) == 1968
    at_the_limit = "https://ucsc.zoom.us/j/" + "9" * (
        discord.MAX_LINK_LENGTH - len("https://ucsc.zoom.us/j/")
    )

    assert discord.MAX_LINK_LENGTH == 500
    assert "Join on Zoom" not in provider.render("ta_meeting", post_payload(zoom_url=long_link))
    assert "Join on Zoom" not in provider.render(
        "ta_meeting", post_payload(zoom_url=at_the_limit + "9")
    )
    assert f"[Join on Zoom]({at_the_limit})" in provider.render(
        "ta_meeting", post_payload(zoom_url=at_the_limit)
    )
    assert "Open in GrepThink" in provider.render("ta_meeting", post_payload(zoom_url=long_link))


def test_a_line_without_a_room_has_none():
    assert provider.render(
        "meeting", post_payload(title="Sprint planning", location=None, zoom_url=None)
    ) == (
        f"**Sprint planning** <t:{START_UNIX}:R> · <t:{START_UNIX}:t>"
        f" · [Open in GrepThink]({APP}/app/projects/{P1})"
    )


def test_a_typed_title_and_room_are_plain_text_whatever_they_hold():
    text = provider.render(
        "meeting",
        post_payload(
            title="@everyone **free pizza** [here](https://e.vil)", location="<@&1> `x`\nroom"
        ),
    )

    assert text.startswith(r"**@everyone \*\*free pizza\*\* \[here\]\(https://e.vil\)** <t:")
    assert r"· \<@&1\> \`x\` room ·" in text
    assert "\n" not in text


def test_the_day_before_line_gives_the_reviews_full_time():
    payload = post_payload(which="day", title="Final review", location=None)

    assert provider.render("final_review", payload) == (
        f"**Final review** <t:{START_UNIX}:F> · [Join on Zoom]({ZOOM})"
        f" · [Open in GrepThink]({APP}/app/projects/{P1})"
    )


def test_deadline_line_shows_one_minute_before_closing():
    closes = int(datetime(2026, 11, 14, 8, tzinfo=UTC).timestamp()) - 60

    assert provider.render("deadline", DEADLINE) == (
        f"**TSR 4** closes <t:{closes}:R> · <t:{closes}:t>"
        f" · [Open in GrepThink]({APP}/app/assignments/{TSR})"
    )


@pytest.mark.parametrize(("edge", "words"), [("start", "starts today"), ("end", "ends today")])
def test_the_sprint_line(edge, words):
    payload = {"name": "Sprint *4*", "edge": edge, "link": f"{APP}/app/projects/{P1}/board"}

    assert provider.render("sprint", payload) == (
        rf"**Sprint \*4\*** {words} · [Open the board]({APP}/app/projects/{P1}/board)"
    )


@pytest.mark.parametrize(
    ("kind", "payload"),
    [
        ("ta_meeting", {}),
        ("ta_meeting", {"which": "hour", "title": "TA meeting", "starts_at": "soon"}),
        ("deadline", {"title": "TSR 4"}),
        ("sprint", {"name": "Sprint 4", "edge": "middle"}),
        ("office_hours", post_payload()),
    ],
)
def test_a_payload_that_cannot_be_shown_has_no_line(kind, payload):
    assert provider.render(kind, payload) == ""


def test_no_line_names_a_person_or_carries_more_than_the_payload_shows():
    text = provider.render("ta_meeting", post_payload(host="Tara Lee", note="Bring the backlog"))

    assert "Tara" not in text and "backlog" not in text


def test_the_channels_link_opens_it_in_discord():
    row = {"workspace_id": "33", "channel_id": "22"}

    assert provider.channel_url(row) == "https://discord.com/channels/33/22"
