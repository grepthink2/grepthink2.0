"""A person's bio and location: what ``PATCH /api/profiles/me`` saves of them, and who reads them.

Both are plain text. The limits are the database's own (``char_length``), which counts code points,
as Python does: an emoji is one.
"""

from __future__ import annotations

from unittest.mock import patch

import pytest

from tests.fake_supabase import FakeSupabase

USER = "user-abc"  # the `sub` of conftest's auth_header token
EMOJI = chr(0x1F600)


@pytest.fixture(autouse=True)
def reminder():
    """The complete-your-profile reminder's two ends, as mocks."""
    with (
        patch("app.notifications.controller.ensure_profile_completion_notification") as ensure,
        patch("app.notifications.controller.dismiss_profile_completion_notification") as dismiss,
    ):
        yield {"ensure": ensure, "dismiss": dismiss}


@pytest.fixture
def db(monkeypatch):
    fake = FakeSupabase(
        profiles=[
            {
                "id": USER,
                "email": "ann@ucsc.edu",
                "edu_email": "ann@ucsc.edu",
                "role": "student",
                "first_name": "Ann",
                "last_name": "Lee",
                "bio": "Here before.",
                "location": "Santa Cruz",
            }
        ],
    )
    monkeypatch.setattr("app.core.db.service_client", fake, raising=False)
    return fake


def _save(client, auth_header, **fields):
    return client.patch("/api/profiles/me", headers=auth_header, json=fields)


def _saved(db: FakeSupabase) -> dict:
    return db.rows("profiles")[0]


@pytest.mark.parametrize(("field", "limit"), [("bio", 500), ("location", 100)])
@pytest.mark.parametrize("letter", ["x", EMOJI], ids=["letters", "emoji"])
def test_the_limit_is_saved_and_one_more_is_refused(client, auth_header, db, field, limit, letter):
    at_the_limit = letter * limit
    res = _save(client, auth_header, **{field: at_the_limit})
    assert res.status_code == 200
    assert res.json()[field] == at_the_limit
    assert _saved(db)[field] == at_the_limit

    assert _save(client, auth_header, **{field: at_the_limit + letter}).status_code == 422
    assert _saved(db)[field] == at_the_limit


@pytest.mark.parametrize(("field", "limit"), [("bio", 500), ("location", 100)])
def test_spaces_at_the_ends_go_before_the_limit_counts(client, auth_header, db, field, limit):
    assert _save(client, auth_header, **{field: f"  \n{'x' * limit} \n "}).status_code == 200
    assert _saved(db)[field] == "x" * limit


@pytest.mark.parametrize("field", ["bio", "location"])
@pytest.mark.parametrize("blank", ["", "  \n ", None])
def test_blank_is_saved_as_nothing(client, auth_header, db, field, blank):
    assert _save(client, auth_header, **{field: blank}).status_code == 200
    assert _saved(db)[field] is None


def test_line_breaks_stay_in_a_bio_and_are_spaces_in_a_location(client, auth_header, db):
    res = _save(
        client, auth_header, bio="I climb.\r\n\r\nI bake.\rHi", location="Santa Cruz,\r\n  CA"
    )
    assert res.status_code == 200
    assert _saved(db)["bio"] == "I climb.\n\nI bake.\nHi"
    assert _saved(db)["location"] == "Santa Cruz, CA"


@pytest.mark.parametrize("field", ["bio", "location"])
def test_text_the_database_cannot_hold_is_refused(client, auth_header, db, field):
    assert _save(client, auth_header, **{field: "a" + chr(0) + "b"}).status_code == 422
    assert _saved(db)[field] is not None


def test_markup_is_kept_as_it_was_typed(client, auth_header, db):
    typed = "<b>Hi</b> [me](https://example.com)"
    assert _save(client, auth_header, bio=typed).status_code == 200
    assert _saved(db)["bio"] == typed


def test_a_save_that_names_neither_leaves_both(client, auth_header, db):
    assert _save(client, auth_header, first_name="Anna").status_code == 200
    assert _saved(db)["bio"] == "Here before."
    assert _saved(db)["location"] == "Santa Cruz"


def test_my_profile_carries_both(client, auth_header, db):
    body = client.get("/api/profiles/me", headers=auth_header).json()
    assert (body["bio"], body["location"]) == ("Here before.", "Santa Cruz")


def test_a_profile_without_them_is_complete(client, auth_header, db, reminder):
    assert _save(client, auth_header, bio="", location="").status_code == 200
    reminder["dismiss"].assert_called_once_with(USER)
    reminder["ensure"].assert_not_called()
