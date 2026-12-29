"""Request models of a custom assignment's routes. The answers themselves are checked against the form's
blocks (``app.forms.submissions``), which says what is wrong without repeating what was typed."""

from __future__ import annotations

from typing import Any
from uuid import UUID

from pydantic import BaseModel, Field


class SubmissionAnswerIn(BaseModel):
    """One answer; ``subject_id`` is the person it is about, on a question asked for each team member.
    An empty ``value`` clears it."""

    block_id: str
    subject_id: UUID | None = None
    value: Any = None


class SubmitFormRequest(BaseModel):
    """Every answer of one place: what is left out is cleared. ``project_id`` is the team it is for, null
    for a student on no team, and ``version`` the one of the form that was answered."""

    project_id: UUID | None = None
    version: int
    answers: list[SubmissionAnswerIn] = Field(max_length=400)
