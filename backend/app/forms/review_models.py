"""The request models of the review form in use. An answer's value is checked against its block
(``app.forms.values``), once the block is known."""

from __future__ import annotations

from typing import Any, Literal
from uuid import UUID

from pydantic import BaseModel, Field


class ReviewAnswerIn(BaseModel):
    block_id: str
    role: Literal["meeting_ta", "review_ta", "instructor"]
    #: The member it is about, on a question asked for each one.
    subject_id: UUID | None = None
    #: Null clears the answer.
    value: Any = None


class SaveReviewAnswersRequest(BaseModel):
    #: The version of the form the caller is looking at.
    version: int
    answers: list[ReviewAnswerIn] = Field(min_length=1, max_length=200)
