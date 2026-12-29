"""Views of the review form in use: a team's form and its answers, the evidence about the team, and what
students read before their review."""

from uuid import UUID

from fastapi import Depends, Query, Request

from app.dependencies import require_user
from app.forms import evidence, guide, review
from app.forms.blocks import SOURCES
from app.forms.review_models import SaveReviewAnswersRequest
from app.forms.views import _caller, _forms_rate_key
from app.limiter import limiter


def get_review_form(project_id: UUID, user_id: str = Depends(require_user)) -> dict:
    return review.get_review_form(user_id, project_id)


@limiter.limit("30/minute", key_func=_forms_rate_key)
def save_review_answers(
    request: Request,
    project_id: UUID,
    data: SaveReviewAnswersRequest,
    user_id: str = Depends(_caller),
) -> dict:
    return review.save_review_answers(user_id, project_id, data)


def get_evidence(
    project_id: UUID,
    sources: str | None = Query(None, max_length=200),
    user_id: str = Depends(require_user),
) -> dict:
    """``sources``: names separated by commas; every source without it."""
    asked = SOURCES if sources is None else [name for name in sources.split(",") if name]
    return evidence.get_evidence(user_id, project_id, list(dict.fromkeys(asked)))


def get_review_guide(class_id: UUID, user_id: str = Depends(require_user)) -> dict:
    return guide.get_review_guide(user_id, class_id)
