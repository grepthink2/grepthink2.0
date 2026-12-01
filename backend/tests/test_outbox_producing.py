"""What the scheduled email producers share (``app.outbox.producing``)."""

from __future__ import annotations

import pytest

from app.outbox import controller as outbox
from app.outbox import producing
from tests.fake_supabase import FakeSupabase


@pytest.fixture(autouse=True)
def _fresh():
    producing.forget_runs()
    yield
    producing.forget_runs()


def test_a_read_that_fits_in_a_page_is_one_request():
    db = FakeSupabase(things=[{"id": n} for n in range(3)])
    assert producing.paged(lambda: db.table("things").select("id").order("id")) == [
        {"id": 0},
        {"id": 1},
        {"id": 2},
    ]
    assert db.executes == 1


def test_a_longer_read_is_paged_until_a_short_page(monkeypatch):
    monkeypatch.setattr(producing, "PAGE_ROWS", 2)
    db = FakeSupabase(things=[{"id": n} for n in range(5)])
    rows = producing.paged(lambda: db.table("things").select("id").order("id"))
    assert [row["id"] for row in rows] == [0, 1, 2, 3, 4]
    assert db.executes == 3


def test_an_exact_number_of_pages_ends_with_an_empty_one(monkeypatch):
    monkeypatch.setattr(producing, "PAGE_ROWS", 2)
    db = FakeSupabase(things=[{"id": n} for n in range(4)])
    assert len(producing.paged(lambda: db.table("things").select("id").order("id"))) == 4
    assert db.executes == 3


def test_chunks_keep_their_order():
    assert producing.chunks([1, 2, 3, 4, 5], 2) == [[1, 2], [3, 4], [5]]
    assert producing.chunks([], 2) == []


def test_packing_never_splits_a_group():
    groups = [[1, 1], [2], [3, 3, 3], [4]]
    assert producing.packed(groups, 3) == [[1, 1, 2], [3, 3, 3], [4]]


def test_a_group_larger_than_a_pack_is_a_pack_of_its_own():
    assert producing.packed([[1], [2, 2, 2, 2], [3]], 3) == [[1], [2, 2, 2, 2], [3]]


@pytest.mark.parametrize(
    ("link", "segment", "found"),
    [
        (
            "https://app.example.com/app/assignments/A5500000-0000-4000-8000-000000000003",
            "assignments",
            "a5500000-0000-4000-8000-000000000003",
        ),
        (
            "http://localhost:5173/app/messages/c0000000-0000-4000-8000-000000000001/",
            "messages",
            "c0000000-0000-4000-8000-000000000001",
        ),
        ("https://app.example.com/app/assignments/not-an-id", "assignments", None),
        (
            "https://app.example.com/app/messages/c0000000-0000-4000-8000-000000000001",
            "assignments",
            None,
        ),
        (None, "assignments", None),
    ],
)
def test_an_id_is_read_from_the_end_of_an_app_link(link, segment, found):
    assert producing.id_from_link(link, segment) == found


def test_a_producer_runs_at_most_once_per_interval(monkeypatch):
    now = [100.0]
    monkeypatch.setattr(outbox, "_monotonic", lambda: now[0])
    assert producing.due_to_run("a", 300) is True
    assert producing.due_to_run("a", 300) is False
    assert producing.due_to_run("b", 300) is True  # each producer has its own
    now[0] += 299
    assert producing.due_to_run("a", 300) is False
    now[0] += 1
    assert producing.due_to_run("a", 300) is True
