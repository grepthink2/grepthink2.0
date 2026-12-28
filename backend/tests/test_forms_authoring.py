"""Authoring forms: ``/api/classes/{class_id}/forms``, ``form-starts`` and ``/api/forms/{form_id}``.

The class instructor builds a form in its draft; nobody else reads or writes one here.

``CLASS`` has three teams, two students and a TA; its instructor also has ``PAST_CLASS``. ``OTHER_CLASS`` is
another instructor's. The clock reads Dec 10.
"""

from __future__ import annotations

import copy
from datetime import UTC, datetime

import pytest
from fastapi import HTTPException

from app.core import authz
from app.forms import blocks as rules
from app.forms import controller
from app.forms.answers import answer_row
from app.forms.models import (
    CreateFormRequest,
    DiscardRequest,
    PatchFormRequest,
    PublishFormRequest,
    SaveDraftRequest,
)
from app.forms.templates import TEMPLATES
from tests.conftest import header_for
from tests.forms_support import FormsFake, class_row, form_row, version_row
from tests.test_forms_blocks import SAMPLE, question, sample

INSTR = "10000000-0000-4000-8000-000000000001"
OTHER_INSTR = "10000000-0000-4000-8000-000000000002"
TA = "20000000-0000-4000-8000-000000000001"
S1 = "30000000-0000-4000-8000-000000000001"
S2 = "30000000-0000-4000-8000-000000000002"
GONE = "30000000-0000-4000-8000-000000000009"  # answered, then left the class
OUTSIDER = "40000000-0000-4000-8000-000000000001"
CLASS = "c0000000-0000-4000-8000-000000000001"
PAST_CLASS = "c0000000-0000-4000-8000-000000000002"
OTHER_CLASS = "c0000000-0000-4000-8000-000000000003"
TEAMS = [f"b0000000-0000-4000-8000-00000000000{n}" for n in (1, 2, 3)]
OTHER_TEAM = "b0000000-0000-4000-8000-000000000009"
CUSTOM = "a0000000-0000-4000-8000-000000000001"
TSR = "a0000000-0000-4000-8000-000000000002"
OTHER_CUSTOM = "a0000000-0000-4000-8000-000000000003"
FORM = "f0000000-0000-4000-8000-000000000001"
FORM2 = "f0000000-0000-4000-8000-000000000002"
FORM3 = "f0000000-0000-4000-8000-000000000003"
MISSING = "f0000000-0000-4000-8000-00000000dead"
NOW = datetime(2026, 12, 10, 20, tzinfo=UTC)


@pytest.fixture
def db(monkeypatch, clock, fresh_limits):
    clock(NOW)
    fake = FormsFake(
        classes=[
            class_row(CLASS, INSTR),
            class_row(PAST_CLASS, INSTR, "CSE 115A", "Fall 2026"),
            class_row(OTHER_CLASS, OTHER_INSTR, "CSE 183"),
        ],
        class_enrollments=[
            {"id": f"e{n}", "class_id": CLASS, "user_id": user, "enrollment_role": role}
            for n, (user, role) in enumerate([(TA, "ta"), (S1, "student"), (S2, "student")])
        ],
        projects=[
            *({"id": team, "class_id": CLASS, "name": "Team"} for team in TEAMS),
            {"id": OTHER_TEAM, "class_id": OTHER_CLASS, "name": "Team"},
        ],
        assignments=[
            {"id": CUSTOM, "class_id": CLASS, "assignment_type": "custom", "Title": "Check-in"},
            {"id": TSR, "class_id": CLASS, "assignment_type": "tsr", "Title": "TSR 1"},
            {"id": OTHER_CUSTOM, "class_id": OTHER_CLASS, "assignment_type": "custom", "Title": ""},
        ],
        forms=[],
        form_versions=[],
        form_answers=[],
        events=[],
    )
    monkeypatch.setattr("app.core.db.service_client", fake, raising=False)
    return fake


