"""A class's description template: the prompts of Create Project, a form whose use is ``project_description``.

The instructor authors it through the forms routes; everyone in the class reads what is published through
``GET /api/classes/{class_id}/project-template``. No answer ever reaches the server.
"""

from __future__ import annotations

import copy

import pytest
from fastapi import HTTPException

from app.core import authz
from app.forms import blocks as rules
from app.forms import controller, project_template
from app.forms.blocks import DraftError
from app.forms.models import CreateFormRequest, PublishFormRequest, SaveDraftRequest
from app.forms.templates import TEMPLATES
from tests.conftest import header_for
from tests.forms_support import FormsFake, class_row, form_row, version_row
from tests.test_forms_blocks import sample

INSTR = "10000000-0000-4000-8000-000000000001"
TA = "20000000-0000-4000-8000-000000000001"
STUDENT = "30000000-0000-4000-8000-000000000001"
OUTSIDER = "40000000-0000-4000-8000-000000000001"
CLASS = "c0000000-0000-4000-8000-000000000001"
SECOND_CLASS = "c0000000-0000-4000-8000-000000000002"
MISSING = "c0000000-0000-4000-8000-00000000dead"
TEAM = "b0000000-0000-4000-8000-000000000001"
FORM = "f0000000-0000-4000-8000-000000000001"

USE = "project_description"
FROM_GREPTHINK = {"from": "template", "id": USE}


def prompt(kind: str = "long_answer", **fields) -> dict:
    """A prompt as the editor sends a new one."""
    block = {
        "id": "p-1",
        "kind": kind,
        "question": "Who is it for?",
        "guidelines_md": "",
        "required": False,
        "asked": "once",
    }
    if kind in ("short_answer", "long_answer"):
        block["placeholder"] = ""
    if kind == "choice":
        block |= {
            "multiple": True,
            "options": [{"id": "o-1", "label": "Web"}, {"id": "o-2", "label": "Mobile"}],
        }
    return block | fields


#: One block of each kind a description template may have.
EVERY_KIND = [
    {"id": "t-1", "kind": "text", "body_md": "Write for a **future teammate**."},
    {"id": "s-1", "kind": "section", "title": "The product", "intro_md": "What and for whom."},
    prompt("short_answer", id="p-1", placeholder="Students"),
    prompt("long_answer", id="p-2", guidelines_md="A paragraph.", required=True),
    prompt("choice", id="p-3", question="Where does it run?"),
]


@pytest.fixture
def db(monkeypatch, fresh_limits):
    fake = FormsFake(
        classes=[class_row(CLASS, INSTR), class_row(SECOND_CLASS, INSTR, "CSE 115C")],
        class_enrollments=[
            {"id": "e1", "class_id": CLASS, "user_id": TA, "enrollment_role": "ta"},
            {"id": "e2", "class_id": CLASS, "user_id": STUDENT, "enrollment_role": "student"},
        ],
        projects=[{"id": TEAM, "class_id": CLASS, "name": "Team"}],
        forms=[],
        form_versions=[],
        form_answers=[],
        events=[],
    )
    monkeypatch.setattr("app.core.db.service_client", fake, raising=False)
    return fake


def new(start: dict | None = None, **fields) -> CreateFormRequest:
    return CreateFormRequest(use=USE, start=start or FROM_GREPTHINK, **fields)


def seed(db, blocks: list[dict], *, published: bool = True, **columns) -> dict:
    columns = {"use": USE, "title": "Our projects", "draft": copy.deepcopy(blocks)} | columns
    if published:
        db.rows("form_versions").append(version_row(FORM, 1, blocks))
        columns["published_version"] = 1
    db.rows("forms").append(form_row(FORM, CLASS, **columns))
    return db.rows("forms")[-1]


def read(user: str = STUDENT, class_id: str = CLASS) -> dict:
    return project_template.get_project_template(user, class_id)["template"]


# -------------------------------------------------------------- its blocks ----


