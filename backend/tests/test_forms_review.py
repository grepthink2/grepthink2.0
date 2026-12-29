"""A team's review form in use: ``/api/projects/{project_id}/review-form`` and its answers.

``TEAM`` (Ana and Ben) has a Meeting TA and a Review TA; ``OTHER_TA`` is a TA of the class with no part in
the team. ``OTHER_TEAM`` is in the same class. The form is the design's 115B sample with a question for the
Meeting TA, published as version 1. The clock reads Dec 10.
"""

from __future__ import annotations

import copy
from datetime import UTC, datetime

import pytest
from fastapi import HTTPException

from app.forms import review
from app.forms.answers import answer_row
from app.forms.review_models import SaveReviewAnswersRequest
from tests.conftest import header_for
from tests.forms_support import FormsFake, class_row, form_row, version_row
from tests.test_forms_blocks import question, sample

INSTR = "10000000-0000-4000-8000-000000000001"
MEETING_TA = "20000000-0000-4000-8000-000000000001"
REVIEW_TA = "20000000-0000-4000-8000-000000000002"
OTHER_TA = "20000000-0000-4000-8000-000000000003"
ANA = "30000000-0000-4000-8000-000000000001"
BEN = "30000000-0000-4000-8000-000000000002"
STUDENT = "30000000-0000-4000-8000-000000000003"  # enrolled, on the other team
GONE = "30000000-0000-4000-8000-000000000009"  # left the team
OUTSIDER = "40000000-0000-4000-8000-000000000001"
CLASS = "c0000000-0000-4000-8000-000000000001"
TEAM = "b0000000-0000-4000-8000-000000000001"
OTHER_TEAM = "b0000000-0000-4000-8000-000000000002"
MISSING = "b0000000-0000-4000-8000-00000000dead"
FORM = "f0000000-0000-4000-8000-000000000001"
NOW = datetime(2026, 12, 10, 20, tzinfo=UTC)
BEFORE = "2026-12-01T18:00:00+00:00"

WHO = {
    "instructor": INSTR,
    "meeting_ta": MEETING_TA,
    "review_ta": REVIEW_TA,
    "other_ta": OTHER_TA,
    "student_on_team": ANA,
    "student": STUDENT,
    "outsider": OUTSIDER,
}
NAMES = {
    MEETING_TA: ("Mia", "Tran"),
    REVIEW_TA: ("Raj", "Rao"),
    ANA: ("Ana", "Diaz"),
    BEN: ("Ben", "Ito"),
    STUDENT: ("Sam", "Lee"),
    GONE: ("Gil", "Poe"),
}

ATTENDANCE_NOTE = question(id="b-attendance-note", answered_by=["meeting_ta"])
SHARED = question(id="b-shared", answered_by=["review_ta", "instructor"])
FORM_V1 = [*sample("review_form_115b_draft"), ATTENDANCE_NOTE, SHARED]


@pytest.fixture
def db(monkeypatch, clock, fresh_limits):
    clock(NOW)
    fake = FormsFake(
        classes=[class_row(CLASS, INSTR)],
        class_enrollments=[
            {"id": f"e{n}", "class_id": CLASS, "user_id": user, "enrollment_role": role}
            for n, (user, role) in enumerate(
                [
                    (MEETING_TA, "ta"),
                    (REVIEW_TA, "ta"),
                    (OTHER_TA, "ta"),
                    (ANA, "student"),
                    (BEN, "student"),
                    (STUDENT, "student"),
                    (GONE, "student"),
                ]
            )
        ],
        projects=[
            {"id": TEAM, "class_id": CLASS, "name": "Tidepool", "assigned_ta_id": MEETING_TA},
            {"id": OTHER_TEAM, "class_id": CLASS, "name": "Kelp", "assigned_ta_id": OTHER_TA},
        ],
        project_members=[
            {"id": "m1", "project_id": TEAM, "user_id": BEN, "role": "member"},
            {"id": "m2", "project_id": TEAM, "user_id": ANA, "role": None},
            {"id": "m3", "project_id": OTHER_TEAM, "user_id": STUDENT, "role": "owner"},
        ],
        project_review_tas=[{"id": "r1", "project_id": TEAM, "user_id": REVIEW_TA}],
        profiles=[
            {"id": user, "first_name": first, "last_name": last, "email": f"{first}@ucsc.edu"}
            for user, (first, last) in NAMES.items()
        ],
        forms=[],
        form_versions=[],
        form_answers=[],
        events=[],
    )
    fake.relations |= {
        ("projects", "classes"): ("class_id", "id", False),
    }
    monkeypatch.setattr("app.core.db.service_client", fake, raising=False)
    return fake


