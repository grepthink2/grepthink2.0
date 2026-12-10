"""What ``GET /api/calendar/{token}.ics`` sends, to whom, and what it costs.

The clock is Tue Nov 10 2026, noon at a school on UTC-8 (``Etc/GMT+8``, a fixed offset), so the
feed reaches back to Sun Oct 11.

* Class A (fall, Sep 28 to Fri Dec 4), taught by INSTR:
  - Alpha (P1): S1; Meeting TA = TA, Review TA = TA2; Tuesday 3 PM slot; a team meeting on
    Nov 10 at 6 PM (and an old one in September); final review Thu Dec 10, in finals week.
  - Beta (P2): S2; Meeting TA = TA2; Wednesday 10 AM slot; no review slot.
  - TA's office hours, Mondays 10 AM, the week of Nov 16 called off.
* Class B (fall, from Thu Sep 24, no end date: the term's ten weeks, through Wed Dec 2), newer:
  S1 is a TA there and runs Gamma (Q1, S3), Thursday 9 AM.
* Class C ended in August (S1 was on a team with a review then); class D is complete.

Tokens and the signed-in routes are in tests/test_calendar_feed.py.
"""

from __future__ import annotations

import logging
from datetime import UTC, datetime, timedelta

import pytest
from fastapi.testclient import TestClient

from app.assignments import deadlines
from app.calendar_feed import controller as feed
from app.calendar_feed import ics
from app.config import settings
from app.core.errors import DatabaseError
from app.core.sentry import before_send
from app.limiter import limiter
from app.main import app
from tests.fake_supabase import FakeSupabase
from tests.office_hours_support import RELATIONS as OFFICE_HOURS_RELATIONS
from tests.office_hours_support import office_hours_row

SCHOOL = "00000000-0000-4000-8000-0000000000e8"
INSTR = "10000000-0000-4000-8000-000000000001"
INSTR2 = "10000000-0000-4000-8000-000000000002"
TA = "20000000-0000-4000-8000-000000000001"
TA2 = "20000000-0000-4000-8000-000000000002"
S1 = "30000000-0000-4000-8000-000000000001"
S2 = "30000000-0000-4000-8000-000000000002"
S3 = "30000000-0000-4000-8000-000000000003"
CA, CB, CC, CD = (f"c0000000-0000-4000-8000-00000000000{i}" for i in "abcd")
P1, P2, Q1, R1 = (f"d0000000-0000-4000-8000-00000000000{i}" for i in (1, 2, 3, 4))
SL1, SL2, SLB = (f"e0000000-0000-4000-8000-00000000000{i}" for i in (1, 2, 3))
TM0, TM1 = "e1000000-0000-4000-8000-000000000000", "e1000000-0000-4000-8000-000000000001"
OH1 = "0b000000-0000-4000-8000-000000000001"

NOW = datetime(2026, 11, 10, 20, tzinfo=UTC)
TITLE = "Planning, part 2; bring notes\nand coffee"

NAMES = {INSTR: "Ines", INSTR2: "Ivo", TA: "Tara", TA2: "Theo", S1: "Sam", S2: "Sol", S3: "Sky"}


def _class(cid, owner, created_at, start, end, status="active", name=None):
    return {
        "id": cid,
        "name": name or f"CSE 115{cid[-1].upper()}",
        "created_by": owner,
        "created_at": created_at,
        "status": status,
        "term": "fall",
        "start_date": start,
        "end_date": end,
        "institution_id": SCHOOL,
        "meetings_per_week": 1,
        "meeting_duration_minutes": 30,
        "review_zoom_url": "https://zoom.example/reviews",
        "sprints_start_on": None,
        "sprint_count": None,
        "sprint_frequency": None,
    }


def _slot(sid, cid, pid, day, at):
    return {
        "id": sid,
        "class_id": cid,
        "project_id": pid,
        "kind": "ta_meeting",
        "cadence": "weekly",
        "sequence": 1,
        "day_of_week": day,
        "start_time": at,
        "duration_minutes": 30,
        "zoom_url": f"https://zoom.example/{pid[-1]}",
        "location": None,
        "created_at": "2026-09-20T18:00:00+00:00",
    }


def _team_meeting(mid, pid, at, title):
    return {
        "id": mid,
        "class_id": CA,
        "project_id": pid,
        "kind": "team_meeting",
        "cadence": "once",
        "title": title,
        "scheduled_at": at,
        "duration_minutes": 60,
        "location": "BE 312",
        "zoom_url": None,
        "note": "Bring the backlog",
        "created_by": S1,
    }


