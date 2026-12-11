"""The one check every stored meeting link goes through (``app.utils.links``)."""

from __future__ import annotations

import pytest

from app.utils.links import http_link, is_http_link

#: Characters a link can't hold, built in code so this file holds none of them.
ZERO_WIDTH_SPACE = chr(0x200B)
NO_BREAK_SPACE = chr(0xA0)


@pytest.mark.parametrize("url", ["https://ucsc.zoom.us/j/123", "http://example.org/a?b=1"])
def test_http_link_accepts_full_addresses(url):
    assert http_link(url) == url
    assert is_http_link(url)


@pytest.mark.parametrize(
    "url",
    [
        "zoom room 5",
        "ucsc.zoom.us/j/1",
        "javascript:alert(1)",
        "data:text/html,hi",
        "https:example.org",
        "https://",
        "https://a b.org",
        "https://example.org/a\nb",
        "https://exa" + ZERO_WIDTH_SPACE + "mple.org",
        "https://example.org/" + NO_BREAK_SPACE,
        "https://example.org:port/",
        "https://example.org:99999/",
        "https://[::1/",
    ],
)
def test_http_link_refuses(url):
    assert not is_http_link(url)
    with pytest.raises(ValueError):
        http_link(url)


def test_the_two_refusals_say_what_is_wrong():
    with pytest.raises(ValueError, match="can't contain spaces or control characters"):
        http_link("https://a b.org")
    with pytest.raises(ValueError, match="Enter the full link, like https://ucsc.zoom.us/j/"):
        http_link("ucsc.zoom.us/j/1")


def test_blank_is_none():
    assert http_link("") is None
    assert http_link(None) is None
    assert not is_http_link(None)
    assert not is_http_link("")


@pytest.mark.parametrize("value", [5, b"https://example.org", ["https://example.org"], {}])
def test_is_http_link_never_raises_on_what_is_not_text(value):
    assert is_http_link(value) is False