def publish(db, *versions: list[dict], **columns) -> None:
    """The class's review form, with ``versions`` published one after the other."""
    for number, blocks in enumerate(versions, start=1):
        db.rows("form_versions").append(version_row(FORM, number, blocks))
    db.rows("forms").append(
        form_row(FORM, CLASS, published_version=len(versions) or None, **columns)
    )


def answered(db, block_id, value, *, role="review_ta", subject=None, version=1, team=TEAM) -> dict:
    row = answer_row(
        form_id=FORM,
        project_id=team,
        role=role,
        respondent_id=None,
        block_id=block_id,
        subject_id=subject,
        value=value,
        version=version,
        updated_by=REVIEW_TA,
        now=BEFORE,
    )
    db.rows("form_answers").append(row)
    return row


def edited(blocks: list[dict], block_id: str, **fields) -> list[dict]:
    return [b | fields if b["id"] == block_id else b for b in copy.deepcopy(blocks)]


def without(blocks: list[dict], block_id: str) -> list[dict]:
    return [b for b in copy.deepcopy(blocks) if b["id"] != block_id]


def block(block_id: str, blocks: list[dict] = FORM_V1) -> dict:
    return next(b for b in blocks if b["id"] == block_id)


def values(rows: list[dict]) -> dict[tuple, object]:
    return {(r["block_id"], r["role"], r["subject_id"]): r["value"] for r in rows}


def refused(call, status: int, detail: str | None = None) -> HTTPException:
    with pytest.raises(HTTPException) as caught:
        call()
    assert caught.value.status_code == status
    if detail is not None:
        assert caught.value.detail == detail
    return caught.value


# ----------------------------------------------------------------- reading ----


def test_a_class_with_no_published_form_answers_form_none(db):
    nothing = {
        "form": None,
        "viewer_role": "instructor",
        "people": [
            {"user_id": ANA, "name": "Ana Diaz", "on_team": True},
            {"user_id": BEN, "name": "Ben Ito", "on_team": True},
        ],
        "answers": [],
        "earlier": [],
    }
    assert review.get_review_form(INSTR, TEAM) == nothing

    db.rows("forms").append(form_row(FORM, CLASS, draft=FORM_V1))  # never published
    assert review.get_review_form(INSTR, TEAM) == nothing


def test_an_assignments_form_is_not_the_review_form(db):
    db.rows("form_versions").append(version_row(FORM, 1, [question()]))
    db.rows("forms").append(
        form_row(FORM, CLASS, use="assignment", assignment_id="a-1", published_version=1)
    )
    assert review.get_review_form(INSTR, TEAM)["form"] is None


def test_the_form_is_the_published_version_not_the_draft(db):
    second = edited(FORM_V1, "b-demo", question="The demo")
    publish(db, FORM_V1, second, draft=[question(id="b-new")], title="Final review, 115B")

    found = review.get_review_form(REVIEW_TA, TEAM)

    assert found["form"] == {
        "id": FORM,
        "title": "Final review, 115B",
        "version": 2,
        "blocks": second,
    }


@pytest.mark.parametrize(
    ("who", "role"),
    [
        ("instructor", "instructor"),
        ("meeting_ta", "meeting_ta"),
        ("review_ta", "review_ta"),
        ("other_ta", "ta"),
    ],
)
def test_each_staff_viewer_reads_every_roles_answers(db, client, who, role):
    publish(db, FORM_V1)
    answered(db, "b-demo", "It ran")
    answered(db, "b-attendance-note", "Always there", role="meeting_ta")
    answered(db, "b-sponsor-satisfaction", 4, role="instructor")
    answered(db, "b-contrib-member", "The API", subject=ANA)

    res = client.get(
        f"/api/projects/{TEAM}/review-form", headers=header_for("x@ucsc.edu", sub=WHO[who])
    )

    assert res.status_code == 200
    found = res.json()
    assert found["viewer_role"] == role
    assert values(found["answers"]) == {
        ("b-demo", "review_ta", None): "It ran",
        ("b-attendance-note", "meeting_ta", None): "Always there",
        ("b-sponsor-satisfaction", "instructor", None): 4,
        ("b-contrib-member", "review_ta", ANA): "The API",
    }
    assert found["earlier"] == []


