"""Forms views: parameters, the caller, and the answers.

What writes is limited per signed-in user (``_forms_rate_key``): the editor saves a draft by itself after
each pause in typing, and each save can be 200 kB.
"""

from uuid import UUID

from fastapi import Depends, Query, Request, Response, status
from slowapi.util import get_remote_address

from app.dependencies import require_user
from app.forms import controller, project_template
from app.forms.models import (
    CreateFormRequest,
    DiscardRequest,
    FormUse,
    PatchFormRequest,
    PublishFormRequest,
    SaveDraftRequest,
)
from app.limiter import limiter


def _caller(request: Request, user_id: str = Depends(require_user)) -> str:
    """The signed-in user, also kept on the request as its rate-limit key."""
    request.state.forms_rate_key = user_id
    return user_id


def _forms_rate_key(request: Request) -> str:
    """A limited request's bucket: the signed-in user's own. On Vercel every request arrives from the
    proxy's address, so a limit keyed by address would be one bucket for everybody; the address is only
    a fallback (the limit is checked after ``_caller`` has run)."""
    return getattr(request.state, "forms_rate_key", None) or get_remote_address(request)


# authoring


def list_forms(class_id: UUID, user_id: str = Depends(require_user)) -> dict:
    return controller.list_forms(user_id, class_id)


def list_starts(
    class_id: UUID, use: FormUse = Query(...), user_id: str = Depends(require_user)
) -> dict:
    return controller.list_starts(user_id, class_id, use)


@limiter.limit("20/minute", key_func=_forms_rate_key)
def create_form(
    request: Request, class_id: UUID, data: CreateFormRequest, user_id: str = Depends(_caller)
) -> dict:
    return controller.create_form(user_id, class_id, data)


def get_form(form_id: UUID, user_id: str = Depends(require_user)) -> dict:
    return controller.get_form(user_id, form_id)


@limiter.limit("60/minute", key_func=_forms_rate_key)
def save_draft(
    request: Request, form_id: UUID, data: SaveDraftRequest, user_id: str = Depends(_caller)
) -> dict:
    return controller.save_draft(user_id, form_id, data)


def patch_form(form_id: UUID, data: PatchFormRequest, user_id: str = Depends(require_user)) -> dict:
    return controller.patch_form(user_id, form_id, data)


@limiter.limit("20/minute", key_func=_forms_rate_key)
def publish_form(
    request: Request, form_id: UUID, data: PublishFormRequest, user_id: str = Depends(_caller)
) -> dict:
    return controller.publish_form(user_id, form_id, data)


@limiter.limit("20/minute", key_func=_forms_rate_key)
def discard_changes(
    request: Request,
    form_id: UUID,
    data: DiscardRequest | None = None,
    user_id: str = Depends(_caller),
) -> dict:
    return controller.discard_changes(user_id, form_id, data)


@limiter.limit("20/minute", key_func=_forms_rate_key)
def delete_form(request: Request, form_id: UUID, user_id: str = Depends(_caller)) -> Response:
    controller.delete_form(user_id, form_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


# the description template in use


def get_project_template(class_id: UUID, user_id: str = Depends(require_user)) -> dict:
    return project_template.get_project_template(user_id, class_id)
