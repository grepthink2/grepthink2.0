"""The browser marks a block with the words the server refuses it with: one wording for one error."""

from __future__ import annotations

import json
from pathlib import Path

from app.forms.blocks import MESSAGES

CLIENT = Path(__file__).parents[2] / "frontend/src/features/forms/model/messages.json"


def test_the_web_client_says_the_same_messages():
    assert json.loads(CLIENT.read_text(encoding="utf-8")) == MESSAGES
