"""Deadline reminders: ``app.outbox.reminders`` queues them on the dispatch tick, and checks each
item again when it is sent.

The school is in ``Etc/GMT+8`` (UTC-8 all year), so its midnight is 08:00 UTC. TSR 3 closes at the
end of Thursday, Oct 8 (``due_at`` 2026-10-09T08:00Z), and its reminder is due from 9:00 AM that
Thursday (17:00Z). The clocks (``deadlines.now_utc`` and the outbox's) are pinned.
"""

from __future__ import annotations

from datetime import UTC, datetime, timedelta
from zoneinfo import ZoneInfo

import pytest

from app.assignments import deadlines
from app.config import settings
from app.core.db import get_client
from app.outbox import controller as outbox
from app.outbox import producing, reminders
from app.outbox.kinds import Skip, get_kind
from tests.fake_supabase import FakeSupabase
from tests.outbox_support import Clock, Mailbox, claim_function

ZONE = ZoneInfo("Etc/GMT+8")
SCHOOL = {
    "id": "5c400000-0000-4000-8000-000000000001",
    "name": "Test College",
    "slug": "test-college",
    "email_domains": ["test.edu"],
    "timezone": "Etc/GMT+8",
}
INSTRUCTOR = "11111111-2222-4333-8444-555555555555"
CLASS = "c1a55000-0000-4000-8000-000000000001"
OTHER_CLASS = "c1a55000-0000-4000-8000-000000000002"
TSR = "a5500000-0000-4000-8000-000000000003"
FORM = "a5500000-0000-4000-8000-000000000004"
INTEREST = "a5500000-0000-4000-8000-000000000005"
FALCON = "7ea00000-0000-4000-8000-00000000000f"
HAWK = "7ea00000-0000-4000-8000-00000000000a"
SAM = "5a000000-0000-4000-8000-000000000001"  # on Falcon
KIM = "5a000000-0000-4000-8000-000000000002"  # on Falcon, submitted
LEE = "5a000000-0000-4000-8000-000000000003"  # on no team
TIA = "7a000000-0000-4000-8000-000000000004"  # a TA, on Falcon

THURSDAY_9AM = datetime(2026, 10, 8, 17, 0, tzinfo=UTC)  # 9:00 AM at the school
DUE_AT = datetime(2026, 10, 9, 8, 0, tzinfo=UTC)  # the first moment of Friday at the school
RELATIONS = {
    ("assignments", "classes"): ("class_id", "id", False),
    ("projects", "project_members"): ("id", "project_id", True),
    ("project_members", "projects"): ("project_id", "id", False),
}
TABLES = (
    "assignments",
    "classes",
    "class_enrollments",
    "projects",
    "project_members",
    "TSRs",
    "feedback_submissions",
    "interest_submissions",
    "profiles",
    "email_outbox",
    "email_suppressions",
    "email_preferences",
    "notifications",
)


def iso(moment: datetime) -> str:
    return moment.isoformat()


def assignment(
    assignment_id: str = TSR,
    *,
    title: str = "TSR 3",
    kind: str = "tsr",
    status: str = "publish",
    class_id: str = CLASS,
    open_date: str = "2026-10-05",
    due_at: datetime | None = DUE_AT,
    accept_until: datetime | None = None,
) -> dict:
    return {
        "id": assignment_id,
        "Title": title,
        "assignment_type": kind,
        "status": status,
        "class_id": class_id,
        "open_date": open_date,
        "close_date": "2026-10-08",
        "due_at": iso(due_at) if due_at else None,
        "accept_until": iso(accept_until) if accept_until else None,
    }


def enrolled(user_id: str, role: str = "student", class_id: str = CLASS) -> dict:
    return {
        "id": f"e-{user_id}-{class_id}",
        "class_id": class_id,
        "user_id": user_id,
        "enrollment_role": role,
    }


def profile(user_id: str, email: str | None) -> dict:
    return {"id": user_id, "email": email, "first_name": "F", "last_name": "L"}


