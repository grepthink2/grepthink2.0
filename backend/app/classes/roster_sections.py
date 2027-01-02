"""
Sections on a class's roster: how a section's name is stored, and what an upload replaces.

UCSC can split one class into sections, each with a roster of its own. Only the roster knows them:
the class keeps one set of teams, TAs, assignments and deadlines. No database access here.
"""

from __future__ import annotations

import re
from collections import Counter
from collections.abc import Collection, Iterable, Mapping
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

    ``sections``, ``replaced`` and ``kept`` are ``[{"name", "students"}]`` by name: Dropped
    students aren't counted, and a name is ``None`` where the file, or the roster, names none.
    """

    #: The file's students to add, as they were read.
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
    profile_by_email: Mapping[str, str],
    remove: Collection[str] = (),
) -> UploadPlan:
    """What uploading the students ``parsed`` from a file does to the rows ``current``.

    ``current`` is the class's uploaded rows (``id, email, status, section, matched_profile_id``),
    never the ones added by hand: no upload touches those. ``profile_by_email`` is the profile id
    behind each of the file's emails that has one, and ``remove`` names sections to take off the
    roster besides the ones the file lists.

    * A row goes when the file names no section, when the row has none, when the file lists its
      section, or when ``remove`` names it.
    * A student who is enrolled or waitlisted on any row that is left, old or new, isn't dropped:
      their Dropped rows go, old and new. Everything else reads ``status = 'dropped'`` alone.
    * Two rows are one student when they have one email, or when both emails lead to one profile:
      the one ``profile_by_email`` gives, else the row's own ``matched_profile_id``.
    """
    profiles = {r["email"]: r["matched_profile_id"] for r in current if r["matched_profile_id"]}
    profiles.update(profile_by_email)

    def student(row: dict) -> str:
        return profiles.get(row["email"], row["email"])

    listed = {row["section"] for row in parsed}
    names_no_section = listed == {None}
    going = {None, *listed, *remove}

    def goes(row: dict) -> bool:
        return names_no_section or row["section"] in going

    replaced = [row for row in current if goes(row)]
    staying = [row for row in current if not goes(row)]

    active = {student(row) for row in [*parsed, *staying] if _is_active(row)}
    insert = [row for row in parsed if _is_active(row) or student(row) not in active]
    kept = [row for row in staying if _is_active(row) or student(row) not in active]

    kept_ids = {row["id"] for row in kept}
    on_the_roster = {student(row) for row in [*insert, *kept]}
    return UploadPlan(
        insert=insert,
        delete_ids=[row["id"] for row in current if row["id"] not in kept_ids],
        sections=_students_by_section(insert, listed),
        replaced=_students_by_section(replaced, {row["section"] for row in replaced}),
        kept=_students_by_section(kept, {row["section"] for row in kept}),
        left_out=len({student(row) for row in replaced if _is_active(row)} - on_the_roster),
    )


def _is_active(row: dict) -> bool:
    return row["status"] != "dropped"


def _students_by_section(rows: list[dict], names: Iterable[str | None]) -> list[dict]:
    students = Counter(row["section"] for row in rows if _is_active(row))
    return [
        {"name": name, "students": students[name]} for name in sorted(names, key=lambda n: n or "")
    ]
