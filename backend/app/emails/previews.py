"""Render every email for the Design System and for Supabase: ``python -m app.emails.previews``.

Two sets of files are generated from the templates and committed:

- ``frontend/design-system/emails/``: each sample case as HTML and text, the parts sheet, and
  ``index.json``. The Design System build turns them into its Email cards, under Node alone.
- ``supabase/email-templates/``: the emails Supabase Auth sends, with Supabase's own template
  variables in place of data, for the maintainer to paste into each project's dashboard.

Without ``--write`` the command compares the committed files with a fresh render and exits 1 on
a difference; a test does the same.
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

from app.emails.catalog import CATALOG, CATEGORY_LABELS
from app.emails.render import IMAGE_URL, render_email, render_parts_sheet
from app.emails.samples import SAMPLE_APP_URL, load_samples, render_case, rendered_preheader

REPO = Path(__file__).resolve().parents[3]
CARDS_DIR = Path("frontend/design-system/emails")
SUPABASE_DIR = Path("supabase/email-templates")

PARTS_CARD = "EmailParts"

#: Supabase's variables (Go templates). ``{{ .SiteURL }}`` is the project's Site URL setting.
SITE_URL = "{{ .SiteURL }}"
_CONFIRM = SITE_URL + "/auth/confirm?token_hash={{ .TokenHash }}&type="
#: name -> (file, the dashboard's template, the link the button opens). The sign-up link carries
#: no ``next``: ``/auth/confirm`` provisions the confirmed account and routes it to the profile
#: step itself.
SUPABASE = {
    "supabase_confirm_signup": ("confirm-signup.html", "Confirm signup", _CONFIRM + "email"),
    "supabase_reset_password": ("reset-password.html", "Reset Password", _CONFIRM + "recovery"),
    "supabase_change_email": (
        "change-email.html",
        "Change Email Address",
        _CONFIRM + "email_change",
    ),
}


def _supabase_files() -> dict[str, str]:
    files: dict[str, str] = {}
    rows = []
    for name, (filename, slot, link) in SUPABASE.items():
        rendered = render_email(
            name,
            {"email": "{{ .Email }}", "new_email": "{{ .NewEmail }}", "action_url": link},
            recipient_email="{{ .Email }}",
            app_url=SITE_URL,
        )
        files[f"{SUPABASE_DIR}/{filename}"] = rendered.html
        rows.append(f"| `{filename}` | {slot} | {rendered.subject} | `{link}` |")
    files[f"{SUPABASE_DIR}/README.md"] = "\n".join(
        [
            "# Supabase Auth email templates",
            "",
            "Generated from `backend/app/emails/templates/supabase_*.html` by",
            "`python -m app.emails.previews --write` (run in `backend/`). Do not edit these files:",
            "change the template and run the command again.",
            "",
            "Supabase Auth sends these emails itself, from templates kept in each project's dashboard",
            "(Authentication, then Email Templates). Paste each file's contents into the template named",
            "below and set its subject, on DEV first: trigger each email and check it, then PROD.",
            "Merging changes neither dashboard.",
            "",
            "| File | Dashboard template | Subject | The button's link |",
            "| --- | --- | --- | --- |",
            *rows,
            "",
            "Before pasting, compare each link with the one in the template you are replacing. These",
            "are the `token_hash` links `/auth/confirm` verifies (`AuthConfirm.tsx`), which work in any",
            "browser. If a dashboard template uses `{{ .ConfirmationURL }}` and you want to keep it,",
            "change the link in `backend/app/emails/previews.py` and regenerate.",
            "",
            "One template covers an email change at both addresses: under secure email change Supabase",
            "sends it to the old address and the new one, and nothing tells the template which is",
            "reading.",
            "",
            f"The mark is served from `{IMAGE_URL}/mark@2x.png` (`frontend/public/email/`).",
            "",
        ]
    )
    return files


def _card_files() -> dict[str, str]:
    files: dict[str, str] = {}
    emails = []
    for name, cases in load_samples().items():
        email = CATALOG[name]
        listed = []
        for case_name, case in cases.items():
            rendered = render_case(name, case)
            base = f"{name}/{case_name}"
            files[f"{CARDS_DIR}/{base}.html"] = rendered.html
            files[f"{CARDS_DIR}/{base}.txt"] = rendered.text
            listed.append(
                {
                    "name": case_name,
                    "subject": rendered.subject,
                    "preheader": rendered_preheader(name, case),
                    "html": f"{base}.html",
                    "text": f"{base}.txt",
                }
            )
        emails.append(
            {
                "name": name,
                "card": email.card,
                "title": email.title,
                "kind": email.kind,
                "category": CATEGORY_LABELS.get(email.category or ""),
                "when": email.when,
                "required": list(email.required),
                "optional": list(email.optional),
                "cases": listed,
            }
        )
    files[f"{CARDS_DIR}/parts/default.html"] = render_parts_sheet(SAMPLE_APP_URL)
    index = {
        "generatedBy": "python -m app.emails.previews --write (in backend/)",
        "imageUrl": f"{IMAGE_URL}/mark@2x.png",
        "parts": {"card": PARTS_CARD, "title": "Email parts", "html": "parts/default.html"},
        "emails": emails,
    }
    files[f"{CARDS_DIR}/index.json"] = json.dumps(index, indent=2, ensure_ascii=False) + "\n"
    return files


def build() -> dict[str, str]:
    """Every generated file: its path from the repo root, and its content."""
    return {**_card_files(), **_supabase_files()}


def stale(root: Path = REPO) -> list[str]:
    """The generated paths that differ from a fresh render, or exist without one."""
    fresh = build()
    wrong = [
        path
        for path, content in fresh.items()
        if not (root / path).is_file() or (root / path).read_text(encoding="utf-8") != content
    ]
    for folder in (CARDS_DIR, SUPABASE_DIR):
        if (root / folder).is_dir():
            wrong += [
                str(file.relative_to(root))
                for file in sorted((root / folder).rglob("*"))
                if file.is_file() and str(file.relative_to(root)) not in fresh
            ]
    return wrong


def write(root: Path = REPO) -> None:
    fresh = build()
    for folder in (CARDS_DIR, SUPABASE_DIR):
        if (root / folder).is_dir():
            for file in sorted((root / folder).rglob("*")):
                if file.is_file() and str(file.relative_to(root)) not in fresh:
                    file.unlink()
    for path, content in fresh.items():
        target = root / path
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(content, encoding="utf-8")


def main(argv: list[str]) -> int:
    if "--write" in argv:
        write()
        print(f"wrote {len(build())} files")
        return 0
    wrong = stale()
    for path in wrong:
        print(f"stale: {path}")
    if wrong:
        print("run: python -m app.emails.previews --write")
    return 1 if wrong else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
