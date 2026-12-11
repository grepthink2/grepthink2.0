"""
TA Management request models — class-TA designation, project-TA assignment,
project meeting/Zoom metadata, and per-week attendance.
"""

from typing import Annotated, Literal
from uuid import UUID

from pydantic import AfterValidator, BaseModel, StringConstraints

from app.utils.links import http_link

#: The ``meetings_zoom_url_length`` CHECK: past it, the database would refuse the write.
ZOOM_URL_MAX_LENGTH = 500


def _slot_link(url: str | None) -> str | None:
    """A slot's Zoom link as it will be stored. ``None`` (not sent) and a blank (clear the link)
    pass as they are; anything else must be a full ``http(s)://`` address, the team meeting's rule."""
    if not url:
        return url
    return http_link(url)


SlotZoomUrl = Annotated[
    str | None,
    StringConstraints(strip_whitespace=True, max_length=ZOOM_URL_MAX_LENGTH),
    AfterValidator(_slot_link),
]


class SetClassTARequest(BaseModel):
    """Designate (is_ta=True) or undesignate (is_ta=False) an enrolled student
    as a TA for the class. Instructor only."""

    user_id: UUID
    is_ta: bool = True


class AssignProjectTARequest(BaseModel):
    """Assign a class TA to a project, or clear the assignment with ta_id=None.
    Instructor only."""

    ta_id: UUID | None = None


class UpsertAttendanceRequest(BaseModel):
    """Mark one person present/late/absent for a (project, week, meeting)."""

    person_id: UUID
    week_number: int
    meeting_in_week: int = 1
    status: Literal["present", "late", "absent"]


class MarkAllPresentRequest(BaseModel):
    """Mark every team member present for a (project, week, meeting)."""

    week_number: int
    meeting_in_week: int = 1


class SetMeetingCadenceRequest(BaseModel):
    """Set a class's TA-meeting cadence (class instructor only). Omitted fields are
    left unchanged."""

    meetings_per_week: int | None = None
    meeting_duration_minutes: int | None = None


class UpdateProjectMeetingRequest(BaseModel):
    """Update a project's Zoom link / recurring meeting slot.

    Any field left as ``None`` is unchanged. Send an empty string to clear a
    field (e.g. ``zoom_url=""`` removes the link). ``meeting_in_week`` selects
    which of the team's weekly meetings (1, 2, …) this slot is. A link is a full
    ``http(s)://`` address of at most 500 characters, stripped before it is
    checked: anything else is a 422 that says how to write it.
    """

    meeting_in_week: int = 1
    zoom_url: SlotZoomUrl = None
    meeting_day: str | None = None
    meeting_time: str | None = None
