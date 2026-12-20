"""
TSR request models
"""

from uuid import UUID

from pydantic import BaseModel, Field


class CreateTSRRequest(BaseModel):
    """
    Request model for submitting a TSR.

    evaluator_id is derived from the auth token.
    project_id and week identify which project/sprint this belongs to.
    assignment_id optionally links this TSR to a specific TSR-type assignment.
    Scrum Master fields are optional, and only the TSR's scrum master may send them
    (``app.tsr.scrum_master``).
    percent_contribution is a percentage from 0 to 100, the web form's range (else 422).
    """

    evaluatee_id: UUID
    project_id: UUID
    week: int
    percent_contribution: int = Field(ge=0, le=100)
    positive_feedback: str
    constructive_feedback: str
    scrum_master_tickets: str | None = None
    scrum_master_assessment: str | None = None
    scrum_master_notes: str | None = None
    assignment_id: UUID | None = None