def seed(db, form_id=FORM, class_id=CLASS, *, published=None, **columns) -> dict:
    """A form in the store; ``published`` holds the blocks of its version 1, in use."""
    if published is not None:
        db.rows("form_versions").append(version_row(form_id, 1, published))
        columns = {"published_version": 1, "published_at": NOW.isoformat()} | columns
        columns.setdefault("draft", copy.deepcopy(published))
    row = form_row(form_id, class_id, **columns)
    db.rows("forms").append(row)
    return row


def stored(db, form_id=FORM) -> dict:
    return next(row for row in db.rows("forms") if row["id"] == form_id)


def new(start: dict, use="final_review", **fields) -> CreateFormRequest:
    return CreateFormRequest(use=use, start=start, **fields)


def save(rev=0, blocks=None, **fields) -> SaveDraftRequest:
    return SaveDraftRequest(rev=rev, title="Final review form", blocks=blocks or [], **fields)


def refused(call, status: int, detail=None) -> HTTPException:
    with pytest.raises(HTTPException) as caught:
        call()
    assert caught.value.status_code == status
    if detail is not None:
        assert caught.value.detail == detail
    return caught.value


# --------------------------------------------------------- starting points ----


def test_the_worksheet_template_is_todays_form():
    worksheet = TEMPLATES["worksheet"]
    questions = [b for b in worksheet.blocks if rules.is_question(b)]

    assert worksheet.blocks == sample("review_form_default")
    assert rules.counts(worksheet.blocks) == {"sections": 8, "questions": 17}
    assert {b["kind"] for b in questions} == {"long_answer"}
    assert all(b["answered_by"] == ["review_ta"] for b in questions)
    assert [b["id"] for b in questions if b["asked"] == "each_member"] == ["b-contrib-member"]


def test_the_sponsor_checkin_is_the_samples_but_for_who_reads_it():
    ours, theirs = TEMPLATES["sponsor_checkin"].blocks, sample("assignment_sponsor_checkin")

    assert ours[1:] == rules.normalise(theirs, "assignment")[1:]
    assert "TA" not in ours[0]["body_md"]  # only the instructor reads an assignment's answers


def test_every_template_could_be_published_as_it_is():
    for template in TEMPLATES.values():
        assert (
            rules.publish_errors(rules.parse_draft(template.blocks, template.use), template.use)
            == []
        )
    offered = {t["title"]: t for t in SAMPLE["templates"]["assignment"] if t["from"] == "grepthink"}
    for key in ("sprint_retrospective", "project_proposal"):
        shown = offered[TEMPLATES[key].title]
        assert rules.counts(TEMPLATES[key].blocks) == {
            "sections": shown["sections"],
            "questions": shown["questions"],
        }


def test_starts_list_grepthinks_templates_then_my_earlier_forms_then_blank(db):
    published = [{"id": "s", "kind": "section", "title": "Published", "intro_md": ""}, question()]
    seed(db, FORM, PAST_CLASS, title="Mine", published=published, draft=[])
    seed(db, FORM2, CLASS)  # no block in it
    seed(db, FORM3, OTHER_CLASS, title="Theirs", draft=[question()])

    starts = controller.list_starts(INSTR, CLASS, "final_review")["starts"]

    assert [(s["id"], s["from"]) for s in starts] == [
        ("worksheet", "grepthink"),
        (FORM, "own"),
        ("blank", "blank"),
    ]
    assert starts[0]["sections"] == 8 and starts[0]["section_names"][0] == "Scope"
    assert starts[1] == {
        "id": FORM,
        "from": "own",
        "title": "Mine",
        "about": None,
        "class_label": "CSE 115A · Fall 2026",
        "sections": 1,
        "questions": 1,
        "section_names": ["Published"],
    }


def test_starts_are_of_the_use_asked_for(db):
    seed(db, FORM, PAST_CLASS, draft=[question()])

    starts = controller.list_starts(INSTR, CLASS, "assignment")["starts"]

    assert [s["id"] for s in starts] == [
        "sponsor_checkin",
        "sprint_retrospective",
        "project_proposal",
        "blank",
    ]


# ---------------------------------------------------------------- creating ----


