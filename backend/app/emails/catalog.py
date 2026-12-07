"""What each email is: who gets it and when, and the data its templates take."""

from __future__ import annotations

from dataclasses import dataclass

#: How a category is named in a footer's "Turn off …" link.
CATEGORY_LABELS = {"reminders": "deadline reminders", "digests": "message digests"}


@dataclass(frozen=True)
class Email:
    """One email.

    Attributes:
        name: The template pair's name (``templates/<name>.html`` and ``.txt``).
        title: How the Design System names it.
        card: Its card's folder name in the Design System.
        kind: ``outbox`` (queued), ``direct`` (sent while the reader waits) or ``supabase``
            (Supabase Auth sends it from a template we generate).
        when: Who gets it and when, in one sentence.
        required: Data keys the templates need; a missing one raises.
        optional: Data keys the templates test before using.
        category: A key of ``app.outbox.preferences.CATEGORIES``, or ``None`` for transactional.
        internal: Sent to the maintainers, so the footer has no "Sent to" or contact line.
        sent_label: The words before the recipient's address in the footer.
    """

    name: str
    title: str
    card: str
    kind: str
    when: str
    required: tuple[str, ...]
    optional: tuple[str, ...] = ()
    category: str | None = None
    internal: bool = False
    sent_label: str = "Sent to"


_EMAILS = (
    Email(
        name="class_invite_new",
        title="Class invite, new to GrepThink",
        card="EmailClassInviteNew",
        kind="outbox",
        when="A student on a class roster who has no account, when the instructor invites the roster.",
        required=("class_name", "course_code"),
        optional=("instructor_name", "term_label", "school_name"),
    ),
    Email(
        name="class_invite_member",
        title="Class invite, has an account",
        card="EmailClassInviteMember",
        kind="outbox",
        when="A student with an account, when an instructor's invite enrols them in a class.",
        required=("class_name",),
        optional=("instructor_name", "term_label", "school_name", "course_code"),
    ),
    Email(
        name="custom_invite",
        title="Custom invite",
        card="EmailCustomInvite",
        kind="outbox",
        when="Each address on an invite an instructor wrote themselves, with the instructor's cc and bcc.",
        required=("subject", "body_text"),
        optional=("body_html", "class_name", "course_code", "instructor_name"),
    ),
    Email(
        name="document_finalized",
        title="Document finalized",
        card="EmailDocumentFinalized",
        kind="outbox",
        when="A team's Meeting TA and Review TA, when the team finalizes a document.",
        required=("project_name", "document_title", "link"),
        optional=(
            "class_name",
            "document_kind",
            "finalizer_name",
            "finalized_at",
            "timezone",
            "recipient_role",
        ),
    ),
    Email(
        name="school_email_code",
        title="School email code",
        card="EmailSchoolEmailCode",
        kind="direct",
        when="Someone verifying a school email in Settings, at once.",
        required=("code", "email"),
    ),
    Email(
        name="contact_message",
        title="Contact message",
        card="EmailContactMessage",
        kind="direct",
        when="The maintainers, when someone sends the Contact form. Reply-To is the writer.",
        required=("name", "email", "message"),
        internal=True,
    ),
    Email(
        name="issue_report",
        title="Issue report",
        card="EmailIssueReport",
        kind="direct",
        when="The maintainers, when someone files the issue form. Reply-To is the reporter.",
        required=("login", "email", "title", "description"),
        optional=("issue_number", "issue_url"),
        internal=True,
    ),
    Email(
        name="deadline_reminder",
        title="Deadline reminder",
        card="EmailDeadlineReminder",
        kind="outbox",
        when=(
            "A student who has not submitted a TSR, feedback form or interest form, at 9 AM school "
            "time on the day it closes, and again before a late window closes; never between 9 PM "
            "and 8 AM. Off until EMAIL_DEADLINE_REMINDERS is on."
        ),
        required=("items",),
        category="reminders",
    ),
    Email(
        name="message_digest",
        title="Unread message digest",
        card="EmailMessageDigest",
        kind="outbox",
        when=(
            "Someone whose unread messages have waited over an hour, once a day at most, between "
            "8 AM and 9 PM their time. Off until EMAIL_MESSAGE_DIGESTS is on."
        ),
        required=("total_unread", "conversations"),
        optional=("more_count",),
        category="digests",
    ),
    Email(
        name="supabase_confirm_signup",
        title="Confirm sign-up",
        card="EmailConfirmSignup",
        kind="supabase",
        when="A new account, when email confirmation is on in Supabase Auth.",
        required=("email", "action_url"),
    ),
    Email(
        name="supabase_reset_password",
        title="Reset password",
        card="EmailResetPassword",
        kind="supabase",
        when="Someone who asked to reset their password.",
        required=("email", "action_url"),
    ),
    Email(
        name="supabase_change_email",
        title="Change login email",
        card="EmailChangeEmail",
        kind="supabase",
        when="Someone changing their login email: the new address, and the old one too under secure email change.",
        required=("email", "new_email", "action_url"),
        sent_label="Sent about",
    ),
)

CATALOG: dict[str, Email] = {email.name: email for email in _EMAILS}
