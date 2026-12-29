"""Tests for app.core.db: fan_out, the helper controllers use to run independent
Supabase requests concurrently instead of one after another, and the DatabaseClient's
conversion of ids and instants into values supabase-py can send as JSON."""

from __future__ import annotations

import json
import threading
import time as clock
from datetime import UTC, date, datetime, time
from types import SimpleNamespace
from uuid import UUID

import httpx
import pytest
from postgrest import SyncPostgrestClient

from app.core.db import DatabaseClient, fan_out, paged, retry_on_disconnect
from app.core.errors import DatabaseError, DatabaseUnavailableError
from tests.fake_supabase import FakeSupabase


def test_fan_out_returns_results_by_key():
    assert fan_out({"a": lambda: 1, "b": lambda: 2, "c": lambda: None}) == {
        "a": 1,
        "b": 2,
        "c": None,
    }
    assert fan_out({}) == {}
    assert fan_out({"only": lambda: "inline"}) == {"only": "inline"}


def test_fan_out_propagates_errors():
    def boom():
        raise ValueError("read failed")

    with pytest.raises(ValueError, match="read failed"):
        fan_out({"ok": lambda: 1, "bad": boom})


def test_fan_out_runs_jobs_concurrently_on_the_query_pool():
    barrier = threading.Barrier(2, timeout=5)

    def wait_for_peer():
        barrier.wait()  # only returns if the other job is running at the same time
        return threading.current_thread().name

    names = fan_out({"x": wait_for_peer, "y": wait_for_peer})
    assert all(n.startswith("supabase-query") for n in names.values())


def test_nested_fan_out_runs_inline_instead_of_waiting_on_the_pool():
    """A job that fans out again must not queue behind itself (pool-exhaustion deadlock)."""

    def outer():
        inner = fan_out({"x": lambda: threading.current_thread().name, "y": lambda: 1})
        return threading.current_thread().name, inner["x"]

    outer_thread, inner_thread = fan_out({"o": outer, "p": lambda: 0})["o"]
    assert outer_thread.startswith("supabase-query")
    assert inner_thread == outer_thread


def test_a_failed_fan_out_raises_only_once_every_job_has_finished():
    """A job that fails fast does not leave a slow write running behind the error: the caller
    answers only once nothing it started is still writing, so the write cannot land after a newer
    request's."""
    failed = threading.Event()
    written = threading.Event()
    outage = DatabaseUnavailableError(operation="write", target="sprints", retryable=True)

    def fail_fast():
        failed.set()
        raise outage

    def write_slowly():
        failed.wait(timeout=5)  # still writing when the other job fails
        clock.sleep(0.2)
        written.set()
        return "written"

    with pytest.raises(DatabaseUnavailableError) as err:
        fan_out({"read": lambda: "read", "fails": fail_fast, "writes": write_slowly})
    assert written.is_set()
    # The failure itself, its type unchanged: @retry_on_disconnect still sees a retryable outage.
    assert err.value is outage


def test_a_failed_fan_out_raises_the_first_failure_in_key_order():
    """Not the first to fail in time: the first by key, whichever job finished first."""
    first, second = ValueError("first by key"), LookupError("first in time")

    def fail_slowly():
        clock.sleep(0.1)
        raise first

    def fail_fast():
        raise second

    with pytest.raises(ValueError) as err:
        fan_out({"a": lambda: 1, "b": fail_slowly, "c": fail_fast})
    assert err.value is first


def test_an_inline_fan_out_runs_every_job_before_it_raises():
    """Run inline (here, from inside a pool worker), the jobs run one after another, in key order,
    by the same rule: every job runs, and the first failure in key order is raised."""
    ran: list[str] = []
    first = ValueError("first by key")

    def fail(name: str, error: Exception):
        def job():
            ran.append(name)
            raise error

        return job

    def write():
        ran.append("writes")
        return "written"

    def outer():
        return fan_out(
            {"fails": fail("fails", first), "writes": write, "also": fail("also", KeyError("x"))}
        )

    with pytest.raises(ValueError) as err:
        fan_out({"outer": outer, "other": lambda: 0})
    assert err.value is first
    assert ran == ["fails", "writes", "also"]


def test_a_retryable_outage_in_a_fan_out_is_retried():
    """@retry_on_disconnect retries a dropped connection that a job raised: the error keeps its
    type through fan_out."""
    attempts: list[int] = []

    @retry_on_disconnect()
    def load():
        def flaky():
            attempts.append(1)
            if len(attempts) == 1:
                raise DatabaseUnavailableError(operation="read", target="classes", retryable=True)
            return "class"

        return fan_out({"class": flaky, "teams": lambda: ["team"]})

    assert load() == {"class": "class", "teams": ["team"]}
    assert len(attempts) == 2


