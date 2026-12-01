"""Render an email from its templates."""

from __future__ import annotations

import re
from collections.abc import Mapping
from datetime import datetime
from pathlib import Path
from typing import Any
from zoneinfo import ZoneInfo

from jinja2 import Environment, FileSystemLoader, StrictUndefined, select_autoescape
from markupsafe import Markup

from app.emails import avatar
from app.emails.catalog import CATALOG, CATEGORY_LABELS
from app.emails.sanitize import invite_message
from app.emails.tokens import FONT_MONO, FONT_SANS, LAYOUT, TOKENS
from app.outbox.rendered import Rendered

TEMPLATES = Path(__file__).parent / "templates"

#: Where the emails' image is served. A constant, never ``frontend_url()``: a preview deploy's
#: address would break the image in mail that outlives the deploy.
IMAGE_URL = "https://www.grepthink2.com/email"

#: Zero-width filler after the preheader, so an inbox row shows the preheader and not the body.
#: Written as character references: the source and the output hold no invisible character.
PREHEADER_FILLER = "&#847;&zwnj;&nbsp;" * 40


def instant_text(value: Any, zone: str | None = None) -> str:
    """An instant as "Thursday, Oct 9, 11:59 PM PDT" in ``zone`` (UTC without one).

    The template filter ``when``; the producers that queue a time already worded use it too, so
    an email names a time one way whoever formats it.
    """
    moment = value if isinstance(value, datetime) else datetime.fromisoformat(str(value))
    local = moment.astimezone(ZoneInfo(zone or "UTC"))
    hour = local.strftime("%I").lstrip("0")
    return f"{local:%A}, {local:%b} {local.day}, {hour}:{local:%M} {local:%p} {local:%Z}"


def _environment() -> Environment:
    env = Environment(
        loader=FileSystemLoader(TEMPLATES),
        undefined=StrictUndefined,
        autoescape=select_autoescape(enabled_extensions=("html",), default=False),
        trim_blocks=True,
        lstrip_blocks=True,
    )
    env.globals.update(
        tok=TOKENS,
        L=LAYOUT,
        font_sans=FONT_SANS,
        font_mono=FONT_MONO,
        button_pad=(int(LAYOUT["button_height"]) - int(LAYOUT["button_line"])) // 2,
        initials_of=avatar.initials_of,
        avatar_color=lambda name: TOKENS[f"gt-avatar-{avatar.color_slot(name) + 1}"],
    )
    env.filters["when"] = instant_text
    return env


_env = _environment()


def _one_line(text: str) -> str:
    return " ".join(text.split())


def _block(template, name: str, context: dict[str, Any]) -> str:
    return "".join(template.blocks[name](template.new_context(context)))


def _tidy(text: str) -> str:
    lines = [line.rstrip() for line in text.strip().splitlines()]
    return re.sub(r"\n{3,}", "\n\n", "\n".join(lines)) + "\n"


def _context(
    name: str,
    data: Mapping[str, Any],
    recipient_email: str | None,
    unsubscribe_url: str | None,
    app_url: str | None,
) -> dict[str, Any]:
    """Everything the templates of ``name`` read, with the subject, preheader and reason lines."""
    email = CATALOG[name]
    missing = [key for key in email.required if key not in data]
    if missing:
        raise KeyError(f"{name}: missing {', '.join(missing)}")
    if app_url is None:
        # Imported here: the settings need the environment, which a preview render does not have.
        from app.utils.urls import frontend_url

        app_url = frontend_url()
    base = app_url.rstrip("/")
    context: dict[str, Any] = dict.fromkeys(email.optional)
    context.update(data)
    context.update(
        app_url=base,
        image_url=IMAGE_URL,
        recipient_email=None if email.internal else recipient_email,
        sent_label=email.sent_label,
        contact_url=None if email.internal else f"{base}/contact",
        unsubscribe_url=unsubscribe_url if email.category else None,
        settings_url=f"{base}/app/settings/email" if email.category else None,
        category_label=CATEGORY_LABELS.get(email.category or ""),
        preheader_filler=Markup(PREHEADER_FILLER),
    )
    if name == "custom_invite":
        context["message"] = invite_message(
            context.get("body_html"),
            str(context["body_text"]),
            signup_url=f"{base}/studentsignup",
            parts=_env.get_template("_parts.html").module,
        )
        # The text version says the sign-up address too, as the composer recorded it. It gets the
        # app's own, as the HTML does: a message written on a preview deploy must not link there.
        text = str(context["body_text"])
        for recorded in context["message"].recorded_signup_urls:
            text = text.replace(recorded, f"{base}/studentsignup")
        context["body_text"] = text

    text_template = _env.get_template(f"{name}.txt")
    for block in ("subject", "preheader", "reason"):
        context[block] = _one_line(_block(text_template, block, context))
    return context


def preheader_of(
    name: str,
    data: Mapping[str, Any],
    *,
    recipient_email: str | None = None,
    unsubscribe_url: str | None = None,
    app_url: str | None = None,
) -> str:
    """The line an inbox shows after the subject."""
    return _context(name, data, recipient_email, unsubscribe_url, app_url)["preheader"]


def render_email(
    name: str,
    data: Mapping[str, Any],
    *,
    recipient_email: str | None = None,
    unsubscribe_url: str | None = None,
    app_url: str | None = None,
) -> Rendered:
    """Render the email ``name`` with ``data``.

    The subject and the preheader come from the text template, unescaped and on one line. A
    missing required key raises ``KeyError``; an optional one the email goes without.
    ``recipient_email`` is the address for the footer, ``unsubscribe_url`` the page that turns
    the email's category off, and ``app_url`` replaces the app's address (Supabase's templates
    pass their own placeholder).
    """
    context = _context(name, data, recipient_email, unsubscribe_url, app_url)
    text = _tidy(_env.get_template(f"{name}.txt").render(context))
    html = _env.get_template(f"{name}.html").render(context).strip() + "\n"
    return Rendered(subject=context["subject"], text=text, html=html)


def render_parts_sheet(app_url: str) -> str:
    """Every part once, captioned, in the layout: the Design System's parts card."""
    return (
        _env.get_template("_parts_sheet.html")
        .render(
            app_url=app_url,
            image_url=IMAGE_URL,
            subject="Email parts",
            preheader="The parts every GrepThink email is built from.",
            preheader_filler=Markup(PREHEADER_FILLER),
            reason="The footer says why the email came.",
            recipient_email="sam.rivera@example.edu",
            sent_label="Sent to",
            contact_url=f"{app_url}/contact",
            unsubscribe_url=f"{app_url}/unsubscribe?token=sample",
            settings_url=f"{app_url}/app/settings/email",
            category_label="deadline reminders",
        )
        .strip()
        + "\n"
    )
