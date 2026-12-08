"""The emails' token literals equal the web client's tokens."""

from __future__ import annotations

import re
from pathlib import Path

import pytest

from app.emails.tokens import LAYOUT, TOKENS

TOKENS_DIR = Path(__file__).resolve().parents[3] / "frontend" / "src" / "styles" / "tokens"
BUTTON_SCSS = TOKENS_DIR.parents[1] / "components" / "Button" / "Button.scss"


def _css_tokens() -> dict[str, str]:
    found: dict[str, str] = {}
    for path in sorted(TOKENS_DIR.glob("*.css")):
        for name, value in re.findall(
            r"--(gt-[\w-]+):\s*([^;]+);", path.read_text(encoding="utf-8")
        ):
            found.setdefault(name, value.strip())
    return found


def _resolve(value: str, css: dict[str, str]) -> str:
    alias = re.fullmatch(r"var\(--(gt-[\w-]+)\)", value)
    return _resolve(css[alias.group(1)], css) if alias else value


@pytest.mark.parametrize("name", sorted(TOKENS))
def test_a_literal_equals_its_token(name: str) -> None:
    css = _css_tokens()
    assert name in css, f"--{name} is not a token"
    assert TOKENS[name].lower() == _resolve(css[name], css).lower()


def test_the_button_takes_the_kits_large_size() -> None:
    large = re.search(r"\.gt-button--lg\s*\{([^}]*)\}", BUTTON_SCSS.read_text(encoding="utf-8"))
    assert large is not None
    assert f"min-height: {LAYOUT['button_height']}px" in large.group(1)
    assert f"padding: 0 {LAYOUT['button_side']}px" in large.group(1)
    # The label is body-lg at the normal line height.
    assert LAYOUT["button_line"] == int(TOKENS["gt-text-body-lg"][:-2]) * float(
        TOKENS["gt-leading-normal"]
    )


def test_the_column_and_marks() -> None:
    assert (LAYOUT["column"], LAYOUT["mark"], LAYOUT["initials"]) == (560, 32, 32)
