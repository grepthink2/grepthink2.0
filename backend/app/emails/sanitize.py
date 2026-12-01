"""Make an instructor's invite message safe to send, and turn its tokens into the email's parts.

The invite composer (``InviteModal.tsx``) saves ``contenteditable`` HTML. Only a short list of
tags survives, with no attribute but a link's ``href``; everything else is dropped and its text
kept, except ``<script>`` and ``<style>``, which go with their content. The composer's two tokens
(``<span data-token="SIGNUP_LINK|ACCESS_CODE" data-value="…">``) become the sign-up button and the
access code.
"""

from __future__ import annotations

from dataclasses import dataclass
from html import escape
from html.parser import HTMLParser
from typing import Any

from markupsafe import Markup

from app.emails.tokens import TOKENS

ALLOWED = frozenset(
    {"p", "div", "br", "ul", "ol", "li", "strong", "b", "em", "i", "u", "a", "span"}
)
#: Dropped with everything inside them.
DROPPED_WHOLE = frozenset({"script", "style", "head", "title", "iframe", "object", "embed", "svg"})
LISTS = frozenset({"ul", "ol", "li"})
#: Elements with no end tag: they never deepen a dropped element.
VOID = frozenset(
    {
        "area",
        "base",
        "br",
        "col",
        "embed",
        "hr",
        "img",
        "input",
        "link",
        "meta",
        "param",
        "source",
        "track",
        "wbr",
    }
)
SAFE_SCHEMES = ("https://", "http://", "mailto:")
TOKEN_SIGNUP = "SIGNUP_LINK"
TOKEN_CODE = "ACCESS_CODE"

#: Email clients give lists and paragraphs margins of their own; these match the composer.
_STYLES = {
    "p": f"margin:0 0 {TOKENS['gt-space-md']}",
    "div": "margin:0;padding:0",
    "ul": f"margin:{TOKENS['gt-space-xs']} 0;padding:0 0 0 {TOKENS['gt-space-lg']}",
    "ol": f"margin:{TOKENS['gt-space-xs']} 0;padding:0 0 0 {TOKENS['gt-space-lg']}",
    "li": "margin:0;padding:0",
}


@dataclass(frozen=True)
class InviteMessage:
    """A sanitized message: its HTML, and which tokens it held."""

    html: Markup
    had_signup: bool
    had_code: bool
    #: The addresses the sign-up tokens recorded when the message was written.
    recorded_signup_urls: tuple[str, ...] = ()


class _Sanitizer(HTMLParser):
    def __init__(self, signup_url: str, parts: Any) -> None:
        super().__init__(convert_charrefs=True)
        self.signup_url = signup_url
        self.parts = parts
        self.out: list[str] = []
        self.open: list[tuple[str, bool]] = []  # (tag, whether it was written)
        self.skip = 0  # depth inside a dropped element
        self.token = 0  # span depth inside a token, whose own text is replaced
        self.had_signup = False
        self.had_code = False
        self.pending_button = False
        self.recorded: list[str] = []

    def _write_open(self, tag: str, href: str | None = None) -> None:
        if tag == "a":
            link = TOKENS["gt-text-link"]
            self.out.append(
                f'<a class="l" href="{escape(href or "", quote=True)}" style="color:{link}">'
            )
        elif tag in _STYLES:
            self.out.append(f'<{tag} style="{_STYLES[tag]}">')
        else:
            self.out.append(f"<{tag}>")

    def _in_list(self) -> bool:
        return any(tag in LISTS for tag, _ in self.open)

    def _button(self) -> None:
        """Write the sign-up button. It is a block: close what is open around it, and open it
        again after."""
        self.pending_button = False
        reopen = [entry for entry in self.open if entry[1] and entry[0] != "a"]
        for tag, written in reversed(self.open):
            if written:
                self.out.append(f"</{tag}>")
        self.out.append(str(self.parts.button("Create your account", self.signup_url)))
        self.open = [(tag, False) if tag == "a" else (tag, written) for tag, written in self.open]
        for tag, _ in reopen:
            self._write_open(tag)

    def _signup(self) -> None:
        first = not self.had_signup
        self.had_signup = True
        if first and not self._in_list():
            self._button()
            return
        # A button cannot sit in a list item: the first token there is a link, and the button
        # follows the list.
        self.pending_button = self.pending_button or first
        self.out.append(str(self.parts.link(self.signup_url, self.signup_url)))

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        if self.skip or tag in DROPPED_WHOLE:
            self.skip += tag not in VOID
            return
        if self.token:
            self.token += tag == "span"
            return
        values = dict(attrs)
        if tag == "span" and values.get("data-token") in (TOKEN_SIGNUP, TOKEN_CODE):
            self.token = 1
            if values["data-token"] == TOKEN_SIGNUP:
                self.recorded.append((values.get("data-value") or "").strip())
                self._signup()
            else:
                self.had_code = True
                self.out.append(str(self.parts.access_code(values.get("data-value") or "")))
            return
        if tag == "br":
            self.out.append("<br>")
            return
        if tag not in ALLOWED:
            return
        if tag == "a":
            href = (values.get("href") or "").strip()
            safe = href.lower().startswith(SAFE_SCHEMES)
            self.open.append((tag, safe))
            if safe:
                self._write_open(tag, href)
            return
        if tag == "span":
            self.open.append((tag, False))
            return
        self.open.append((tag, True))
        self._write_open(tag)

    def handle_startendtag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        if tag == "br" and not self.skip and not self.token:
            self.out.append("<br>")

    def handle_endtag(self, tag: str) -> None:
        if self.skip:
            self.skip -= 1
            return
        if self.token:
            self.token -= tag == "span"
            return
        if tag not in ALLOWED or tag == "br" or not any(entry[0] == tag for entry in self.open):
            return
        while self.open:
            name, written = self.open.pop()
            if written:
                self.out.append(f"</{name}>")
            if name == tag:
                break
        if self.pending_button and not self._in_list():
            self._button()

    def handle_data(self, data: str) -> None:
        if not self.skip and not self.token:
            self.out.append(escape(data, quote=False))

    def finish(self) -> str:
        self.close()
        while self.open:
            name, written = self.open.pop()
            if written:
                self.out.append(f"</{name}>")
        if self.pending_button:
            self._button()
        return "".join(self.out)


def _text_to_html(text: str) -> str:
    paragraphs = [part.strip() for part in text.replace("\r\n", "\n").split("\n\n") if part.strip()]
    return "".join(
        f'<p style="{_STYLES["p"]}">{escape(part, quote=False).replace(chr(10), "<br>")}</p>'
        for part in paragraphs
    )


def invite_message(
    body_html: str | None, body_text: str, *, signup_url: str, parts: Any
) -> InviteMessage:
    """The message for a custom invite: ``body_html`` sanitized, or ``body_text`` as paragraphs.

    ``parts`` is the parts template's module: its ``button``, ``link`` and ``access_code`` draw
    the tokens. A sign-up token always links to ``signup_url``, whatever address it recorded.
    """
    if not (body_html or "").strip():
        return InviteMessage(
            html=Markup(_text_to_html(body_text)),
            had_signup=signup_url in body_text,
            had_code=False,
        )
    parser = _Sanitizer(signup_url, parts)
    parser.feed(body_html or "")
    return InviteMessage(
        html=Markup(parser.finish()),
        had_signup=parser.had_signup,
        had_code=parser.had_code,
        recorded_signup_urls=tuple(dict.fromkeys(url for url in parser.recorded if url)),
    )