def test_create_copies_a_template_into_the_draft(db):
    made = controller.create_form(INSTR, CLASS, new({"from": "template", "id": "worksheet"}))

    assert made["blocks"] == TEMPLATES["worksheet"].blocks
    assert (made["title"], made["started_from"]) == ("Final review form", "template:worksheet")
    assert (made["use"], made["filled_in_by"], made["team_page_on"]) == ("final_review", None, True)
    stored(db, made["id"])["draft"][0]["title"] = "Changed"
    assert TEMPLATES["worksheet"].blocks[0]["title"] == "Scope"


@pytest.mark.parametrize("was_published", [True, False])
def test_create_copies_an_own_form_as_published_else_its_draft(db, was_published):
    published = [question(question="As published")] if was_published else None
    seed(db, FORM, PAST_CLASS, title="Mine", published=published, draft=[question(question="Mid")])

    made = controller.create_form(INSTR, CLASS, new({"from": "form", "id": FORM}))

    assert made["blocks"][0]["question"] == ("As published" if was_published else "Mid")
    assert (made["title"], made["started_from"]) == ("Mine", f"form:{FORM}")


def test_create_from_an_outline_or_from_nothing(db):
    outline = [question()]

    made = controller.create_form(
        INSTR, CLASS, new({"from": "outline", "blocks": outline}, title=" Review ")
    )
    blank = controller.create_form(INSTR, PAST_CLASS, new({"from": "blank"}))

    assert (made["blocks"], made["title"], made["started_from"]) == (outline, "Review", "outline")
    assert (blank["blocks"], blank["started_from"]) == ([], "blank")


@pytest.mark.parametrize(
    ("start", "status"),
    [
        ({"from": "template", "id": "nope"}, 404),
        ({"from": "template", "id": "sponsor_checkin"}, 404),  # an assignment's
        ({"from": "form", "id": MISSING}, 404),
        ({"from": "form", "id": "not-an-id"}, 404),
        ({"from": "form", "id": FORM3}, 404),  # another instructor's
        ({"from": "outline", "blocks": [question(asked="twice")]}, 422),
    ],
)
def test_create_refuses_a_start_that_is_not_one(db, start, status):
    seed(db, FORM3, OTHER_CLASS, draft=[question()])

    refused(lambda: controller.create_form(INSTR, CLASS, new(start)), status)
    assert db.writes() == []


def test_a_class_has_one_review_form(db, monkeypatch):
    seed(db)

    again = new({"from": "blank"})
    refused(lambda: controller.create_form(INSTR, CLASS, again), 409, controller.REVIEW_FORM_EXISTS)
    assert db.writes() == []

    # The other request's form lands between the check and the insert.
    monkeypatch.setattr(controller, "review_form_of", lambda *_: None)
    refused(lambda: controller.create_form(INSTR, CLASS, again), 409, controller.REVIEW_FORM_EXISTS)
    assert len(db.rows("forms")) == 1


def test_an_assignment_has_one_form_filled_in_by_each_student_at_first(db):
    start = new({"from": "blank"}, "assignment", assignment_id=CUSTOM)
    made = controller.create_form(INSTR, CLASS, start)

    assert (made["filled_in_by"], made["assignment_id"], made["title"]) == (
        "each_student",
        CUSTOM,
        "Check-in",
    )
    assert made["answers"] == {"answered": 0, "total": 2, "unit": "students"}
    refused(
        lambda: controller.create_form(INSTR, CLASS, start), 409, controller.ASSIGNMENT_FORM_EXISTS
    )


@pytest.mark.parametrize(
    ("assignment", "status"), [(TSR, 400), (OTHER_CUSTOM, 404), (MISSING, 404)]
)
def test_an_assignment_form_needs_a_custom_assignment_of_this_class(db, assignment, status):
    data = new({"from": "blank"}, "assignment", assignment_id=assignment)

    refused(lambda: controller.create_form(INSTR, CLASS, data), status)
    assert db.writes() == []