def world() -> dict[str, list[dict]]:
    tables: dict[str, list[dict]] = {name: [] for name in TABLES}
    tables["classes"] = [
        {"id": CLASS, "name": "CSE 115A", "institution_id": SCHOOL["id"], "created_by": INSTRUCTOR},
        {
            "id": OTHER_CLASS,
            "name": "CSE 183",
            "institution_id": SCHOOL["id"],
            "created_by": INSTRUCTOR,
        },
    ]
    tables["class_enrollments"] = [
        enrolled(SAM),
        enrolled(KIM),
        enrolled(LEE),
        enrolled(TIA, "ta"),
    ]
    tables["projects"] = [
        {"id": FALCON, "name": "Team Falcon", "class_id": CLASS},
        {"id": HAWK, "name": "Team Hawk", "class_id": OTHER_CLASS},
    ]
    tables["project_members"] = [
        {"id": "m1", "project_id": FALCON, "user_id": SAM},
        {"id": "m2", "project_id": FALCON, "user_id": KIM},
        {"id": "m3", "project_id": FALCON, "user_id": TIA},
    ]
    tables["TSRs"] = [
        {
            "id": "t1",
            "assignment_id": TSR,
            "project_id": FALCON,
            "evaluator_id": KIM,
            "evaluatee_id": SAM,
        }
    ]
    tables["profiles"] = [
        profile(INSTRUCTOR, "ina@test.edu"),
        profile(SAM, "sam@test.edu"),
        profile(KIM, "kim@test.edu"),
        profile(LEE, "lee@test.edu"),
        profile(TIA, "tia@test.edu"),
    ]
    tables["assignments"] = [assignment()]
    return tables


@pytest.fixture(autouse=True)
def _settings(monkeypatch):
    for name, value in {
        "MAILEROO_API_KEY": "",
        "SMTP_HOST": "",
        "FRONTEND_URL": "https://app.example.com",
        "PUBLIC_API_URL": "https://api.example.com",
        "EMAIL_UNSUBSCRIBE_SECRET": "unsubscribe-secret-for-tests",
        "EMAIL_DEADLINE_REMINDERS": True,
        "EMAIL_MESSAGE_DIGESTS": False,
    }.items():
        monkeypatch.setattr(settings, name, value)
    from app.institutions import controller as institutions

    monkeypatch.setattr(institutions, "_cache", (float("inf"), [dict(SCHOOL)]))
    producing.forget_runs()
    yield
    producing.forget_runs()


@pytest.fixture
def clock(monkeypatch) -> Clock:
    clock = Clock()
    clock.wall = THURSDAY_9AM
    monkeypatch.setattr(outbox, "_now", clock.now)
    monkeypatch.setattr(outbox, "_monotonic", clock.monotonic)
    monkeypatch.setattr(deadlines, "now_utc", clock.now)
    return clock


@pytest.fixture
def mail(monkeypatch, clock) -> Mailbox:
    box = Mailbox(clock)
    monkeypatch.setattr("app.utils.email_transport.send", box.send)
    return box


@pytest.fixture
def db(monkeypatch, clock, mail) -> FakeSupabase:
    db = FakeSupabase(relations=RELATIONS, **world())
    db.rpcs["claim_email_outbox"] = claim_function(db, clock)
    monkeypatch.setattr("app.core.db.service_client", db, raising=False)
    return db


def run(clock: Clock | None = None) -> int:
    """One run of the producer, as a tick makes it, with time left in the tick."""
    if clock is not None:
        producing.forget_runs()
    return reminders.queue_due_reminders(get_client(), outbox._monotonic() + 30)


def queued_rows(db: FakeSupabase) -> list[dict]:
    return [row for row in db.rows("email_outbox") if row["kind"] == "deadline_reminder"]


