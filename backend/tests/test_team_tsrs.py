"""One team's TSRs for staff (``GET /api/projects/{id}/tsrs``): the same part of each TSR as its
overview gives, to the same people."""

from __future__ import annotations

import datetime as dt

import pytest

from app.assignments.controller import TEAM_TSRS_DENIED
from app.core import authz
from tests.assignments_support import (
    A_DRAFT,
    A_FORM,
    A_TSR,
    INSTR,
    OTHER_INSTR,
    OUTSIDER,
    P1,
    P2,
    P3,
    S1,
    S2,
    S3,
    TA1,
)
from tests.tsr_staff_support import (
    A_ELSEWHERE,
    A_NEXT,
    A_TSR3,
    MISSING,
    NOW,
    S4,
    S5,
    TA2,
    TA3,
    answer,
    read_overview,
    read_team,
    staff_db,
)


@pytest.fixture
def db(monkeypatch, fixed_school, clock):
    fake = staff_db(fixed_school["id"])
    monkeypatch.setattr("app.core.db.service_client", fake)
    clock(NOW)
    return fake


def tsrs(client, user_id: str = INSTR, project_id: str = P1) -> dict[str, dict]:
    """The team's TSRs by assignment id, in the order they come."""
    res = read_team(client, user_id, project_id)
    assert res.status_code == 200, res.text
    return {part["assignment"]["id"]: part for part in res.json()["tsrs"]}


def assignment(db, assignment_id: str) -> dict:
    return next(a for a in db.rows("assignments") if a["id"] == assignment_id)


# ------------------------------------------------------------- the same part


@pytest.mark.parametrize(
    ("reader", "team"), [(INSTR, P1), (INSTR, P2), (INSTR, P3), (TA1, P1), (TA2, P2)]
)
def test_each_part_is_the_one_the_overview_gives(client, db, reader, team):
    parts = tsrs(client, reader, team)
    assert list(parts) == [A_TSR3, A_TSR]
    for aid, part in parts.items():
        overview = read_overview(client, reader, aid).json()
        [project] = [p for p in overview["projects"] if p["id"] == team]
        assert part == {
            "assignment": overview["assignment"],
            "scrum_master_id": project["scrum_master_id"],
            "entries": [e for e in overview["entries"] if e["project_id"] == team],
            "non_submitters": overview["non_submitters_by_project"].get(team, []),
        }


def test_a_part_has_the_team_s_answers_its_scrum_master_then_and_who_is_missing(client, db):
    parts = tsrs(client)
    assert {aid: part["scrum_master_id"] for aid, part in parts.items()} == {A_TSR3: S1, A_TSR: S2}
    assert {e["tsr_id"] for e in parts[A_TSR3]["entries"]} == {"t3-s1", "t3-s4"}
    assert {e["tsr_id"] for e in parts[A_TSR]["entries"]} == {"t-new", "t-s2", "t-s4", "t-s5"}
    assert parts[A_TSR3]["non_submitters"] == [{"id": S2, "name": "Dee O'Marsh"}]
    assert parts[A_TSR]["non_submitters"] == []


def test_the_read_costs_five_requests(client, db):
    assert read_team(client, INSTR).status_code == 200
    assert db.executes == 5, db.trace()


def test_every_row_is_read_past_the_row_cap(client, db):
    db.max_rows = 4  # P1 has seven rows
    parts = tsrs(client)
    assert sum(len(part["entries"]) for part in parts.values()) == 6
    assert db.trace().count("TSRs:select") == 2


def test_the_check_of_answers_is_off_as_it_ships(client, db):
    assert read_team(client, INSTR).json()["text_checks"] is False
    assert read_overview(client, INSTR).json()["text_checks"] is False


# ----------------------------------------------------------------------- who


@pytest.mark.parametrize(
    "reader",
    [TA2, TA3, S1, OUTSIDER, OTHER_INSTR, S3],
    ids=[
        "another team's TA",
        "a TA without teams",
        "a member",
        "an outsider",
        "another instructor",
        "a student who is an instructor elsewhere",
    ],
)
def test_nobody_else_reads_a_team_s_tsrs(client, db, reader):
    res = read_team(client, reader)
    assert res.status_code == 403
    assert res.json()["detail"] == TEAM_TSRS_DENIED
    assert "tsrs" not in res.json()


@pytest.mark.parametrize("now", ["student", None], ids=["a student now", "not enrolled now"])
def test_a_former_ta_who_is_still_the_team_s_assigned_ta_is_refused(client, db, now):
    enrollments = db.rows("class_enrollments")
    if now is None:
        enrollments[:] = [e for e in enrollments if e["user_id"] != TA1]
    else:
        next(e for e in enrollments if e["user_id"] == TA1)["enrollment_role"] = now
    res = read_team(client, TA1)
    assert (res.status_code, res.json()["detail"]) == (403, TEAM_TSRS_DENIED)


@pytest.mark.parametrize("reader", [INSTR, TA1, OUTSIDER])
def test_an_unknown_project_is_a_404(client, db, reader):
    res = read_team(client, reader, MISSING)
    assert (res.status_code, res.json()["detail"]) == (404, authz.PROJECT_NOT_FOUND)


