"""The answer store (``app.forms.answers``): one possible row per answer, what a write costs, and which
answers still belong to the form as it is now."""

from __future__ import annotations

import pytest

from app.forms import answers
from tests.forms_support import FormsFake, version_row

FORM = "f0000000-0000-4000-8000-000000000001"
OTHER_FORM = "f0000000-0000-4000-8000-000000000002"
TEAM = "b0000000-0000-4000-8000-000000000001"
TEAM2 = "b0000000-0000-4000-8000-000000000002"
S1 = "30000000-0000-4000-8000-000000000001"
S2 = "30000000-0000-4000-8000-000000000002"
TA = "20000000-0000-4000-8000-000000000001"
NOW = "2026-12-10T20:00:00+00:00"
LATER = "2026-12-11T20:00:00+00:00"


def row(block_id="b-1", *, role="review_ta", project=TEAM, by=None, about=None, value="x", v=1):
    return answers.answer_row(
        form_id=FORM,
        project_id=project,
        role=role,
        respondent_id=by,
        block_id=block_id,
        subject_id=about,
        value=value,
        version=v,
        updated_by=TA,
        now=NOW,
    )


def text(block_id: str, **fields) -> dict:
    return {
        "id": block_id,
        "kind": "long_answer",
        "question": "How?",
        "asked": "once",
        "answered_by": ["review_ta", "instructor"],
    } | fields


def score(block_id: str, high: int) -> dict:
    return text(block_id, kind="number", min=1, max=high, step=1)


def test_an_answer_has_one_possible_id():
    parts = {
        "form_id": FORM,
        "project_id": TEAM,
        "role": "student",
        "respondent_id": S1,
        "block_id": "b-1",
        "subject_id": S2,
    }
    first = answers.answer_id(**parts)

    assert answers.answer_id(**parts) == first
    changed = {
        "form_id": OTHER_FORM,
        "project_id": TEAM2,
        "role": "team",
        "respondent_id": S2,
        "block_id": "b-2",
        "subject_id": S1,
    }
    others = {answers.answer_id(**(parts | {key: value})) for key, value in changed.items()}
    others |= {answers.answer_id(**(parts | {key: None})) for key in ("project_id", "subject_id")}
    assert len(others) == 8 and first not in others
    assert answers.answer_id(**(parts | {"subject_id": None})) == answers.answer_id(
        **(parts | {"subject_id": ""})
    )


def test_the_ids_never_change():
    # Stored rows are found by these: another formula would orphan every one of them.
    assert (
        answers.answer_id(FORM, TEAM, "review_ta", None, "b-1", None)
        == "79889b55-7922-5d30-80c9-63bd88ed36ad"
    )
    assert answers.submission_id(FORM, TEAM, None) == "055eec1b-d040-5bd7-944b-9305bc1b43c6"


def test_writing_twice_leaves_one_row():
    db = FormsFake()

    answers.write_answers(db, upserts=[row(value="first")], delete_ids=[])
    answers.write_answers(db, upserts=[row(value="second")], delete_ids=[])

    assert [r["value"] for r in db.rows("form_answers")] == ["second"]


def test_a_cleared_answer_is_deleted():
    db = FormsFake(form_answers=[row("b-1"), row("b-2")])

    answers.write_answers(db, upserts=[], delete_ids=[row("b-1")["id"]])

    assert [r["block_id"] for r in db.rows("form_answers")] == ["b-2"]


def test_write_answers_is_at_most_two_round_trips():
    db = FormsFake(form_answers=[row(f"b-{n}") for n in range(5)])

    answers.write_answers(
        db,
        upserts=[row(f"c-{n}") for n in range(5)],
        delete_ids=[row(f"b-{n}")["id"] for n in range(5)],
    )
    assert db.executes == 2
    assert len(db.rows("form_answers")) == 5

    db.reset_counter()
    answers.write_answers(db, upserts=[], delete_ids=[])
    assert db.executes == 0


