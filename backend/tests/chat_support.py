"""Shared pieces of the chat tests: ids, a clock, a mocked Discord, a stub second service, connection
rows and queued posts.

Discord is always an ``httpx2.MockTransport`` here: no test reaches the network.
"""

from __future__ import annotations

from collections.abc import Mapping
from datetime import UTC, datetime

import httpx2

from app.chat import providers
from app.chat.providers import discord
from app.chat.providers.base import Channel, PostResult

INSTR = "10000000-0000-0000-0000-000000000001"
TA1 = "20000000-0000-0000-0000-000000000001"
MEMBER = "30000000-0000-0000-0000-000000000001"  # on P1
MEMBER_NULL_ROLE = "30000000-0000-0000-0000-000000000002"  # on P1, project_members.role is NULL
OTHER = "30000000-0000-0000-0000-000000000003"  # on P2 only
OUTSIDER = "30000000-0000-0000-0000-000000000004"  # on no team
CLASS = "c0000000-0000-0000-0000-000000000001"
P1 = "d0000000-0000-0000-0000-000000000001"
P2 = "d0000000-0000-0000-0000-000000000002"
NO_SUCH_PROJECT = "d0000000-0000-0000-0000-00000000dead"
SLOT = "e0000000-0000-0000-0000-000000000001"  # P1's weekly TA meeting

NOW = datetime(2026, 11, 10, 22, 5, tzinfo=UTC)  # Tue 2:05 PM at a school on UTC-8
START = "2026-11-10T23:00:00+00:00"  # P1's TA meeting, Tue 3 PM there
APP = "https://app.example.org"
ZOOM = "https://ucsc.zoom.us/j/1"

GUILD = "3300000000000000003"
CHANNEL = "2200000000000000002"
OTHER_CHANNEL = "2200000000000000009"
WEBHOOK_ID = "1100000000000000001"
WEBHOOK_TOKEN = "wh-token_SECRET-abcdefghijklmnopqrstuvwxyz0123456789"
OLD_WEBHOOK_ID = "1100000000000000000"
OLD_WEBHOOK_TOKEN = "old-token_SECRET-zyxwvutsrqponmlkjihgfedcba9876543210"
CODE = "an-oauth-code-from-discord"


def connection(project_id: str = P1, **fields) -> dict:
    """A ``chat_connections`` row as the database holds it."""
    return {
        "project_id": project_id,
        "provider": "discord",
        "workspace_id": GUILD,
        "channel_id": CHANNEL,
        "webhook_id": OLD_WEBHOOK_ID,
        "webhook_secret": OLD_WEBHOOK_TOKEN,
        "connected_by": MEMBER,
        "remind_ta_meetings": True,
        "remind_team_meetings": True,
        "remind_final_review": True,
        "remind_deadlines": True,
        "remind_sprints": True,
        "state": "active",
        "broken_at": None,
        "created_at": "2026-10-01T17:00:00+00:00",
        **fields,
    }


def post_payload(**fields) -> dict:
    """An hour-before payload for P1's TA meeting."""
    return {
        "which": "hour",
        "title": "TA meeting",
        "starts_at": START,
        "location": "E2-506",
        "zoom_url": ZOOM,
        "link": f"{APP}/app/projects/{P1}",
        "source": {"id": SLOT, "day_of_week": "tuesday", "start_time": "15:00:00"},
        **fields,
    }


_post_ids = iter(range(1, 10_000))


def post(project_id: str = P1, kind: str = "ta_meeting", **columns) -> dict:
    """A ``chat_posts`` row: P1's TA meeting an hour ahead, due and pending, unless told."""
    n = next(_post_ids)
    return {
        "id": f"00000000-0000-0000-0000-{n:012d}",
        "project_id": project_id,
        "provider": "discord",
        "kind": kind,
        "dedupe_key": f"{kind}:{project_id}:{n}",
        "payload": post_payload(),
        "due_at": "2026-11-10T22:00:00+00:00",
        "expires_at": START,
        "status": "pending",
        "locked_until": None,
        "attempts": 0,
        "last_error": None,
        "sent_at": None,
        "created_at": "2026-11-10T21:50:00+00:00",
        **columns,
    }