@pytest.mark.parametrize("who", ["student_on_team", "student", "outsider"])
def test_others_are_refused(db, who):
    publish(db, FORM_V1)
    refused(
        lambda: review.get_review_form(WHO[who], TEAM),
        403,
        "Only the instructor or class TAs can access final-review details",
    )
    assert "form_answers" not in {q["table"] for q in db.queries}


def test_a_team_that_does_not_exist_is_404(db):
    refused(lambda: review.get_review_form(INSTR, MISSING), 404, "Project not found")


def test_answers_of_another_team_are_never_returned(db):
    publish(db, FORM_V1)
    answered(db, "b-demo", "Theirs", team=OTHER_TEAM)
    answered(db, "b-contrib-member", "Theirs", subject=STUDENT, team=OTHER_TEAM)

    found = review.get_review_form(INSTR, TEAM)

    assert found["answers"] == found["earlier"] == []
    assert [p["user_id"] for p in found["people"]] == [ANA, BEN]


def test_an_answer_given_before_a_range_changed_is_earlier_with_its_old_block(db):
    second = edited(FORM_V1, "b-sponsor-satisfaction", max=10)
    publish(db, FORM_V1, second)
    row = answered(db, "b-sponsor-satisfaction", 4, role="instructor")
    before = copy.deepcopy(db.store)

    found = review.get_review_form(INSTR, TEAM)

    assert found["answers"] == []
    assert found["earlier"] == [
        {
            "block_id": "b-sponsor-satisfaction",
            "role": "instructor",
            "subject_id": None,
            "value": 4,
            "version": 1,
            "updated_by": row["updated_by"],
            "updated_at": BEFORE,
            "block": block("b-sponsor-satisfaction"),
        }
    ]
    assert db.store == before  # reading rewrites nothing


def test_an_answer_to_a_removed_question_is_earlier(db):
    publish(db, FORM_V1, without(FORM_V1, "b-demo"))
    answered(db, "b-demo", "It ran")
    answered(db, "b-testing", "Good")

    found = review.get_review_form(INSTR, TEAM)

    assert values(found["answers"]) == {("b-testing", "review_ta", None): "Good"}
    assert [(e["value"], e["block"]) for e in found["earlier"]] == [("It ran", block("b-demo"))]


def test_a_reworded_question_keeps_its_answer_current(db):
    publish(
        db, FORM_V1, edited(FORM_V1, "b-demo", question="The demo", guidelines_md="Look closely")
    )
    answered(db, "b-demo", "It ran")

    found = review.get_review_form(INSTR, TEAM)

    assert values(found["answers"]) == {("b-demo", "review_ta", None): "It ran"}
    assert found["earlier"] == []


def test_an_answer_about_someone_who_left_is_earlier_and_they_are_named_in_people(db):
    publish(db, FORM_V1)
    answered(db, "b-contrib-member", "The API", subject=GONE)
    answered(db, "b-contrib-member", "The UI", subject=BEN)

    found = review.get_review_form(INSTR, TEAM)

    assert values(found["answers"]) == {("b-contrib-member", "review_ta", BEN): "The UI"}
    assert [(e["subject_id"], e["block"]) for e in found["earlier"]] == [
        (GONE, block("b-contrib-member"))
    ]
    assert found["people"] == [
        {"user_id": ANA, "name": "Ana Diaz", "on_team": True},
        {"user_id": BEN, "name": "Ben Ito", "on_team": True},
        {"user_id": GONE, "name": "Gil Poe", "on_team": False},
    ]


