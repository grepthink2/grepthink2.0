"""Every email GrepThink sends: one layout, shared parts, and one template pair per email.

``render_email(name, data)`` renders an email to its subject, plain text and HTML. The templates
live in ``templates/`` (Jinja2), their values in ``tokens.py``, and what each email takes in
``catalog.py``. ``python -m app.emails.previews --write`` renders every sample case for the Design
System's Email cards and writes Supabase's templates.
"""

from app.emails.render import render_email

__all__ = ["render_email"]
