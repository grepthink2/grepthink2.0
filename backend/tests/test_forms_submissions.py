"""A custom assignment in use: ``/api/assignments/{assignment_id}/form``, its ``submission`` and its
``submissions``.

A student reads the form and submits it, once per place; the class instructor reads who submitted what. The class
is ``tests/custom_forms_support.py``'s, its clock on the last day, before the deadline.
"""

from __future__ import annotations

import copy
import logging

import pytest
from fastapi import HTTPException

from app.assignments.controller import get_assignments_for_class
from app.core import authz
from app.forms import submissions
from app.forms.assignment_models import SubmitFormRequest
from app.forms.controller import FormVersionChanged
from tests.conftest import header_for
from tests.custom_forms_support import (
    ALPHA,
    BETA,
    BLOCKS,
    CLASS,
    CUSTOM,
    DELTA,
    DUE_AT,
    ELSEWHERE,
    FORM,
    GAMMA,
    IN_TIME,
    INSTR,
    LATE,
    MISSING,
    OTHER_INSTR,
    OUTSIDER,
    S1,
    S2,
    S3,
    S4,
    S5,
    TA,
    custom_db,
    leave,
    republish,
    seed_answer,
    seed_submission,
    the_assignment,
    the_form,
    unpublish_form,
)

SARA = {"user_id": S2, "name": "Sara X"}
SAM = {"user_id": S1, "name": "Sam X"}
SID = {"user_id": S3, "name": "Sid X"}


@pytest.fixture
def db(monkeypatch, clock, fixed_school, fresh_limits):
    clock(IN_TIME)
    fake = custom_db(fixed_school["id"])
    monkeypatch.setattr("app.core.db.service_client", fake, raising=False)
    return fake


@pytest.fixture
def team_db(db):
    """The same form, filled in one per team."""
    the_form(db)["filled_in_by"] = "team"
    return db


def refused(call, status: int, detail=None):
    with pytest.raises(HTTPException) as caught:
        call()
    assert caught.value.status_code == status, caught.value.detail
    if detail is not None:
        assert caught.value.detail == detail
    return caught.value.detail


def read(user=S1, assignment_id=CUSTOM) -> dict:
    return submissions.get_assignment_form(user, assignment_id)


def places(user=S1) -> dict:
    return {place["project_id"]: place for place in read(user)["places"]}


def said(done="Shipped it", mates=(S2,), **more) -> list[dict]:
    """The required answers for a place with ``mates``, and any other question by its block id."""
    rows = [{"block_id": "done", "value": done}]
    rows += [{"block_id": "mate", "subject_id": mate, "value": "Good work"} for mate in mates]
    return rows + [{"block_id": block_id, "value": value} for block_id, value in more.items()]


def submit(user=S1, team=ALPHA, answers=None, version=1) -> dict:
    body = SubmitFormRequest(
        project_id=team, version=version, answers=said() if answers is None else answers
    )
    return submissions.submit_form(user, CUSTOM, body)


def values(rows: list[dict]) -> dict:
    return {(row["block_id"], row["subject_id"]): row["value"] for row in rows}


def form_writes(db) -> list[str]:
    return [f"{q['table']}:{q['op']}" for q in db.writes() if q["table"] != "events"]


# -------------------------------------------------------- places, reading ----


def test_each_student_form_has_a_place_per_team_with_teammates_only(db):
    found = read()["places"]

    assert [(p["project_name"], p["people"]) for p in found] == [("Alpha", [SARA]), ("Beta", [SID])]
    assert found[0] == {
        "project_id": ALPHA,
        "project_name": "Alpha",
        "people": [SARA],
        "submitted_at": None,
        "updated_at": None,
        "submitted_by": None,
        "answers": [],
        "earlier": [],
    }


def test_a_student_on_no_team_has_one_place_with_nobody(db):
    (place,) = read(S4)["places"]
    assert (place["project_id"], place["project_name"], place["people"]) == (None, None, [])