@pytest.mark.parametrize(
    "body",
    [
        {"use": "assignment", "start": {"from": "blank"}},
        {"use": "final_review", "assignment_id": CUSTOM, "start": {"from": "blank"}},
        {"use": "final_review", "start": {"from": "template"}},
        {"use": "final_review", "start": {"from": "outline"}},
        {"use": "final_review", "start": {"from": "blank"}, "title": "x" * 201},
        {"use": "final_review", "start": {"from": "blank"}, "title": "a\x00"},
        {"use": "survey", "start": {"from": "blank"}},
    ],
)
def test_a_create_body_that_contradicts_itself_is_422(db, client, body):
    answer = client.post(f"/api/classes/{CLASS}/forms", json=body, headers=header_for(sub=INSTR))

    assert answer.status_code == 422
    assert db.writes() == []


# ----------------------------------------------------------------- reading ----


def test_form_out_of_a_fresh_draft(db):
    seed(db, draft=[question()])

    assert controller.get_form(INSTR, FORM) == {
        "id": FORM,
        "class_id": CLASS,
        "use": "final_review",
        "assignment_id": None,
        "title": "Final review form",
        "started_from": "blank",
        "filled_in_by": None,
        "team_page_on": True,
        "status": "draft",
        "version": None,
        "published_at": None,
        "rev": 0,
        "saved_at": "2026-12-01T18:00:00+00:00",
        "blocks": [question()],
        "published_blocks": None,
        "answers": {"answered": 0, "total": 3, "unit": "teams"},
        "answers_by_block": {},
    }


def answer(project, role="review_ta", by=None, block="q-1", about=None) -> dict:
    return answer_row(
        form_id=FORM,
        project_id=project,
        role=role,
        respondent_id=by,
        block_id=block,
        subject_id=about,
        value="x",
        version=1,
        updated_by=TA,
        now=NOW.isoformat(),
    )


def test_answers_by_block_and_answered_come_from_the_store(db):
    seed(db, published=[question(), question(id="q-2")])
    db.rows("form_answers").extend(
        [
            answer(TEAMS[0]),
            answer(TEAMS[0], role="instructor"),
            answer(TEAMS[0], block="q-2"),
            answer(TEAMS[1]),
        ]
    )

    found = controller.get_form(INSTR, FORM)

    assert found["answers"] == {"answered": 2, "total": 3, "unit": "teams"}
    assert found["answers_by_block"] == {"q-1": 2, "q-2": 1}


def test_a_form_for_each_student_counts_the_students_still_in_the_class(db):
    asked = [
        {key: v for key, v in question().items() if key not in ("answered_by", "team_note_md")}
    ]
    seed(
        db,
        use="assignment",
        assignment_id=CUSTOM,
        filled_in_by="each_student",
        published=asked,
    )
    db.rows("form_answers").extend(
        [
            answer(TEAMS[0], role="student", by=S1),
            answer(TEAMS[1], role="student", by=S1),  # on two teams: one student
            answer(TEAMS[0], role="student", by=GONE),
        ]
    )

    assert controller.get_form(INSTR, FORM)["answers"] == {
        "answered": 1,
        "total": 2,
        "unit": "students",
    }


def test_get_form_stays_within_its_read_budget(db):
    seed(db, published=[question()])
    db.rows("form_answers").extend(answer(team) for team in TEAMS)

    controller.get_form(INSTR, FORM)

    assert (
        db.executes == 5
    )  # the form, its class, then at once: its version, its answers, the teams


def test_a_form_deleted_while_it_is_read_is_404_and_not_in_the_list(db):
    seed(db, published=[question()])
    db.rows("form_versions").clear()  # its class or assignment went, and took the versions first

    refused(lambda: controller.get_form(INSTR, FORM), 404, controller.FORM_NOT_FOUND)
    assert controller.list_forms(INSTR, CLASS)["forms"][0]["has_changes"] is False


def test_many_published_forms_are_read_a_few_dozen_at_a_time(db):
    for n in range(90):
        form_id = f"f0000000-0000-4000-8000-{n:012d}"
        seed(db, form_id, CLASS, use="assignment", published=[question()], filled_in_by="team")

    listed = controller.list_forms(INSTR, CLASS)["forms"]

    assert len(listed) == 90 and not any(form["has_changes"] for form in listed)
    assert db.executes == 2 + 3  # the class, its forms, then 90 versions at once in three reads


