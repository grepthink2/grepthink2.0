"""Finding one person's problem: the request's id, its line in the log, and the record of a refusal.

``app.core.request_context``, ``app.middleware.request_log`` and
``app.core.events.record_failed_request``. The routes are the app's own, on a fake database.
"""

from __future__ import annotations

import asyncio
import io
import json
import logging
import re
import threading
import time
import uuid

import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient

from app.core import events, request_context
from app.core.db import fan_out
from app.core.errors import DatabaseError
from app.main import app
from app.middleware import request_log
from tests.conftest import header_for
from tests.fake_supabase import FakeSupabase

pytestmark = pytest.mark.records_refusals

USER = "00000000-0000-4000-8000-00000000000a"
PROJECT = "00000000-0000-4000-8000-0000000000b1"
EMAIL = "jane.doe@ucsc.edu"
VERCEL_ID = "sfo1::iad1::abcde-1767200000000-0123456789ab"
LOGGER = "app.middleware.request_log"


@pytest.fixture
def db(monkeypatch, fresh_limits):
    fake = FakeSupabase(
        events=[],
        profiles=[{"id": USER, "role": "student", "email": EMAIL, "edu_email": EMAIL}],
        projects=[],
        project_members=[],
        classes=[],
        meetings=[],
        relations={("projects", "classes"): ("class_id", "id", False)},
    )
    monkeypatch.setattr("app.core.db.service_client", fake, raising=False)
    monkeypatch.setattr(request_log, "_records", request_log._MinuteCount())
    return fake


@pytest.fixture
def me() -> dict[str, str]:
    return header_for(EMAIL, sub=USER)


@pytest.fixture
def client() -> TestClient:
    return TestClient(app, raise_server_exceptions=False)


@pytest.fixture
def login_raises(monkeypatch):
    """Make ``GET /api/login-check``, which takes a verified user, end as a test needs."""

    def install(error: Exception) -> None:
        def fail(_user_id):
            raise error

        monkeypatch.setattr("app.auth.views.get_user_role", fail)

    return install


@pytest.fixture
def lines(caplog):
    caplog.set_level(logging.INFO)
    return lambda: [r.getMessage() for r in caplog.records if r.name == LOGGER]


def _records(db) -> list[dict]:
    return [row for row in db.rows("events") if row["kind"] == "request_failed"]


# ------------------------------------------------------------------- the id ----


def test_vercels_id_for_a_request_is_ours_too(client, db):
    answer = client.get("/health", headers={"x-vercel-id": VERCEL_ID})
    assert answer.headers["X-Request-Id"] == VERCEL_ID


@pytest.mark.parametrize("sent", [None, "", "short", f"to:{EMAIL}", "x" * 129, "a b c d e f g h"])
def test_without_a_usable_one_each_request_gets_a_new_id(client, db, sent):
    headers = {} if sent is None else {"x-vercel-id": sent}
    ids = {client.get("/health", headers=headers).headers["X-Request-Id"] for _ in range(2)}
    assert len(ids) == 2
    for request_id in ids:
        uuid.UUID(request_id)


def test_an_unhandled_error_is_answered_with_the_id_too(client, db, me, login_raises):
    login_raises(RuntimeError("a bug"))
    answer = client.get("/api/login-check", headers={**me, "x-vercel-id": VERCEL_ID})
    assert answer.status_code == 500
    assert answer.headers["X-Request-Id"] == VERCEL_ID


@pytest.fixture
def written():
    """What a handler that prints ``getMessage()``, as Vercel's does, writes."""
    stream = io.StringIO()

    class Vercel(logging.Handler):
        def emit(self, record):
            stream.write(record.getMessage() + "\n")

    root, handler, level = logging.getLogger(), Vercel(), logging.getLogger().level
    root.addHandler(handler)
    root.setLevel(logging.INFO)
    handler.addFilter(request_context._NameTheRequest())
    yield lambda: stream.getvalue().splitlines()
    root.setLevel(level)
    root.removeHandler(handler)


def test_every_line_written_during_a_request_ends_with_its_id(
    client, db, me, login_raises, written
):
    login_raises(RuntimeError("a bug"))
    client.get("/api/login-check", headers={**me, "x-vercel-id": VERCEL_ID})
    logging.getLogger("app.probe").info("outside any request, 100%")

    *during, after = written()
    assert any(line.startswith("Unhandled exception | GET") for line in during)
    assert during
    for line in during:
        assert line.count(f"request_id={VERCEL_ID}") == 1, line
    assert after == "outside any request, 100%"


def test_the_record_itself_is_left_as_it_was_logged(written, caplog):
    """Sentry groups errors by a record's message, so the id must not be in it."""
    caplog.set_level(logging.INFO)
    _, token = request_context.begin(VERCEL_ID)
    try:
        logging.getLogger("app.probe").info("took %d%%", 40)
    finally:
        request_context.end(token)
    [record] = [r for r in caplog.records if r.name == "app.probe"]
    assert (record.msg, record.args) == ("took %d%%", (40,))
    assert written() == [f"took 40% | request_id={VERCEL_ID}"]