def by_user(db: FakeSupabase) -> dict[str, list[dict]]:
    out: dict[str, list[dict]] = {}
    for row in queued_rows(db):
        out.setdefault(row["user_id"], []).append(row)
    return out


def tables_read(db: FakeSupabase) -> list[str]:
    return [query["table"] for query in db.queries]


SAM_TSR_ITEM = {
    "title": "TSR 3",
    "class_name": "CSE 115A",
    "team_name": "Team Falcon",
    "due_at": "Thursday, Oct 8, 11:59 PM -08",
    "when": "tonight",
    "link": f"https://app.example.com/app/assignments/{TSR}",
}


# -- the calendar ----------------------------------------------------------------------------


def test_a_midnight_deadline_is_reminded_at_nine_on_its_last_day():
    assert reminders.last_day(DUE_AT, ZONE).isoformat() == "2026-10-08"
    assert reminders.remind_from(DUE_AT, ZONE) == THURSDAY_9AM


def test_a_window_closing_before_eleven_is_reminded_the_day_before():
    ten_am_saturday = datetime(2026, 10, 10, 18, 0, tzinfo=UTC)
    friday_9am = datetime(2026, 10, 9, 17, 0, tzinfo=UTC)
    assert reminders.remind_from(ten_am_saturday, ZONE) == friday_9am
    eleven_am_saturday = datetime(2026, 10, 10, 19, 0, tzinfo=UTC)
    assert reminders.remind_from(eleven_am_saturday, ZONE) == friday_9am + timedelta(days=1)


def test_a_reminder_is_never_due_before_its_floor():
    floor = THURSDAY_9AM + timedelta(hours=5)
    assert reminders.remind_from(DUE_AT, ZONE, not_before=floor) == floor


@pytest.mark.parametrize(
    ("closes", "word"),
    [
        (DUE_AT, "tonight"),  # 11:59 PM Thursday
        (datetime(2026, 10, 9, 3, 0, tzinfo=UTC), "tonight"),  # 7:00 PM Thursday
        (datetime(2026, 10, 9, 1, 0, tzinfo=UTC), "today"),  # 5:00 PM Thursday
        (datetime(2026, 10, 10, 8, 0, tzinfo=UTC), "tomorrow"),  # 11:59 PM Friday
        (datetime(2026, 10, 11, 8, 0, tzinfo=UTC), "Saturday"),
        (datetime(2026, 10, 15, 8, 0, tzinfo=UTC), "Wednesday"),
        (datetime(2026, 10, 16, 8, 0, tzinfo=UTC), "on Oct 15"),
    ],
)
def test_when_a_window_closes_is_said_from_the_school_s_day(closes, word):
    assert reminders.day_word(closes, ZONE, THURSDAY_9AM) == word


def test_deadlines_read_as_the_app_shows_them():
    assert reminders.deadline_text(DUE_AT, ZONE) == "Thursday, Oct 8, 11:59 PM -08"
    late = datetime(2026, 10, 11, 8, 0, tzinfo=UTC)
    assert reminders.late_text(late, ZONE) == "Sunday, Oct 11, 12:00 AM -08"


# -- who is reminded, and when ---------------------------------------------------------------


def test_nothing_is_read_or_queued_while_the_setting_is_off(db, clock, monkeypatch):
    monkeypatch.setattr(settings, "EMAIL_DEADLINE_REMINDERS", False)
    assert run() == 0
    assert db.queries == []


def test_before_nine_the_candidates_are_read_and_nothing_more(db, clock):
    clock.wall = THURSDAY_9AM - timedelta(minutes=1)
    assert run() == 0
    assert queued_rows(db) == []
    assert tables_read(db) == ["assignments", "assignments"]
    assert db.executes == 2