def test_a_team_form_has_a_place_per_team_with_every_member_and_none_without_a_team(team_db):
    assert [(p["project_name"], p["people"]) for p in read()["places"]] == [
        ("Alpha", [SAM, SARA]),
        ("Beta", [SAM, SID]),
    ]
    out = read(S4)
    assert (out["places"], out["can_submit"]) == ([], True)


def test_a_classmate_with_no_name_is_not_shown_by_their_email(db):
    next(p for p in db.rows("profiles") if p["id"] == S2).update(first_name="", last_name=None)
    assert places()[ALPHA]["people"] == [{"user_id": S2, "name": "A teammate"}]


def test_the_read_follows_the_order_of_checks(db):
    refused(lambda: read(OUTSIDER, MISSING), 404, "Assignment not found")

    the_assignment(db).update(assignment_type="tsr", status="draft")
    refused(lambda: read(OUTSIDER), 400, "Assignment is not a custom form")

    the_assignment(db)["assignment_type"] = "custom"
    for user in (OUTSIDER, S1, TA):
        refused(lambda u=user: read(u), 400, "Assignment is not published")

    the_assignment(db)["status"] = "publish"
    refused(lambda: read(OUTSIDER), 403, authz.NOT_ENROLLED)
    refused(lambda: read(OTHER_INSTR), 403, authz.NOT_ENROLLED)


def test_a_form_never_published_is_not_there_for_a_student(db):
    unpublish_form(db)
    refused(read, 400, "Assignment is not published")
    refused(submit, 400, "Assignment is not published")
    refused(lambda: read(INSTR), 400, "Publish the form first")

    db.rows("forms").clear()
    refused(read, 400, "Assignment is not published")
    refused(lambda: read(INSTR), 400, "Publish the form first")


def test_a_closed_window_still_reads(db, clock):
    submit()
    clock(LATE)
    out = read()

    assert out["window"] == {
        "open_date": "2026-12-01",
        "close_date": "2026-12-10",
        "due_at": DUE_AT.isoformat(),
        "accept_until": None,
    }
    assert out["places"][0]["answers"]


def test_a_ta_and_the_instructor_read_it_with_no_place_and_cannot_submit(db):
    for user in (TA, INSTR):
        out = read(user)
        assert out["form"]["blocks"] == BLOCKS
        assert (out["can_submit"], out["places"]) == (False, [])
    assert read()["can_submit"] is True

    the_assignment(db)["status"] = "draft"  # the editor's "see it as a student"
    assert read(INSTR)["form"]["version"] == 1


def test_an_answers_role_is_none(db):
    submit()
    changed = copy.deepcopy(BLOCKS)
    changed[1]["kind"] = "long_answer"
    republish(db, changed)

    place = places()[ALPHA]
    row = submissions.list_submissions(INSTR, CUSTOM)["submissions"][0]
    for shown in (place, row):
        assert shown["answers"] and shown["earlier"]
        assert {a["role"] for a in shown["answers"] + shown["earlier"]} == {None}


def test_the_blocks_hold_only_reader_fields(db):
    # Nothing an assignment's form can hold; the read must not depend on that.
    stored = db.rows("form_versions")[0]["blocks"]
    stored[1].update(answered_by=["instructor"], team_note_md="secret", min=3)
    stored.append({"id": "ev", "kind": "evidence", "source": "burnup"})

    assert read()["form"] == {
        "id": FORM,
        "title": "Sponsor check-in",
        "version": 1,
        "filled_in_by": "each_student",
        "blocks": BLOCKS,
    }

    submit()
    republish(db, [{**BLOCKS[1], "kind": "long_answer"}])
    asked = {a["block_id"]: a["block"] for a in places()[ALPHA]["earlier"]}
    assert asked["done"] == BLOCKS[1]


def test_a_student_reads_only_their_own_answers(db):
    seed_answer(db, ALPHA, S2, "done", "Sara's own")
    seed_answer(db, ALPHA, S2, "mate", "About Sam", S1)
    seed_submission(db, ALPHA, S2, S2)

    assert "Sara's own" not in str(read()) and "About Sam" not in str(read())
    assert places()[ALPHA]["submitted_at"] is None
    assert values(places(S2)[ALPHA]["answers"]) == {
        ("done", None): "Sara's own",
        ("mate", S1): "About Sam",
    }


