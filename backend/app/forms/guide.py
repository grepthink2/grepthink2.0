"""What students read before their final review, "How you'll be reviewed".

Who may: the class instructor and anyone enrolled. The answer is built field by field from the published
version: a question and its note for the team, under its section. Guidelines, placeholders, who answers,
evidence and answers are never in it, and neither is a block or a note that is only in the draft. The title is
the form's own, not a version's: a change of it shows at once.
"""

from __future__ import annotations

from uuid import UUID

from app.core import authz
from app.core.db import get_client
from app.forms.blocks import is_question
from app.forms.controller import published_blocks, review_form_of


def guide_of(title: str, blocks: list[dict]) -> dict | None:
    """The questions of published ``blocks`` that have a note, under the sections they are in; None when no
    question has one. Those before the first section are under a section with no title."""
    sections: list[dict] = [{"title": None, "items": []}]
    for block in blocks:
        if block["kind"] == "section":
            sections.append({"title": block["title"], "items": []})
        elif is_question(block) and (block.get("team_note_md") or "").strip():
            sections[-1]["items"].append(
                {"question": block["question"], "note_md": block["team_note_md"]}
            )
    told = [section for section in sections if section["items"]]
    return {"title": title, "sections": told} if told else None


def get_review_guide(user_id: str, class_id: UUID) -> dict:
    """The class's guide; None while its form is not published, is not shown to students, or has no note."""
    client = get_client()
    authz.require_class_access(client, user_id, class_id)
    form = review_form_of(client, class_id)
    if form is None or not form["team_page_on"]:
        return {"guide": None}
    in_use = published_blocks(client, form)
    return {"guide": None if in_use is None else guide_of(form["title"], in_use)}