def test_at_nine_each_student_who_has_not_submitted_is_queued_one_reminder(db, clock):
    assert run() == 1

    [row] = queued_rows(db)
    assert row["user_id"] == SAM
    assert row["to_email"] == "sam@test.edu"
    assert row["class_id"] == CLASS
    assert row["created_by"] is None
    assert row["status"] == "pending"
    assert row["dedupe_key"] == f"reminder:{TSR}:{SAM}:due:20261009T0800Z"
    assert row["payload"] == {"items": [SAM_TSR_ITEM]}
    # Kim submitted, Lee is on no team, Tia is a TA and the instructor is not a student.


def test_a_run_that_queues_stays_within_its_round_trips(db, clock):
    db.reset_counter()
    run()
    # Two candidate reads, one wave (students, teams, TSRs), the addresses, one insert.
    assert sorted(tables_read(db)) == sorted(
        [
            "assignments",
            "assignments",
            "class_enrollments",
            "projects",
            "TSRs",
            "profiles",
            "email_outbox",
        ]
    )


def test_a_second_run_queues_nothing_new(db, clock):
    assert run() == 1
    clock.advance(600)
    assert run(clock) == 0
    assert len(queued_rows(db)) == 1


def test_runs_are_spaced_five_minutes_apart(db, clock):
    run()
    db.reset_counter()
    clock.advance(reminders.RUN_EVERY_SECONDS - 1)
    assert reminders.queue_due_reminders(get_client(), outbox._monotonic() + 30) == 0
    assert db.executes == 0
    clock.advance(1)
    reminders.queue_due_reminders(get_client(), outbox._monotonic() + 30)
    assert db.executes > 0


def test_a_tick_without_time_left_reads_nothing(db, clock):
    assert reminders.queue_due_reminders(get_client(), outbox._monotonic()) == 0
    assert db.executes == 0


def test_a_student_on_two_teams_is_reminded_of_the_team_not_yet_submitted(db, clock):
    other = "7ea00000-0000-4000-8000-0000000000b0"
    db.rows("projects").append({"id": other, "name": "Team Albatross", "class_id": CLASS})
    db.rows("project_members").append({"id": "m4", "project_id": other, "user_id": KIM})
    run()
    [row] = by_user(db)[KIM]
    assert row["payload"]["items"][0]["team_name"] == "Team Albatross"


def test_a_tsr_row_without_a_team_counts_for_every_team(db, clock):
    db.rows("TSRs").append(
        {"id": "t2", "assignment_id": TSR, "project_id": None, "evaluator_id": SAM}
    )
    assert run() == 0


def test_a_student_without_an_address_is_left_out(db, clock):
    db.rows("profiles")[1]["email"] = "  "
    assert run() == 0


def test_a_feedback_form_reminds_every_student_who_has_not_answered(db, clock):
    db.rows("assignments")[:] = [assignment(FORM, title="Midpoint feedback", kind="feedback")]
    db.rows("feedback_submissions").append({"id": "f1", "assignment_id": FORM, "student_id": KIM})
    assert run() == 2
    assert set(by_user(db)) == {SAM, LEE}
    [item] = by_user(db)[LEE][0]["payload"]["items"]
    assert "team_name" not in item
    assert item["title"] == "Midpoint feedback"


def test_an_interest_form_counts_as_answered_once_it_is_submitted(db, clock):
    db.rows("assignments")[:] = [assignment(INTEREST, title="Interest form", kind="interest_form")]
    db.rows("interest_submissions").extend(
        [
            {"id": "i1", "class_id": CLASS, "user_id": KIM, "submitted_at": iso(THURSDAY_9AM)},
            {"id": "i2", "class_id": CLASS, "user_id": SAM, "submitted_at": None},  # a draft
        ]
    )
    assert run() == 2
    assert set(by_user(db)) == {SAM, LEE}


@pytest.mark.parametrize(
    "changes",
    [
        {"status": "draft"},
        {"kind": None},
        {"open_date": "2026-10-09"},
        {"due_at": None},
    ],
    ids=["draft", "untyped", "not-open-yet", "no-deadline"],
)
def test_no_reminder_for_an_assignment_that_is_not_open_to_students(db, clock, changes):
    db.rows("assignments")[:] = [assignment(**changes)]
    assert run() == 0


