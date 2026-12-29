"""Request models of the forms routes. The blocks themselves are checked by ``app.forms.blocks``, which
says what is wrong without repeating what was typed."""

from __future__ import annotations

from typing import Annotated, Literal
from uuid import UUID

from pydantic import AfterValidator, BaseModel, Field, StringConstraints, model_validator

from app.forms.blocks import is_storable

TITLE_MAX = 200
#: ``forms.draft_rev`` is an integer column.
_REV_MAX = 2_147_483_647

FormUse = Literal["final_review", "assignment", "project_description"]


def _storable(text: str) -> str:
    if not is_storable(text):
        raise ValueError("holds a character that cannot be saved")
    return text


_Title = Annotated[
    str,
    StringConstraints(strip_whitespace=True, max_length=TITLE_MAX),
    AfterValidator(_storable),
]
_Rev = Annotated[int, Field(ge=0, le=_REV_MAX)]


class FormStart(BaseModel):
    """What a new form is copied from: a template's key, another form's id, the blocks read from a pasted
    outline, or nothing."""

    source: Literal["template", "form", "outline", "blank"] = Field(alias="from")
    id: str | None = Field(None, max_length=64)
    blocks: list | None = None

    @model_validator(mode="after")
    def _has_what_it_names(self) -> FormStart:
        if self.source in ("template", "form") and not self.id:
            raise ValueError("this start needs an id")
        if self.source == "outline" and self.blocks is None:
            raise ValueError("an outline needs its blocks")
        return self


class CreateFormRequest(BaseModel):
    use: FormUse
    assignment_id: UUID | None = None
    start: FormStart
    title: _Title | None = None

    @model_validator(mode="after")
    def _assignment_when_it_is_one(self) -> CreateFormRequest:
        if (self.use == "assignment") != (self.assignment_id is not None):
            raise ValueError("assignment_id goes with an assignment's form, and only there")
        return self


class SaveDraftRequest(BaseModel):
    rev: _Rev
    title: _Title
    blocks: list
    filled_in_by: Literal["each_student", "team"] | None = None


class PatchFormRequest(BaseModel):
    team_page_on: bool


class PublishFormRequest(BaseModel):
    rev: _Rev


class DiscardRequest(BaseModel):
    """``rev`` is the draft the caller is looking at. Without one, whatever the draft is now goes."""

    rev: _Rev | None = None