def test_list_forms_says_which_have_changes(db):
    seed(db, FORM, published=[question()], draft=[question(question="Reworded")])
    seed(
        db,
        FORM2,
        use="assignment",
        assignment_id=CUSTOM,
        filled_in_by="team",
        title="Check-in",
        draft=[question()],
        created_at="2026-12-02T18:00:00+00:00",
    )

    listed = controller.list_forms(INSTR, CLASS)["forms"]

    assert db.executes == 3
    assert listed == [
        {
            "id": FORM,
            "use": "final_review",
            "title": "Final review form",
            "status": "published",
            "version": 1,
            "has_changes": True,
            "assignment_id": None,
            "saved_at": "2026-12-01T18:00:00+00:00",
        },
        {
            "id": FORM2,
            "use": "assignment",
            "title": "Check-in",
            "status": "draft",
            "version": None,
            "has_changes": False,
            "assignment_id": CUSTOM,
            "saved_at": "2026-12-01T18:00:00+00:00",
        },
    ]


# --------------------------------------------------------------- the draft ----


def test_saving_the_draft_bumps_rev_and_keeps_the_blocks(db):
    seed(db)
    leftovers = question(min=1, max=5, step=1)  # what a question keeps from having been a Number

    saved = controller.save_draft(INSTR, FORM, save(0, [leftovers]))

    assert saved == {"rev": 1, "saved_at": NOW.isoformat()}
    assert (stored(db)["draft"], stored(db)["draft_rev"]) == ([leftovers], 1)
    assert controller.save_draft(INSTR, FORM, save(1, []))["rev"] == 2


def test_a_stale_rev_is_refused_and_writes_nothing(db):
    seed(db, draft_rev=3, draft=[question()])

    error = refused(lambda: controller.save_draft(INSTR, FORM, save(2)), 409)

    assert error.code == "FORM_DRAFT_STALE"
    assert db.writes() == []
    assert stored(db)["draft"] == [question()]


def test_a_save_that_loses_the_race_is_refused_too(db, monkeypatch):
    seed(db, draft_rev=3, draft=[question()])
    read = controller._form_for_instructor

    def then_another_tab_saves(*args):
        form = dict(read(*args))
        stored(db)["draft_rev"] = 4
        return form

    monkeypatch.setattr(controller, "_form_for_instructor", then_another_tab_saves)
    error = refused(lambda: controller.save_draft(INSTR, FORM, save(3)), 409)

    assert error.code == "FORM_DRAFT_STALE"
    assert stored(db)["draft"] == [question()]


def test_a_stale_save_over_http_carries_its_code(db, client):
    seed(db, draft_rev=3)

    body = {"rev": 2, "title": "T", "blocks": []}
    answer = client.put(f"/api/forms/{FORM}/draft", json=body, headers=header_for(sub=INSTR))

    assert (answer.status_code, answer.json()) == (
        409,
        {
            "detail": "This form was changed somewhere else. Reload it to go on.",
            "code": "FORM_DRAFT_STALE",
        },
    )


@pytest.mark.parametrize(
    "blocks",
    [
        [question(), question()],
        [question(id=f"q-{n}") for n in range(61)],
        [question(id=f"q-{n}", guidelines_md="\U0001f41a" * 2000) for n in range(60)],
        [question(colour="red")],
    ],
)
def test_a_malformed_draft_is_422_and_writes_nothing(db, blocks):
    seed(db)

    refused(lambda: controller.save_draft(INSTR, FORM, save(0, blocks)), 422)
    assert db.writes() == []


def test_who_fills_in_an_assignments_form_is_settled_by_its_first_publish(db):
    columns = {"use": "assignment", "assignment_id": CUSTOM, "filled_in_by": "each_student"}
    row = seed(db, **columns)

    controller.save_draft(INSTR, FORM, save(0, filled_in_by="team"))
    assert stored(db)["filled_in_by"] == "team"

    row["published_version"] = 1
    refused(
        lambda: controller.save_draft(INSTR, FORM, save(1, filled_in_by="each_student")),
        400,
        controller.FILLED_IN_BY_SETTLED,
    )
    assert controller.save_draft(INSTR, FORM, save(1, filled_in_by="team"))["rev"] == 2
    assert controller.save_draft(INSTR, FORM, save(2))["rev"] == 3


