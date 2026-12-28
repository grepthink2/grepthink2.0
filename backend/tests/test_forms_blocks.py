"""What a form's blocks may be (``app.forms.blocks``): a draft that is well-formed, what publishing asks
on top of that, what it keeps, and when an edited block still answers the same way.

The cases are the ones the web client is tested on, from the design's sample data.
"""

from __future__ import annotations

import copy
import json
from pathlib import Path

import pytest

from app.forms import blocks as rules
from app.forms.blocks import MESSAGES, DraftError

SAMPLE = json.loads(
    (
        Path(__file__).parents[2]
        / "docs/superpowers/handoffs/2026-12-28-form-builder-claude-design/sample-data.json"
    ).read_text(encoding="utf-8")
)


def sample(case: str) -> list[dict]:
    """A sample case's blocks, without the fixed scores: they are not blocks of a form."""
    found = copy.deepcopy(SAMPLE["cases"][case]["form"]["blocks"])
    start = next((i for i, b in enumerate(found) if b["id"] == "s-scores"), None)
    if start is None:
        return found
    end = next(i for i, b in enumerate(found) if i > start and b["kind"] == "section")
    return found[:start] + found[end:]


def question(kind: str = "long_answer", **fields) -> dict:
    block = {
        "id": "q-1",
        "kind": kind,
        "question": "How did it go?",
        "guidelines_md": "",
        "team_note_md": "",
        "required": False,
        "asked": "once",
        "answered_by": ["review_ta"],
    }
    if kind in ("short_answer", "long_answer"):
        block["placeholder"] = ""
    if kind == "number":
        block |= {"min": 1, "max": 5, "step": 1, "unit": ""}
    if kind == "choice":
        block |= {
            "multiple": False,
            "options": [{"id": "o-1", "label": "Yes"}, {"id": "o-2", "label": "No"}],
        }
    return block | fields


def without(block: dict, *fields: str) -> dict:
    return {key: value for key, value in block.items() if key not in fields}


def errors(blocks: list[dict], use: str = "final_review") -> list[tuple]:
    found = rules.publish_errors(rules.parse_draft(blocks, use), use)
    return [(e["block_id"], e["field"], e["message"]) for e in found]


# ------------------------------------------------------------------ drafts ----


@pytest.mark.parametrize("case", ["review_form_default", "review_form_115b_draft"])
def test_every_sample_review_form_is_a_well_formed_draft(case):
    assert rules.parse_draft(sample(case), "final_review") == sample(case)


def test_the_sample_assignment_is_a_well_formed_draft_that_publishes():
    checkin = sample("assignment_sponsor_checkin")

    assert rules.parse_draft(checkin, "assignment") == checkin
    assert errors(checkin, "assignment") == []


def test_a_draft_may_be_incomplete():
    broken = sample("draft_with_errors")
    broken.append(question("number", id="q-cleared", min=None, max=None))
    broken.append(question("choice", id="q-bare", options=[]))

    assert rules.parse_draft(broken, "final_review") == broken


def test_a_draft_gets_the_fields_it_left_out():
    bare = without(question(), "guidelines_md", "required")
    section = {"id": "s-1", "kind": "section", "title": "T"}

    assert rules.parse_draft([section, bare], "final_review") == [
        section | {"intro_md": ""},
        question(),
    ]


