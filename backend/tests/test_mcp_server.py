"""The MCP endpoint (/mcp): who it lets in, the metadata that sends apps to Supabase's OAuth server,
and the tools it serves. The tools' rules are in test_mcp_controller.py."""

from __future__ import annotations

import json
from datetime import UTC, date, datetime, timedelta
from zoneinfo import ZoneInfo

import pytest
from fastapi.testclient import TestClient

from app.config import settings
from app.main import app
from app.mcp import controller as mcp_controller
from app.mcp.server import mcp_endpoint
from app.scrum.controller import MOVE_IN_STORIES
from tests.conftest import header_for, make_token
from tests.mcp_support import SPRINT_DONE, mcp_db
from tests.scrum_support import PID, UID, scrum_db

HEADERS = {
    "Accept": "application/json, text/event-stream",
    "Content-Type": "application/json",
    "MCP-Protocol-Version": "2025-11-25",
}


@pytest.fixture
def mcp_client():
    with TestClient(app) as c:  # runs the lifespan, which starts the MCP session manager
        yield c


def _rpc(client: TestClient, method: str, params: dict | None = None, *, token: str | None):
    headers = dict(HEADERS)
    if token:
        headers["Authorization"] = f"Bearer {token}"
    body = {"jsonrpc": "2.0", "id": 1, "method": method, "params": params or {}}
    return client.post("/mcp", headers=headers, content=json.dumps(body))


@pytest.fixture(autouse=True)
def _board(monkeypatch):
    return mcp_db(monkeypatch)


def _app_token(sub: str = UID) -> str:
    """An access token the connector's authorization server issued to "client-claude" for ``sub``,
    in whichever fake database is installed now."""
    from app.core import db as core_db
    from app.mcp import oauth

    fake = core_db.service_client
    if not any(r["client_id"] == "client-claude" for r in fake.rows("mcp_clients")):
        fake.rows("mcp_clients").append(
            {
                "client_id": "client-claude",
                "info": {"client_id": "client-claude", "client_name": "Claude"},
            }
        )
    grant = {
        "id": f"grant-{sub}",
        "user_id": sub,
        "client_id": "client-claude",
        "scopes": ["scrum"],
        "expires_at": (datetime.now(UTC) + timedelta(days=90)).isoformat(),
        "revoked_at": None,
        "last_used_at": datetime.now(UTC).isoformat(),
    }
    fake.rows("mcp_grants").append(grant)
    return oauth._issue(grant).access_token


def _call(client: TestClient, name: str, arguments: dict, *, token: str) -> dict:
    r = _rpc(client, "tools/call", {"name": name, "arguments": arguments}, token=token)
    assert r.status_code == 200, r.text
    return r.json()["result"]


def test_no_token_points_at_the_resource_metadata(mcp_client):
    r = _rpc(mcp_client, "tools/list", token=None)

    assert r.status_code == 401
    assert "resource_metadata=" in r.headers["www-authenticate"]


def test_a_site_session_token_is_refused(mcp_client):
    r = _rpc(mcp_client, "tools/list", token=make_token(sub=UID))

    assert r.status_code == 401


def test_resource_metadata_names_this_api_as_the_authorization_server(mcp_client):
    r = mcp_client.get("/.well-known/oauth-protected-resource/mcp")

    assert r.status_code == 200
    body = r.json()
    assert body["resource"] == settings.MCP_RESOURCE_URL
    assert body["authorization_servers"] == [settings.MCP_ISSUER_URL]


def test_app_token_lists_the_three_tools(mcp_client):
    r = _rpc(mcp_client, "tools/list", token=_app_token())

    assert r.status_code == 200, r.text
    tools = {t["name"]: t for t in r.json()["result"]["tools"]}
    assert set(tools) == {"list_my_projects", "get_board_context", "fill_board"}
    assert tools["list_my_projects"]["annotations"]["readOnlyHint"] is True
    assert tools["get_board_context"]["annotations"]["readOnlyHint"] is True
    assert "explicit" in tools["fill_board"]["description"]
    # Where a story's criteria are on the board, and where a new story's go until fill_board takes them.
    assert "existing[].acceptance_criteria" in tools["get_board_context"]["description"]


