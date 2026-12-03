"""The kinds of email the outbox sends, and what each one renders to.

Every outbox row names its ``kind``. The dispatcher looks the kind up here and calls its
``render`` with the row's ``payload`` when the email goes out, so what a row stores is data, not
finished text. A render function hands the payload to ``app.emails.render_email``, which holds
the words and the look; a payload key added later must be optional there, because a row queued
before a deploy is rendered after it. To add a kind, write its templates (``app/emails``) and a
render function, and file a ``Kind`` in ``KINDS`` under its name. A kind with a ``category`` (a key of ``app.outbox.preferences.CATEGORIES``) can be switched
off by its recipient and carries unsubscribe links; a kind without one is transactional and
always sent.
"""

from __future__ import annotations

from collections.abc import Callable, Mapping
from dataclasses import dataclass, replace
from datetime import datetime
from typing import Any

from app.emails import render_email
from app.outbox.rendered import Rendered

__all__ = ["KINDS", "Kind", "RenderContext", "Rendered", "Skip", "Wait", "get_kind"]


@dataclass(frozen=True)
class Skip:
    """What a kind's ``refresh`` answers for a row that must not be sent: why, for ``last_error``.

    The reason is ids and short words only ("no longer relevant", "sent with <row id>"): it is
    stored on the row and may be logged.
    """

    reason: str


@dataclass(frozen=True)
class Wait:
    """What a kind's ``refresh`` answers for a row that is not to be sent yet: it goes back to the
    queue, due at ``until`` (an aware instant, a minute from now at the soonest), without spending
    an attempt. ``reason`` (ids and short words) is stored in ``last_error``."""

    until: datetime
    reason: str


@dataclass(frozen=True)
class RenderContext:
    """What the dispatcher knows that a payload does not.

    ``unsubscribe_url`` is the page that switches the kind's category off for the recipient, for
    the email's footer. Set only for a kind with a category sent to an account.
    ``recipient_email`` is the row's ``to_email``, for the footer's "Sent to" line.
    """

    unsubscribe_url: str | None = None
    recipient_email: str | None = None


@dataclass(frozen=True)
class Kind:
    """One kind of email.

    Attributes:
        name: The ``kind`` stored on outbox rows.
        render: ``(payload, context) -> Rendered``. Raising fails the row (it is a bug, not a
            delivery problem).
        category: A key of ``preferences.CATEGORIES``, or ``None`` for transactional email.
        still_relevant: ``(client, row) -> bool``, asked just before sending; ``False`` skips
            the row (a reminder for a deadline that moved, say). ``None``: always relevant.
        refresh: ``(client, row) -> payload | Skip | Wait``, asked just before sending, after
            ``still_relevant``: the payload to render now in place of the stored one (a
            reminder that drops the items submitted since it was queued), a ``Skip``, or a
            ``Wait`` (not yet: at night, say). It is handled as ``still_relevant`` is when it
            raises. ``None``: the stored payload.
        notify_creator_on_failure: Whether the row's ``created_by`` hears in the app that the
            email could not be delivered.
    """

    name: str
    render: Callable[[Mapping[str, Any], RenderContext], Rendered]
    category: str | None = None
    still_relevant: Callable[[Any, Mapping[str, Any]], bool] | None = None
    refresh: Callable[[Any, Mapping[str, Any]], Mapping[str, Any] | Skip | Wait] | None = None
    notify_creator_on_failure: bool = False


def _render_class_invite(payload: Mapping[str, Any], context: RenderContext) -> Rendered:
    """Payload: ``class_name``, ``course_code``, ``instructor_name``, ``registered``; and, on rows
    queued since they were added, ``term_label`` and ``school_name``."""
    name = "class_invite_member" if payload["registered"] else "class_invite_new"
    return render_email(name, payload, recipient_email=context.recipient_email)


def _render_custom_invite(payload: Mapping[str, Any], context: RenderContext) -> Rendered:
    """Payload: ``subject``, ``body_text``, ``body_html`` (the editor's raw HTML, or none), ``cc``,
    ``bcc``; and, on rows queued since they were added, ``class_name``, ``course_code`` and
    ``instructor_name``."""
    rendered = render_email("custom_invite", payload, recipient_email=context.recipient_email)
    return replace(rendered, cc=tuple(payload.get("cc") or ()), bcc=tuple(payload.get("bcc") or ()))


def _render_document_finalized(payload: Mapping[str, Any], context: RenderContext) -> Rendered:
    """Payload: ``project_name``, ``document_title``, ``link``; and, on rows queued since they were
    added, ``class_name``, ``document_kind``, ``finalizer_name``, ``finalized_at`` with
    ``timezone``, and ``recipient_role`` (``app/documents/notify.py``)."""
    return render_email("document_finalized", payload, recipient_email=context.recipient_email)


def _render_deadline_reminder(payload: Mapping[str, Any], context: RenderContext) -> Rendered:
    """Payload: ``items`` (``app/outbox/reminders.py``)."""
    return render_email(
        "deadline_reminder",
        payload,
        recipient_email=context.recipient_email,
        unsubscribe_url=context.unsubscribe_url,
    )


def _render_message_digest(payload: Mapping[str, Any], context: RenderContext) -> Rendered:
    """Payload: ``total_unread``, ``conversations`` and ``more_count`` (``app/outbox/digests.py``)."""
    return render_email(
        "message_digest",
        payload,
        recipient_email=context.recipient_email,
        unsubscribe_url=context.unsubscribe_url,
    )


def _refresh_deadline_reminder(client, row: Mapping[str, Any]) -> Mapping[str, Any] | Skip | Wait:
    # Imported here, not at the top: the producers import the outbox engine, which imports this.
    from app.outbox import reminders

    return reminders.refresh(client, row)


def _refresh_message_digest(client, row: Mapping[str, Any]) -> Mapping[str, Any] | Skip | Wait:
    from app.outbox import digests

    return digests.refresh(client, row)


KINDS: dict[str, Kind] = {
    kind.name: kind
    for kind in (
        Kind(name="class_invite", render=_render_class_invite, notify_creator_on_failure=True),
        Kind(name="custom_invite", render=_render_custom_invite, notify_creator_on_failure=True),
        # A team's TAs hear that it finalized a document (app/documents/notify.py). Transactional.
        Kind(name="document_finalized", render=_render_document_finalized),
        # A student hears that something they have not submitted closes soon (app/outbox/reminders.py).
        Kind(
            name="deadline_reminder",
            render=_render_deadline_reminder,
            category="reminders",
            refresh=_refresh_deadline_reminder,
        ),
        # Someone hears that their messages have waited, once a day at most (app/outbox/digests.py).
        Kind(
            name="message_digest",
            render=_render_message_digest,
            category="digests",
            refresh=_refresh_message_digest,
        ),
    )
}


def get_kind(name: str) -> Kind | None:
    """The kind filed under ``name``, or ``None`` for one this code does not have."""
    return KINDS.get(name)
