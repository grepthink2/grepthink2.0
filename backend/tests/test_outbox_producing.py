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


def things(db: FakeSupabase):
    """A paged read's query builder over ``things``."""
    return lambda count: db.table("things").select("id", count=count).order("id")


class CappedDb(FakeSupabase):
    """A server that answers at most ``cap`` rows a request, whatever range it is asked for (the
    API's "Max rows" setting lowered), and still counts them all."""

    def __init__(self, cap: int, **tables):
        super().__init__(**tables)
        self.cap = cap

    def table(self, name: str):
        query = super().table(name)
        execute = query.execute

        def capped():
            result = execute()
            if isinstance(result.data, list):
                result.data = result.data[: self.cap]
            return result

        query.execute = capped
        return query


def test_a_read_that_fits_in_a_page_is_one_request():
    db = FakeSupabase(things=[{"id": n} for n in range(3)])
    assert producing.paged(things(db)) == [{"id": 0}, {"id": 1}, {"id": 2}]
    assert db.executes == 1


def test_a_longer_read_is_paged_until_every_row_counted_is_read(monkeypatch):
    monkeypatch.setattr(producing, "PAGE_ROWS", 2)
    db = FakeSupabase(things=[{"id": n} for n in range(5)])
    assert [row["id"] for row in producing.paged(things(db))] == [0, 1, 2, 3, 4]
    assert db.executes == 3


def test_a_server_that_answers_fewer_rows_than_a_page_is_still_read_to_the_end():
    # Its first answer is shorter than a page, which once meant the last page.
    db = CappedDb(2, things=[{"id": n} for n in range(5)])
    assert [row["id"] for row in producing.paged(things(db))] == [0, 1, 2, 3, 4]
    assert db.executes == 3


def test_without_a_count_paging_stops_at_an_empty_page(monkeypatch):
    monkeypatch.setattr(producing, "PAGE_ROWS", 2)
    db = FakeSupabase(things=[{"id": n} for n in range(3)])
    # A server that sends no count: the read goes on until a page comes back empty.
    build = lambda count: db.table("things").select("id").order("id")  # noqa: E731
    assert [row["id"] for row in producing.paged(build)] == [0, 1, 2]
    assert db.executes == 3


def test_the_hours_a_reminder_or_a_digest_may_go_out_in():
    from datetime import UTC, datetime
    from zoneinfo import ZoneInfo

    zone = ZoneInfo("Etc/GMT+8")  # midnight there is 08:00 UTC
    at = lambda hour, minute=0: datetime(2026, 10, 9, hour, minute, tzinfo=UTC)  # noqa: E731
    assert producing.is_daytime(zone, at(16)) is True  # 8:00 AM
    assert producing.is_daytime(zone, at(15, 59)) is False  # 7:59 AM
    assert producing.is_daytime(zone, at(4, 59)) is True  # 8:59 PM the day before
    assert producing.is_daytime(zone, at(5)) is False  # 9:00 PM the day before
    assert producing.next_daytime(zone, at(16, 30)) == at(16, 30)  # already day
    assert producing.next_daytime(zone, at(10)) == at(16)  # 2:00 AM: this morning's 8:00
    assert producing.next_daytime(zone, at(6)) == at(16)  # 10:00 PM: the next morning's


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
