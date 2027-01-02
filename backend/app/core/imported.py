"""Which rows came from the old GrepThink.

Its classes (Fall 2017 to Spring 2026), teams and people were imported, and every row that came in
says so in its id: ``01d01d01-``, then the kind of row (``0001`` a person, ``0002`` a class), then
its number on the old site. No row made here gets such an id. This module and the SQL function
``is_imported(uuid)`` are the only two places that know the form of it.

An imported person has no account: nobody can sign in as them, and they have no email.
"""

from __future__ import annotations

from uuid import UUID

_FIRST = UUID("01d01d01-0000-0000-0000-000000000000")
_AFTER = UUID("01d01d02-0000-0000-0000-000000000000")


def is_imported(row_id: object) -> bool:
    """Whether ``row_id`` is the id of a row from the old site, in any spelling Postgres reads as
    that uuid. False for ``None`` and for anything that is no uuid."""
    try:
        value = UUID(str(row_id))
    except ValueError:
        return False
    return _FIRST <= value < _AFTER