def test_nothing_goes_in_a_window_s_last_two_hours(db, clock):
    clock.wall = DUE_AT - reminders.MIN_NOTICE + timedelta(minutes=1)
    assert run() == 0


def test_a_form_published_in_the_afternoon_is_reminded_at_once(db, clock):
    clock.wall = DUE_AT - timedelta(hours=6)  # 6:00 PM Thursday
    assert run() == 1
    assert queued_rows(db)[0]["payload"]["items"][0]["when"] == "tonight"


def test_a_late_window_is_reminded_once_the_deadline_has_passed(db, clock):
    sunday_midnight = datetime(2026, 10, 12, 8, 0, tzinfo=UTC)
    db.rows("assignments")[:] = [assignment(accept_until=sunday_midnight)]
    clock.wall = datetime(2026, 10, 11, 17, 0, tzinfo=UTC)  # 9:00 AM Sunday

    assert run() == 1

    [row] = queued_rows(db)
    assert row["dedupe_key"] == f"reminder:{TSR}:{SAM}:late:20261012T0800Z"
    assert row["payload"] == {
        "items": [
            {
                "title": "TSR 3",
                "class_name": "CSE 115A",
                "team_name": "Team Falcon",
                "due_at": "Thursday, Oct 8, 11:59 PM -08",
                "late_until": "Monday, Oct 12, 12:00 AM -08",
                "late_when": "tonight",
                "link": f"https://app.example.com/app/assignments/{TSR}",
            }
        ]
    }
    rendered = get_kind("deadline_reminder").render(row["payload"], _context())
    assert rendered.subject == "Late submissions for TSR 3 close tonight"


def test_a_late_window_closing_next_morning_is_reminded_at_the_deadline(db, clock):
    # Its reminder would be due at 9 the day before, while the deadline had not passed yet.
    friday_10am = datetime(2026, 10, 9, 18, 0, tzinfo=UTC)
    db.rows("assignments")[:] = [assignment(accept_until=friday_10am)]

    assert run() == 1  # 9:00 AM Thursday: the deadline's own reminder
    assert queued_rows(db)[0]["dedupe_key"].endswith(":due:20261009T0800Z")
    clock.wall = DUE_AT
    assert run(clock) == 1
    late = [r for r in queued_rows(db) if ":late:" in r["dedupe_key"]]
    assert late[0]["payload"]["items"][0]["late_when"] == "today"


def test_a_moved_deadline_earns_one_more_reminder_at_its_new_time(db, clock):
    run()
    db.rows("assignments")[0]["due_at"] = iso(DUE_AT + timedelta(days=1))
    clock.wall = THURSDAY_9AM + timedelta(days=1)
    assert run(clock) == 1
    keys = sorted(row["dedupe_key"] for row in queued_rows(db))
    assert keys == [
        f"reminder:{TSR}:{SAM}:due:20261009T0800Z",
        f"reminder:{TSR}:{SAM}:due:20261010T0800Z",
    ]


def test_a_student_s_items_of_one_run_share_a_batch_and_one_insert(db, clock):
    db.rows("assignments").append(assignment(FORM, title="Midpoint feedback", kind="feedback"))
    db.rows("assignments").append(
        assignment(INTEREST, title="Interest form", kind="interest_form", class_id=OTHER_CLASS)
    )
    db.rows("class_enrollments").append(enrolled(SAM, class_id=OTHER_CLASS))
    db.reset_counter()

    assert run() == 5  # Sam: three items; Kim and Lee: the feedback form

    rows = by_user(db)
    assert len(rows[SAM]) == 3
    assert len({row["batch_id"] for row in rows[SAM]}) == 1
    assert rows[SAM][0]["batch_id"] != rows[KIM][0]["batch_id"]
    inserts = [q for q in db.queries if q["table"] == "email_outbox"]
    assert len(inserts) == 1