@pytest.mark.parametrize(
    ("blocks", "use"),
    [
        pytest.param([question(kind="rating")], "final_review", id="unknown kind"),
        pytest.param([question(kind=["number"])], "final_review", id="a kind that is a list"),
        pytest.param([question(colour="red")], "final_review", id="unknown field"),
        pytest.param(["q-1"], "final_review", id="a block that is not an object"),
        pytest.param([question(id=f"q-{i}") for i in range(61)], "final_review", id="61 blocks"),
        pytest.param([question(), question("number")], "final_review", id="two with one id"),
        pytest.param([question(id="q 1")], "final_review", id="an id with a space"),
        pytest.param([question(id="q-1\n")], "final_review", id="an id with a newline"),
        pytest.param([question(id="q" * 41)], "final_review", id="an id of 41 characters"),
        pytest.param([question(question="x" * 201)], "final_review", id="question of 201"),
        pytest.param([question(guidelines_md="x" * 2001)], "final_review", id="Markdown of 2,001"),
        pytest.param([question(placeholder="x" * 201)], "final_review", id="placeholder of 201"),
        pytest.param([question("number", unit="x" * 9)], "final_review", id="unit of 9"),
        pytest.param(
            [question("choice", options=[{"id": f"o-{i}", "label": str(i)} for i in range(13)])],
            "final_review",
            id="13 options",
        ),
        pytest.param(
            [question("choice", options=[{"id": "o", "label": "a"}, {"id": "o", "label": "b"}])],
            "final_review",
            id="two options with one id",
        ),
        pytest.param(
            [question("choice", options=[{"id": "o", "label": "x" * 81}])],
            "final_review",
            id="an option of 81",
        ),
        pytest.param([question("number", step=0.25)], "final_review", id="step 0.25"),
        pytest.param([question("number", min=1_000_001)], "final_review", id="min over the bound"),
        pytest.param([question("number", max=float("nan"))], "final_review", id="max not a number"),
        pytest.param([question("number", min="1")], "final_review", id="min as text"),
        pytest.param([question("number", min=True)], "final_review", id="min as a boolean"),
        pytest.param([without(question("number"), "min")], "final_review", id="a Number, no min"),
        pytest.param([without(question("choice"), "options")], "final_review", id="no options"),
        pytest.param([question(answered_by=[])], "final_review", id="answered by nobody"),
        pytest.param([without(question(), "answered_by")], "final_review", id="no answered_by"),
        pytest.param([question(answered_by=["home"])], "final_review", id="an unknown role"),
        pytest.param(
            [question(answered_by=["review_ta", "review_ta"])], "final_review", id="a role twice"
        ),
        pytest.param([question(asked="twice")], "final_review", id="asked twice"),
        pytest.param([question(question="a\x00b")], "final_review", id="a NUL character"),
        pytest.param([question(question="a\ud800b")], "final_review", id="half a character"),
        pytest.param([question()], "assignment", id="answered_by on an assignment"),
        pytest.param(
            [without(question(team_note_md="Bring it"), "answered_by")],
            "assignment",
            id="a note for the team on an assignment",
        ),
        pytest.param(
            [{"id": "e-1", "kind": "evidence", "source": "burnup"}],
            "assignment",
            id="evidence on an assignment",
        ),
        pytest.param(
            [{"id": "e-1", "kind": "evidence", "source": "grades"}],
            "final_review",
            id="an unknown source",
        ),
    ],
)
def test_a_draft_is_refused_when_malformed(blocks, use):
    with pytest.raises(DraftError):
        rules.parse_draft(blocks, use)


def test_a_draft_over_the_size_limit_is_refused():
    # Within every other limit: 60 blocks, three texts of 2,000 characters that take 4 bytes each.
    long = [question(id=f"q-{i}", guidelines_md="\U0001f41a" * 2000) for i in range(60)]

    with pytest.raises(DraftError, match="too long"):
        rules.parse_draft(long, "final_review")


def test_a_refusal_never_quotes_what_was_typed():
    with pytest.raises(DraftError) as refused:
        rules.parse_draft([question(secretive="Rhea did nothing", asked="Rhea")], "final_review")

    assert "Rhea" not in str(refused.value) and "secretive" not in str(refused.value)
    assert refused.value.__cause__ is None and refused.value.__suppress_context__


# -------------------------------------------------------------- publishing ----


@pytest.mark.parametrize("case", ["review_form_default", "review_form_115b_draft"])
def test_the_sample_review_forms_publish_with_no_error(case):
    assert errors(sample(case)) == []


def test_the_errors_case_names_its_four_errors():
    assert errors(sample("draft_with_errors")) == [
        ("x-empty", "question", "Write the question"),
        ("x-range", "range", "The lowest value must be below the highest"),
        ("x-one", "options", "Add at least two options"),
        ("x-same", "options", "Two options are the same"),
    ]


def test_a_form_with_no_question_cannot_publish():
    only_text = [{"id": "t-1", "kind": "text", "body_md": "Hello"}]

    assert errors(only_text) == [(None, "form", MESSAGES["no_question"])]
    assert errors([]) == [(None, "form", MESSAGES["no_question"])]


@pytest.mark.parametrize(
    ("block", "field"),
    [
        (question(guidelines_md="See [a](example.edu)"), "guidelines_md"),
        (question(team_note_md="[a]( javascript:alert(1))"), "team_note_md"),
        ({"id": "s-1", "kind": "section", "title": "T", "intro_md": "[a]()"}, "intro_md"),
        ({"id": "t-1", "kind": "text", "body_md": "[ok](http://a.b) [a](/x)"}, "body_md"),
    ],
)
def test_a_link_that_is_not_http_is_an_error_on_its_field(block, field):
    assert errors([block, question(id="q-ok")]) == [(block["id"], field, MESSAGES["link"])]


def test_a_link_may_shout_its_scheme():
    assert errors([question(guidelines_md="[a](HTTPS://EXAMPLE.EDU)")]) == []


