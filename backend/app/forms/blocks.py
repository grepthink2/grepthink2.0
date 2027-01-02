"""What a form's blocks are, and what may be done with them. No database here.

A form is one flat, ordered list of blocks. Two levels of validation:

* ``parse_draft``: a draft is well-formed (known kinds and fields, types, limits, unique ids), and may be
  incomplete: an empty question, one option, a range upside down. A question keeps the settings of a kind it
  used to have, so choosing that kind again brings them back.
* ``publish_errors``: what is still missing before people can answer it. ``normalise`` then keeps each
  kind's own fields only.

A block's id never changes, because answers are stored by it. ``shape_key`` says when an edited block still
answers the same way, so that the answers it has stay its own.

The web client checks the same rules and says the same ``MESSAGES``.
"""

from __future__ import annotations

import json
import re
from typing import Annotated, Literal

from pydantic import (
    AfterValidator,
    BaseModel,
    ConfigDict,
    Field,
    StringConstraints,
    ValidationError,
)

MAX_BLOCKS = 60
QUESTION_MAX = 200
MARKDOWN_MAX = 2000
PLACEHOLDER_MAX = 200
UNIT_MAX = 8
OPTIONS_MIN = 2
OPTIONS_MAX = 12
OPTION_MAX = 80
STEPS = (1, 0.5, 0.1)
NUMBER_BOUND = 1_000_000

#: The most a form's blocks may take as compact UTF-8 JSON. The database holds a draft to 256 KiB in its
#: stored form (``forms_draft_size``); this leaves room for jsonb's own overhead.
SIZE_MAX = 200_000

KINDS = ("section", "short_answer", "long_answer", "number", "choice", "text", "evidence")
QUESTION_KINDS = ("short_answer", "long_answer", "number", "choice")
#: The kinds of block a form of each use may have.
KINDS_OF_USE: dict[str, tuple[str, ...]] = {
    "final_review": KINDS,
    "assignment": tuple(kind for kind in KINDS if kind != "evidence"),
    "project_description": ("section", "short_answer", "long_answer", "choice", "text"),
}
ROLES = ("meeting_ta", "review_ta", "instructor")
SOURCES = (
    "sprint_report",
    "release_summary",
    "test_report",
    "burnup",
    "attendance",
    "repositories",
)

#: What stops a form from being published, in the web client's own words.
MESSAGES: dict[str, str] = {
    "question_empty": "Write the question",
    "question_long": f"Keep the question under {QUESTION_MAX} characters",
    "title_empty": "Write the section’s title",
    "text_empty": "Write the text",
    "range": "The lowest value must be below the highest",
    "options_few": "Add at least two options",
    "options_same": "Two options are the same",
    "link": "Links start with http:// or https://",
    "markdown_long": f"Keep it under {MARKDOWN_MAX:,} characters",
    "no_question": "Add at least one question before publishing",
}

_LINK = re.compile(r"\[[^\]]*\]\(([^)]*)\)")
_HTTP = re.compile(r"https?://", re.IGNORECASE)


class DraftError(ValueError):
    """A list of blocks that is no form. Its message is safe to show and to log: it names a block by its
    place and a field of ours, never anything that was typed."""


def is_storable(text: str) -> bool:
    """Whether the database can hold ``text``: no NUL, and no half of a surrogate pair."""
    return "\x00" not in text and not any("\ud800" <= ch <= "\udfff" for ch in text)


def _storable(text: str) -> str:
    if not is_storable(text):
        raise ValueError("not storable")
    return text


def _step(value: float) -> float:
    if value not in STEPS:
        raise ValueError("not a step")
    return value


def _text(max_length: int):
    return Annotated[str, Field(max_length=max_length), AfterValidator(_storable)]


# \Z, not $: a trailing newline is not part of an id.
_Id = Annotated[str, StringConstraints(pattern=re.compile(r"^[A-Za-z0-9_-]{1,40}\Z"))]
_Markdown = _text(MARKDOWN_MAX)
_Bound = Annotated[float, Field(ge=-NUMBER_BOUND, le=NUMBER_BOUND, allow_inf_nan=False)]
_Step = Annotated[float, AfterValidator(_step)]


class _Strict(BaseModel):
    # hide_input_in_errors: a validation error must not carry a question into a log.
    model_config = ConfigDict(extra="forbid", strict=True, hide_input_in_errors=True)


class _Option(_Strict):
    id: _Id
    label: _text(OPTION_MAX)


_Options = Annotated[list[_Option], Field(max_length=OPTIONS_MAX)]


class _Section(_Strict):
    id: _Id
    kind: Literal["section"]
    title: _text(QUESTION_MAX)
    intro_md: _Markdown = ""


class _Text(_Strict):
    id: _Id
    kind: Literal["text"]
    body_md: _Markdown


class _Evidence(_Strict):
    id: _Id
    kind: Literal["evidence"]
    source: Literal[SOURCES]