def _project(pid, cid, name, ta, review_at):
    return {
        "id": pid,
        "class_id": cid,
        "name": name,
        "assigned_ta_id": ta,
        "final_review_at": review_at,
    }


@pytest.fixture
def db(monkeypatch):
    from app.institutions import controller as institutions

    school = {"id": SCHOOL, "name": "Test U", "timezone": "Etc/GMT+8", "email_domains": []}
    monkeypatch.setattr(institutions, "_cache", (float("inf"), [school]))
    monkeypatch.setattr(deadlines, "now_utc", lambda: NOW)
    monkeypatch.setattr(settings, "CALENDAR_FEED_SECRET", "")
    fake = FakeSupabase(
        relations={
            ("projects", "project_members"): ("id", "project_id", True),
            ("class_enrollments", "classes"): ("class_id", "id", False),
            **OFFICE_HOURS_RELATIONS,
        },
        calendar_feeds=[
            {"user_id": uid, "nonce": f"nonce-{uid[-1]}", "last_fetched_at": None}
            for uid in (INSTR, TA, TA2, S1, S2)
        ],
        profiles=[
            {
                "id": uid,
                "email": f"{n.lower()}@example.edu",
                "first_name": n,
                "last_name": "Lee",
                "image_url": None,
            }
            for uid, n in NAMES.items()
        ],
        classes=[
            _class(CA, INSTR, "2026-08-01T00:00:00+00:00", "2026-09-28", "2026-12-04"),
            _class(CB, INSTR2, "2026-08-15T00:00:00+00:00", "2026-09-24", None),
            _class(CC, INSTR2, "2026-03-01T00:00:00+00:00", "2026-06-22", "2026-08-28"),
            _class(CD, INSTR2, "2026-08-20T00:00:00+00:00", "2026-09-28", "2026-12-04", "complete"),
        ],
        class_enrollments=[
            {"class_id": cid, "user_id": uid, "enrollment_role": role}
            for cid, uid, role in (
                (CA, TA, "ta"),
                (CA, TA2, "ta"),
                (CA, S1, "student"),
                (CA, S2, "student"),
                (CB, S1, "ta"),
                (CB, S3, "student"),
                (CC, S1, "student"),
                (CD, S1, "student"),
            )
        ],
        projects=[
            _project(P1, CA, "Alpha", TA, "2026-12-10T22:00:00+00:00"),
            _project(P2, CA, "Beta", TA2, None),
            _project(Q1, CB, "Gamma", S1, None),
            _project(R1, CC, "Delta", None, "2026-08-20T18:00:00+00:00"),
        ],
        project_members=[
            {"project_id": P1, "user_id": S1},
            {"project_id": P2, "user_id": S2},
            {"project_id": Q1, "user_id": S3},
            {"project_id": R1, "user_id": S1},
        ],
        project_review_tas=[{"class_id": CA, "project_id": P1, "user_id": TA2}],
        meetings=[
            _slot(SL1, CA, P1, "tuesday", "15:00:00"),
            _slot(SL2, CA, P2, "wednesday", "10:00:00"),
            _slot(SLB, CB, Q1, "thursday", "09:00:00"),
            _team_meeting(TM0, P1, "2026-09-30T02:00:00+00:00", "Kickoff"),
            _team_meeting(TM1, P1, "2026-11-11T02:00:00+00:00", TITLE),
        ],
        office_hours=[
            office_hours_row(
                OH1,
                CA,
                TA,
                "monday",
                "10:00:00",
                location="BE 105",
                zoom_url="https://zoom.example/oh",
                note="Questions welcome",
            )
        ],
        office_hour_cancellations=[{"office_hour_id": OH1, "day": "2026-11-16"}],
    )
    monkeypatch.setattr("app.core.db.service_client", fake, raising=False)
    limiter.reset()
    yield fake
    limiter.reset()


@pytest.fixture
def client():
    return TestClient(app)


def _path(user: str, nonce: str | None = None) -> str:
    return feed.PATH.format(token=feed.make_token(user, nonce or f"nonce-{user[-1]}"))