def test_a_section_needs_its_title_and_a_text_its_words():
    blocks = [
        {"id": "s-1", "kind": "section", "title": "  ", "intro_md": ""},
        {"id": "t-1", "kind": "text", "body_md": "\n"},
        question(),
    ]

    assert errors(blocks) == [
        ("s-1", "title", MESSAGES["title_empty"]),
        ("t-1", "body_md", MESSAGES["text_empty"]),
    ]


def test_a_range_left_empty_is_an_error():
    assert errors([question("number", min=None)]) == [("q-1", "range", MESSAGES["range"])]


def test_the_section_message_uses_the_apostrophe_of_the_apps_copy():
    assert MESSAGES["title_empty"] == f"Write the section{chr(0x2019)}s title"


def test_leftovers_of_another_kind_are_kept_in_a_draft_and_dropped_on_publish():
    leftovers = {"min": 1, "max": 5, "step": 0.5, "unit": "h", "multiple": True}
    block = question(**leftovers, options=[{"id": "o-1", "label": ""}])

    assert rules.parse_draft([block], "final_review") == [block]
    assert errors([block]) == []
    assert rules.normalise([block], "final_review") == [question()]


def test_publishing_trims_texts_fills_what_was_left_out_and_drops_blank_options():
    blocks = [
        {"id": "s-1", "kind": "section", "title": " Code "},
        without(
            question(
                "choice",
                question=" Deployed? ",
                options=[
                    {"id": "o-1", "label": " Yes "},
                    {"id": "o-2", "label": "No"},
                    {"id": "o-3", "label": " "},
                ],
            ),
            "guidelines_md",
            "team_note_md",
            "required",
        ),
    ]

    assert rules.normalise(blocks, "final_review") == [
        {"id": "s-1", "kind": "section", "title": "Code", "intro_md": ""},
        question("choice", question="Deployed?"),
    ]


def test_an_assignments_blocks_say_nothing_of_roles_or_the_teams_note():
    published = rules.normalise(sample("assignment_sponsor_checkin"), "assignment")

    assert not any({"answered_by", "team_note_md"} & set(block) for block in published)


# --------------------------------------------------------- comparing blocks ----


@pytest.mark.parametrize(
    ("kind", "change"),
    [
        ("long_answer", {"question": "And how else?"}),
        ("long_answer", {"guidelines_md": "Look closely"}),
        ("long_answer", {"placeholder": "Say more"}),
        ("long_answer", {"required": True}),
        ("number", {"unit": "h"}),
        ("number", {"min": 1.0}),
    ],
)
def test_shape_key_ignores_wording(kind, change):
    assert rules.shape_key(question(kind)) == rules.shape_key(question(kind) | change)


def test_shape_key_ignores_the_order_of_who_answers():
    one = question(answered_by=["review_ta", "instructor"])
    other = question(answered_by=["instructor", "review_ta"])

    assert rules.shape_key(one) == rules.shape_key(other)


@pytest.mark.parametrize(
    ("kind", "change"),
    [
        ("long_answer", {"kind": "short_answer"}),
        ("long_answer", {"asked": "each_member"}),
        ("long_answer", {"answered_by": ["review_ta", "instructor"]}),
        ("number", {"min": 0}),
        ("number", {"max": 10}),
        ("number", {"step": 0.5}),
        ("choice", {"options": [{"id": "o-1", "label": "Yes!"}, {"id": "o-2", "label": "No"}]}),
        (
            "choice",
            {"options": [{"id": f"o-{i}", "label": x} for i, x in enumerate(("Yes", "No", "?"))]},
        ),
        ("choice", {"options": [{"id": "o-1", "label": "Yes"}]}),
        ("choice", {"multiple": True}),
    ],
)
def test_shape_key_follows_what_changes_an_answer(kind, change):
    assert rules.shape_key(question(kind)) != rules.shape_key(question(kind) | change)


def test_differs_sees_a_change_of_order_and_of_words():
    published = rules.normalise(sample("review_form_115b_draft"), "final_review")
    swapped = [published[1], published[0], *published[2:]]
    reworded = copy.deepcopy(published)
    reworded[1]["question"] += "?"

    assert not rules.differs(published, sample("review_form_115b_draft"))
    assert rules.differs(published, swapped)
    assert rules.differs(published, reworded)
    assert rules.differs(published, published[:-1])


def test_differs_does_not_count_the_settings_of_another_kind():
    assert not rules.differs([question()], [question(min=1, max=5, step=1)])


def test_counts_and_section_names():
    draft = sample("review_form_default")

    assert rules.counts(draft) == {"sections": 8, "questions": 17}
    assert rules.section_names(draft)[:3] == ["Scope", "Demo", "Code"]