def test_a_team_form_shows_the_teams_shared_answers_and_who_submitted(team_db):
    seed_answer(team_db, ALPHA, None, "done", "Alpha's")
    seed_submission(team_db, ALPHA, None, S2)
    seed_answer(team_db, GAMMA, None, "done", "Gamma's")
    seed_submission(team_db, GAMMA, None, S5)

    alpha = places()[ALPHA]
    assert (values(alpha["answers"]), alpha["submitted_by"]) == ({("done", None): "Alpha's"}, SARA)
    assert "Gamma's" not in str(read())
    assert read(S4)["places"] == []


def test_who_submitted_is_named_after_they_left(team_db):
    seed_submission(team_db, ALPHA, None, S2)
    leave(team_db, S2, ALPHA)
    assert places()[ALPHA]["submitted_by"] == SARA

    team_db.rows("form_submissions")[0]["submitted_by"] = None  # their account was deleted
    assert places()[ALPHA]["submitted_by"] is None


def test_an_answer_from_an_earlier_version_comes_back_as_earlier(db):
    submit(answers=said(mood=4))
    changed = copy.deepcopy(BLOCKS)
    changed[1]["question"] = "What did you ship?"  # only reworded: the answer stays its own
    changed[3]["max"] = 10
    republish(db, changed)

    place = places()[ALPHA]
    assert values(place["answers"]) == {("done", None): "Shipped it", ("mate", S2): "Good work"}
    (earlier,) = place["earlier"]
    assert (earlier["block_id"], earlier["value"], earlier["version"]) == ("mood", 4, 1)
    assert (earlier["block"], earlier["subject_name"]) == (BLOCKS[3], None)


def test_an_answer_about_someone_who_left_is_an_earlier_one_with_their_name(db):
    submit()
    leave(db, S2, ALPHA)

    place = places()[ALPHA]
    assert (place["people"], values(place["answers"])) == ([], {("done", None): "Shipped it"})
    (earlier,) = place["earlier"]
    assert (earlier["subject_id"], earlier["subject_name"]) == (S2, "Sara X")

    again = submit(answers=said(mates=()))  # nobody to answer about, and it is not deleted
    assert again == places()[ALPHA]
    assert len(again["earlier"]) == 1


def test_a_student_who_left_a_team_no_longer_has_its_place(db):
    submit()
    leave(db, S1, ALPHA)
    assert list(places()) == [BETA]
    refused(submit, 403, "You are not on that team")


def test_someone_on_a_team_twice_is_one_person_with_one_place(db):
    for user in (S1, S2):
        db.rows("project_members").append({"id": f"x-{user}", "project_id": ALPHA, "user_id": user})

    assert [(p["project_name"], p["people"]) for p in read()["places"]] == [
        ("Alpha", [SARA]),
        ("Beta", [SID]),
    ]
    missing = submissions.list_submissions(INSTR, CUSTOM)["not_submitted"]
    assert [r["project_name"] for r in missing if r["user_id"] == S1] == ["Alpha", "Beta"]


def test_reading_stays_within_its_budget(db):
    submit()
    db.reset_counter()
    read()
    # the assignment, then the role, the version, the teams, the answers and the submissions
    assert db.executes == 6, db.trace()

    the_form(db)["filled_in_by"] = "team"
    db.reset_counter()
    read()
    # the assignment; the role, the version and the teams; answers and submissions of each of two teams
    assert db.executes == 8, db.trace()

    db.reset_counter()
    read(INSTR)
    assert db.executes == 2, db.trace()


# ----------------------------------------------------------------- submit ----