# supabase-py encodes request bodies with json.dumps, which refuses a UUID or a datetime.
# DatabaseClient converts them first, so controllers can pass the values they hold.

ID = UUID("6f1c2b1e-0d4a-4e8b-9a43-0c1d2e3f4a5b")
OTHER_ID = UUID("0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d")
AT = datetime(2026, 12, 7, 17, 0, tzinfo=UTC)


class _Recorder:
    """Stands in for the supabase-py client and records each builder call."""

    def __init__(self):
        self.calls = []

    def table(self, name):
        return _Builder(self)

    def rpc(self, fn, params=None, *args, **kwargs):
        self.calls.append(("rpc", (fn, params), kwargs))
        return _Builder(self)


class _Builder:
    def __init__(self, recorder):
        self._recorder = recorder

    def _record(self, method, args, kwargs):
        self._recorder.calls.append((method, args, kwargs))
        return self

    def insert(self, *args, **kwargs):
        return self._record("insert", args, kwargs)

    def update(self, *args, **kwargs):
        return self._record("update", args, kwargs)

    def upsert(self, *args, **kwargs):
        return self._record("upsert", args, kwargs)

    def eq(self, *args, **kwargs):
        return self._record("eq", args, kwargs)

    def in_(self, *args, **kwargs):
        return self._record("in_", args, kwargs)

    def execute(self):
        return SimpleNamespace(data=[])


def test_a_request_body_reaches_the_client_as_json():
    recorder = _Recorder()
    DatabaseClient(recorder).table("t").insert(
        {
            "id": ID,
            "at": AT,
            "day": date(2026, 12, 7),
            "start": time(17, 30),
            "ids": [ID, OTHER_ID],
            "nested": {"by": ID},
            "n": 3,
            "ok": True,
            "none": None,
            "text": "kept",
        }
    ).execute()
    method, args, _ = recorder.calls[0]
    assert method == "insert"
    assert args[0] == {
        "id": str(ID),
        "at": "2026-12-07T17:00:00+00:00",
        "day": "2026-12-07",
        "start": "17:30:00",
        "ids": [str(ID), str(OTHER_ID)],
        "nested": {"by": str(ID)},
        "n": 3,
        "ok": True,
        "none": None,
        "text": "kept",
    }
    json.dumps(args[0])  # what supabase-py does next


def test_update_and_upsert_bodies_are_converted_too():
    recorder = _Recorder()
    client = DatabaseClient(recorder)
    client.table("t").update({"booked_at": AT}).eq("id", ID).execute()
    client.table("t").upsert(
        [{"class_id": ID, "starts_at": AT}], on_conflict="class_id,starts_at"
    ).execute()
    assert recorder.calls == [
        ("update", ({"booked_at": AT.isoformat()},), {}),
        ("eq", ("id", str(ID)), {}),
        (
            "upsert",
            ([{"class_id": str(ID), "starts_at": AT.isoformat()}],),
            {"on_conflict": "class_id,starts_at"},
        ),
    ]


def test_filters_take_ids_as_text():
    recorder = _Recorder()
    DatabaseClient(recorder).table("t").in_("id", [ID, OTHER_ID]).execute()
    DatabaseClient(recorder).table("t").in_("id", (ID,)).execute()
    assert recorder.calls == [
        ("in_", ("id", [str(ID), str(OTHER_ID)]), {}),
        ("in_", ("id", (str(ID),)), {}),
    ]


def test_rpc_params_are_converted():
    recorder = _Recorder()
    DatabaseClient(recorder).rpc(
        "book_final_review_slot", {"p_slot": ID, "p_when": AT}, operation="write"
    ).execute()
    assert recorder.calls == [
        ("rpc", ("book_final_review_slot", {"p_slot": str(ID), "p_when": AT.isoformat()}), {})
    ]


def things(db: FakeSupabase):
    """A paged read's query builder over ``things``."""
    return lambda count: db.table("things").select("id", count=count).order("id")


def test_a_read_that_fits_in_a_page_is_one_request():
    db = FakeSupabase(things=[{"id": n} for n in range(3)])
    assert paged(things(db)) == [{"id": 0}, {"id": 1}, {"id": 2}]
    assert db.executes == 1


