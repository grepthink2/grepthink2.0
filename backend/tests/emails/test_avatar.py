"""Initials and their colour slot match the web client's Avatar (``avatarHelpers.ts``)."""

from __future__ import annotations

import pytest

from app.emails.avatar import color_slot, initials_of

SCRIPT_A = chr(0x1D49C)  # outside the 16-bit range: two UTF-16 units in the client's hash


@pytest.mark.parametrize(
    ("name", "slot"),
    [
        ("Ashton Liu", 5),
        ("Tony Wu", 2),
        ("Team Falcon", 4),
        ("", 0),
        ("Noor Haddad", 4),
        (f"{SCRIPT_A}lice Bo", 1),
        ("a very long conversation name that overflows thirty-two bits easily", 3),
    ],
)
def test_the_slot_is_the_one_hash_color_picks(name: str, slot: int) -> None:
    assert color_slot(name) == slot


@pytest.mark.parametrize(
    ("name", "initials"),
    [
        ("Ashton Liu", "AL"),
        ("aliu@ucsc.edu", "AL"),
        ("ashton_k-liu@ucsc.edu", "AL"),
        ("Mary Jane Watson", "MW"),
        ("  tony   wu  ", "TW"),
        ("Madonna", "MA"),
        ("Q", "Q"),
        ("   ", "?"),
        ("", "?"),
        ("@ucsc.edu", "?"),
        (f"{SCRIPT_A}l", f"{SCRIPT_A}L"),
    ],
)
def test_initials(name: str, initials: str) -> None:
    assert initials_of(name) == initials
