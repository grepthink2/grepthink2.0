"""The chat services' registry (``app.chat.providers``), and what every provider's ``render`` owes the
core: whatever a person typed, one line of plain text."""

from __future__ import annotations

import logging
import re

import pytest

from app.chat import providers
from app.config import _parse_names, settings
from tests.discord_support import START

HOSTILE = [
    "**bold** _under_ ~strike~ `code` ||spoiler||",
    "@everyone @here",
    "<@123> <@&456> <#789> <!channel> <!here>",
    "https://evil.example/path_with_*stars*",
    "[click me](https://evil.example)",
    "<https://evil.example|click me>",
    ")](https://evil.example) [",
    "first\nsecond\r\nthird" + chr(0x2028) + "fourth",
    "Stand" + chr(0x200B) + "up" + chr(0x202E) + chr(0x07),
    "back\\slash \\",
    "x" * 500,
    "*" * 500,
]
#: The characters each service reads as markup, and how a literal one is written.
MARKUP = {"discord": (r"[*_~`|\[\]()<>#\\]", r"\\[*_~`|\[\]()<>#\\]")}


@pytest.fixture(autouse=True)
def _settings(monkeypatch):
    monkeypatch.setattr(settings, "DISCORD_CLIENT_ID", "client-123")
    monkeypatch.setattr(settings, "DISCORD_CLIENT_SECRET", "client-secret-456")


def test_a_provider_is_found_by_its_stored_name():
    for name in providers.ORDER:
        assert providers.get(name).name == name
    assert set(providers.ORDER) == set(providers._PROVIDERS)


@pytest.mark.parametrize("name", ["", "Discord", "teams", "__class__"])
def test_an_unknown_name_is_none(name):
    assert providers.get(name) is None


def test_a_provider_that_is_not_configured_is_absent(monkeypatch):
    assert [p.name for p in providers.configured()] == ["discord"]

    monkeypatch.setattr(settings, "DISCORD_CLIENT_SECRET", "")
    assert providers.configured() == []


@pytest.mark.parametrize(
    ("raw", "names"),
    [
        (None, set()),
        ("", set()),
        (" , ,", set()),
        ("discord", {"discord"}),
        ("discord,slack", {"discord", "slack"}),
        ("  Discord , SLACK ", {"discord", "slack"}),
        ("discord,teams", {"discord", "teams"}),
    ],
)
def test_chat_reminders_is_a_list_of_names(monkeypatch, raw, names):
    parsed = _parse_names(raw)
    monkeypatch.setattr(settings, "CHAT_REMINDERS", parsed)

    assert parsed == names
    assert providers.sending("discord") is ("discord" in names)
    assert providers.sending("teams") is False  # no such service, whatever the setting says


def test_a_name_that_is_no_service_is_logged_and_ignored(monkeypatch, caplog):
    caplog.set_level(logging.WARNING)
    monkeypatch.setattr(settings, "CHAT_REMINDERS", frozenset({"discord", "teams"}))

    providers.warn_of_unknown_names()

    [record] = caplog.records
    assert "teams" in record.getMessage() and "discord" not in record.getMessage()

    caplog.clear()
    monkeypatch.setattr(settings, "CHAT_REMINDERS", frozenset({"discord"}))
    providers.warn_of_unknown_names()
    assert caplog.records == []


def test_reminders_go_out_only_to_a_service_that_is_named_and_configured(monkeypatch):
    monkeypatch.setattr(settings, "CHAT_REMINDERS", frozenset())
    assert providers.posting() == []

    monkeypatch.setattr(settings, "CHAT_REMINDERS", frozenset({"discord"}))
    assert [p.name for p in providers.posting()] == ["discord"]

    monkeypatch.setattr(settings, "DISCORD_CLIENT_ID", "")
    assert providers.posting() == []


@pytest.mark.parametrize("name", providers.ORDER)
@pytest.mark.parametrize("typed", HOSTILE)
def test_what_a_person_typed_is_one_line_of_plain_text_in_every_service(name, typed):
    provider = providers.get(name)
    markup, literal = MARKUP[name]
    payloads = {
        "meeting": {"which": "hour", "title": typed, "location": typed, "starts_at": START},
        "deadline": {"title": typed, "closes_at": START},
        "sprint": {"name": typed, "edge": "start"},
    }

    for kind, payload in payloads.items():
        # The same reminder with a plain title: whatever markup it holds is ours.
        plain = provider.render(
            kind, {**payload, **{k: "x" for k in ("title", "name", "location") if k in payload}}
        )
        line = provider.render(kind, payload)

        assert line and len(line.splitlines()) == 1
        assert not re.search("[" + chr(0x200B) + chr(0x202E) + chr(0x07) + "]", line)
        assert len(line) <= provider.max_content
        ours = re.findall(markup, plain)
        assert re.findall(markup, re.sub(literal, "", line)) == ours