def webhook_body(**fields) -> dict:
    """Discord's answer to a code exchange that made a webhook."""
    return {
        "access_token": "an-access-token",
        "token_type": "Bearer",
        "webhook": {
            "id": WEBHOOK_ID,
            "token": WEBHOOK_TOKEN,
            "channel_id": CHANNEL,
            "guild_id": GUILD,
            **fields,
        },
    }


class Discord:
    """A mocked Discord: answers the code exchange, a webhook's post and its delete, and keeps
    every request it was sent."""

    def __init__(self, monkeypatch):
        self.requests: list[httpx2.Request] = []
        self.token = httpx2.Response(200, json=webhook_body())
        self.post: httpx2.Response | Exception = httpx2.Response(204)
        self.delete = httpx2.Response(204)
        #: Answers for successive posts, used before ``post``.
        self.posts: list[httpx2.Response | Exception] = []
        monkeypatch.setattr(
            discord, "_client", lambda: httpx2.Client(transport=httpx2.MockTransport(self._handle))
        )

    def _handle(self, request: httpx2.Request) -> httpx2.Response:
        self.requests.append(request)
        if request.url.path.endswith("/oauth2/token"):
            return self.token
        if request.method == "DELETE":
            return self.delete
        answer = self.posts.pop(0) if self.posts else self.post
        if isinstance(answer, Exception):
            raise answer
        return answer

    def made(self, method: str) -> list[httpx2.Request]:
        """The requests of one method, the code exchange left out."""
        return [
            r
            for r in self.requests
            if r.method == method and not r.url.path.endswith("/oauth2/token")
        ]

    @property
    def exchanges(self) -> list[httpx2.Request]:
        return [r for r in self.requests if r.url.path.endswith("/oauth2/token")]


STUB_SECRET = "stub-secret-of-another-service"
STUB_CHANNEL = Channel(
    workspace_id="T1", channel_id="C1", webhook_id=None, webhook_secret=STUB_SECRET
)


class StubProvider:
    """A second chat service, all in memory. It stands where Slack will, and like Slack it gives a
    webhook no id."""

    name = "slack"
    label = "Slack"
    callback_path = "/app/slack/callback"
    max_lines = 3
    max_content = 200

    def __init__(self):
        self.on = True
        self.channel = STUB_CHANNEL
        self.result = PostResult("sent", status=200)
        self.codes: list[str] = []
        self.posted: list[tuple[str, str]] = []
        self.forgotten: list[str] = []

    def configured(self) -> bool:
        return self.on

    def authorize_url(self, state: str) -> str:
        return f"https://stub.example/install?state={state}"

    def exchange_code(self, code: str) -> Channel:
        self.codes.append(code)
        return self.channel

    def channel_url(self, connection: Mapping) -> str:
        return f"https://stub.example/{connection['workspace_id']}/{connection['channel_id']}"

    def render(self, kind: str, payload: Mapping) -> str:
        return f"{kind}: {payload.get('title') or payload.get('name')}"

    def post(self, connection: Mapping, content: str) -> PostResult:
        self.posted.append((connection["webhook_secret"], content))
        return self.result

    def forget(self, connection: Mapping) -> None:
        self.forgotten.append(connection["webhook_secret"])

    def redact(self, text: str) -> str:
        return text.replace(STUB_SECRET, "[Filtered]")


def register_stub(monkeypatch) -> StubProvider:
    """Add the stub to the registry, after Discord, for one test."""
    stub = StubProvider()
    monkeypatch.setattr(providers, "_PROVIDERS", {**providers._PROVIDERS, stub.name: stub})
    monkeypatch.setattr(providers, "ORDER", (*providers.ORDER, stub.name))
    return stub


def stub_connection(project_id: str = P1, **fields) -> dict:
    """The team's connection to the stub service."""
    return connection(project_id, provider=StubProvider.name, **STUB_CHANNEL.columns()) | fields