class _Question(_Strict):
    """A Short or Long answer, and what every question has. The settings of the other kinds are allowed on
    each of them (see the module docstring)."""

    id: _Id
    kind: Literal["short_answer", "long_answer"]
    question: _text(QUESTION_MAX)
    asked: Literal["once", "each_member"]
    guidelines_md: _Markdown = ""
    team_note_md: _Markdown = ""
    placeholder: _text(PLACEHOLDER_MAX) = ""
    required: bool = False
    answered_by: list[Literal[ROLES]] | None = None
    min: _Bound | None = None
    max: _Bound | None = None
    step: _Step | None = None
    unit: _text(UNIT_MAX) = ""
    options: _Options = []
    multiple: bool = False


class _Number(_Question):
    kind: Literal["number"]
    # Null while the field is being typed in; publishing refuses it.
    min: _Bound | None
    max: _Bound | None
    step: _Step


class _Choice(_Question):
    kind: Literal["choice"]
    options: _Options
    multiple: bool


_MODELS: dict[str, type[_Strict]] = {
    "section": _Section,
    "short_answer": _Question,
    "long_answer": _Question,
    "number": _Number,
    "choice": _Choice,
    "text": _Text,
    "evidence": _Evidence,
}


# ------------------------------------------------------------------ drafts ----


def _malformed(place: int, exc: ValidationError) -> DraftError:
    """The first thing wrong with the block at ``place`` (from 1), without what was typed."""
    first = exc.errors(include_input=False, include_url=False, include_context=False)[0]
    field = str(first["loc"][0]) if first["loc"] else ""
    if first["type"] == "string_too_long" and field == "question":
        return DraftError(MESSAGES["question_long"])
    if first["type"] == "string_too_long" and field.endswith("_md"):
        return DraftError(MESSAGES["markdown_long"])
    if first["type"] == "extra_forbidden":  # the field's name is the caller's: not repeated
        return DraftError(f"Block {place} has a field that its kind does not have")
    return DraftError(f"Block {place} is not valid: {field}")


def _check_use(place: int, block: dict, use: str) -> None:
    """What only some of the uses have."""
    if use == "final_review":
        if is_question(block):
            roles = block.get("answered_by")
            if not roles or len(set(roles)) != len(roles):
                raise DraftError(f"Block {place} is not valid: answered_by")
        return
    if use == "project_description":
        if block["kind"] not in KINDS_OF_USE[use]:
            raise DraftError(f"Block {place} is not valid: a description template has no such kind")
        if block.get("asked", "once") != "once":
            raise DraftError(f"Block {place} is not valid: a description template asks once")
    elif block["kind"] not in KINDS_OF_USE[use]:
        raise DraftError(f"Block {place} is not valid: only a review form shows evidence")
    if "answered_by" in block or block.get("team_note_md"):
        raise DraftError(f"Block {place} is not valid: only a review form has roles and team notes")


def _completed(block: dict) -> dict:
    """The block with the fields it may leave out, so that whoever reads a draft finds them."""
    if block["kind"] == "section":
        return {"intro_md": "", **block}
    if is_question(block):
        return {"guidelines_md": "", "required": False, **block}
    return block


def parse_draft(blocks: list, use: str) -> list[dict]:
    """``blocks``, once they are a well-formed draft of a form for ``use``; else ``DraftError``. They are
    answered as they came, but for the few fields a block may leave out."""
    if not isinstance(blocks, list):
        raise DraftError("A form is a list of blocks")
    if len(blocks) > MAX_BLOCKS:
        raise DraftError(f"A form holds at most {MAX_BLOCKS} blocks")
    ids: set[str] = set()
    for place, block in enumerate(blocks, start=1):
        kind = block.get("kind") if isinstance(block, dict) else None
        model = _MODELS.get(kind) if isinstance(kind, str) else None
        if model is None:
            raise DraftError(f"Block {place} is not a kind of block")
        try:
            model.model_validate(block)
        except ValidationError as exc:
            raise _malformed(place, exc) from None
        if block["id"] in ids:
            raise DraftError("Two blocks have the same id")
        ids.add(block["id"])
        options = [option["id"] for option in block.get("options", [])]
        if len(set(options)) != len(options):
            raise DraftError(f"Block {place} is not valid: options")
        _check_use(place, block, use)
    size = len(json.dumps(blocks, ensure_ascii=False, separators=(",", ":")).encode())
    if size > SIZE_MAX:
        raise DraftError("This form is too long")
    return [_completed(block) for block in blocks]


# -------------------------------------------------------------- publishing ----


def _filled_options(block: dict) -> list[dict]:
    """The options that say something, trimmed. A blank one is an unfinished line, not a choice."""
    trimmed = [{"id": o["id"], "label": o["label"].strip()} for o in block.get("options") or []]
    return [option for option in trimmed if option["label"]]


def _options_error(block: dict) -> str | None:
    labels = [option["label"].lower() for option in _filled_options(block)]
    if len(labels) < OPTIONS_MIN:
        return "options_few"
    return "options_same" if len(set(labels)) != len(labels) else None


