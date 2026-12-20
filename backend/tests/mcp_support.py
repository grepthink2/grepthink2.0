"""The scrum board connector's test seed and helpers, shared by its test modules (the controller,
the move-in, the OAuth server, the MCP server) and the board's burnup tests: a team of two on the
scrum seed's project, its sprints, and a batch to send."""

from __future__ import annotations

from app.mcp import controller
from app.mcp.models import FillBoardRequest
from tests.scrum_support import (
    CLASS,
    INSTR,
    OTHER_PID,
    PID,
    RELATIONS,
    TA,
    UID,
    profile,
    scrum_db,
)

MATE = "00000000-0000-0000-0000-0000000000dd"
SPRINT_PLANNED = "sprint-planned"
SPRINT_DONE = "sprint-done"
SPRINT_OTHER = "sprint-other"

MCP_RELATIONS = {
    **RELATIONS,
    ("project_members", "profiles!project_members_user_id_fkey"): ("user_id", "id", False),
    ("tasks", "task_moves"): ("id", "task_id", True),  # the moves a rebuilt burnup replays
    # the connector's authorization server (app/mcp/oauth.py)
    ("mcp_tokens", "mcp_grants"): ("grant_id", "id", False),
    ("mcp_grants", "mcp_clients"): ("client_id", "client_id", False),
    ("mcp_authorizations", "mcp_clients"): ("client_id", "client_id", False),
}


def mcp_db(monkeypatch, *, fill=None, **tables):
    """The scrum seed plus the connector's team, sprints and tables; ``tables`` replace a seeded
    table. ``scrum_fill_board`` answers with ``fill(params)`` when given, else with keys for
    every sprint and story it is sent, and each call's params land in ``fake.fill_calls``."""
    seed = {
        "classes": [
            {
                "id": CLASS,
                "created_by": INSTR,
                "name": "Software Engineering",
                "course_code": "CSE 115A",
                "term": "Fall",
                "year": 2026,
                "institution_id": None,
            }
        ],
        "project_members": [
            {"id": "pm-1", "project_id": PID, "user_id": UID, "role": "owner"},
            {"id": "pm-2", "project_id": PID, "user_id": MATE, "role": "product owner"},
        ],
        "profiles": [
            profile(UID, "Tony", "Wu"),
            profile(MATE, "Priya", "Rao"),
            profile(INSTR, "Ina"),
            profile(TA, "Tara"),
        ],
        "sprints": [
            {
                "id": SPRINT_PLANNED,
                "project_id": PID,
                "name": "Sprint 1",
                "starts_at": "2026-10-26",
                "ends_at": "2026-11-06",
                "status": "planned",
            },
            {
                "id": SPRINT_DONE,
                "project_id": PID,
                "name": "Sprint 0",
                "starts_at": "2026-10-12",
                "ends_at": "2026-10-23",
                "status": "completed",
            },
            {
                "id": SPRINT_OTHER,
                "project_id": OTHER_PID,
                "name": "Theirs",
                "starts_at": "2026-10-26",
                "ends_at": "2026-11-06",
                "status": "active",
            },
        ],
        "user_stories": [
            {
                "id": "story-1",
                "project_id": PID,
                "sprint_id": None,
                "key": "US-1",
                "title": "Existing story",
                "points": 3,
                "archived_at": None,
                "created_at": "2026-10-20T00:00:00Z",
            }
        ],
        "tasks": [
            {
                "id": "task-1",
                "story_id": "story-1",
                "project_id": PID,
                "key": "GT-1",
                "title": "Existing task",
                "status": "todo",
                "points": 3,
                "created_at": "2026-10-20T00:00:00Z",
            }
        ],
        "sprint_burnup_days": [],
        "institutions": [],
        "mcp_clients": [],
        "mcp_authorizations": [],
        "mcp_grants": [],
        "mcp_tokens": [],
    }
    seed.update(tables)
    fake = scrum_db(monkeypatch, **seed)
    fake.relations.update(MCP_RELATIONS)
    calls: list[dict] = []

    def fill_rpc(params: dict) -> dict:
        calls.append(params)
        if fill is not None:
            return fill(params)
        return {
            "sprints": [
                {"ref": s["ref"], "id": f"new-{s['ref']}", "name": s["name"]}
                for s in params["p_sprints"]
            ],
            "stories": [
                {
                    "id": f"st-{i}",
                    "key": f"US-{i + 2}",
                    "title": s["title"],
                    "sprint_id": s.get("sprint_id") or (s.get("sprint_ref") and "new-x"),
                    "tasks": [],
                }
                for i, s in enumerate(params["p_stories"])
            ],
        }

    fake.rpcs["scrum_fill_board"] = fill_rpc
    fake.fill_calls = calls
    return fake


def hand_made(n: int, **extra) -> list[dict]:
    """``n`` stories in the backlog that weren't imported; 4 of them end a team's move-in."""
    return [
        {
            "id": f"hand-{i}",
            "project_id": PID,
            "sprint_id": None,
            "key": f"US-h{i}",
            "title": f"Hand-made {i}",
            "points": None,
            "archived_at": None,
            "imported_at": None,
            "created_at": "2026-10-20T00:00:00Z",
            **extra,
        }
        for i in range(n)
    ]


def fill_request(**over) -> FillBoardRequest:
    """A confirmed batch of one story with two tasks; ``over`` replaces its top-level fields."""
    body = {
        "confirmed": True,
        "sprints": [],
        "stories": [
            {
                "title": "Sign in",
                "description_md": "As a student I want to sign in.",
                "points": 5,
                "assignee_id": MATE,
                "tasks": [
                    {
                        "title": "Form",
                        "description_md": "The form.",
                        "points": 3,
                        "estimate_hours": 4,
                        "assignee_id": UID,
                        "tags": ["frontend"],
                    },
                    {
                        "title": "API",
                        "description_md": "The route.",
                        "points": 2,
                        "estimate_hours": 3,
                        "assignee_id": MATE,
                        "tags": ["backend"],
                    },
                ],
            }
        ],
    }
    body.update(over)
    return FillBoardRequest.model_validate(body)


def run_fill(req: FillBoardRequest, user_id: str = UID) -> dict:
    """``fill_board`` on the seed's project, as ``user_id`` through the app ``client-claude``."""
    return controller.fill_board(
        project_id=PID, user_id=user_id, client_id="client-claude", request=req
    )