def test_reading_stays_within_its_budget(db):
    publish(db, FORM_V1, without(FORM_V1, "b-demo"))
    answered(db, "b-testing", "Good", version=2)
    review.get_review_form(REVIEW_TA, TEAM)
    # The team, then who they are, the members and the form, then its blocks and answers, then names.
    assert db.executes == 8

    db.reset_counter()
    answered(db, "b-demo", "It ran")
    review.get_review_form(REVIEW_TA, TEAM)
    assert db.executes == 9  # and the version an earlier answer was given under
    assert db.writes() == []


# ------------------------------------------------------------------ saving ----


def answer(block_id: str, value, *, role="review_ta", subject=None) -> dict:
    return {"block_id": block_id, "role": role, "subject_id": subject, "value": value}


def save(user: str, *given: dict, version: int = 1) -> dict:
    data = SaveReviewAnswersRequest(version=version, answers=list(given))
    return review.save_review_answers(user, TEAM, data)


def refuses(db, status: int, detail: str, user: str, *given: dict, version: int = 1):
    """The save is refused and nothing was written."""
    before = copy.deepcopy(db.store)
    error = refused(lambda: save(user, *given, version=version), status, detail)
    assert db.writes() == []
    assert db.store == before
    return error


NOT_YOUR_ROLE = "You cannot answer as that role on this team"


def test_the_review_ta_saves_a_once_answer_and_a_per_member_answer(db, client):
    publish(db, FORM_V1)
    res = client.put(
        f"/api/projects/{TEAM}/review-form/answers",
        json={
            "version": 1,
            "answers": [
                answer("b-demo", " It ran "),
                answer("b-contrib-member", "UI", subject=BEN),
            ],
        },
        headers=header_for("raj@ucsc.edu", sub=REVIEW_TA),
    )

    assert res.status_code == 200
    assert values(res.json()["answers"]) == {
        ("b-demo", "review_ta", None): "It ran",
        ("b-contrib-member", "review_ta", BEN): "UI",
    }
    assert {(a["version"], a["updated_by"]) for a in res.json()["answers"]} == {(1, REVIEW_TA)}
    assert {(r["project_id"], r["respondent_id"]) for r in db.rows("form_answers")} == {
        (TEAM, None)
    }
    assert db.rows("events") == []


def test_the_meeting_ta_saves_only_as_meeting_ta(db):
    publish(db, FORM_V1)
    refuses(db, 403, NOT_YOUR_ROLE, MEETING_TA, answer("b-demo", "x"))
    refuses(
        db, 403, NOT_YOUR_ROLE, MEETING_TA, answer("b-sponsor-satisfaction", 4, role="instructor")
    )

    saved = save(MEETING_TA, answer("b-attendance-note", "Always there", role="meeting_ta"))

    assert values(saved["answers"]) == {("b-attendance-note", "meeting_ta", None): "Always there"}


def test_the_review_ta_saves_only_as_review_ta(db):
    publish(db, FORM_V1)
    refuses(db, 403, NOT_YOUR_ROLE, REVIEW_TA, answer("b-attendance-note", "x", role="meeting_ta"))
    refuses(db, 403, NOT_YOUR_ROLE, REVIEW_TA, answer("b-shared", "x", role="instructor"))


def test_the_instructor_saves_as_any_role(db):
    publish(db, FORM_V1)
    saved = save(
        INSTR,
        answer("b-demo", "It ran"),
        answer("b-attendance-note", "Always there", role="meeting_ta"),
        answer("b-sponsor-satisfaction", 4, role="instructor"),
    )
    assert {a["role"] for a in saved["answers"]} == {"review_ta", "meeting_ta", "instructor"}
    assert {a["updated_by"] for a in saved["answers"]} == {INSTR}


def test_another_class_ta_saves_nothing(db):
    publish(db, FORM_V1)
    for block_id, role in (
        ("b-demo", "review_ta"),
        ("b-attendance-note", "meeting_ta"),
        ("b-shared", "instructor"),
    ):
        refuses(db, 403, NOT_YOUR_ROLE, OTHER_TA, answer(block_id, "x", role=role))


@pytest.mark.parametrize("who", ["student_on_team", "student", "outsider"])
def test_nobody_else_saves(db, who):
    publish(db, FORM_V1)
    refuses(
        db,
        403,
        "Only the instructor or class TAs can access final-review details",
        WHO[who],
        answer("b-demo", "x"),
    )


