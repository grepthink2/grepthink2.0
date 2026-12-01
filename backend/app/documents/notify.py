"""Telling a team's TAs that the team finalized a document: in the app, and by email through the outbox.

The recipients are the team's meeting TA (``projects.assigned_ta_id``) and its Review TA
(``project_review_tas``), each once, and never the person who finalized. Each recipient with an email
address gets one ``document_finalized`` email per finalized revision: the outbox's dedupe key names the
document, the revision and the recipient, so a retried finalize sends nothing twice. The email's words
are ``app/emails/templates/document_finalized``; each recipient's row says which of the two TAs they are.

Nothing here can fail a finalize, which has already been saved: a failure is logged at WARNING with ids
and the error's type only (a database error's message can quote a row, names and addresses included).
"""

from __future__ import annotations

import logging
from datetime import UTC, datetime

from app.core.db import fan_out
from app.core.errors import DatabaseError
from app.institutions.controller import institution_timezone
from app.notifications.controller import notify_document_finalized
from app.outbox import controller as outbox
from app.utils.profiles import profile_display_name
from app.utils.urls import frontend_url

logger = logging.getLogger(__name__)

#: The outbox kind (``app.outbox.kinds``): transactional, so no preference switches it off.
EMAIL_KIND = "document_finalized"


def recipients(project: dict, review_ta_ids: list[str], finalizer_id: str) -> list[str]:
    """The meeting TA, then the Review TAs, each once, without the finalizer."""
    out: list[str] = []
    for uid in [project.get("assigned_ta_id"), *review_ta_ids]:
        if not uid or str(uid).lower() == str(finalizer_id).lower():
            continue
        if str(uid).lower() not in {o.lower() for o in out}:
            out.append(str(uid))
    return out


def document_link(project_id: str, document_id: str) -> str:
    return f"{frontend_url()}/app/projects/{project_id}/documents/{document_id}"


def _now() -> datetime:
    return datetime.now(UTC)


def _zone(institution_id: object) -> str | None:
    """The school's zone for the email's time, or ``None`` when the schools can't be read: the
    notice must still go out, and the email then gives the time in UTC."""
    try:
        return institution_timezone(institution_id).key
    except DatabaseError:
        return None


def _same(a: object, b: object) -> bool:
    return str(a).lower() == str(b).lower()


def notify_finalized(
    client,
    *,
    project: dict,
    document_id: str,
    document_title: str,
    revision: int,
    finalizer_id: str,
    document_kind: str | None = None,
) -> None:
    """Notify the team's TAs that ``document_id`` was finalized at ``revision``. ``project`` carries
    ``id``, ``name``, ``class_id`` and ``assigned_ta_id``; ``document_kind`` is the kind's title
    ("Sprint report"). Never raises.

    Round trips: the Review TAs beside the class, then the recipients' addresses with the
    finalizer's name, then the notifications and the emails side by side; nothing past the first
    when nobody is to be told.
    """
    try:
        class_id = project.get("class_id")
        first = {
            "review": lambda: (
                (
                    client.table("project_review_tas")
                    .select("user_id")
                    .eq("project_id", str(project["id"]))
                    .execute()
                ).data
                or []
            )
        }
        if class_id:
            first["class"] = lambda: (
                (
                    client.table("classes")
                    .select("name, institution_id")
                    .eq("id", str(class_id))
                    .limit(1)
                    .execute()
                ).data
                or []
            )
        reads = fan_out(first)
        ids = recipients(project, [r["user_id"] for r in reads["review"]], finalizer_id)
        if not ids:
            return
        class_row = (reads.get("class") or [{}])[0]
        profiles = (
            client.table("profiles")
            .select("id, email, first_name, last_name")
            .in_("id", [*ids, str(finalizer_id)])
            .execute()
        ).data or []
        people = [person for person in profiles if not _same(person["id"], finalizer_id)]
        finalizer = next((p for p in profiles if _same(p["id"], finalizer_id)), None)
        shared = {
            "project_name": project.get("name") or "",
            "document_title": document_title,
            "link": document_link(project["id"], document_id),
            "class_name": class_row.get("name"),
            "document_kind": document_kind,
            "finalizer_name": profile_display_name(finalizer) if finalizer else None,
            "finalized_at": _now().isoformat(),
            "timezone": _zone(class_row.get("institution_id")),
        }
        # The first three are the email's own; the rest it goes without when there is nothing to say.
        required = ("project_name", "document_title", "link")
        payload = {key: value for key, value in shared.items() if value or key in required}
        meeting_ta = project.get("assigned_ta_id")
        emails = [
            outbox.OutboxRow(
                kind=EMAIL_KIND,
                to_email=person["email"],
                # A TA who holds both seats for the team reads as its Meeting TA.
                payload={
                    **payload,
                    "recipient_role": "meeting_ta"
                    if _same(person["id"], meeting_ta)
                    else "review_ta",
                },
                user_id=str(person["id"]),
                class_id=project.get("class_id"),
                created_by=str(finalizer_id),
                dedupe_key=f"{EMAIL_KIND}:{document_id}:{revision}:{person['id']}",
            )
            for person in people
            if (person.get("email") or "").strip()
        ]
        jobs = {
            "in_app": lambda: notify_document_finalized(
                recipient_ids=ids,
                project_name=payload["project_name"],
                document_title=document_title,
                document_id=str(document_id),
                project_id=str(project["id"]),
                class_id=project.get("class_id"),
                finalizer_id=str(finalizer_id),
            )
        }
        if emails:
            jobs["email"] = lambda: outbox.enqueue(client, emails, return_rows=False)
        fan_out(jobs)
    except Exception as exc:
        logger.warning(
            "documents: finalize notice failed | document=%s revision=%s error=%s",
            document_id,
            revision,
            type(exc).__name__,
        )
