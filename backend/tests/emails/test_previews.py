"""The committed renders and Supabase templates are what the templates produce today."""

from __future__ import annotations

import json
import struct

from app.emails import previews
from app.emails.catalog import CATALOG
from app.emails.logo import TARGET
from app.emails.tokens import LAYOUT
from tests.emails.support import read


def test_the_committed_files_are_fresh() -> None:
    assert previews.stale() == [], "run: python -m app.emails.previews --write (in backend/)"


def test_the_index_lists_every_email_and_case() -> None:
    files = previews.build()
    index = json.loads(files[f"{previews.CARDS_DIR}/index.json"])
    assert [email["name"] for email in index["emails"]] == list(CATALOG)
    cards = [email["card"] for email in index["emails"]] + [index["parts"]["card"]]
    assert len(set(cards)) == len(cards) == 13
    assert all(card.startswith("Email") and card.isalnum() for card in cards)
    for email in index["emails"]:
        for case in email["cases"]:
            assert f"{previews.CARDS_DIR}/{case['html']}" in files
            assert f"{previews.CARDS_DIR}/{case['text']}" in files
            assert case["subject"] and case["preheader"]
            assert "\n" not in case["preheader"]


def test_supabases_templates_keep_supabases_variables() -> None:
    files = previews.build()
    change = files[f"{previews.SUPABASE_DIR}/change-email.html"]
    assert "from {{ .Email }} to {{ .NewEmail }}" in change
    assert "Sent about {{ .Email }}" in change
    assert (
        'href="{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&amp;type=email_change"'
        in change
    )
    assert 'href="{{ .SiteURL }}/contact"' in change
    reset = files[f"{previews.SUPABASE_DIR}/reset-password.html"]
    assert "token_hash={{ .TokenHash }}&amp;type=recovery" in reset
    confirm = files[f"{previews.SUPABASE_DIR}/confirm-signup.html"]
    assert (
        'href="{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&amp;type=email"' in confirm
    )
    assert "next=" not in confirm
    for name in ("change-email.html", "reset-password.html", "confirm-signup.html"):
        html = files[f"{previews.SUPABASE_DIR}/{name}"]
        assert len(html.encode()) < 20_000 and len(read(html).all("h1")) == 1
        # Nothing of ours is left for Supabase's template engine to trip over.
        assert "{%" not in html and "{#" not in html
    readme = files[f"{previews.SUPABASE_DIR}/README.md"]
    assert "Confirm your email change" in readme and "Reset Password" in readme


def test_the_parts_sheet_shows_every_part() -> None:
    sheet = previews.build()[f"{previews.CARDS_DIR}/parts/default.html"]
    for part in (
        "Facts",
        "Button",
        "Secondary button",
        "Verification code",
        "Access code",
        "Item rows",
        "Notes",
        "Divider",
    ):
        assert part in sheet
    assert len(sheet.encode()) < 20_000


def test_the_mark_is_small_and_twice_its_shown_size() -> None:
    data = TARGET.read_bytes()
    assert data[:8] == b"\x89PNG\r\n\x1a\n"
    width, height = struct.unpack(">II", data[16:24])
    assert (width, height) == (LAYOUT["mark"] * 2, LAYOUT["mark"] * 2)
    assert len(data) < 4_000


def test_write_then_stale_then_main(tmp_path, capsys) -> None:
    previews.write(tmp_path)
    assert previews.stale(tmp_path) == []
    # A file that drifted, and one nothing renders any more.
    drifted = tmp_path / previews.CARDS_DIR / "school_email_code" / "default.html"
    drifted.write_text("old", encoding="utf-8")
    orphan = tmp_path / previews.CARDS_DIR / "retired_email" / "default.html"
    orphan.parent.mkdir()
    orphan.write_text("gone", encoding="utf-8")
    assert previews.stale(tmp_path) == [
        f"{previews.CARDS_DIR}/school_email_code/default.html",
        f"{previews.CARDS_DIR}/retired_email/default.html",
    ]
    previews.write(tmp_path)
    assert previews.stale(tmp_path) == [] and not orphan.exists()
    assert previews.main([]) == 0
    assert "stale" not in capsys.readouterr().out


def test_main_names_what_is_stale(monkeypatch, capsys) -> None:
    monkeypatch.setattr(previews, "stale", lambda: ["supabase/email-templates/README.md"])
    assert previews.main([]) == 1
    out = capsys.readouterr().out
    assert "stale: supabase/email-templates/README.md" in out and "--write" in out
    written = []
    monkeypatch.setattr(previews, "write", lambda: written.append(True))
    assert previews.main(["--write"]) == 0 and written == [True]


def test_the_mark_is_drawn_from_the_tokens() -> None:
    from app.emails import logo
    from app.emails.tokens import TOKENS

    svg = logo.tile_svg()
    assert 'width="64" height="64"' in svg and 'rx="14"' in svg
    assert f'fill="{TOKENS["gt-green-500"]}"' in svg
    assert f".cls-2,.cls-3{{fill:{TOKENS['gt-text-inverse']}}}" in svg
    assert "<defs>" not in svg and svg.count("<path") > 1
