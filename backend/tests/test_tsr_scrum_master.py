"""Who answers a TSR's Scrum Master step: the team's scrum master when the TSR opened."""

from __future__ import annotations

from datetime import UTC, datetime
from zoneinfo import ZoneInfo

from app.tsr.scrum_master import tsr_bounds, tsr_scrum_master

ANA, BEN = "00000000-0000-4000-8000-00000000a001", "00000000-0000-4000-8000-00000000a002"
OPENS = datetime(2026, 10, 5, 8, tzinfo=UTC)  # midnight starting Oct 5 at UTC-8
CLOSES = datetime(2026, 10, 12, 8, tzinfo=UTC)


def _term(user: str, started_at: str, ended_at: str | None = None) -> dict:
    return {"user_id": user, "started_at": started_at, "ended_at": ended_at}


def test_the_holder_when_the_tsr_opened_keeps_it_after_handing_the_role_on():
    terms = [
        _term(ANA, "2026-09-01T17:00:00+00:00", "2026-10-07T17:00:00+00:00"),
        _term(BEN, "2026-10-07T17:00:00+00:00"),
    ]
    assert tsr_scrum_master(terms, OPENS, CLOSES) == ANA


def test_a_term_that_ended_as_the_tsr_opened_does_not_count():
    terms = [_term(ANA, "2026-09-01T17:00:00+00:00", "2026-10-05T08:00:00+00:00")]
    assert tsr_scrum_master(terms, OPENS, CLOSES) is None


def test_a_term_that_started_as_the_tsr_opened_counts():
    terms = [
        _term(ANA, "2026-09-01T17:00:00+00:00", "2026-10-05T08:00:00+00:00"),
        _term(BEN, "2026-10-05T08:00:00+00:00"),
    ]
    assert tsr_scrum_master(terms, OPENS, CLOSES) == BEN


def test_with_no_holder_at_opening_the_first_term_started_while_it_was_open_counts():
    terms = [
        _term(BEN, "2026-10-09T17:00:00+00:00"),
        _term(ANA, "2026-10-06T17:00:00+00:00", "2026-10-09T17:00:00+00:00"),
    ]
    assert tsr_scrum_master(terms, OPENS, CLOSES) == ANA


def test_a_term_started_once_the_tsr_closed_does_not_count():
    assert tsr_scrum_master([_term(ANA, "2026-10-12T08:00:00+00:00")], OPENS, CLOSES) is None


def test_a_tsr_that_never_closes_counts_any_later_term():
    assert tsr_scrum_master([_term(ANA, "2026-11-01T17:00:00+00:00")], OPENS, None) == ANA


def test_without_an_open_date_todays_holder_answers():
    terms = [
        _term(ANA, "2026-09-01T17:00:00+00:00", "2026-10-07T17:00:00+00:00"),
        _term(BEN, "2026-10-07T17:00:00+00:00"),
    ]
    assert tsr_scrum_master(terms, None, CLOSES) == BEN
    assert tsr_scrum_master(terms[:1], None, CLOSES) is None


def test_overlapping_terms_pick_the_one_that_started_last():
    terms = [_term(ANA, "2026-09-01T17:00:00+00:00"), _term(BEN, "2026-09-15T17:00:00+00:00")]
    assert tsr_scrum_master(terms, OPENS, CLOSES) == BEN
    assert tsr_scrum_master(terms, None, None) == BEN


def test_no_terms_mean_no_scrum_master():
    assert tsr_scrum_master([], OPENS, CLOSES) is None
    assert tsr_scrum_master([], None, None) is None


def test_the_window_opens_at_midnight_in_the_schools_zone_and_closes_at_the_late_window():
    tz = ZoneInfo("Etc/GMT+8")
    assignment = {"open_date": "2026-10-05", "due_at": "2026-10-12T08:00:00+00:00"}
    assert tsr_bounds({**assignment, "accept_until": None}, tz) == (OPENS, CLOSES)
    late = {**assignment, "accept_until": "2026-10-14T08:00:00Z"}
    assert tsr_bounds(late, tz) == (OPENS, datetime(2026, 10, 14, 8, tzinfo=UTC))
    assert tsr_bounds({"open_date": None, "due_at": None}, tz) == (None, None)