def test_a_released_review_ta_is_refused(db):
    publish(db, FORM_V1)
    assert review.get_review_form(REVIEW_TA, TEAM)["viewer_role"] == "review_ta"
    db.store["project_review_tas"] = []
    db.reset_counter()
    refuses(db, 403, NOT_YOUR_ROLE, REVIEW_TA, answer("b-demo", "x"))


def test_a_meeting_ta_who_is_no_longer_a_class_ta_is_refused(db):
    publish(db, FORM_V1)
    db.rows("class_enrollments")[0]["enrollment_role"] = "student"
    refuses(
        db,
        403,
        "Only the instructor or class TAs can access final-review details",
        MEETING_TA,
        answer("b-attendance-note", "x", role="meeting_ta"),
    )


def test_a_role_the_block_does_not_name_is_refused(db):
    publish(db, FORM_V1)
    refuses(
        db,
        400,
        "That role does not answer this question",
        INSTR,
        answer("b-demo", "x", role="instructor"),
    )


def test_a_block_that_is_not_a_question_of_the_form_is_refused(db):
    publish(db, FORM_V1, draft=[*FORM_V1, question(id="b-new")])
    refuses(db, 400, "That question is not in the form", REVIEW_TA, answer("b-new", "x"))
    for block_id in ("s-demo", "t-sponsor", "e-repos"):
        refuses(db, 400, "That block takes no answer", REVIEW_TA, answer(block_id, "x"))


@pytest.mark.parametrize("subject", [GONE, STUDENT, REVIEW_TA])
def test_a_subject_who_is_not_on_the_team_is_refused(db, subject):
    publish(db, FORM_V1)
    refuses(
        db,
        400,
        "Answer this question for a member of the team",
        REVIEW_TA,
        answer("b-contrib-member", "x", subject=subject),
    )


def test_a_once_question_takes_no_subject_and_a_per_member_one_needs_one(db):
    publish(db, FORM_V1)
    refuses(
        db,
        400,
        "Answer this question once for the team",
        REVIEW_TA,
        answer("b-demo", "x", subject=ANA),
    )
    refuses(
        db,
        400,
        "Answer this question for a member of the team",
        REVIEW_TA,
        answer("b-contrib-member", "x"),
    )


def test_a_value_off_the_range_is_refused_with_its_message(db):
    publish(db, FORM_V1)
    given = answer("b-sponsor-satisfaction", 6, role="instructor")
    refuses(db, 400, "The answer is outside the range", INSTR, given)


def test_one_bad_answer_refuses_the_whole_save(db):
    publish(db, FORM_V1)
    answered(db, "b-demo", "It ran")
    refuses(
        db,
        400,
        "The answer is one of the options",
        REVIEW_TA,
        answer("b-demo", None),
        answer("b-testing", "Good"),
        answer("b-contrib-member", "UI", subject=BEN),
        answer("b-sponsor-criteria", "o-maybe"),
    )


@pytest.mark.parametrize("empty", [None, "", "  ", []])
def test_null_clears_an_answer(db, empty):
    publish(db, FORM_V1)
    answered(db, "b-demo", "It ran")
    answered(db, "b-testing", "Good")
    answered(db, "b-demo", "Theirs", team=OTHER_TEAM)

    saved = save(REVIEW_TA, answer("b-demo", empty))

    assert values(saved["answers"]) == {("b-testing", "review_ta", None): "Good"}
    assert sorted(r["value"] for r in db.rows("form_answers")) == ["Good", "Theirs"]


def test_a_stale_version_is_refused(db, client):
    publish(db, FORM_V1, without(FORM_V1, "b-demo"))
    error = refuses(
        db, 409, "The form changed. Reload it to go on.", REVIEW_TA, answer("b-demo", "x")
    )
    assert error.code == "FORM_VERSION_CHANGED"

    res = client.put(
        f"/api/projects/{TEAM}/review-form/answers",
        json={"version": 1, "answers": [answer("b-testing", "x")]},
        headers=header_for("raj@ucsc.edu", sub=REVIEW_TA),
    )
    assert (res.status_code, res.json()["code"]) == (409, "FORM_VERSION_CHANGED")
    assert db.rows("form_answers") == []