def test_a_student_submits_and_reads_it_back(db, client):
    body = {"project_id": ALPHA, "version": 1, "answers": said("  Shipped it ", mood=4, next="b")}
    url = f"/api/assignments/{CUSTOM}/form"
    res = client.put(f"{url}/submission", json=body, headers=header_for(sub=S1))

    assert res.status_code == 200, res.text
    place = res.json()
    assert values(place["answers"]) == {
        ("done", None): "Shipped it",
        ("mate", S2): "Good work",
        ("mood", None): 4,
        ("next", None): "b",
    }
    assert place["submitted_at"] == place["updated_at"] == IN_TIME.isoformat()
    assert place["submitted_by"] == SAM

    again = client.get(url, headers=header_for(sub=S1)).json()["places"]
    assert next(p for p in again if p["project_id"] == ALPHA) == place
    assert {
        (row["respondent_role"], row["respondent_id"], row["project_id"])
        for row in db.rows("form_answers")
    } == {("student", S1, ALPHA)}


def test_submit_follows_the_order_of_checks_and_the_window_is_last(db, clock):
    clock(LATE)
    refused(
        lambda: submissions.submit_form(
            OUTSIDER, MISSING, SubmitFormRequest(version=1, answers=[])
        ),
        404,
        "Assignment not found",
    )
    the_assignment(db).update(assignment_type="tsr", status="draft")
    refused(lambda: submit(OUTSIDER), 400, "Assignment is not a custom form")
    the_assignment(db)["assignment_type"] = "custom"
    refused(lambda: submit(OUTSIDER), 400, "Assignment is not published")
    the_assignment(db)["status"] = "publish"

    refused(lambda: submit(OUTSIDER), 403, authz.NOT_ENROLLED)
    refused(lambda: submit(S1, GAMMA), 403, "You are not on that team")
    refused(lambda: submit(S1, ELSEWHERE), 403, "You are not on that team")
    refused(lambda: submit(S1, ALPHA, version=9), 403, "This assignment is closed")
    assert db.writes() == []


def test_the_team_has_to_be_named(db):
    refused(lambda: submit(S1, None), 400, "Choose the team this is for")
    the_form(db)["filled_in_by"] = "team"
    refused(lambda: submit(S4, None), 400, "Choose the team this is for")
    refused(lambda: submit(S1, None), 400, "Choose the team this is for")


def test_a_required_question_left_empty_refuses_the_whole_submission(db):
    detail = refused(lambda: submit(answers=said("   ", mood=4)), 422)
    assert detail == [{"block_id": "done", "subject_id": None, "message": "Answer this question"}]
    assert db.writes() == []


def test_a_required_per_member_question_needs_every_teammate(team_db):
    detail = refused(lambda: submit(answers=said(mates=[S1])), 422)
    assert detail == [{"block_id": "mate", "subject_id": S2, "message": "Answer this question"}]
    assert refused(lambda: submit(answers=[]), 422) == [
        {"block_id": "done", "subject_id": None, "message": "Answer this question"},
        {"block_id": "mate", "subject_id": S1, "message": "Answer this question"},
        {"block_id": "mate", "subject_id": S2, "message": "Answer this question"},
    ]
    assert team_db.writes() == []


def test_a_student_with_no_team_is_not_asked_per_member_questions(db):
    place = submit(S4, None, said(mates=()))
    assert place["submitted_at"] and places(S4) == {None: place}


def test_what_does_not_fit_the_form_is_refused(db):
    question = "This form has no such question"
    subject = "An answer is about someone this question is not asked about"
    for extra, detail in [
        ({"block_id": "nope", "value": "x"}, question),
        ({"block_id": "thanks", "value": "x"}, question),
        ({"block_id": "mate", "subject_id": S3, "value": "x"}, subject),
        ({"block_id": "mate", "subject_id": S1, "value": "x"}, subject),
        ({"block_id": "mate", "value": "x"}, subject),
        ({"block_id": "mood", "subject_id": S2, "value": 3}, subject),
        ({"block_id": "done", "value": None}, "A question is answered twice"),
        ({"block_id": "mood", "value": 9}, "The answer is outside the range"),
        ({"block_id": "next", "value": ["a"]}, "The answer is one of the options"),
    ]:
        refused(lambda e=extra: submit(answers=[*said(), e]), 400, detail)
    assert db.writes() == []


