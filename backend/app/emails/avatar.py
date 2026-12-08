"""Initials and their colour, as the web client's Avatar draws them (``avatarHelpers.ts``)."""

from __future__ import annotations

import re

SLOTS = 6


def initials_of(name: str = "") -> str:
    """ "Ashton Liu" gives "AL"; one word gives its first two letters; a blank gives "?"."""
    clean = re.sub(r"[._-]+", " ", name.split("@")[0]) if "@" in name else name
    words = clean.split()
    if not words:
        return "?"
    if len(words) == 1:
        return words[0][:2].upper()
    return (words[0][0] + words[-1][0]).upper()


def color_slot(name: str = "") -> int:
    """The palette slot (0 to 5) ``hashColor`` picks: a 32-bit hash over UTF-16 code units."""
    h = 0
    data = name.encode("utf-16-le")
    for i in range(0, len(data), 2):
        h = (h * 31 + int.from_bytes(data[i : i + 2], "little")) & 0xFFFFFFFF
    signed = h - 0x100000000 if h & 0x80000000 else h
    return abs(signed) % SLOTS