def test_the_descriptions_give_the_numbers_the_controller_enforces(mcp_client):
    r = _rpc(mcp_client, "tools/list", token=_app_token())

    tools = {t["name"]: t for t in r.json()["result"]["tools"]}
    board = " ".join(tools["get_board_context"]["description"].split())
    assert f"for one person in at most {mcp_controller.HOURS_MAX} hours" in board
    assert f"true while the board holds {MOVE_IN_STORIES} or fewer stories" in board
    # course_code joins the class: it is not sent, nor named as a way to tell projects apart.
    assert "course_code" not in tools["list_my_projects"]["description"]


def test_the_descriptions_say_an_hours_board_needs_hours_on_work_under_way(mcp_client):
    r = _rpc(mcp_client, "tools/list", token=_app_token())

    tools = {t["name"]: t for t in r.json()["result"]["tools"]}
    board = " ".join(tools["get_board_context"]["description"].split())
    fill = " ".join(tools["fill_board"]["description"].split())
    assert "a task that is in progress or done needs estimate_hours" in board
    assert "and estimate_hours on a board whose progress_unit is hours" in fill


def test_a_get_for_a_message_stream_is_refused(mcp_client):
    # The MCP app would answer a GET with a stream that never ends.
    r = mcp_client.get(
        "/mcp", headers={"Accept": "text/event-stream", "Authorization": f"Bearer {_app_token()}"}
    )
    assert r.status_code == 405
    assert r.headers["allow"] == "POST"
    assert r.json() == {"detail": "Method not allowed", "code": "method_not_allowed"}


def _modern_rpc(client: TestClient, method: str, params: dict):
    """A request the way a 2026-07-28 client sends it: no handshake, its details in ``_meta``."""
    version = "2026-07-28"
    meta = {
        "io.modelcontextprotocol/protocolVersion": version,
        "io.modelcontextprotocol/clientInfo": {"name": "an-app", "version": "1"},
        "io.modelcontextprotocol/clientCapabilities": {},
    }
    headers = {
        **HEADERS,
        "MCP-Protocol-Version": version,
        "Mcp-Method": method,
        "Authorization": f"Bearer {_app_token()}",
    }
    body = {"jsonrpc": "2.0", "id": 1, "method": method, "params": {**params, "_meta": meta}}
    return client.post("/mcp", headers=headers, content=json.dumps(body))


def test_a_listen_stream_is_not_served(mcp_client):
    # Served, subscriptions/listen holds its response open until the client disconnects.
    r = _modern_rpc(
        mcp_client, "subscriptions/listen", {"notifications": {"toolsListChanged": True}}
    )
    assert r.status_code == 404
    assert r.json()["error"]["message"] == "Method not found"

    listed = _modern_rpc(mcp_client, "tools/list", {})
    assert listed.status_code == 200
    assert len(listed.json()["result"]["tools"]) == 3


def test_list_my_projects_tool(mcp_client, monkeypatch):
    mcp_db(monkeypatch)

    result = _call(mcp_client, "list_my_projects", {}, token=_app_token())

    assert not result.get("isError")
    assert result["structuredContent"]["result"][0]["project_id"] == PID
    assert "course_code" not in result["structuredContent"]["result"][0]


def test_fill_board_unconfirmed_is_a_tool_error(mcp_client, monkeypatch):
    fake = mcp_db(monkeypatch)

    result = _call(
        mcp_client,
        "fill_board",
        {"project_id": PID, "confirmed": False, "stories": [{"title": "x"}]},
        token=_app_token(),
    )

    assert result["isError"] is True
    assert "explicit yes" in result["content"][0]["text"]
    assert fake.fill_calls == []


def test_fill_board_by_staff_is_a_tool_error(mcp_client, monkeypatch):
    from tests.scrum_support import TA

    mcp_db(monkeypatch)

    result = _call(
        mcp_client,
        "fill_board",
        {"project_id": PID, "confirmed": True, "stories": [{"title": "x"}]},
        token=_app_token(sub=TA),
    )

    assert result["isError"] is True
    assert "Only team members can modify the board" in result["content"][0]["text"]


def test_fill_board_writes_and_returns_keys(mcp_client, monkeypatch):
    fake = mcp_db(monkeypatch)

    result = _call(
        mcp_client,
        "fill_board",
        {"project_id": PID, "confirmed": True, "stories": [{"title": "Sign in", "points": 5}]},
        token=_app_token(),
    )

    assert not result.get("isError"), result
    out = result["structuredContent"]
    assert out["stories"][0]["key"] == "US-2"
    assert out["warnings"] == [
        "stories[0] 'Sign in': no assignee, no description",
        "stories[0] 'Sign in': no tasks, and the burnup counts only task estimates",
    ]
    assert len(fake.fill_calls) == 1
    assert fake.rows("events")[0]["meta"]["client_id"] == "client-claude"


