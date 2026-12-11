"""A TA slot's Zoom link is checked when it is saved: ``PATCH /api/projects/{id}/meeting``.

The rule is the team meeting's (``app.utils.links.http_link``). A blank still clears the link, a
body without the field leaves it alone, and the endpoint answers the meeting itself.
"""

from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

from tests.conftest import make_token
from tests.fake_supabase import FakeSupabase

INSTR = "10000000-0000-0000-0000-000000000001"
TA1 = "20000000-0000-0000-0000-000000000001"
CLASS = "c0000000-0000-0000-0000-000000000001"
P1 = "d0000000-0000-0000-0000-000000000001"
SLOT = "e0000000-0000-0000-0000-0000000000f1"
STORED_LINK = "https://ucsc.zoom.us/j/ta"


@pytest.fixture
def db(monkeypatch):
    """P1 has a weekly TA slot on Tuesdays with a Zoom link."""
    fake = FakeSupabase(
        classes=[{"id": CLASS, "created_by": INSTR}],
        projects=[{"id": P1, "class_id": CLASS, "name": "Alpha", "assigned_ta_id": TA1}],
        meetings=[
            {
                "id": SLOT,
                "class_id": CLASS,
                "project_id": P1,
                "kind": "ta_meeting",
                "cadence": "weekly",
                "sequence": 1,
                "day_of_week": "tuesday",
                "start_time": "15:00:00",
                "duration_minutes": 30,
                "zoom_url": STORED_LINK,
            }
        ],
        relations={("projects", "classes"): ("class_id", "id", False)},
    )
    monkeypatch.setattr("app.core.db.service_client", fake, raising=False)
    return fake


def _patch(client: TestClient, body: dict, user_id: str = INSTR):
    return client.patch(
        f"/api/projects/{P1}/meeting",
        json=body,
        headers={"Authorization": f"Bearer {make_token(sub=user_id)}"},
    )


def _stored_link(db: FakeSupabase) -> str | None:
    return next(m for m in db.rows("meetings") if m["id"] == SLOT)["zoom_url"]


@pytest.mark.parametrize(
    "link",
    [
        "zoom room 5",
        "ucsc.zoom.us/j/1",
        "javascript:alert(1)",
        "https:example.org",
        "https://a b.org",
        "https://exa" + chr(0x200B) + "mple.org",
    ],
)
def test_slot_link_refused_with_422(client: TestClient, db, link):
    response = _patch(client, {"zoom_url": link})

    assert response.status_code == 422
    assert db.executes == 0  # nothing read, nothing written
    assert _stored_link(db) == STORED_LINK


def test_the_refusal_says_how_to_write_the_link(client: TestClient, db):
    response = _patch(client, {"zoom_url": "ucsc.zoom.us/j/1"})

    assert "Enter the full link, like https://ucsc.zoom.us/j/" in str(response.json()["detail"])


@pytest.mark.parametrize("link", ["https://ucsc.zoom.us/j/2", "http://example.org/room?pwd=1"])
def test_a_full_link_is_stored_as_typed(client: TestClient, db, link):
    response = _patch(client, {"zoom_url": link}, user_id=TA1)

    assert response.status_code == 200
    assert _stored_link(db) == link


def test_slot_link_blank_clears(client: TestClient, db):
    response = _patch(client, {"zoom_url": ""})

    assert response.status_code == 200
    assert _stored_link(db) is None
    assert response.json()["zoom_url"] is None


def test_slot_link_omitted_is_unchanged(client: TestClient, db):
    response = _patch(client, {"meeting_day": "wednesday"})

    assert response.status_code == 200
    assert _stored_link(db) == STORED_LINK
    assert response.json()["meeting_day"] == "wednesday"


def test_slot_link_null_is_unchanged(client: TestClient, db):
    response = _patch(client, {"zoom_url": None, "meeting_day": "wednesday"})

    assert response.status_code == 200
    assert _stored_link(db) == STORED_LINK


def test_slot_answers_the_meeting_itself(client: TestClient, db):
    response = _patch(client, {"zoom_url": "https://ucsc.zoom.us/j/2"})

    assert response.status_code == 200
    assert response.json() == {
        "project_id": P1,
        "meeting_id": SLOT,
        "meeting_in_week": 1,
        "meeting_day": "tuesday",
        "meeting_time": response.json()["meeting_time"],
        "zoom_url": "https://ucsc.zoom.us/j/2",
    }
    assert "message" not in response.json()