def test_a_student_s_rows_are_never_split_across_inserts(db, clock, monkeypatch):
    monkeypatch.setattr(producing, "CHUNK", 2)
    db.rows("assignments").append(assignment(FORM, title="Midpoint feedback", kind="feedback"))
    seen: list[list[str]] = []
    real = outbox.enqueue

    def spy(client, rows, **kw):
        seen.append([row.user_id for row in rows])
        return real(client, rows, **kw)

    monkeypatch.setattr(outbox, "enqueue", spy)
    run()
    assert sorted(user for insert in seen for user in insert).count(SAM) == 2
    assert any(insert.count(SAM) == 2 for insert in seen)


def test_the_payload_holds_only_what_the_template_shows(db, clock):
    run()
    [row] = queued_rows(db)
    assert set(row["payload"]) == {"items"}
    assert set(row["payload"]["items"][0]) <= {
        "title",
        "class_name",
        "team_name",
        "due_at",
        "when",
        "late_until",
        "late_when",
        "link",
    }


# -- when it is sent -------------------------------------------------------------------------


def _context():
    from app.outbox.kinds import RenderContext

    return RenderContext(recipient_email="sam@test.edu", unsubscribe_url="https://u.example/x")


def tick() -> dict:
    return outbox.dispatch_tick(budget_seconds=30)


def test_a_tick_queues_the_reminder_and_sends_it(db, clock, mail):
    counts = tick()

    assert counts["expanded"] == 1 and counts["sent"] == 1
    [message] = mail.sent
    assert message.to == "sam@test.edu"
    assert message.subject == "TSR 3 closes tonight"
    assert "Thursday, Oct 8, 11:59 PM -08" in message.text
    assert f"https://app.example.com/app/assignments/{TSR}" in message.text
    assert "Turn off deadline reminders" in message.text
    assert message.headers["List-Unsubscribe-Post"] == "List-Unsubscribe=One-Click"
    assert queued_rows(db)[0]["status"] == "sent"


def test_a_batch_goes_out_as_one_email_from_its_first_row(db, clock, mail):
    db.rows("assignments").append(assignment(FORM, title="Midpoint feedback", kind="feedback"))
    db.rows("class_enrollments")[:] = [enrolled(SAM)]

    tick()

    [message] = mail.sent
    assert message.subject == "2 deadlines close soon"
    assert "TSR 3" in message.text and "Midpoint feedback" in message.text
    rows = sorted(queued_rows(db), key=lambda row: row["id"])
    assert [row["status"] for row in rows] == ["sent", "skipped"]
    assert rows[1]["last_error"] == f"sent with {rows[0]['id']}"


def test_an_item_submitted_since_it_was_queued_is_left_out(db, clock, mail):
    db.rows("assignments").append(assignment(FORM, title="Midpoint feedback", kind="feedback"))
    db.rows("class_enrollments")[:] = [enrolled(SAM)]
    run()
    db.rows("feedback_submissions").append({"id": "f1", "assignment_id": FORM, "student_id": SAM})

    tick()

    [message] = mail.sent
    assert message.subject == "TSR 3 closes tonight"
    assert "Midpoint feedback" not in message.text


def test_everything_submitted_since_skips_the_email(db, clock, mail):
    run()
    db.rows("TSRs").append(
        {"id": "t2", "assignment_id": TSR, "project_id": FALCON, "evaluator_id": SAM}
    )

    tick()

    assert mail.sent == []
    [row] = queued_rows(db)
    assert (row["status"], row["last_error"]) == ("skipped", "no longer relevant")


