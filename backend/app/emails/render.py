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


def _when(value: Any, zone: str | None = None) -> str:
    """An instant as "Thursday, Oct 9, 11:59 PM PDT" in ``zone`` (UTC without one)."""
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
    env.filters["when"] = _when
    return env


_env = _environment()


def _one_line(text: str) -> str:
    return " ".join(text.split())


def _block(template, name: str, context: dict[str, Any]) -> str:
    return "".join(template.blocks[name](template.new_context(context)))


def _tidy(text: str) -> str:
    lines = [line.rstrip() for line in text.strip().splitlines()]
    return re.sub(r"\n{3,}", "\n\n", "\n".join(lines)) + "\n"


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

    text_template = _env.get_template(f"{name}.txt")
    subject = _one_line(_block(text_template, "subject", context))
    preheader = _one_line(_block(text_template, "preheader", context))
    reason = _one_line(_block(text_template, "reason", context))
    context.update(subject=subject, preheader=preheader, reason=reason)
    text = _tidy(text_template.render(context))
    html = _env.get_template(f"{name}.html").render(context).strip() + "\n"
    return Rendered(subject=subject, text=text, html=html)
