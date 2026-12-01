"""The design tokens the emails use, as literal values.

An email cannot read ``var(--gt-*)``, so each value here is the literal of the token it is named
after (``frontend/src/styles/tokens/*.css``); a test compares the two. A template reads
``tok["gt-green-500"]`` and never writes a colour itself.
"""

from __future__ import annotations

#: Token name (without the leading ``--``) to its literal value.
TOKENS: dict[str, str] = {
    "gt-green-500": "#018156",
    "gt-green-700": "#016547",
    "gt-primary": "#018156",
    "gt-surface": "#FFFFFF",
    "gt-surface-sunken": "#EEEEEE",
    "gt-text-primary": "#303030",
    "gt-text-secondary": "#424242",
    "gt-text-tertiary": "#616161",
    "gt-text-inverse": "#FFFFFF",
    "gt-text-link": "#1B57D6",
    "gt-border-subtle": "#E0E0E0",
    "gt-border-control": "#858585",
    "gt-warning": "#B26A00",
    "gt-dark-surface": "#14291F",
    "gt-dark-text": "#F4F7F5",
    "gt-dark-text-muted": "rgba(255, 255, 255, 0.74)",
    "gt-dark-link": "#6D9BFF",
    "gt-dark-hairline": "rgba(255, 255, 255, 0.12)",
    "gt-dark-fill": "rgba(255, 255, 255, 0.08)",
    "gt-avatar-1": "#018156",
    "gt-avatar-2": "#1B57D6",
    "gt-avatar-3": "#8A5200",
    "gt-avatar-4": "#7D3C98",
    "gt-avatar-5": "#016547",
    "gt-avatar-6": "#1543A8",
    "gt-text-caption": "12px",
    "gt-text-body": "14px",
    "gt-text-body-lg": "16px",
    "gt-text-h2": "24px",
    "gt-text-h1": "32px",
    "gt-leading-snug": "1.4",
    "gt-leading-normal": "1.5",
    "gt-space-xs": "4px",
    "gt-space-sm": "8px",
    "gt-space-md": "16px",
    "gt-space-lg": "24px",
    "gt-space-xl": "32px",
    "gt-radius-sm": "7px",
    "gt-radius-pill": "999px",
    "gt-weight-regular": "400",
    "gt-weight-semibold": "600",
}

#: Structural numbers that are not tokens. The button's height and side padding are the kit's
#: large Button (``Button.scss``, ``.gt-button--lg``); its label line is 16px at 1.5.
LAYOUT: dict[str, int | str] = {
    "column": 560,
    "mark": 32,
    "button_height": 48,
    "button_side": 32,
    "button_line": 24,
    "initials": 32,
    "facts_label": "35%",
    "phone": 480,
}

#: The font stacks. Poppins and Fira Code are named and never loaded: fetching a web font would
#: make a third-party request each time an email is opened.
FONT_SANS = (
    "Poppins, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif"
)
FONT_MONO = "'Fira Code', ui-monospace, SFMono-Regular, Menlo, Consolas, 'Courier New', monospace"