def test_a_signed_out_reader_is_refused(client, db):
    assert client.get(f"/api/projects/{P1}/tsrs").status_code == 401


# --------------------------------------------------------------- which TSRs


def test_a_draft_an_unopened_tsr_and_other_assignments_are_left_out(client, db):
    # The class also has a draft, a TSR that opens in May, an interest form and a feedback form.
    assert list(tsrs(client)) == [A_TSR3, A_TSR]


@pytest.mark.parametrize(
    ("now", "opened"),
    [
        (dt.datetime(2026, 5, 1, 7, 59, 59, tzinfo=dt.UTC), False),
        (dt.datetime(2026, 5, 1, 8, 0, 0, tzinfo=dt.UTC), True),
        (dt.datetime(2026, 5, 1, 8, 0, 1, tzinfo=dt.UTC), True),
    ],
    ids=["a second before", "at midnight", "a second after"],
)
def test_a_tsr_is_listed_from_midnight_of_its_open_day(client, db, clock, now, opened):
    clock(now)  # the school is eight hours behind UTC all year
    assert list(tsrs(client)) == ([A_NEXT] if opened else []) + [A_TSR3, A_TSR]


def test_a_published_tsr_without_an_open_date_is_listed(client, db):
    assignment(db, A_NEXT)["open_date"] = None
    assert list(tsrs(client)) == [A_NEXT, A_TSR3, A_TSR]


def test_a_draft_the_team_has_answers_for_is_listed_for_that_team_only(client, db):
    db.rows("TSRs").append(answer("t-draft", S1, S2, assignment_id=A_DRAFT))
    parts = tsrs(client)
    assert list(parts) == [A_TSR3, A_DRAFT, A_TSR]  # by due date
    assert [e["tsr_id"] for e in parts[A_DRAFT]["entries"]] == ["t-draft"]
    assert list(tsrs(client, project_id=P2)) == [A_TSR3, A_TSR]


def test_an_unopened_tsr_the_team_has_answers_for_is_listed(client, db):
    db.rows("TSRs").append(answer("t-early", S1, S2, assignment_id=A_NEXT))
    assert list(tsrs(client)) == [A_NEXT, A_TSR3, A_TSR]


@pytest.mark.parametrize("elsewhere", [A_ELSEWHERE, A_FORM, None])
def test_answers_that_belong_to_no_tsr_of_the_class_are_left_out(client, db, elsewhere):
    db.rows("TSRs").append(answer("t-stray", S1, S2, assignment_id=elsewhere))
    parts = tsrs(client)
    assert list(parts) == [A_TSR3, A_TSR]
    assert "t-stray" not in {e["tsr_id"] for part in parts.values() for e in part["entries"]}


def test_the_newest_due_date_comes_first_and_none_comes_last(client, db):
    assignment(db, A_TSR)["due_at"] = "2026-02-20T00:00:00-08:00"  # now after TSR 3's
    assert list(tsrs(client)) == [A_TSR, A_TSR3]
    assignment(db, A_TSR)["due_at"] = None
    assert list(tsrs(client)) == [A_TSR3, A_TSR]


# ------------------------------------------------------------------- people


def test_someone_who_joined_after_the_due_date_is_missing_only_from_later_tsrs(client, db):
    db.rows("project_members").append(
        {
            "project_id": P1,
            "user_id": S3,
            "role": "member",
            "created_at": "2026-02-01T00:00:00+00:00",
        }
    )
    parts = tsrs(client)
    assert parts[A_TSR]["non_submitters"] == []
    assert [p["id"] for p in parts[A_TSR3]["non_submitters"]] == [S2, S3]


def test_someone_who_left_keeps_their_answers_and_is_not_missing(client, db):
    db.rows("project_members")[:] = [m for m in db.rows("project_members") if m["user_id"] != S2]
    parts = tsrs(client)
    assert parts[A_TSR3]["non_submitters"] == []
    written = {e["evaluator_id"]: e["evaluator_name"] for e in parts[A_TSR]["entries"]}
    assert (written[S2], written[S5]) == ("Dee O'Marsh", "Finn Grove")


def test_only_the_newest_row_of_a_pair_counts_and_each_tsr_keeps_its_own(client, db):
    # S1 wrote about S2 twice for TSR 1 (t-old, then t-new) and once for TSR 3.
    parts = tsrs(client)
    by_s1 = {
        aid: [e["tsr_id"] for e in part["entries"] if e["evaluator_id"] == S1]
        for aid, part in parts.items()
    }
    assert by_s1 == {A_TSR3: ["t3-s1"], A_TSR: ["t-new"]}


def test_someone_without_a_profile_has_an_empty_name(client, db):
    db.rows("profiles")[:] = [p for p in db.rows("profiles") if p["id"] not in (S2, S4)]
    part = tsrs(client)[A_TSR3]
    assert part["non_submitters"] == [{"id": S2, "name": ""}]
    assert {e["evaluator_name"] for e in part["entries"]} == {"José Núñez", ""}
