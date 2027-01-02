"""
Sections on a class's roster: how a section's name is stored, and what an upload replaces.

UCSC can split one class into sections, each with a roster of its own. Only the roster knows them:
the class keeps one set of teams, TAs, assignments and deadlines. No database access here.
"""

from __future__ import annotations

import re
from collections import Counter
from collections.abc import Callable, Collection, Iterable, Mapping
from dataclasses import dataclass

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


@dataclass(frozen=True)
class UploadPlan:
    """What one upload does to a class's uploaded roster rows.

    ``sections``, ``replaced`` and ``kept`` are ``[{"name", "students"}]`` by name: each student
    counts once, Dropped ones not at all, and a name is ``None`` where the file, or the roster,
    names none.
    """

    #: The file's students to add, as they were read, each with a ``matched_profile_id``.
    insert: list[dict]
    #: The ids of the roster rows to delete.
    delete_ids: list[str]
    #: What the file lists.
    sections: list[dict]
    #: What goes.
    replaced: list[dict]
    #: What stays as it is.
    kept: list[dict]
    #: How many students of the replaced rows are on no row afterwards.
    left_out: int


def plan_upload(
    parsed: list[dict],
    current: list[dict],
    accounts: Mapping[str, dict],
    remove: Collection[str] = (),
) -> UploadPlan:
    """What uploading the students ``parsed`` from a file does to the rows ``current``.

    ``current`` is the class's uploaded rows (``id, email, status, section, matched_profile_id``),
    never the ones added by hand: no upload touches those. ``accounts`` is what looking the file's
    emails up found: for each email that has one, its profile (``id, email, edu_email``).
    ``remove`` names sections to take off the roster besides the ones the file lists.

    * A row goes when the file names no section, when the row has none, when the file lists its
      section, or when ``remove`` names it.
    * A student who is enrolled or waitlisted on any row that is left, old or new, isn't dropped:
      their Dropped rows go, old and new. Everything else reads ``status = 'dropped'`` alone.
    * Two rows are one student when they have one email, or when both emails lead to one account:
      the one the lookup found, else a row's own ``matched_profile_id``, else the found account
      whose other address it is (the row may be older than the account).
    * A new row's account is the one the lookup found, else the one on a row it replaces with the
      same email: whoever it was when their address was still on the account.
    """
    found = {email: account["id"] for email, account in accounts.items()}
    account_by_email = {
        **_ids_by_address(accounts.values()),
        **_ids_on(current),
        **found,
    }

    def student(row: dict) -> str:
        return account_by_email.get(row["email"], row["email"])

    listed = {row["section"] for row in parsed}
    names_no_section = listed == {None}
    going = {None, *listed, *remove}

    def goes(row: dict) -> bool:
        return names_no_section or row["section"] in going

    replaced = [row for row in current if goes(row)]
    staying = [row for row in current if not goes(row)]

    matched = {**_ids_on(replaced), **found}
    active = {student(row) for row in [*parsed, *staying] if _is_active(row)}
    insert = [
        {**row, "matched_profile_id": matched.get(row["email"])}
        for row in parsed
        if _is_active(row) or student(row) not in active
    ]
    kept = [row for row in staying if _is_active(row) or student(row) not in active]

    kept_ids = {row["id"] for row in kept}
    on_the_roster = {student(row) for row in [*insert, *kept]}
    return UploadPlan(
        insert=insert,
        delete_ids=[row["id"] for row in current if row["id"] not in kept_ids],
        sections=_students_by_section(insert, student, listed),
        replaced=_students_by_section(replaced, student),
        kept=_students_by_section(kept, student),
        left_out=len({student(row) for row in replaced if _is_active(row)} - on_the_roster),
    )


def _is_active(row: dict) -> bool:
    return row["status"] != "dropped"


def _ids_on(rows: Iterable[dict]) -> dict[str, str]:
    """The account each roster row was matched to, by its email."""
    return {row["email"]: row["matched_profile_id"] for row in rows if row["matched_profile_id"]}


def _ids_by_address(accounts: Collection[dict]) -> dict[str, str]:
    """Each account's id by both of its addresses. A school address comes before another account's
    login address, as in the lookup."""
    return {
        address: account["id"]
        for column in ("email", "edu_email")
        for account in accounts
        if (address := (account.get(column) or "").strip().lower())
    }


def _students_by_section(
    rows: list[dict], student: Callable[[dict], str], names: Iterable[str | None] = ()
) -> list[dict]:
    """How many students ``rows`` have in each section, and in each of ``names``."""
    students = Counter(
        section
        for section, _ in {(row["section"], student(row)) for row in rows if _is_active(row)}
    )
    sections = {*names, *(row["section"] for row in rows)}
    return [
        {"name": name, "students": students[name]}
        for name in sorted(sections, key=lambda name: name or "")
    ]
