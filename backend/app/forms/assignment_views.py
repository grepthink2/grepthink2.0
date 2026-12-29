"""Views of a custom assignment's form: parameters, the caller, and the answers."""

from uuid import UUID

from fastapi import Depends, Request

from app.dependencies import require_user
from app.forms import submissions
from app.forms.assignment_models import SubmitFormRequest
from app.forms.views import _caller, _forms_rate_key
from app.limiter import limiter


def get_assignment_form(assignment_id: UUID, user_id: str = Depends(require_user)) -> dict:
    return submissions.get_assignment_form(user_id, assignment_id)


@limiter.limit("30/minute", key_func=_forms_rate_key)
def submit_form(
    request: Request,
    assignment_id: UUID,
    data: SubmitFormRequest,
    user_id: str = Depends(_caller),
) -> dict:
    return submissions.submit_form(user_id, assignment_id, data)


def list_submissions(assignment_id: UUID, user_id: str = Depends(require_user)) -> dict:
    return submissions.list_submissions(user_id, assignment_id)