def test_a_class_with_no_published_form_takes_no_answer(db):
    detail = "This class has no published review form"
    refuses(db, 409, detail, INSTR, answer("b-demo", "x"))
    db.rows("forms").append(form_row(FORM, CLASS, draft=FORM_V1))
    db.reset_counter()
    refuses(db, 409, detail, INSTR, answer("b-demo", "x"))


def test_two_people_saving_different_answers_keep_both(db):
    publish(db, FORM_V1)
    save(REVIEW_TA, answer("b-shared", "Raj's"))
    saved = save(INSTR, answer("b-shared", "The instructor's", role="instructor"))

    assert values(saved["answers"]) == {
        ("b-shared", "review_ta", None): "Raj's",
        ("b-shared", "instructor", None): "The instructor's",
    }


def test_saving_again_under_a_new_version_replaces_the_earlier_answer(db):
    publish(db, FORM_V1, edited(FORM_V1, "b-sponsor-satisfaction", max=10))
    answered(db, "b-sponsor-satisfaction", 4, role="instructor")

    save(INSTR, answer("b-sponsor-satisfaction", 9, role="instructor"), version=2)

    [row] = db.rows("form_answers")
    assert (row["value"], row["version"], row["updated_at"]) == (9, 2, NOW.isoformat())
    found = review.get_review_form(INSTR, TEAM)
    assert (len(found["answers"]), found["earlier"]) == (1, [])


def test_a_saves_answer_leaves_out_the_earlier_ones(db):
    publish(db, FORM_V1, without(FORM_V1, "b-demo"))
    answered(db, "b-demo", "It ran")
    answered(db, "b-contrib-member", "The API", subject=GONE)

    saved = save(REVIEW_TA, answer("b-testing", "Good"), version=2)

    assert values(saved["answers"]) == {("b-testing", "review_ta", None): "Good"}


def test_required_is_not_enforced(db):
    publish(db, FORM_V1)
    assert block("b-demo")["required"]
    save(REVIEW_TA, answer("b-testing", "Good"))
    assert [r["block_id"] for r in db.rows("form_answers")] == ["b-testing"]


def test_a_save_is_two_writes_at_most(db):
    publish(db, FORM_V1)
    answered(db, "b-demo", "It ran")
    answered(db, "b-comments", "None")

    save(
        REVIEW_TA,
        answer("b-demo", None),
        answer("b-comments", None),
        answer("b-testing", "Good"),
        answer("b-contrib-member", "API", subject=ANA),
        answer("b-contrib-member", "UI", subject=BEN),
    )

    assert [q["op"] for q in db.writes()] == ["delete", "upsert"]
    assert db.executes == 9


def test_the_same_block_role_subject_twice_in_one_body_is_refused(db):
    publish(db, FORM_V1)
    refuses(db, 400, "Each answer once", REVIEW_TA, answer("b-demo", "a"), answer("b-demo", None))
    refuses(
        db,
        400,
        "Each answer once",
        REVIEW_TA,
        answer("b-contrib-member", "a", subject=ANA),
        answer("b-contrib-member", "b", subject=ANA.upper()),
    )


@pytest.mark.parametrize(
    "body",
    [
        {"version": 1, "answers": []},
        {"version": 1, "answers": [answer("b-demo", "x")] * 201},
        {"version": 1, "answers": [answer("b-demo", "x", role="home")]},
        {"answers": [answer("b-demo", "x")]},
    ],
)
def test_a_body_of_another_shape_is_422(db, client, body):
    publish(db, FORM_V1)
    res = client.put(
        f"/api/projects/{TEAM}/review-form/answers",
        json=body,
        headers=header_for("raj@ucsc.edu", sub=REVIEW_TA),
    )
    assert res.status_code == 422
    assert db.writes() == []


def test_saving_is_limited_per_person(db, client):
    publish(db, FORM_V1)

    def put(user: str) -> int:
        return client.put(
            f"/api/projects/{TEAM}/review-form/answers",
            json={"version": 1, "answers": [answer("b-shared", "x")]},
            headers=header_for("x@ucsc.edu", sub=user),
        ).status_code

    assert [put(REVIEW_TA) for _ in range(31)] == [200] * 30 + [429]
    assert put(INSTR) == 200