def test_the_threads_of_fan_out_carry_the_id(written):
    both = threading.Barrier(2, timeout=5)  # so the two jobs really run at once

    def job():
        both.wait()
        logging.getLogger("app.probe").info("in %s", threading.current_thread().name)
        return request_context.current().request_id

    _, token = request_context.begin(VERCEL_ID)
    try:
        assert fan_out({"a": job, "b": job}) == {"a": VERCEL_ID, "b": VERCEL_ID}
    finally:
        request_context.end(token)
    assert len(written()) == 2
    for line in written():
        assert re.fullmatch(rf"in supabase-query_\d+ \| request_id={VERCEL_ID}", line)
    assert fan_out({"a": request_context.current, "b": request_context.current}) == {
        "a": None,
        "b": None,
    }


# ----------------------------------------------------------------- the line ----


def test_one_line_says_whose_request_it_was_and_how_it_ended(client, db, me, lines):
    client.get("/api/login-check?email=" + EMAIL, headers={**me, "x-vercel-id": VERCEL_ID})
    [line] = lines()
    assert re.fullmatch(
        rf"request \| request_id={VERCEL_ID} user_id={USER} method=GET route=/api/login-check "
        r"status=200 code=None ms=\d+",
        line,
    )


def test_the_user_is_known_on_a_route_that_takes_the_whole_token(client, db, me, lines):
    client.post("/api/create-user", headers=me, json={"userId": USER, "email": EMAIL})
    [line] = lines()
    assert f"user_id={USER} method=POST route=/api/create-user" in line


def test_a_route_is_named_by_its_template_and_an_unknown_one_not_at_all(client, db, me, lines):
    client.get(f"/api/projects/{PROJECT}", headers=me)
    client.get(f"/api/nothing/{EMAIL}", headers=me)
    routed, unrouted = lines()
    assert "route=/api/projects/{project_id} " in routed
    assert PROJECT not in routed
    assert "user_id=None" in unrouted and "route=<no route> status=404" in unrouted
    assert EMAIL not in unrouted


def test_a_calendar_feeds_token_reaches_neither_the_line_nor_a_record(client, db, me, lines):
    client.get("/api/calendar/a-secret-token.ics", headers=me)
    [line] = lines()
    assert "route=/api/calendar/" in line
    assert "a-secret-token" not in line
    assert "a-secret-token" not in json.dumps(db.rows("events"))


@pytest.mark.parametrize("path", ["/health", "/api/login-check", "/api/nothing"])
def test_the_line_is_written_before_the_last_byte_goes_out(db, caplog, path):
    """Vercel may freeze the process once it has read Content-Length bytes, and Starlette's
    middleware sends an empty message after them."""
    caplog.set_level(logging.INFO)
    seen: list[tuple[int, int]] = []  # bytes sent with each message, lines logged by then

    async def receive():
        return {"type": "http.request", "body": b"", "more_body": False}

    async def send(message):
        logged = sum(record.name == LOGGER for record in caplog.records)
        seen.append((len(message.get("body", b"")), logged))

    scope = {
        "type": "http",
        "http_version": "1.1",
        "method": "GET",
        "scheme": "http",
        "path": path,
        "raw_path": path.encode(),
        "query_string": b"",
        "root_path": "",
        "headers": [(b"host", b"testserver")],
        "client": ("127.0.0.1", 50000),
        "server": ("testserver", 80),
    }
    asyncio.run(app(scope, receive, send))

    with_bytes = [logged for size, logged in seen if size]
    assert with_bytes and with_bytes[-1] == 1
    assert seen[-1][1] == 1  # and only one


def test_the_connectors_fixed_paths_are_named(client, db, lines):
    client.get("/mcp")
    client.get("/mcp/other")
    named, unknown = lines()
    assert "route=/mcp " in named
    assert "route=<no route> " in unknown


# --------------------------------------------------------------- the record ----


@pytest.mark.parametrize(
    ("error", "status", "code"),
    [
        (HTTPException(403, "Not yours"), 403, None),
        (HTTPException(404, "Not found"), 404, None),
        (DatabaseError(operation="read", target="profiles"), 500, "database_read_failed"),
        (
            DatabaseError(operation="write", status_code=409, code="database_conflict"),
            409,
            "database_conflict",
        ),
        (RuntimeError(f"a bug that names {EMAIL}"), 500, "internal_error"),
    ],
    ids=["403", "404", "500-database", "409", "500-bug"],
)
def test_a_refused_or_failed_request_leaves_one_record(
    client, db, me, login_raises, error, status, code
):
    login_raises(error)
    answer = client.get(f"/api/login-check?email={EMAIL}", headers={**me, "x-vercel-id": VERCEL_ID})
    assert answer.status_code == status
    [record] = _records(db)
    assert record["actor_id"] == USER
    assert record["meta"] == {
        "method": "GET",
        "route": "/api/login-check",
        "status": status,
        "code": code,
        "request_id": VERCEL_ID,
    }