def test_a_review_form_does_not_say_who_fills_it_in(db):
    seed(db)

    refused(
        lambda: controller.save_draft(INSTR, FORM, save(0, filled_in_by="team")),
        400,
        controller.FILLED_IN_BY_REVIEW,
    )


def test_team_page_on_changes_at_once(db):
    seed(db, published=[question()])

    changed = controller.patch_form(INSTR, FORM, PatchFormRequest(team_page_on=False))

    assert changed["team_page_on"] is False and stored(db)["team_page_on"] is False
    assert (changed["rev"], changed["version"]) == (0, 1)


def test_delete_only_before_the_first_publish(db, client):
    seed(db, FORM)
    seed(db, FORM2, PAST_CLASS, published=[question()])
    headers = header_for(sub=INSTR)

    assert client.delete(f"/api/forms/{FORM}", headers=headers).status_code == 204
    kept = client.delete(f"/api/forms/{FORM2}", headers=headers)

    assert (kept.status_code, kept.json()["detail"]) == (409, controller.PUBLISHED_FORM_STAYS)
    assert [row["id"] for row in db.rows("forms")] == [FORM2]


# ---------------------------------------------------- publish and discard ----


def publish(rev=0) -> dict:
    return controller.publish_form(INSTR, FORM, PublishFormRequest(rev=rev))


def test_publish_writes_version_one_and_points_the_form_at_it(db):
    seed(db, draft=[question(question=" How? ", min=1, max=5, step=1)])

    out = publish()

    frozen = [question(question="How?")]
    assert [(v["form_id"], v["version"], v["blocks"]) for v in db.rows("form_versions")] == [
        (FORM, 1, frozen)
    ]
    assert db.rows("form_versions")[0]["published_by"] == INSTR
    assert (out["status"], out["version"], out["rev"]) == ("published", 1, 1)
    assert out["published_at"] == NOW.isoformat()
    assert out["blocks"] == out["published_blocks"] == frozen
    assert controller.list_forms(INSTR, CLASS)["forms"][0]["has_changes"] is False


def test_publish_refuses_an_invalid_draft_with_its_errors(db, client):
    draft = sample("draft_with_errors")
    seed(db, draft=draft)

    answer = client.post(
        f"/api/forms/{FORM}/publish", json={"rev": 0}, headers=header_for(sub=INSTR)
    )

    assert answer.status_code == 422
    assert answer.json()["detail"] == rules.publish_errors(draft, "final_review")
    assert len(answer.json()["detail"]) == 4
    assert db.writes() == []


def test_publish_with_a_stale_rev_is_refused(db):
    seed(db, draft_rev=2, draft=[question()])

    assert refused(lambda: publish(1), 409).code == "FORM_DRAFT_STALE"
    assert db.writes() == []


def test_publishing_an_unchanged_form_writes_no_second_version(db):
    seed(db, draft=[question()])
    first = publish()
    db.reset_counter()

    again = publish(first["rev"])

    assert again == first
    assert db.writes() == [] and len(db.rows("form_versions")) == 1


def test_publishing_only_leftovers_tidies_the_draft_and_writes_no_version(db):
    seed(db, published=[question()], draft=[question(min=1, max=5, step=1)])

    out = publish()

    assert (out["version"], out["rev"], out["blocks"]) == (1, 1, [question()])
    assert len(db.rows("form_versions")) == 1 and db.rows("events") == []


def test_publish_after_a_half_done_publish_ends_with_one_version(db):
    seed(db, draft=[question()])
    db.rows("form_versions").append(version_row(FORM, 1, [question()]))

    out = publish()

    assert (out["version"], stored(db)["published_version"]) == (1, 1)
    assert len(db.rows("form_versions")) == 1