@pytest.mark.parametrize(
    "change",
    [
        lambda db: db.rows("assignments")[0].update(status="draft"),
        lambda db: db.rows("assignments")[0].update(due_at=iso(DUE_AT + timedelta(days=1))),
        lambda db: db.rows("class_enrollments")[0].update(enrollment_role="ta"),
        lambda db: db.rows("project_members").pop(0),
        lambda db: db.rows("assignments").clear(),
    ],
    ids=["unpublished", "moved", "no-longer-a-student", "left-the-team", "deleted"],
)
def test_a_reminder_that_no_longer_applies_is_skipped(db, clock, mail, change):
    run()
    change(db)
    tick()
    assert mail.sent == []
    assert queued_rows(db)[0]["last_error"] == "no longer relevant"


def test_an_interest_form_submitted_since_it_was_queued_is_skipped(db, clock, mail):
    db.rows("assignments")[:] = [assignment(INTEREST, title="Interest form", kind="interest_form")]
    db.rows("class_enrollments")[:] = [enrolled(SAM)]
    run()
    db.rows("interest_submissions").append(
        {"id": "i1", "class_id": CLASS, "user_id": SAM, "submitted_at": iso(THURSDAY_9AM)}
    )
    tick()
    assert mail.sent == []
    assert queued_rows(db)[0]["last_error"] == "no longer relevant"


def test_a_late_window_taken_away_since_it_was_queued_is_skipped(db, clock, mail):
    sunday_midnight = datetime(2026, 10, 12, 8, 0, tzinfo=UTC)
    db.rows("assignments")[:] = [assignment(accept_until=sunday_midnight)]
    clock.wall = datetime(2026, 10, 11, 17, 0, tzinfo=UTC)
    run()
    db.rows("assignments")[0]["accept_until"] = None
    tick()
    assert mail.sent == []


def test_a_window_that_closed_before_it_was_sent_is_skipped(db, clock, mail):
    run()
    clock.wall = DUE_AT
    tick()
    assert mail.sent == []


def test_turning_the_setting_off_skips_what_is_still_queued(db, clock, mail, monkeypatch):
    run()
    monkeypatch.setattr(settings, "EMAIL_DEADLINE_REMINDERS", False)
    tick()
    assert mail.sent == []
    assert queued_rows(db)[0]["last_error"] == "turned off"


def test_a_reminder_queued_the_day_before_says_tonight_when_sent_on_the_day(db, clock):
    late_window_ends = datetime(2026, 10, 10, 18, 0, tzinfo=UTC)  # 10:00 AM Saturday
    db.rows("assignments")[:] = [assignment(accept_until=late_window_ends)]
    clock.wall = datetime(2026, 10, 9, 17, 0, tzinfo=UTC)  # 9:00 AM Friday
    assert run() == 1
    row = queued_rows(db)[0]
    assert row["payload"]["items"][0]["late_when"] == "tomorrow"

    clock.wall = datetime(2026, 10, 10, 8, 0, tzinfo=UTC)  # midnight: Saturday
    fresh = reminders.refresh(get_client(), row)
    assert fresh["items"][0]["late_when"] == "today"


def test_refresh_reads_the_batch_then_one_wave(db, clock):
    run()
    row = queued_rows(db)[0]
    db.reset_counter()
    reminders.refresh(get_client(), row)
    assert db.executes == 7
    assert tables_read(db)[0] == "email_outbox"


def test_a_row_without_a_batch_sends_its_own_item(db, clock):
    run()
    row = {**queued_rows(db)[0], "batch_id": None}
    db.reset_counter()
    assert reminders.refresh(get_client(), row) == {"items": [SAM_TSR_ITEM]}
    assert "email_outbox" not in tables_read(db)


def test_an_item_whose_link_names_no_assignment_is_dropped(db, clock):
    row = {
        "id": "r1",
        "user_id": SAM,
        "batch_id": None,
        "payload": {"items": [{**SAM_TSR_ITEM, "link": "https://app.example.com/app/home"}]},
    }
    assert reminders.refresh(get_client(), row) == Skip("no longer relevant")


def test_a_row_without_a_recipient_account_is_not_sent(db, clock):
    assert reminders.refresh(get_client(), {"id": "r1", "payload": {}}) == Skip(
        "no longer relevant"
    )
