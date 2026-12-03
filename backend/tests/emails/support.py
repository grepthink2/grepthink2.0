"""Helpers for the email tests: every sample case, and a parsed view of a rendered email."""

from __future__ import annotations

from dataclasses import dataclass, field
from html.parser import HTMLParser

from app.emails.samples import load_samples

CASES = [(name, case) for name, cases in load_samples().items() for case in cases]


@dataclass
class Page:
    """What a rendered email holds, as the tests ask about it."""

    tags: list[tuple[str, dict[str, str]]] = field(default_factory=list)
    text: list[str] = field(default_factory=list)
    title: str = ""
    styles: list[str] = field(default_factory=list)
    comments: list[str] = field(default_factory=list)
    table_depth: int = 0

    def all(self, tag: str) -> list[dict[str, str]]:
        return [attrs for name, attrs in self.tags if name == tag]


class _Reader(HTMLParser):
    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.page = Page()
        self._in: list[str] = []
        self._tables = 0

    def handle_starttag(self, tag, attrs):
        self.page.tags.append((tag, {key: value or "" for key, value in attrs}))
        self._in.append(tag)
        if tag == "table":
            self._tables += 1
            self.page.table_depth = max(self.page.table_depth, self._tables)

    def handle_endtag(self, tag):
        if tag == "table":
            self._tables -= 1
        if tag in self._in:
            while self._in.pop() != tag:
                pass

    def handle_data(self, data):
        if self._in and self._in[-1] == "title":
            self.page.title += data
        elif self._in and self._in[-1] == "style":
            self.page.styles.append(data)
        else:
            self.page.text.append(data)

    def handle_comment(self, data):
        self.page.comments.append(data)


def read(html: str) -> Page:
    reader = _Reader()
    reader.feed(html)
    reader.close()
    return reader.page