def test_read_answers_narrows_by_what_it_is_given():
    mine = row(role="student", project=None, by=S1)
    db = FormsFake(
        form_answers=[
            mine,
            row(role="student", by=S2),
            row(role="review_ta"),
            row(role="instructor", project=TEAM2),
            row() | {"id": "x", "form_id": OTHER_FORM},
        ]
    )

    assert len(answers.read_answers(db, FORM)) == 4
    assert answers.read_answers(db, FORM, project_id=None) == [mine]
    assert answers.read_answers(db, FORM, respondent_id=S1) == [mine]
    assert len(answers.read_answers(db, FORM, project_id=TEAM)) == 2
    assert len(answers.read_answers(db, FORM, roles=["review_ta", "instructor"])) == 2


def test_an_answer_is_current_while_its_block_answers_the_same_way():
    v1 = [text("reworded"), score("ranged", 5), text("removed"), text("reordered")]
    v2 = [
        text("reordered", answered_by=["instructor", "review_ta"]),
        text("reworded", question="How, exactly?"),
        score("ranged", 10),
        text("added"),
    ]
    db = FormsFake(form_versions=[version_row(FORM, 1, v1), version_row(FORM, 2, v2)])
    rows = [row(block["id"]) for block in v1] + [row("added", v=2)]

    by_version = answers.load_versions(db, FORM, {r["version"] for r in rows})
    current, earlier = answers.split_earlier(rows, by_version, v2)

    assert db.executes == 1
    assert [r["block_id"] for r in current] == ["reworded", "reordered", "added"]
    assert [(r["block_id"], r["block"]) for r in earlier] == [
        ("ranged", v1[1]),
        ("removed", v1[2]),
    ]


def test_no_version_to_load_costs_nothing():
    db = FormsFake()

    assert answers.load_versions(db, FORM, set()) == {}
    assert db.executes == 0


@pytest.mark.parametrize(
    ("role", "shown"),
    [
        ("review_ta", "review_ta"),
        ("meeting_ta", "meeting_ta"),
        ("instructor", "instructor"),
        ("student", None),
        ("team", None),
    ],
)
def test_an_answer_names_a_role_on_a_review_only(role, shown):
    stored = row(role=role, by=S1 if role == "student" else None, about=S2)

    assert answers.answer_out(stored) == {
        "block_id": "b-1",
        "role": shown,
        "subject_id": S2,
        "value": "x",
        "version": 1,
        "updated_by": TA,
        "updated_at": NOW,
    }


def test_counts_by_block_counts_respondents_not_rows():
    rows = [row("each", role="team", about=member) for member in (S1, S2, TA)]
    rows += [row("each", role="team", project=TEAM2, about=S1)]
    rows += [row("own", role="student", by=student) for student in (S1, S2)]
    rows += [row("both", role=role) for role in ("review_ta", "instructor")]

    assert answers.counts_by_block(rows) == {"each": 2, "own": 2, "both": 1}


def test_a_resubmission_keeps_the_first_submitted_at():
    db = FormsFake()
    place = {"form_id": FORM, "project_id": TEAM, "respondent_id": S1}

    first = answers.upsert_submission(db, **place, version=1, submitted_by=S1, now=NOW)
    second = answers.upsert_submission(db, **place, version=2, submitted_by=S1, now=LATER)

    assert (first["submitted_at"], first["updated_at"]) == (NOW, NOW)
    assert (second["submitted_at"], second["updated_at"], second["version"]) == (NOW, LATER, 2)
    assert len(db.rows("form_submissions")) == 1


def test_read_submissions_finds_a_place():
    db = FormsFake()
    for project, student in ((TEAM, S1), (None, S1), (TEAM, S2)):
        answers.upsert_submission(
            db,
            form_id=FORM,
            project_id=project,
            respondent_id=student,
            version=1,
            submitted_by=student,
            now=NOW,
        )

    assert len(answers.read_submissions(db, FORM)) == 3
    assert len(answers.read_submissions(db, FORM, respondent_id=S1)) == 2
    assert len(answers.read_submissions(db, FORM, respondent_id=S1, project_id=None)) == 1