def _markdown_error(text: str) -> str | None:
    if any(not _HTTP.match(address.strip()) for address in _LINK.findall(text)):
        return "link"
    return "markdown_long" if len(text) > MARKDOWN_MAX else None


def _block_errors(block: dict, use: str) -> dict[str, str]:
    """``{field: key of MESSAGES}``, at most one per field."""
    kind = block["kind"]
    found: dict[str, str | None] = {}
    if kind == "section":
        found["title"] = None if block["title"].strip() else "title_empty"
        found["intro_md"] = _markdown_error(block.get("intro_md", ""))
    elif kind == "text":
        found["body_md"] = (
            _markdown_error(block["body_md"]) if block["body_md"].strip() else "text_empty"
        )
    elif is_question(block):
        if not block["question"].strip():
            found["question"] = "question_empty"
        elif len(block["question"]) > QUESTION_MAX:
            found["question"] = "question_long"
        if kind == "number":
            low, high = block.get("min"), block.get("max")
            found["range"] = None if None not in (low, high) and low < high else "range"
        if kind == "choice":
            found["options"] = _options_error(block)
        found["guidelines_md"] = _markdown_error(block.get("guidelines_md", ""))
        if use == "final_review":
            found["team_note_md"] = _markdown_error(block.get("team_note_md", ""))
    return {field: key for field, key in found.items() if key}


def publish_errors(blocks: list[dict], use: str) -> list[dict]:
    """What stops a well-formed draft from being published, in block order: ``{block_id, field,
    message}``. The error of the form itself (no question in it) comes last, on no block."""
    errors = [
        {"block_id": block["id"], "field": field, "message": MESSAGES[key]}
        for block in blocks
        for field, key in _block_errors(block, use).items()
    ]
    if not any(is_question(block) for block in blocks):
        errors.append({"block_id": None, "field": "form", "message": MESSAGES["no_question"]})
    return errors


def _normalised(block: dict, use: str) -> dict:
    def text(field: str) -> str:
        return (block.get(field) or "").strip()

    kind = block["kind"]
    out: dict = {"id": block["id"], "kind": kind}
    if kind == "section":
        return out | {"title": text("title"), "intro_md": text("intro_md")}
    if kind == "text":
        return out | {"body_md": text("body_md")}
    if kind == "evidence":
        return out | {"source": block["source"]}
    out |= {"question": text("question"), "guidelines_md": text("guidelines_md")}
    if use == "final_review":
        out["team_note_md"] = text("team_note_md")
    if kind in ("short_answer", "long_answer"):
        out["placeholder"] = text("placeholder")
    out |= {"required": bool(block.get("required")), "asked": block["asked"]}
    if use == "final_review":
        out["answered_by"] = list(block["answered_by"])
    if kind == "number":
        out |= {key: block[key] for key in ("min", "max", "step")} | {"unit": text("unit")}
    if kind == "choice":
        out |= {"options": _filled_options(block), "multiple": bool(block.get("multiple"))}
    return out


def normalise(blocks: list[dict], use: str) -> list[dict]:
    """The blocks as they are published: each kind's own fields only, every one of them present, texts
    trimmed, blank options gone."""
    return [_normalised(block, use) for block in blocks]


# --------------------------------------------------------- reading a block ----


def is_question(block: dict) -> bool:
    return block["kind"] in QUESTION_KINDS


def shape_key(block: dict) -> str:
    """Equal exactly when two versions of a block answer the same way: the same kind, asked as often, of the
    same roles, and for a Number the same range and step, for a Choice the same options and how many may be
    picked. Wording, guidelines, ``required``, a unit and the block's place change nothing."""
    kind = block["kind"]
    shape: list = [kind, block.get("asked"), sorted(block.get("answered_by") or [])]
    if kind == "number":
        shape += [
            None if block[key] is None else float(block[key]) for key in ("min", "max", "step")
        ]
    if kind == "choice":
        shape += [sorted([o["id"], o["label"]] for o in block["options"]), bool(block["multiple"])]
    return json.dumps(shape)


def counts(blocks: list[dict]) -> dict:
    return {
        "sections": sum(block["kind"] == "section" for block in blocks),
        "questions": sum(is_question(block) for block in blocks),
    }


def section_names(blocks: list[dict]) -> list[str]:
    return [block["title"] for block in blocks if block["kind"] == "section"]


def differs(published: list[dict], draft: list[dict]) -> bool:
    """Whether publishing ``draft`` would change what people see, in content or in order. The settings a
    draft keeps from another kind, and spaces around a text, are not a change."""

    def seen(blocks: list[dict]) -> list[dict]:
        # As a review form, which keeps every field; an assignment's blocks have no roles to keep.
        return [
            _normalised({"answered_by": [], **block}, "final_review")
            if is_question(block)
            else _normalised(block, "final_review")
            for block in blocks
        ]

    return seen(published) != seen(draft)
