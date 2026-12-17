"""Business logic for the public contact form.

Validates a submission and forwards it as an email to the support inbox via
the shared ``send_email`` utility.
"""

from __future__ import annotations

import logging
import re

from fastapi import HTTPException

from app.emails import render_email
from app.utils.email import send_email
from app.utils.email_transport import EmailDeliveryError

logger = logging.getLogger(__name__)

# Where contact form submissions are delivered.
CONTACT_RECIPIENT = "grepthink2.0@gmail.com"

# Deliberately permissive — we are not an authority on RFC 5322. This rejects
# the obviously-broken inputs; real validation is "can we reply to it".
EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


def submit_contact(*, name: str, email: str, message: str, website: str = "") -> None:
    """Validate a contact submission and email it to the support inbox.

    Args:
        name:    Submitter's name.
        email:   Submitter's email (used as Reply-To).
        message: Free-text message body.
        website: Honeypot field. If non-empty, the submission is treated as a
                 bot and silently dropped without sending.

    Raises:
        HTTPException(400): Validation failure (blank field / bad email).
        HTTPException(502): Email delivery failed.
    """
    # Honeypot: a filled hidden field means a bot. Pretend success so we don't
    # teach the bot what tripped it — just don't send anything.
    if website.strip():
        logger.info("contact: honeypot triggered — dropping submission silently")
        return

    name = name.strip()
    email = email.strip()
    message = message.strip()

    if not name:
        raise HTTPException(status_code=400, detail="Name is required")
    if not message:
        raise HTTPException(status_code=400, detail="Message is required")
    if not EMAIL_RE.match(email):
        raise HTTPException(status_code=400, detail="A valid email is required")

    rendered = render_email(
        "contact_message",
        {"name": name, "email": email, "message": message},
        recipient_email=CONTACT_RECIPIENT,
    )

    try:
        send_email(
            to=CONTACT_RECIPIENT,
            subject=rendered.subject,
            body_text=rendered.text,
            body_html=rendered.html,
            reply_to=email,
        )
    except EmailDeliveryError as exc:
        # The error's type, not its text: a provider's message can quote the sender's address.
        logger.error("contact: failed to send email | %s", type(exc).__name__)
        raise HTTPException(status_code=502, detail="Failed to send message") from exc