def test_a_longer_read_is_paged_until_every_row_counted_is_read(monkeypatch):
    monkeypatch.setattr("app.core.db.PAGE_ROWS", 2)
    db = FakeSupabase(things=[{"id": n} for n in range(5)])
    assert [row["id"] for row in paged(things(db))] == [0, 1, 2, 3, 4]
    assert db.executes == 3


def test_a_server_that_answers_fewer_rows_than_a_page_is_still_read_to_the_end():
    # Its first answer is shorter than a page, which once meant the last page.
    db = FakeSupabase(max_rows=2, things=[{"id": n} for n in range(5)])
    assert [row["id"] for row in paged(things(db))] == [0, 1, 2, 3, 4]
    assert db.executes == 3


def test_without_a_count_paging_stops_at_an_empty_page(monkeypatch):
    monkeypatch.setattr("app.core.db.PAGE_ROWS", 2)
    db = FakeSupabase(things=[{"id": n} for n in range(3)])
    # A server that sends no count: the read goes on until a page comes back empty.
    build = lambda count: db.table("things").select("id").order("id")  # noqa: E731
    assert [row["id"] for row in paged(build)] == [0, 1, 2]
    assert db.executes == 3


# Supabase sits behind Cloudflare, which answers a 52x status and an HTML page when it cannot get
# an answer from the database's server. These run the real PostgREST client over a fake transport.


class _Gateway:
    """Answers each request with the next of ``statuses``: an HTML page, or an empty list for 200."""

    def __init__(self, *statuses: int):
        self._statuses = list(statuses)
        self.methods: list[str] = []
        self.urls: list[str] = []

    def _answer(self, request: httpx.Request) -> httpx.Response:
        self.methods.append(request.method)
        self.urls.append(str(request.url))
        status = self._statuses.pop(0)
        if status == 200:
            return httpx.Response(200, json=[{"id": 1}])
        return httpx.Response(status, html="<!DOCTYPE html><html></html>")

    def client(self) -> DatabaseClient:
        session = httpx.Client(
            transport=httpx.MockTransport(self._answer), base_url="http://db.test"
        )
        return DatabaseClient(SyncPostgrestClient("http://db.test", http_client=session))


@pytest.mark.parametrize("status", [520, 521, 522, 523, 524, 525, 526])
def test_a_cloudflare_error_is_an_outage(status):
    """A write is asked once, whatever the status."""
    gateway = _Gateway(status)
    with pytest.raises(DatabaseUnavailableError) as err:
        gateway.client().table("t").insert({"a": 1}).execute()
    assert (err.value.status_code, err.value.pg_code) == (503, str(status))
    assert gateway.methods == ["POST"]


@pytest.mark.parametrize("status", [521, 522, 523, 525, 526])
def test_a_read_that_never_reached_the_database_is_asked_again(status):
    gateway = _Gateway(status, 200)
    result = gateway.client().table("t").select("id").eq("id", 1).execute()
    assert result.data == [{"id": 1}]
    assert gateway.methods == ["GET", "GET"]
    assert gateway.urls[0] == gateway.urls[1]


def test_a_read_is_asked_again_only_once():
    gateway = _Gateway(525, 525, 200)
    with pytest.raises(DatabaseUnavailableError) as err:
        gateway.client().table("t").select("id").execute()
    assert err.value.retryable is False  # @retry_on_disconnect does not multiply the attempts
    assert gateway.methods == ["GET", "GET"]


@pytest.mark.parametrize("status", [500, 504, 524])
def test_a_read_the_database_may_have_run_is_not_asked_again(status):
    gateway = _Gateway(status, 200)
    with pytest.raises(DatabaseError):
        gateway.client().table("t").select("id").execute()
    assert gateway.methods == ["GET"]


@pytest.mark.parametrize("write", ["insert", "upsert", "update", "delete"])
def test_a_write_is_never_asked_again(write):
    gateway = _Gateway(525, 200)
    builder = getattr(gateway.client().table("t"), write)
    request = builder() if write == "delete" else builder({"a": 1})
    with pytest.raises(DatabaseUnavailableError):
        request.execute()
    assert len(gateway.methods) == 1


def test_a_function_call_is_never_asked_again():
    """Its label is a read unless the caller says otherwise, and a function can write."""
    gateway = _Gateway(525, 200)
    with pytest.raises(DatabaseUnavailableError):
        gateway.client().rpc("fn", {}).execute()
    assert gateway.methods == ["POST"]