def test_resubmitting_replaces_answers_and_deletes_what_was_left_out(db):
    submit(answers=said(mood=4, next="a"))
    place = submit(answers=said("Better", mood=None))  # mood sent empty, next left out

    assert values(place["answers"]) == {("done", None): "Better", ("mate", S2): "Good work"}
    assert values(db.rows("form_answers")) == values(place["answers"])
    assert places()[ALPHA] == place


def test_resubmitting_keeps_an_earlier_answer_until_its_question_is_answered(db):
    submit(answers=said(mood=4))
    changed = copy.deepcopy(BLOCKS)
    changed[3]["max"] = 10
    republish(db, changed)

    kept = submit(version=2)
    assert [a["value"] for a in kept["earlier"]] == [4]
    answered = submit(version=2, answers=said(mood=9))
    assert answered["earlier"] == []
    assert values(answered["answers"])[("mood", None)] == 9
    assert places()[ALPHA] == answered


def test_resubmitting_keeps_the_first_submitted_at(db, clock):
    submit()
    later = IN_TIME.replace(hour=22)
    clock(later)
    place = submit()
    assert (place["submitted_at"], place["updated_at"]) == (
        IN_TIME.isoformat(),
        later.isoformat(),
    )
    assert len(db.rows("form_submissions")) == 1


def test_a_submission_in_the_late_window_is_accepted_and_one_after_it_is_not(db, clock):
    the_assignment(db)["accept_until"] = LATE.isoformat()
    clock(DUE_AT)
    assert submit()["submitted_at"] == DUE_AT.isoformat()
    clock(LATE)
    refused(submit, 403, "This assignment is closed")


def test_two_teams_two_submissions(db):
    alpha = submit(S1, ALPHA)
    submit(S1, BETA, said("Beta's", mates=[S3]))
    submit(S1, BETA, said("Beta's, again", mates=[S3]))

    assert places()[ALPHA] == alpha
    assert values(places()[BETA]["answers"])[("done", None)] == "Beta's, again"
    assert {row["project_id"] for row in db.rows("form_submissions")} == {ALPHA, BETA}


def test_a_team_form_is_shared_and_the_last_to_submit_is_recorded(team_db):
    submit(S1, ALPHA, said("Sam's words", mates=[S1, S2]))
    submit(S2, ALPHA, said("Sara's words", mates=[S1, S2]))

    place = places(S1)[ALPHA]
    assert place == places(S2)[ALPHA]
    assert (values(place["answers"])[("done", None)], place["submitted_by"]) == (
        "Sara's words",
        SARA,
    )
    assert {(r["respondent_role"], r["respondent_id"]) for r in team_db.rows("form_answers")} == {
        ("team", None)
    }
    assert len(team_db.rows("form_submissions")) == 1


def test_a_stale_version_is_refused_and_writes_nothing(db, client):
    republish(db, BLOCKS)
    with pytest.raises(FormVersionChanged):
        submit(version=1)
    res = client.put(
        f"/api/assignments/{CUSTOM}/form/submission",
        json={"project_id": ALPHA, "version": 1, "answers": said()},
        headers=header_for(sub=S1),
    )
    assert (res.status_code, res.json()["code"]) == (409, "FORM_VERSION_CHANGED")
    assert db.writes() == []


def test_the_instructor_and_a_ta_cannot_submit(db):
    refused(lambda: submit(INSTR), 403, "Only students submit this")
    refused(lambda: submit(TA, DELTA), 403, "Only students submit this")


def test_an_event_with_ids_only(db, caplog):
    with caplog.at_level(logging.DEBUG):
        submit()
    (event,) = db.rows("events")
    assert {k: event[k] for k in ("kind", "actor_id", "class_id", "project_id", "meta")} == {
        "kind": "form_submitted",
        "actor_id": S1,
        "class_id": CLASS,
        "project_id": ALPHA,
        "meta": {"form_id": FORM, "assignment_id": CUSTOM},
    }
    assert "Shipped it" not in caplog.text and "Sara" not in caplog.text


