"""
Office hours views — parameter handling and responses.

The list answers ``{"office_hours": [...]}``; a create, an edit or a change of cancelled dates
answers the slot itself; a delete answers 204.
"""

from uuid import UUID

from fastapi import Depends, Response, status

from app.dependencies import require_user
from app.office_hours import controller
from app.office_hours.models import CancellationsUpdate, OfficeHoursCreate, OfficeHoursUpdate


def list_office_hours(class_id: UUID, user_id: str = Depends(require_user)):
    return controller.list_office_hours(class_id, user_id)


def create_office_hours(
    class_id: UUID, data: OfficeHoursCreate, user_id: str = Depends(require_user)
):
    return controller.create_office_hours(class_id, user_id, data)


def update_office_hours(
    office_hour_id: UUID, data: OfficeHoursUpdate, user_id: str = Depends(require_user)
):
    return controller.update_office_hours(office_hour_id, user_id, data)


def delete_office_hours(office_hour_id: UUID, user_id: str = Depends(require_user)) -> Response:
    controller.delete_office_hours(office_hour_id, user_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


def set_cancellations(
    office_hour_id: UUID, data: CancellationsUpdate, user_id: str = Depends(require_user)
):
    return controller.set_cancellations(office_hour_id, user_id, data)