def _events(text: str) -> dict[str, dict[str, str]]:
    """The calendar's events by UID, each a dict of its properties (unfolded)."""
    lines = text.replace("\r\n ", "").split("\r\n")
    events, current = {}, None
    for line in lines:
        if line == "BEGIN:VEVENT":
            current = {}
        elif line == "END:VEVENT":
            events[current["UID"]] = current
            current = None
        elif current is not None:
            name, _, value = line.partition(":")
            current[name] = value
    return events


def _uids(text: str, prefix: str) -> list[str]:
    return sorted(uid for uid in _events(text) if uid.startswith(prefix))


def _fetch(client, user: str) -> str:
    response = client.get(_path(user))
    assert response.status_code == 200, response.text
    return response.text


# ------------------------------------------------------------------- lenses ----


def test_a_student_gets_their_teams_meetings_review_and_the_office_hours(db, client):
    text = _fetch(client, S1)
    tuesdays = ["20261013", "20261020", "20261027", "20261103", "20261110", "20261117"]
    tuesdays += ["20261124", "20261201"]
    assert _uids(text, f"ta-{SL1}") == [f"ta-{SL1}-{d}@grepthink2.com" for d in tuesdays]
    assert _uids(text, f"ta-{SL2}") == []  # another team's
    assert _uids(text, "team-meeting-") == [f"team-meeting-{TM1}@grepthink2.com"]
    # In finals week, after the last day of classes.
    assert _uids(text, "final-review-") == [f"final-review-{P1}@grepthink2.com"]
    assert len(_uids(text, f"office-hours-{OH1}")) == 7

    meeting = _events(text)[f"ta-{SL1}-20261110@grepthink2.com"]
    assert meeting["DTSTART"] == "20261110T230000Z"  # 3 PM at the school, in UTC
    assert meeting["DTEND"] == "20261110T233000Z"
    assert meeting["SUMMARY"] == "TA meeting · Alpha"
    assert meeting["LOCATION"] == meeting["URL"] == "https://zoom.example/1"
    assert meeting["DESCRIPTION"] == "CSE 115A\\nTA: Tara Lee\\nZoom: https://zoom.example/1"

    review = _events(text)[f"final-review-{P1}@grepthink2.com"]
    assert review["DTSTART"] == "20261210T220000Z" and review["DTEND"] == "20261210T230000Z"
    assert review["SUMMARY"] == "Final review · Alpha"
    assert review["URL"] == "https://zoom.example/reviews"
    assert "Reviewers: Tara Lee\\, Theo Lee" in review["DESCRIPTION"]

    hours = _events(text)[f"office-hours-{OH1}-20261109@grepthink2.com"]
    assert hours["SUMMARY"] == "Office hours · Tara Lee"
    assert hours["DTSTART"] == "20261109T180000Z" and hours["DTEND"] == "20261109T190000Z"
    assert hours["LOCATION"] == "BE 105"
    assert hours["URL"] == "https://zoom.example/oh"
    assert hours["DESCRIPTION"] == "CSE 115A\\nQuestions welcome\\nZoom: https://zoom.example/oh"


def test_a_person_with_different_roles_in_two_classes_gets_each_classs_lens(db, client):
    text = _fetch(client, S1)  # a student in A, the TA who runs Gamma in B
    thursdays = ["20261015", "20261022", "20261029", "20261105", "20261112", "20261119"]
    thursdays += ["20261126"]  # B has no end date: its ten weeks end Wed Dec 2
    assert _uids(text, f"ta-{SLB}") == [f"ta-{SLB}-{d}@grepthink2.com" for d in thursdays]
    gamma = _events(text)[f"ta-{SLB}-20261112@grepthink2.com"]
    assert gamma["SUMMARY"] == "TA meeting · Gamma"
    assert gamma["DESCRIPTION"].startswith("CSE 115B\\nTA: Sam Lee")


def test_a_ta_gets_the_teams_they_run_and_review_and_the_office_hours(db, client):
    text = _fetch(client, TA2)  # Beta's Meeting TA, Alpha's Review TA
    assert len(_uids(text, f"ta-{SL2}")) == 8
    assert _uids(text, f"ta-{SL1}") == []
    assert _uids(text, "team-meeting-") == []
    assert _uids(text, "final-review-") == [f"final-review-{P1}@grepthink2.com"]
    assert len(_uids(text, "office-hours-")) == 7


