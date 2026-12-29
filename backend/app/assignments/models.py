"""
Assignment request/response models
"""

import datetime
from typing import Literal, Self
from uuid import UUID

from pydantic import BaseModel, Field, model_validator


class CreateAssignmentRequest(BaseModel):
    """Request model for creating a new assignment (class instructor only)."""

    class_id: UUID
    title: str
    open_date: datetime.date
    close_date: datetime.date
    status: Literal["draft", "publish"] = "draft"
    assignment_type: Literal["tsr", "interest_form", "feedback", "custom"] | None = None


class UpdateAssignmentRequest(BaseModel):
    """Request model for editing an existing assignment. All fields optional.

    ``accept_until`` opens a late-submission window after the deadline (must be after ``due_at``);
    ``clear_accept_until`` closes it again. Once a published assignment's deadline has passed,
    ``close_date`` can no longer be moved and the assignment can no longer be unpublished (400):
    the original deadline is kept and late work shows as late. A draft can always be rescheduled.
    """

    title: str | None = None
    open_date: datetime.date | None = None
    close_date: datetime.date | None = None
    status: Literal["draft", "publish"] | None = None
    assignment_type: Literal["tsr", "interest_form", "feedback", "custom"] | None = None
    accept_until: datetime.datetime | None = None
    clear_accept_until: bool = False


class SetLateWindowRequest(BaseModel):
    """Set, move or remove an assignment's late window (the class instructor, or a TA with the
    class's late-window permission on a TSR assignment).

    ``accept_until`` is required: a time after the deadline (``due_at``) sets or moves the window,
    and ``null`` removes it. A time without an offset is read as UTC.
    """

    accept_until: datetime.datetime | None


class UpdateTSREntryRequest(BaseModel):
    """Request model for updating the editable fields of a TSR linked to an assignment.

    ``percent_contribution`` is a percentage from 0 to 100; outside it is a 422.
    """

    percent_contribution: int | None = Field(default=None, ge=0, le=100)
    positive_feedback: str | None = None
    constructive_feedback: str | None = None
    scrum_master_tickets: str | None = None
    scrum_master_assessment: str | None = None
    scrum_master_notes: str | None = None


class TextPair(BaseModel):
    """Two different TSR answers, by their TSR ids. The ids are only looked up among the rows the
    caller may read, never put in a query."""

    a: str = Field(max_length=64)
    b: str = Field(max_length=64)

    @model_validator(mode="after")
    def _two_answers(self) -> Self:
        if self.a == self.b:
            raise ValueError("a and b must be two different answers")
        return self


class CheckTextsRequest(BaseModel):
    """Request model for the check of TSR answers that may come from one text."""

    question: Literal["went_well", "to_improve"]
    pairs: list[TextPair] = Field(min_length=1, max_length=40)


class SubmitFeedbackRequest(BaseModel):
    """Request model for submitting (or updating) a student's feedback response."""

    q1_liked: str
    q2_frustrating: str
    q3_missing_feature: str
    q4_bugs: str
    q5_suggestions: str