def test_the_start_is_todays_four_prompts_under_todays_headings():
    start = TEMPLATES[USE]

    assert (start.use, start.title) == (USE, "Project description")
    assert [
        (b["kind"], b.get("title") or b.get("question"), b.get("placeholder")) for b in start.blocks
    ] == [
        ("section", "Project Overview", None),
        ("long_answer", "Problem Statement", "What problem are you solving?"),
        ("long_answer", "Project Goals", "What should the project achieve?"),
        ("long_answer", "Scope of Work", "What you'll be working on"),
        ("short_answer", "Tech Stack", "e.g., React, Node.js, PostgreSQL"),
    ]
    assert start.blocks[0]["intro_md"] == (
        "A concise summary of the problem, goals, scope, and tools behind this project."
    )
    assert not any(b.get("required") for b in start.blocks)
    assert rules.parse_draft(start.blocks, USE) == start.blocks
    assert rules.publish_errors(start.blocks, USE) == []


def test_a_description_template_takes_its_five_kinds():
    ready = rules.normalise(rules.parse_draft(EVERY_KIND, USE), USE)

    assert rules.publish_errors(EVERY_KIND, USE) == []
    assert {b["kind"] for b in ready} == set(rules.KINDS_OF_USE[USE])
    assert not any("answered_by" in b or "team_note_md" in b for b in ready)


REFUSED = {
    "number": prompt("number", min=1, max=5, step=1, unit=""),
    "evidence": {"id": "p-1", "kind": "evidence", "source": "burnup"},
    "each_member": prompt(asked="each_member"),
    "answered_by": prompt(answered_by=["review_ta"]),
    "team_note_md": prompt(team_note_md="Be on time"),
}


@pytest.mark.parametrize(
    "bad", ["number", "evidence", "each_member", "answered_by", "team_note_md"]
)
def test_a_description_template_refuses_what_it_cannot_ask(bad):
    with pytest.raises(DraftError) as caught:
        rules.parse_draft([REFUSED[bad]], USE)
    assert str(caught.value).startswith("Block 1 is not valid: ")


def test_the_other_two_uses_are_unchanged():
    for case, use in (
        ("review_form_default", "final_review"),
        ("review_form_115b_draft", "final_review"),
        ("assignment_sponsor_checkin", "assignment"),
    ):
        blocks = sample(case)
        if use == "assignment":  # the sample marks who reads it; an assignment has no roles
            blocks = [
                {k: v for k, v in b.items() if k not in ("answered_by", "team_note_md")}
                for b in blocks
            ]
        parsed = rules.parse_draft(blocks, use)
        assert rules.normalise(parsed, use)
        assert rules.publish_errors(parsed, use) == []
    assert rules.KINDS_OF_USE["final_review"] == rules.KINDS
    assert set(rules.KINDS) - set(rules.KINDS_OF_USE["assignment"]) == {"evidence"}


# --------------------------------------------------------------- authoring ----


def test_a_new_one_starts_from_grepthinks_and_counts_no_answers(db):
    made = controller.create_form(INSTR, CLASS, new())

    assert made["blocks"] == TEMPLATES[USE].blocks
    assert made["title"] == "Project description"
    assert (made["use"], made["assignment_id"], made["filled_in_by"]) == (USE, None, None)
    assert made["answers"] == {"answered": 0, "total": 0, "unit": "projects"}
    assert made["answers_by_block"] == {}
    starts = controller.list_starts(INSTR, CLASS, USE)["starts"]
    assert [(s["id"], s["from"]) for s in starts] == [
        (USE, "grepthink"),
        (made["id"], "own"),
        ("blank", "blank"),
    ]


def test_a_copy_of_an_earlier_one_keeps_its_title(db):
    seed(db, EVERY_KIND)
    made = controller.create_form(INSTR, SECOND_CLASS, new({"from": "form", "id": FORM}))
    assert (made["title"], made["blocks"]) == ("Our projects", EVERY_KIND)


def test_a_class_has_one_description_template(db, monkeypatch):
    controller.create_form(INSTR, CLASS, new())
    controller.create_form(INSTR, SECOND_CLASS, new())

    for raced in (False, True):
        if raced:  # another request made it between the check and the insert
            monkeypatch.setattr(controller, "_form_of_class", lambda *_: None)
        with pytest.raises(HTTPException) as caught:
            controller.create_form(INSTR, CLASS, new({"from": "blank"}))
        assert caught.value.status_code == 409
        assert caught.value.detail == "This class already has a description template"
    assert len(db.rows("forms")) == 2


def test_it_stands_beside_the_class_review_form(db):
    controller.create_form(INSTR, CLASS, new())
    review = CreateFormRequest(use="final_review", start={"from": "blank"})
    assert controller.create_form(INSTR, CLASS, review)["use"] == "final_review"
    assert controller.review_form_of(db, CLASS)["use"] == "final_review"