def test_an_instructor_gets_every_booked_review_and_the_office_hours_only(db, client):
    text = _fetch(client, INSTR)
    assert _uids(text, "ta-") == []
    assert _uids(text, "team-meeting-") == []
    assert _uids(text, "final-review-") == [f"final-review-{P1}@grepthink2.com"]
    assert len(_uids(text, "office-hours-")) == 7


def test_ended_and_completed_classes_are_left_out(db, client):
    text = _fetch(client, S1)
    assert f"final-review-{R1}@grepthink2.com" not in _events(text)  # class C ended in August
    assert all(not uid.startswith("ta-") or SL1 in uid or SLB in uid for uid in _events(text))


def test_a_called_off_week_of_office_hours_is_left_out(db, client):
    uids = _uids(_fetch(client, S2), f"office-hours-{OH1}")
    assert f"office-hours-{OH1}-20261116@grepthink2.com" not in uids
    assert f"office-hours-{OH1}-20261109@grepthink2.com" in uids
    assert f"office-hours-{OH1}-20261123@grepthink2.com" in uids


def test_the_feed_reaches_back_thirty_days(db, client):
    text = _fetch(client, S1)
    uids = _events(text)
    assert f"ta-{SL1}-20261006@grepthink2.com" not in uids  # before Sun Oct 11
    assert f"team-meeting-{TM0}@grepthink2.com" not in uids
    assert f"office-hours-{OH1}-20261012@grepthink2.com" in uids


def test_a_person_in_no_class_gets_an_empty_calendar(db, client):
    db.rows("calendar_feeds").append({"user_id": S3[:-1] + "9", "nonce": "nonce-9"})
    text = _fetch(client, S3[:-1] + "9")
    assert _events(text) == {}
    assert "X-WR-CALNAME:GrepThink\r\n" in text


def test_at_most_twenty_classes_the_newest_first(db, monkeypatch):
    many = [
        {"id": f"c1000000-0000-4000-8000-0000000000{i:02d}", "created_at": f"2026-08-{i:02d}"}
        for i in range(1, 26)
    ]
    db.rows("classes").extend(
        {**_class(c["id"], INSTR, c["created_at"], "2026-09-28", "2026-12-04"), "name": c["id"]}
        for c in many
    )
    chosen = feed._active_classes(db, INSTR)
    assert len(chosen) == feed.MAX_CLASSES
    dates = [row["created_at"] for row, _ in chosen]
    assert dates == sorted(dates, reverse=True)


# ------------------------------------------------------------------- format ----


def test_text_is_escaped_and_times_are_utc(db, client):
    text = _fetch(client, S1)
    event = _events(text)[f"team-meeting-{TM1}@grepthink2.com"]
    assert event["SUMMARY"] == "Planning\\, part 2\\; bring notes\\nand coffee"
    assert event["DTSTART"] == "20261111T020000Z"
    assert event["LOCATION"] == "BE 312"
    assert event["DESCRIPTION"] == "CSE 115A · Alpha\\nBring the backlog"
    assert "VTIMEZONE" not in text and "TZID" not in text


def test_text_values_drop_control_characters_and_escape_backslashes():
    raw = "a" + chr(92) + "b" + chr(7) + "c" + chr(13) + chr(10) + "d" + chr(13) + "e"
    assert ics.escape_text(raw) == "a" + chr(92) * 2 + "bc" + chr(92) + "nd" + chr(92) + "ne"


@pytest.mark.parametrize(
    ("value", "kept"),
    [
        ("https://zoom.us/j/1?pwd=x", True),
        ("http://example.com/a", True),
        ("javascript:alert(1)", False),
        ("https://x.example/a" + chr(13) + chr(10) + "X-INJECTED:1", False),
        ("https://x.example/a b", False),
        (None, False),
    ],
)
def test_only_plain_web_links_become_a_url(value, kept):
    assert (ics.safe_url(value) is not None) is kept


def test_folding_never_splits_a_character():
    line = "DESCRIPTION:" + "é" * 100
    pieces = ics.fold(line).split(chr(13) + chr(10))
    assert all(len(p.encode()) <= 75 for p in pieces)
    assert "".join(p.removeprefix(" ") if i else p for i, p in enumerate(pieces)) == line


