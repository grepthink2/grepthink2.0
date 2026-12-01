"""
Email delivery utility.

``send_email`` sends one transactional email right now, through
``app.utils.email_transport``: Maileroo's HTTP API when MAILEROO_API_KEY is set,
SMTP (STARTTLS on port 587 by default) otherwise. See config.py for the settings.

If no provider is configured (e.g. local dev without a mail server) it raises
EmailNotConfiguredError, a RuntimeError, so callers can surface a clear error
rather than silently swallowing it. Any other failure is an EmailDeliveryError:
TransientEmailError (retry later) or PermanentEmailError (never retry).

What an email says and how it looks is ``app.emails``; this module only sends it.
"""

from app.utils import email_transport
from app.utils.email_transport import EmailMessage


def send_email(
    *,
    to: str,
    subject: str,
    body_text: str,
    body_html: str | None = None,
    reply_to: str | None = None,
    cc: list[str] | None = None,
    bcc: list[str] | None = None,
) -> None:
    """
    Send a plain-text (and optionally HTML) email now, through the configured provider
    (Maileroo's HTTP API when MAILEROO_API_KEY is set, SMTP otherwise).

    Args:
        to:        Recipient email address.
        subject:   Email subject line.
        body_text: Plain-text body (always required — acts as the fallback).
        body_html: Optional HTML body. Sent as multipart/alternative so clients
                   that can't render HTML fall back to the text part.
        reply_to:  Optional Reply-To address.
        cc:        Optional list of CC addresses.
        bcc:       Optional list of BCC addresses (header omitted; addresses added
                   to the SMTP envelope only).

    Raises:
        EmailNotConfiguredError: No provider is configured. A RuntimeError, and a
            TransientEmailError.
        EmailDeliveryError: The provider did not take the email. TransientEmailError
            means retry later (timeouts, outages, throttling, a misconfiguration);
            PermanentEmailError means never retry (a bad address, a rejected body).
    """
    email_transport.send(
        EmailMessage(
            to=to,
            subject=subject,
            text=body_text,
            html=body_html,
            cc=tuple(cc or ()),
            bcc=tuple(bcc or ()),
            reply_to=reply_to,
        )
    )
