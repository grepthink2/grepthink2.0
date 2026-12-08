"""The sample data every email is rendered with for previews and tests (``samples.json``)."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

from app.emails.render import preheader_of, render_email
from app.outbox.rendered import Rendered

SAMPLES_FILE = Path(__file__).parent / "samples.json"

#: The addresses the samples link to: fixed, so a render never depends on the environment.
SAMPLE_APP_URL = "https://www.grepthink2.com"
SAMPLE_UNSUBSCRIBE_URL = f"{SAMPLE_APP_URL}/unsubscribe?token=sample"


def load_samples() -> dict[str, dict[str, dict[str, Any]]]:
    """``{email name: {case name: {"data", "recipient_email", "unsubscribe"}}}``, in file order."""
    return json.loads(SAMPLES_FILE.read_text(encoding="utf-8"))


def _arguments(case: dict[str, Any]) -> dict[str, Any]:
    return {
        "recipient_email": case.get("recipient_email"),
        "unsubscribe_url": SAMPLE_UNSUBSCRIBE_URL if case.get("unsubscribe") else None,
        "app_url": SAMPLE_APP_URL,
    }


def render_case(name: str, case: dict[str, Any]) -> Rendered:
    """Render one sample case of the email ``name``."""
    return render_email(name, case["data"], **_arguments(case))


def rendered_preheader(name: str, case: dict[str, Any]) -> str:
    """The inbox preview line of one sample case."""
    return preheader_of(name, case["data"], **_arguments(case))