def test_fill_board_takes_a_status_and_a_done_day(mcp_client, monkeypatch):
    fake = mcp_db(monkeypatch)
    # The app's own token check reads the real clock, so only the board's "today" is pinned, at a
    # school that keeps UTC-8 all year (an ``Etc/GMT`` name inverts the sign).
    school = ZoneInfo("Etc/GMT+8")
    monkeypatch.setattr(mcp_controller, "institution_timezone", lambda _institution_id: school)
    monkeypatch.setattr(mcp_controller, "school_today", lambda zone: date(2026, 10, 27))
    task = {"title": "Form", "points": 3, "status": "done", "done_on": "2026-10-14"}

    result = _call(
        mcp_client,
        "fill_board",
        {
            "project_id": PID,
            "confirmed": True,
            "stories": [{"title": "Sign in", "sprint": SPRINT_DONE, "tasks": [task]}],
        },
        token=_app_token(),
    )

    assert not result.get("isError"), result
    (sent,) = fake.fill_calls[0]["p_stories"][0]["tasks"]
    assert sent["status"] == "done"
    assert datetime.fromisoformat(sent["moved_at"]) == datetime(2026, 10, 14, 12, tzinfo=school)


def test_a_status_the_board_has_not_is_a_tool_error(mcp_client, monkeypatch):
    fake = mcp_db(monkeypatch)

    result = _call(
        mcp_client,
        "fill_board",
        {
            "project_id": PID,
            "confirmed": True,
            "stories": [{"title": "x", "tasks": [{"title": "t", "status": "shipped"}]}],
        },
        token=_app_token(),
    )

    assert result["isError"] is True
    assert fake.fill_calls == []


def test_outside_the_app_lifespan_mcp_answers_503(client):
    r = _rpc(client, "tools/list", token=_app_token())

    assert r.status_code == 503


def test_without_a_public_address_mcp_answers_503_and_the_api_stays_up(monkeypatch):
    # On Vercel with no PUBLIC_API_URL there is no address to tell apps: better closed than
    # pointing them at localhost.
    monkeypatch.setattr(settings, "MCP_RESOURCE_URL", None)
    with TestClient(app) as c:
        assert _rpc(c, "tools/list", token=_app_token()).status_code == 503
        assert c.get("/health").status_code == 200


def test_a_failing_mcp_start_leaves_the_api_up(monkeypatch):
    def broken():
        raise RuntimeError("boom")

    monkeypatch.setattr("app.mcp.server.build_mcp_app", broken)
    with TestClient(app) as c:
        assert _rpc(c, "tools/list", token=_app_token()).status_code == 503
        assert c.get("/health").status_code == 200


def test_the_connector_is_ready_only_with_a_started_app_and_a_public_address(monkeypatch):
    monkeypatch.setattr(settings, "PUBLIC_API_URL", "https://api.example.com")
    assert mcp_endpoint.ready is False  # outside the app's lifespan
    with TestClient(app):
        assert mcp_endpoint.ready is True
        monkeypatch.setattr(settings, "PUBLIC_API_URL", "")
        assert mcp_endpoint.ready is False  # a local server's address reaches no hosted assistant


@pytest.mark.parametrize("view", ["board", "summary"])
def test_the_board_and_its_summary_say_whether_the_connector_is_ready(monkeypatch, client, view):
    scrum_db(monkeypatch, sprints=[], user_stories=[], tasks=[])
    url = f"/api/projects/{PID}/scrum/{view}"
    headers = header_for("tony@ucsc.edu", sub=UID)
    monkeypatch.setattr(settings, "PUBLIC_API_URL", "https://api.example.com")

    assert client.get(url, headers=headers).json()["connector_ready"] is False
    with TestClient(app) as started:
        assert started.get(url, headers=headers).json()["connector_ready"] is True


def test_a_project_name_instead_of_an_id_is_a_readable_tool_error(mcp_client, monkeypatch):
    mcp_db(monkeypatch)

    result = _call(mcp_client, "get_board_context", {"project_id": "Trailhead"}, token=_app_token())

    assert result["isError"] is True
    assert "list_my_projects" in result["content"][0]["text"]