def test_taking_over_a_half_done_version_marks_it_as_taken(db):
    """A slower publisher replaces that row only while its ``published_at`` is the one it read."""
    seed(db, draft=[question()])
    db.rows("form_versions").append(version_row(FORM, 1, [question()]))

    publish()

    assert db.rows("form_versions")[0]["published_at"] == NOW.isoformat()


def test_a_draft_edited_after_a_half_done_publish_is_what_gets_published(db):
    seed(db, draft_rev=1, draft=[question(question="Edited since")])
    db.rows("form_versions").append(version_row(FORM, 1, [question()]))

    out = publish(1)

    assert out["published_blocks"][0]["question"] == "Edited since"
    assert len(db.rows("form_versions")) == 1


def test_a_publish_that_was_overtaken_never_touches_the_version_in_use(db, monkeypatch):
    """This publisher read rev 0. Before it writes, another tab saves rev 1 and publishes that."""
    seed(db, draft=[question(question="Mine")])
    read = controller._form_for_instructor
    theirs = [question(question="Theirs")]

    def then_another_tab_publishes(*args):
        form = dict(read(*args))
        db.rows("form_versions").append(version_row(FORM, 1, theirs))
        stored(db).update(draft=theirs, draft_rev=2, published_version=1)
        return form

    monkeypatch.setattr(controller, "_form_for_instructor", then_another_tab_publishes)

    assert refused(publish, 409).code == "FORM_DRAFT_STALE"
    assert [v["blocks"] for v in db.rows("form_versions")] == [theirs]
    assert stored(db)["draft"] == theirs


def test_a_publish_overtaken_while_it_replaces_an_orphan_version_leaves_the_winners(
    db, monkeypatch
):
    """The other publisher replaces the orphan between this one's look at it and its write."""
    seed(db, draft=[question(question="Mine")])
    orphan = version_row(FORM, 1, [question(question="Orphan")])
    db.rows("form_versions").append(orphan)
    theirs = [question(question="Theirs")]
    load = controller.load_form
    calls = []

    def then_another_tab_publishes(client, form_id, **kwargs):
        form = dict(load(client, form_id, **kwargs))
        calls.append(form_id)
        if len(calls) == 2:  # the look after the insert was refused
            orphan.update(blocks=theirs, published_at="2026-12-10T19:59:59+00:00")
            stored(db).update(draft=theirs, draft_rev=2, published_version=1)
        return form

    seen = dict(orphan)
    monkeypatch.setattr(controller, "load_form", then_another_tab_publishes)
    monkeypatch.setattr(controller, "_version_row", lambda *_: seen)

    assert refused(publish, 409).code == "FORM_DRAFT_STALE"
    assert [v["blocks"] for v in db.rows("form_versions")] == [theirs]


def test_editing_after_publish_leaves_the_version_alone(db):
    seed(db, draft=[question()])
    published = publish()

    controller.save_draft(INSTR, FORM, save(published["rev"], [question(question="Reworded")]))

    assert db.rows("form_versions")[0]["blocks"] == [question()]
    assert controller.get_form(INSTR, FORM)["published_blocks"] == [question()]
    assert controller.list_forms(INSTR, CLASS)["forms"][0]["has_changes"] is True


def test_publishing_changes_makes_the_next_version_and_keeps_the_last(db):
    seed(db, published=[question()], draft=[question(question="Reworded")])

    out = publish()

    assert (out["version"], out["published_blocks"][0]["question"]) == (2, "Reworded")
    assert [(v["version"], v["blocks"][0]["question"]) for v in db.rows("form_versions")] == [
        (1, "How did it go?"),
        (2, "Reworded"),
    ]


def test_discard_copies_the_published_blocks_back(db):
    seed(db, published=[question()], draft=[], draft_rev=4)

    out = controller.discard_changes(INSTR, FORM)

    assert (out["blocks"], out["rev"], out["saved_at"]) == ([question()], 5, NOW.isoformat())
    assert out["version"] == 1