def test_only_the_instructor_authors_it(db, client):
    seed(db, EVERY_KIND)
    routes = [
        ("GET", f"/api/classes/{CLASS}/forms", None),
        ("GET", f"/api/classes/{CLASS}/form-starts?use={USE}", None),
        ("POST", f"/api/classes/{CLASS}/forms", {"use": USE, "start": FROM_GREPTHINK}),
        ("GET", f"/api/forms/{FORM}", None),
        ("PUT", f"/api/forms/{FORM}/draft", {"rev": 0, "title": "T", "blocks": []}),
        ("PATCH", f"/api/forms/{FORM}", {"team_page_on": False}),
        ("POST", f"/api/forms/{FORM}/publish", {"rev": 0}),
        ("POST", f"/api/forms/{FORM}/discard", None),
        ("DELETE", f"/api/forms/{FORM}", None),
    ]
    for who in (TA, STUDENT, OUTSIDER):
        for method, path, body in routes:
            answer = client.request(method, path, json=body, headers=header_for(sub=who))
            assert (answer.status_code, answer.json()["detail"]) == (
                403,
                authz.NOT_CLASS_INSTRUCTOR,
            ), f"{method} {path}"
    assert db.writes() == []


# ------------------------------------------------------ what the class reads ----


def test_it_publishes_and_the_route_serves_the_published_blocks(db, client):
    made = controller.create_form(INSTR, CLASS, new({"from": "blank"}, title="Our projects"))
    draft = SaveDraftRequest(rev=0, title="Our projects", blocks=EVERY_KIND)
    saved = controller.save_draft(INSTR, made["id"], draft)
    out = controller.publish_form(INSTR, made["id"], PublishFormRequest(rev=saved["rev"]))

    answer = client.get(
        f"/api/classes/{CLASS}/project-template", headers=header_for("ana@ucsc.edu", sub=STUDENT)
    )

    assert (out["version"], out["answers"]["unit"]) == (1, "projects")
    assert answer.status_code == 200
    assert answer.json() == {
        "template": {
            "version": 1,
            "title": "Our projects",
            "blocks": [{k: v for k, v in b.items() if k != "asked"} for b in EVERY_KIND],
        }
    }
    assert db.rows("form_answers") == []


def test_a_field_the_route_does_not_name_reaches_nobody(db):
    seed(db, [prompt(answered_by=["review_ta"], team_note_md="A secret", later="A secret")])
    assert set(read()["blocks"][0]) == {
        "id",
        "kind",
        "question",
        "guidelines_md",
        "placeholder",
        "required",
    }


def test_a_class_without_one_and_a_draft_never_published_get_grepthinks_start(db):
    start = {
        "version": None,
        "title": "Project description",
        "blocks": [{k: v for k, v in b.items() if k != "asked"} for b in TEMPLATES[USE].blocks],
    }
    assert read() == start
    seed(db, EVERY_KIND, published=False)
    for user in (STUDENT, TA, INSTR):
        assert read(user) == start


def test_an_edit_since_the_last_publish_is_not_served(db):
    seed(db, EVERY_KIND, draft=[prompt(question="Not yet")])
    assert [b["id"] for b in read()["blocks"]] == [b["id"] for b in EVERY_KIND]


def test_another_forms_blocks_are_not_served(db):
    db.rows("form_versions").append(version_row(FORM, 1, EVERY_KIND))
    db.rows("forms").append(form_row(FORM, CLASS, published_version=1))
    assert read()["version"] is None


def test_a_student_a_ta_and_the_instructor_read_it_and_an_outsider_does_not(db):
    seed(db, EVERY_KIND)
    for user in (STUDENT, TA, INSTR):
        assert read(user)["version"] == 1
    for user, class_id, status in ((OUTSIDER, CLASS, 403), (STUDENT, MISSING, 404)):
        with pytest.raises(HTTPException) as caught:
            read(user, class_id)
        assert caught.value.status_code == status


def test_the_route_stays_within_its_budget(db):
    read()
    assert db.executes == 3  # the class and the enrollment at once, then the form
    seed(db, EVERY_KIND)
    before = db.executes
    read()
    assert db.executes - before == 4  # and its version
