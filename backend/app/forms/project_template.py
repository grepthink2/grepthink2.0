"""What a class's Create Project asks for a project's description: its published description template.

Who may: the class instructor and anyone enrolled. A class that has none, or has not published it, gets
GrepThink's start, so a draft is never read by anyone but its author.

Nothing about the answers is here. The browser writes them into the project's description, one Markdown text,
and ``POST /api/projects`` stores that text as it always did; whether a required prompt was answered is the
browser's to check.
"""

from __future__ import annotations

from uuid import UUID

from app.core import authz
from app.core.db import get_client
from app.forms.controller import PROJECT_DESCRIPTION, description_template_of, published_blocks
from app.forms.templates import TEMPLATES

#: The fields a block is read with, those of them its kind has. A field that is not here reaches nobody.
_FIELDS = (
    "id",
    "kind",
    "title",
    "intro_md",
    "question",
    "placeholder",
    "guidelines_md",
    "required",
    "options",
    "multiple",
    "body_md",
)


def _template_out(version: int | None, title: str, blocks: list[dict]) -> dict:
    return {
        "template": {
            "version": version,
            "title": title,
            "blocks": [{field: b[field] for field in _FIELDS if field in b} for b in blocks],
        }
    }


def get_project_template(user_id: str, class_id: UUID) -> dict:
    """The published template, or GrepThink's start with ``version`` None."""
    client = get_client()
    authz.require_class_access(client, user_id, class_id)
    form = description_template_of(client, class_id)
    in_use = None if form is None else published_blocks(client, form)
    if form is None or in_use is None:
        start = TEMPLATES[PROJECT_DESCRIPTION]
        return _template_out(None, start.title, start.blocks)
    return _template_out(form["published_version"], form["title"], in_use)