def test_discard_does_not_throw_away_what_another_tab_saved(db):
    unseen = [question(question="Unseen")]
    seed(db, published=[question()], draft=unseen, draft_rev=6)

    stale = refused(lambda: controller.discard_changes(INSTR, FORM, DiscardRequest(rev=5)), 409)

    assert (stale.code, stored(db)["draft"]) == ("FORM_DRAFT_STALE", unseen)
    assert controller.discard_changes(INSTR, FORM, DiscardRequest(rev=6))["rev"] == 7


def test_discard_needs_a_published_form(db):
    seed(db, draft=[question()])

    refused(lambda: controller.discard_changes(INSTR, FORM), 409, controller.NEVER_PUBLISHED)
    assert db.writes() == []


def test_publish_records_an_event_with_ids_only(db):
    seed(db, draft=[question()])

    publish()

    assert [(e["kind"], e["actor_id"], e["class_id"], e["meta"]) for e in db.rows("events")] == [
        (
            "form_published",
            INSTR,
            CLASS,
            {"form_id": FORM, "use": "final_review", "version": 1},
        )
    ]


def test_publishing_is_limited_per_person(db, client):
    seed(db, published=[question()])
    path = f"/api/forms/{FORM}/discard"

    spent = [client.post(path, headers=header_for(sub=INSTR)).status_code for _ in range(21)]

    assert spent == [200] * 20 + [429]
    assert client.post(path, headers=header_for(sub=TA)).status_code == 403


# ----------------------------------------------------------------- who may ----


def authoring_routes(class_id=CLASS, form_id=FORM) -> list[tuple]:
    return [
        ("GET", f"/api/classes/{class_id}/forms", None),
        ("GET", f"/api/classes/{class_id}/form-starts?use=final_review", None),
        (
            "POST",
            f"/api/classes/{class_id}/forms",
            {"use": "final_review", "start": {"from": "blank"}},
        ),
        ("GET", f"/api/forms/{form_id}", None),
        ("PUT", f"/api/forms/{form_id}/draft", {"rev": 0, "title": "T", "blocks": []}),
        ("PATCH", f"/api/forms/{form_id}", {"team_page_on": False}),
        ("POST", f"/api/forms/{form_id}/publish", {"rev": 0}),
        ("POST", f"/api/forms/{form_id}/discard", None),
        ("DELETE", f"/api/forms/{form_id}", None),
    ]


@pytest.mark.parametrize("who", [OTHER_INSTR, TA, S1, OUTSIDER])
def test_authoring_is_the_class_instructors(db, client, who):
    seed(db, draft=[question()])

    for method, path, body in authoring_routes():
        answer = client.request(method, path, json=body, headers=header_for(sub=who))
        assert (answer.status_code, answer.json()["detail"]) == (
            403,
            authz.NOT_CLASS_INSTRUCTOR,
        ), f"{method} {path}"
    assert db.writes() == []


def test_an_unknown_form_or_class_is_404(db, client):
    seed(db)

    for method, path, body in authoring_routes(MISSING, MISSING):
        answer = client.request(method, path, json=body, headers=header_for(sub=INSTR))
        assert answer.status_code == 404, f"{method} {path}"
    assert db.writes() == []


def test_the_routes_answer_the_controllers(db, client):
    headers = header_for(sub=INSTR)
    body = {"use": "final_review", "start": {"from": "template", "id": "worksheet"}}

    made = client.post(f"/api/classes/{CLASS}/forms", json=body, headers=headers)
    path = f"/api/forms/{made.json()['id']}"

    assert made.status_code == 201
    assert client.get(path, headers=headers).json() == made.json()
    assert len(client.get(f"/api/classes/{CLASS}/forms", headers=headers).json()["forms"]) == 1
    starts = client.get(f"/api/classes/{CLASS}/form-starts?use=final_review", headers=headers)
    assert [s["from"] for s in starts.json()["starts"]] == ["grepthink", "own", "blank"]
    off = client.patch(path, json={"team_page_on": False}, headers=headers)
    assert off.json()["team_page_on"] is False
    saved = client.put(
        f"{path}/draft", json={"rev": 0, "title": "T", "blocks": []}, headers=headers
    )
    assert saved.json()["rev"] == 1
