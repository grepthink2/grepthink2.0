"""
Sections on a class's roster: how a section's name is stored.

UCSC can split one class into sections, each with a roster of its own. Only the roster knows them:
the class keeps one set of teams, TAs, assignments and deadlines. No database access here.
"""

from __future__ import annotations

import re

#: What the database takes as a section: the CHECK ``roster_entries_section_valid``.
_STORED = re.compile(r"[0-9A-Z]([0-9A-Z .-]{0,18}[0-9A-Z])?")
#: A number as a file writes it: ``01``, or the ``1`` and ``1.0`` a spreadsheet makes of it.
_NUMBER = re.compile(r"([0-9]+)(?:\.0+)?")


def section_name(raw: str) -> str | None:
    """A ``Section`` cell as it is stored: a number with two digits, anything else in capitals.

    ``None`` for a blank one. ``ValueError`` for a name the database would refuse.
    """
    name = " ".join(raw.split()).upper()
    if not name:
        return None
    if number := _NUMBER.fullmatch(name):
        name = number[1].lstrip("0").zfill(2)
    if not _STORED.fullmatch(name):
        raise ValueError(f"Unknown section: {raw!r}")
    return name