def test_a_malformed_submission_repeats_nothing_and_logs_nothing(db, client, caplog):
    # Python's json reads NaN and half a surrogate pair, and cannot write either back into a response.
    answer = '{"value": "my secret ' + chr(92) + 'ud800"}'
    for body in (
        f'{{"project_id": "{ALPHA}", "version": 1, "answers": [{answer}]}}',
        '{"version": NaN, "answers": []}',
    ):
        res = client.put(
            f"/api/assignments/{CUSTOM}/form/submission", content=body, headers=header_for(sub=S1)
        )
        assert res.status_code == 422, res.text
        assert all("input" not in error for error in res.json()["detail"])
    assert "my secret" not in caplog.text


def test_submitting_is_limited_per_person(db, client):
    url = f"/api/assignments/{CUSTOM}/form/submission"
    mine = {"project_id": ALPHA, "version": 1, "answers": said()}

    spent = [client.put(url, json=mine, headers=header_for(sub=S1)).status_code for _ in range(31)]

    assert spent == [200] * 30 + [429]
    theirs = mine | {"answers": said(mates=[S1])}
    assert client.put(url, json=theirs, headers=header_for(sub=S2)).status_code == 200


def test_submit_is_three_writes_at_most(db):
    submit(answers=said(mood=4))
    db.reset_counter()
    submit()
    assert form_writes(db) == [
        "form_answers:delete",
        "form_answers:upsert",
        "form_submissions:upsert",
    ]
    # the assignment; the role, the teams and the version; the place's answers; its first submitted_at;
    # three writes and the event
    assert db.executes == 10, db.trace()


# ---------------------------------------------------- the instructor's read ----


def listing() -> dict:
    return submissions.list_submissions(INSTR, CUSTOM)


def test_one_row_per_submission_with_its_answers(db, client):
    submit(S2, ALPHA, said("Sara's", mates=[S1]))
    submit(S1, BETA, said("Sam's, Beta", mates=[S3]))
    submit(S1, ALPHA, said("Sam's, Alpha"))
    submit(S4, None, said("Sol's", mates=()))

    res = client.get(f"/api/assignments/{CUSTOM}/form/submissions", headers=header_for(sub=INSTR))
    assert res.status_code == 200, res.text
    out = res.json()
    assert out["form"]["blocks"] == BLOCKS
    assert [
        (row["project_name"], row["respondent"]["name"], row["answers"][0]["value"] is not None)
        for row in out["submissions"]
    ] == [
        ("Alpha", "Sam X", True),
        ("Alpha", "Sara X", True),
        ("Beta", "Sam X", True),
        (None, "Sol X", True),
    ]
    first = out["submissions"][0]
    assert values(first["answers"]) == {("done", None): "Sam's, Alpha", ("mate", S2): "Good work"}
    assert (first["people"], first["late"], first["version"]) == ([SARA], False, 1)


def test_who_has_not_submitted_counts_students_only(db):
    submit(S2, ALPHA, said(mates=[S1]))
    out = listing()

    assert {row["user_id"] for row in out["not_submitted"]} == {S1, S3, S4, S5}
    assert (out["submitted_count"], out["total_count"]) == (1, 5)
    assert out["not_submitted"][-1] == {
        "user_id": S4,
        "name": "Sol X",
        "project_id": None,
        "project_name": None,
    }
    in_list = get_assignments_for_class(INSTR, CLASS)[0]
    assert (in_list["form_submitted"], in_list["form_total"]) == (1, 5)


def test_a_student_who_joined_a_team_after_submitting_counts_and_has_a_place_left(db):
    submit(S4, None, said(mates=()))
    db.rows("project_members").append({"id": "m", "project_id": GAMMA, "user_id": S4})
    out = listing()
    assert (out["submitted_count"], len(out["submissions"])) == (1, 1)
    assert [r["project_name"] for r in out["not_submitted"] if r["user_id"] == S4] == ["Gamma"]


