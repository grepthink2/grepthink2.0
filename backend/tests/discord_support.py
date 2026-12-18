"""Shared pieces of the Discord tests: ids, a clock, a mocked Discord, connection rows and queued
posts.

Discord is always an ``httpx.MockTransport`` here: no test reaches the network.
"""

from __future__ import annotations

from datetime import UTC, datetime

import httpx

from app.discord import api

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
    """A ``discord_connections`` row as the database holds it."""
    return {
        "project_id": project_id,
        "guild_id": GUILD,
        "channel_id": CHANNEL,
        "webhook_id": OLD_WEBHOOK_ID,
        "webhook_token": OLD_WEBHOOK_TOKEN,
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
    """A ``discord_posts`` row: P1's TA meeting an hour ahead, due and pending, unless told."""
    n = next(_post_ids)
    return {
        "id": f"00000000-0000-0000-0000-{n:012d}",
        "project_id": project_id,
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
        self.requests: list[httpx.Request] = []
        self.token = httpx.Response(200, json=webhook_body())
        self.post: httpx.Response | Exception = httpx.Response(204)
        self.delete = httpx.Response(204)
        #: Answers for successive posts, used before ``post``.
        self.posts: list[httpx.Response | Exception] = []
        monkeypatch.setattr(
            api, "_client", lambda: httpx.Client(transport=httpx.MockTransport(self._handle))
        )

    def _handle(self, request: httpx.Request) -> httpx.Response:
        self.requests.append(request)
        if request.url.path.endswith("/oauth2/token"):
            return self.token
        if request.method == "DELETE":
            return self.delete
        answer = self.posts.pop(0) if self.posts else self.post
        if isinstance(answer, Exception):
            raise answer
        return answer

    def made(self, method: str) -> list[httpx.Request]:
        """The requests of one method, the code exchange left out."""
        return [
            r
            for r in self.requests
            if r.method == method and not r.url.path.endswith("/oauth2/token")
        ]

    @property
    def exchanges(self) -> list[httpx.Request]:
        return [r for r in self.requests if r.url.path.endswith("/oauth2/token")]