def test_lines_end_in_crlf_and_fold_at_75_octets(db, client):
    db.rows("office_hours")[0]["note"] = "Ünïcödé " * 30
    text = _fetch(client, S1)
    assert text.endswith("END:VCALENDAR\r\n")
    assert "\n" not in text.replace("\r\n", "")
    assert max(len(line.encode()) for line in text.split("\r\n")) <= 75
    assert any(line.startswith(" ") for line in text.split("\r\n"))
    for name in ("VERSION:2.0", "REFRESH-INTERVAL;VALUE=DURATION:PT6H", "X-PUBLISHED-TTL:PT6H"):
        assert f"\r\n{name}\r\n" in text


def test_uids_stay_the_same_from_fetch_to_fetch(db, client, monkeypatch):
    first = _events(_fetch(client, S1))
    monkeypatch.setattr(deadlines, "now_utc", lambda: NOW + timedelta(hours=3))
    second = _events(_fetch(client, S1))
    assert set(first) == set(second)
    for uid, event in first.items():
        assert {k: v for k, v in event.items() if k != "DTSTAMP"} == {
            k: v for k, v in second[uid].items() if k != "DTSTAMP"
        }


def _without_names(db, *uids):
    for profile in db.rows("profiles"):
        if profile["id"] in uids:
            profile["first_name"] = profile["last_name"] = None


def test_a_person_with_no_name_is_left_out_not_shown_by_their_email(db, client):
    _without_names(db, TA, TA2)
    events = _events(_fetch(client, S1))
    text = repr(events)
    assert "@example.edu" not in text and "tara" not in text.lower()

    meeting = events[f"ta-{SL1}-20261110@grepthink2.com"]
    assert meeting["SUMMARY"] == "TA meeting · Alpha"
    assert meeting["DESCRIPTION"] == "CSE 115A\\nZoom: https://zoom.example/1"
    review = events[f"final-review-{P1}@grepthink2.com"]
    assert "Reviewers" not in review["DESCRIPTION"]
    hours = events[f"office-hours-{OH1}-20261109@grepthink2.com"]
    assert hours["SUMMARY"] == "Office hours"


def test_a_reviewer_with_a_name_is_kept_beside_one_without(db, client):
    _without_names(db, TA)
    review = _events(_fetch(client, S1))[f"final-review-{P1}@grepthink2.com"]
    assert "Reviewers: Theo Lee\\n" in review["DESCRIPTION"]


def test_home_still_names_a_person_by_their_email(db):
    from app.schedule import controller as schedule

    _without_names(db, TA)
    lo = datetime(2026, 11, 9, 8, tzinfo=UTC)
    items = schedule.get_schedule(S1, CA, lo, lo + timedelta(days=7))["items"]
    hosts = {it["kind"]: it["host"]["name"] for it in items if it.get("host")}
    assert hosts["ta_meeting"] == hosts["office_hours"] == "tara@example.edu"


def test_the_response_is_a_private_calendar(db, client):
    response = client.get(_path(S1))
    assert response.headers["content-type"] == "text/calendar; charset=utf-8"
    assert response.headers["cache-control"] == "private, max-age=300"


# ---------------------------------------------------------- refusals, cost ----


@pytest.mark.parametrize(
    "path",
    [
        "/api/calendar/nope.ics",
        f"/api/calendar/{S3}.abc.ics",  # no row for this user
        f"/api/calendar/{S1}.ics",  # no signature
        f"/api/calendar/{S1.upper()}.x.ics",
    ],
)
def test_anything_wrong_is_a_plain_404(db, client, path):
    response = client.get(path)
    assert response.status_code == 404
    assert response.json() == client.get("/api/no-such-route").json() == {"detail": "Not Found"}


def test_a_link_signed_for_another_nonce_is_a_404(db, client):
    assert client.get(_path(S1, "an-old-nonce")).status_code == 404
    assert db.executes == 1  # the row, and nothing else


def test_a_garbage_token_costs_no_read(db, client):
    client.get("/api/calendar/garbage.ics")
    assert db.executes == 0


def test_the_round_trip_budget(db, client):
    _fetch(client, S1)
    # The row; the classes (created, enrolled); six reads for each of A and B; the fetch note.
    assert db.executes == 1 + 2 + 6 * 2 + 1


