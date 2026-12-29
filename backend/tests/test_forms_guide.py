"""What students read before their final review, "How you'll be reviewed": ``GET /api/classes/{class_id}/review-guide``.

The form is the design's 115B sample."""

from __future__ import annotations

import json

import pytest
from fastapi import HTTPException

from app.forms import guide
from tests.conftest import header_for
from tests.forms_support import FormsFake, class_row, form_row, version_row
from tests.test_forms_blocks import question, sample

INSTR = "10000000-0000-4000-8000-000000000001"
TA = "20000000-0000-4000-8000-000000000001"
STUDENT = "30000000-0000-4000-8000-000000000001"
OUTSIDER = "40000000-0000-4000-8000-000000000001"
CLASS = "c0000000-0000-4000-8000-000000000001"
MISSING = "c0000000-0000-4000-8000-00000000dead"
FORM = "f0000000-0000-4000-8000-000000000001"

BLOCKS = sample("review_form_115b_draft")
NOTES = {b["id"]: b["team_note_md"] for b in BLOCKS if b.get("team_note_md")}
GUIDE = {
    "title": "Final review form",
    "sections": [
        {
            "title": "Demo",
            "items": [{"question": "Demo walkthrough", "note_md": NOTES["b-demo"]}],
        },
        {
            "title": "Code",
            "items": [{"question": "Testing & CI/CD", "note_md": NOTES["b-testing"]}],
        },
        {
            "title": "Sponsor",
            "items": [
                {
                    "question": "Did the product meet the sponsor's acceptance criteria?",
                    "note_md": NOTES["b-sponsor-criteria"],
                }
            ],
        },
    ],
}


@pytest.fixture
def db(monkeypatch):
    fake = FormsFake(
        classes=[class_row(CLASS, INSTR)],
        class_enrollments=[
            {"id": "e1", "class_id": CLASS, "user_id": TA, "enrollment_role": "ta"},
            {"id": "e2", "class_id": CLASS, "user_id": STUDENT, "enrollment_role": "student"},
        ],
        forms=[],
        form_versions=[],
        form_answers=[],
    )
    monkeypatch.setattr("app.core.db.service_client", fake, raising=False)
    return fake


def publish(db, blocks: list[dict], **columns) -> dict:
    db.rows("form_versions").append(version_row(FORM, 1, blocks))
    row = form_row(FORM, CLASS, published_version=1, **{"draft": blocks} | columns)
    db.rows("forms").append(row)
    return row


def plain(blocks: list[dict]) -> list[dict]:
    """The same form without a note for the team."""
    return [b | {"team_note_md": ""} if "team_note_md" in b else b for b in blocks]


def test_the_guide_holds_only_questions_that_have_a_note_under_their_section(db):
    publish(db, BLOCKS)
    assert guide.get_review_guide(STUDENT, CLASS) == {"guide": GUIDE}


def test_the_response_holds_nothing_else(db, client):
    publish(db, BLOCKS)
    db.rows("form_answers").append({"form_id": FORM, "block_id": "b-demo", "value": "It ran"})

    res = client.get(
        f"/api/classes/{CLASS}/review-guide", headers=header_for("ana@ucsc.edu", sub=STUDENT)
    )

    assert res.status_code == 200
    said = json.dumps(res.json())
    for word in ("guidelines", "answered_by", "placeholder", "evidence", "review_ta", "It ran"):
        assert word not in said
    hidden = [
        b[f] for b in BLOCKS for f in ("guidelines_md", "placeholder", "intro_md") if b.get(f)
    ]
    assert len(hidden) > 10
    assert not any(json.dumps(text)[1:-1] in said for text in hidden)


@pytest.mark.parametrize("case", ["no_form", "never_published", "switched_off", "no_note"])
def test_the_guide_is_none(db, case):
    if case == "never_published":
        db.rows("forms").append(form_row(FORM, CLASS, draft=BLOCKS))
    if case == "switched_off":
        publish(db, BLOCKS, team_page_on=False)
    if case == "no_note":
        publish(db, plain(BLOCKS))
    for user in (STUDENT, INSTR):
        assert guide.get_review_guide(user, CLASS) == {"guide": None}


def test_an_assignments_form_is_no_guide(db):
    publish(db, BLOCKS, use="assignment", assignment_id="a-1")
    assert guide.get_review_guide(STUDENT, CLASS) == {"guide": None}


def test_notes_written_since_the_last_publish_are_not_shown(db):
    publish(db, plain(BLOCKS), draft=BLOCKS)
    assert guide.get_review_guide(STUDENT, CLASS) == {"guide": None}


def test_switching_off_acts_at_once_on_a_published_form(db):
    publish(db, BLOCKS)
    assert guide.get_review_guide(STUDENT, CLASS)["guide"]
    db.rows("forms")[0]["team_page_on"] = False
    assert guide.get_review_guide(STUDENT, CLASS) == {"guide": None}


def test_a_student_a_ta_and_the_instructor_read_it_and_an_outsider_does_not(db):
    publish(db, BLOCKS)
    for user in (STUDENT, TA, INSTR):
        assert guide.get_review_guide(user, CLASS) == {"guide": GUIDE}
    for user, class_id, status in ((OUTSIDER, CLASS, 403), (STUDENT, MISSING, 404)):
        with pytest.raises(HTTPException) as caught:
            guide.get_review_guide(user, class_id)
        assert caught.value.status_code == status


def test_a_question_before_the_first_section_is_under_a_section_with_no_title():
    blocks = [question(id="b-first", team_note_md="Be on time"), *BLOCKS]
    found = guide.guide_of("Final review form", blocks)
    assert found["sections"] == [
        {"title": None, "items": [{"question": "How did it go?", "note_md": "Be on time"}]},
        *GUIDE["sections"],
    ]