def test_a_student_on_two_teams_is_missing_once_per_team(db):
    def missing() -> list[str]:
        return [r["project_name"] for r in listing()["not_submitted"] if r["user_id"] == S1]

    assert missing() == ["Alpha", "Beta"]
    submit(S1, ALPHA)
    assert missing() == ["Beta"]


def test_a_team_form_lists_teams(team_db):
    submit(S1, BETA, said("Beta's", mates=[S1, S3]))
    out = listing()

    (row,) = out["submissions"]
    assert (row["project_name"], row["respondent"], row["people"]) == ("Beta", None, [SAM, SID])
    assert out["not_submitted"] == [  # Delta has no student on it
        {"project_id": ALPHA, "project_name": "Alpha"},
        {"project_id": GAMMA, "project_name": "Gamma"},
    ]
    assert (out["submitted_count"], out["total_count"]) == (1, 3)


def test_a_submission_survives_its_author_leaving_the_team(db):
    submit(S1, ALPHA)
    leave(db, S1, ALPHA)
    leave(db, S2, ALPHA)
    (row,) = listing()["submissions"]
    assert (row["project_name"], row["respondent"], row["people"]) == ("Alpha", SAM, [SARA])
    assert len(row["answers"]) == 2

    db.store["class_enrollments"] = [e for e in db.rows("class_enrollments") if e["user_id"] != S1]
    out = listing()
    assert out["submissions"][0]["respondent"] == SAM
    assert (out["submitted_count"], out["total_count"]) == (0, 4)


def test_a_teams_answers_stay_when_a_member_leaves(team_db):
    submit(S1, ALPHA, said("Alpha's", mates=[S1, S2]))
    leave(team_db, S1, ALPHA)
    assert values(places(S2)[ALPHA]["answers"])[("done", None)] == "Alpha's"
    assert ALPHA not in places(S1)
    assert len(listing()["submissions"]) == 1


def test_late_is_first_submitted_after_the_deadline(db, clock):
    the_assignment(db)["accept_until"] = LATE.isoformat()
    submit(S1, ALPHA)
    clock(DUE_AT)
    submit(S1, ALPHA)  # again, late: the first one counts
    submit(S2, ALPHA, said(mates=[S1]))
    assert {r["respondent"]["name"]: r["late"] for r in listing()["submissions"]} == {
        "Sam X": False,
        "Sara X": True,
    }

    the_assignment(db)["due_at"] = None
    assert not any(row["late"] for row in listing()["submissions"])


def test_only_the_class_instructor_reads_it(db):
    for user in (TA, S1, OTHER_INSTR, OUTSIDER):
        refused(
            lambda u=user: submissions.list_submissions(u, CUSTOM), 403, authz.NOT_CLASS_INSTRUCTOR
        )
    refused(lambda: submissions.list_submissions(INSTR, MISSING), 404, "Assignment not found")
    the_assignment(db)["assignment_type"] = "tsr"
    refused(listing, 400, "Assignment is not a custom form")


def test_a_draft_opens_with_empty_lists(db):
    the_assignment(db)["status"] = "draft"
    out = listing()
    assert (out["submissions"], out["not_submitted"], out["form"]["version"]) == ([], [], 1)

    unpublish_form(db)
    empty = {
        "form": None,
        "submissions": [],
        "not_submitted": [],
        "submitted_count": 0,
        "total_count": 0,
    }
    assert listing() == empty
    db.rows("forms").clear()
    assert listing() == empty


def test_the_instructor_reads_answers_of_an_earlier_version_as_they_were_asked(db):
    submit(answers=said(mood=4))
    changed = copy.deepcopy(BLOCKS)
    changed[3]["max"] = 10
    republish(db, changed)
    (row,) = listing()["submissions"]
    (earlier,) = row["earlier"]
    assert (earlier["value"], earlier["block"]["max"], row["version"]) == (4, 5, 1)


def test_the_read_stays_within_its_budget(db):
    submit(S1, ALPHA)
    submit(S2, ALPHA, said(mates=[S1]))
    db.reset_counter()
    listing()
    # the assignment, then the version, the class's people, the answers and the submissions
    assert db.executes == 5, db.trace()