def test_last_fetched_at_is_written_at_most_once_an_hour(db, client, monkeypatch):
    def row():
        return next(r for r in db.rows("calendar_feeds") if r["user_id"] == S1)

    _fetch(client, S1)
    assert row()["last_fetched_at"] == NOW.isoformat()

    monkeypatch.setattr(deadlines, "now_utc", lambda: NOW + timedelta(minutes=59))
    db.reset_counter()
    _fetch(client, S1)
    assert db.executes == 1 + 2 + 6 * 2  # no write
    assert row()["last_fetched_at"] == NOW.isoformat()

    later = NOW + timedelta(minutes=61)
    monkeypatch.setattr(deadlines, "now_utc", lambda: later)
    _fetch(client, S1)
    assert row()["last_fetched_at"] == later.isoformat()


class _FailingWrites(FakeSupabase):
    def __init__(self, base: FakeSupabase):
        super().__init__(relations=base.relations, **base.store)

    def table(self, name):
        query = super().table(name)
        if name == "calendar_feeds":
            original = query.update

            def update(*args, **kwargs):
                raise DatabaseError(operation="write", target=name, pg_code="57014")

            query.update = update
            del original
        return query


def test_a_failed_fetch_note_never_fails_the_feed(db, client, monkeypatch):
    monkeypatch.setattr("app.core.db.service_client", _FailingWrites(db))
    response = client.get(_path(S1))
    assert response.status_code == 200
    assert "BEGIN:VEVENT" in response.text


def test_the_feed_is_rate_limited_per_link(db, client):
    mine = _path(S1)
    forged = f"/api/calendar/{S1}.{'A' * 43}.ics"  # S1's id, anyone's guess at a signature
    for _ in range(25):
        assert client.get(forged).status_code in (404, 429)
    # Someone spending forged tokens for S1 does not touch S1's own link.
    for _ in range(20):
        assert client.get(mine).status_code == 200
    # One token is still limited.
    assert client.get(mine).status_code == 429
    assert client.get(forged).status_code == 429
    # Every request comes from the same address, as on Vercel: another link is not limited.
    assert client.get(_path(S2)).status_code == 200


def test_the_rate_limit_keeps_the_token_out_of_its_bucket_and_its_log(db, client, caplog):
    from app.calendar_feed.views import _feed_rate_key

    path = _path(S1)
    token = path.removeprefix("/api/calendar/").removesuffix(".ics")
    with caplog.at_level(logging.INFO):
        for _ in range(21):
            client.get(path)
    logged = "\n".join(r.getMessage() for r in caplog.records if r.name.startswith("slowapi"))
    assert "exceeded" in logged
    assert token.split(".")[1] not in logged

    class _Request:
        def __init__(self, token):
            self.path_params = {"token": token} if token is not None else {}
            self.client = type("C", (), {"host": "203.0.113.9"})()
            self.headers = {}

    key = _feed_rate_key(_Request(token))
    assert key.startswith("calendar-feed:") and token.split(".")[1] not in key
    assert key == _feed_rate_key(_Request(token))
    assert key != _feed_rate_key(_Request(f"{S1}.{'A' * 43}"))  # same user, another token
    assert _feed_rate_key(_Request(None)) == "203.0.113.9"


# --------------------------------------------------------- the token's trail ----


def test_the_token_stays_out_of_sentry_events(db):
    path = _path(S1)
    token = path.removeprefix("/api/calendar/").removesuffix(".ics")
    event = {
        "request": {"url": f"https://api.example.com{path}", "method": "GET"},
        "transaction": path,
        "logentry": {"message": f"Database read failed | GET {path}"},
    }
    scrubbed = repr(before_send(event, {}))
    assert token not in scrubbed
    assert token.split(".")[1] not in scrubbed
    assert "/api/calendar/[Filtered].ics" in scrubbed


class _BrokenFeedTable(FakeSupabase):
    def __init__(self, base: FakeSupabase):
        super().__init__(relations=base.relations, **base.store)

    def table(self, name):
        if name == "calendar_feeds":
            raise DatabaseError(operation="read", target=name, pg_code="57014")
        return super().table(name)


def test_the_token_stays_out_of_our_logs(db, monkeypatch, caplog):
    monkeypatch.setattr("app.core.db.service_client", _BrokenFeedTable(db))
    path = _path(S1)
    with caplog.at_level(logging.DEBUG):
        response = TestClient(app, raise_server_exceptions=False).get(path)
    assert response.status_code >= 500
    # Ours, not the test client's own request log.
    logged = "\n".join(r.getMessage() for r in caplog.records if r.name.startswith("app"))
    assert "/api/calendar/[Filtered].ics" in logged
    assert path.removeprefix("/api/calendar/").split(".")[1] not in logged