def test_a_rate_limited_request_leaves_a_record(client, db, me):
    body = {"userId": USER, "email": EMAIL, "userType": "student"}
    statuses = [
        client.post("/api/create-user", headers=me, json=body).status_code for _ in range(21)
    ]
    # The 409s say the profile exists, which the web app expects.
    assert statuses == [409] * 20 + [429]
    [record] = _records(db)
    assert (record["actor_id"], record["meta"]["status"]) == (USER, 429)
    assert record["meta"]["code"] == "rate_limited"
    assert record["meta"]["route"] == "/api/create-user"


def test_a_school_email_that_is_somebody_elses_is_recorded_unlike_an_existing_profile(
    client, db, monkeypatch
):
    new = "00000000-0000-4000-8000-00000000000b"
    monkeypatch.setattr(db, "auth", None, raising=False)  # deleting the new account fails: logged
    answer = client.post(
        "/api/create-user",
        headers=header_for(EMAIL, sub=new),
        json={"userId": new, "email": EMAIL, "userType": "student"},
    )
    assert answer.status_code == 409
    assert [r["actor_id"] for r in _records(db)] == [new]


def test_a_team_page_seen_by_somebody_else_leaves_no_record_but_its_board_does(client, db, me):
    db.store["classes"].append({"id": "c1", "created_by": "prof", "institution_id": None})
    db.store["projects"].append({"id": PROJECT, "class_id": "c1", "assigned_ta_id": None})
    for part in ("meetings", "scrum/summary", "scrum/board"):
        assert client.get(f"/api/projects/{PROJECT}/{part}", headers=me).status_code == 403
    [record] = _records(db)
    assert record["meta"]["route"] == "/api/projects/{project_id}/scrum/board"


def test_an_answer_a_401_and_a_request_without_a_user_leave_no_record(client, db, me, login_raises):
    assert client.get("/api/login-check", headers=me).status_code == 200
    assert client.get("/api/login-check").status_code == 401
    assert client.get("/api/nothing").status_code == 404
    login_raises(HTTPException(401, "Sign in again"))
    assert client.get("/api/login-check", headers=me).status_code == 401
    assert _records(db) == []


def test_a_user_leaves_at_most_30_records_a_minute(client, db, me, login_raises, monkeypatch):
    now = [6000.0]
    monkeypatch.setattr(request_log.time, "monotonic", lambda: now[0])
    login_raises(HTTPException(403, "Not yours"))
    for _ in range(35):
        client.get("/api/login-check", headers=me)
    assert len(_records(db)) == 30
    client.get("/api/login-check", headers=header_for(sub="somebody-else"))
    assert len(_records(db)) == 31
    now[0] += 60
    client.get("/api/login-check", headers=me)
    assert len(_records(db)) == 32


def test_somebody_without_a_profile_is_recorded_without_an_actor(db, monkeypatch):
    """``events.actor_id`` references ``profiles``. The fake enforces no key, so it is played here."""

    def no_such_profile(_db, row):
        if row["actor_id"] is not None:
            raise DatabaseError(operation="write", target="events", pg_code="23503")

    db.triggers[("events", "insert")] = no_such_profile
    events.record_failed_request(
        user_id=USER, method="POST", route="/r", status=429, code=None, request_id="r1"
    )
    [record] = _records(db)
    assert record["actor_id"] is None
    assert record["meta"]["user_id"] == USER


@pytest.mark.parametrize("error", [DatabaseError(operation="write"), RuntimeError("a bug")])
def test_a_record_that_fails_changes_nothing_for_the_person(
    client, db, me, login_raises, error, lines
):
    def fail(_db, _row):
        raise error

    db.triggers[("events", "insert")] = fail
    login_raises(HTTPException(403, "Not yours"))
    answer = client.get("/api/login-check", headers=me)
    assert (answer.status_code, answer.json()) == (403, {"detail": "Not yours"})
    assert _records(db) == []
    assert len(lines()) == 1


def test_a_database_that_does_not_answer_holds_the_refusal_only_so_long(
    client, db, me, login_raises, monkeypatch
):
    monkeypatch.setattr(request_log, "RECORD_TIMEOUT_SECONDS", 0.05)
    release = threading.Event()
    monkeypatch.setattr(events, "record_failed_request", lambda **_: release.wait(5))
    login_raises(HTTPException(403, "Not yours"))
    started = time.monotonic()
    try:
        answer = client.get("/api/login-check", headers=me)
    finally:
        release.set()
    assert (answer.status_code, answer.json()) == (403, {"detail": "Not yours"})
    assert time.monotonic() - started < 3
