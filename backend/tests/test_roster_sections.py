"""Sections on a class's roster: how a file's ``Section`` cells are read and stored, what an upload
replaces, and a student's rows as one."""

from __future__ import annotations

import pytest
from fastapi import HTTPException

from app.classes import controller as classes
from app.classes.roster_sections import one_per_student, plan_upload, section_name

HEADER = "Section,Email Address,Status,First Name,Last Name\n"
#: The header of the file UCSC exports, two of its columns with one name.
UCSC_HEADER = (
    "Select,Section,ID,First Name,Middle Name,Last Name,Grade Basis,Level,Major 1,Major 2,College,"
    "Gender/ Pronoun,Email Address,Status,Status Note,Status Note,Prefs,Notes\n"
)


def _read(rows, header=HEADER):
    students, _ = classes._parse_roster_csv(header + rows)
    return [(s["email"], s["section"], s["status"]) for s in students]


def _refusal(rows) -> tuple[int, str]:
    with pytest.raises(HTTPException) as refused:
        _read(rows)
    return refused.value.status_code, refused.value.detail


# ------------------------------------------------------------ a section's name


@pytest.mark.parametrize(
    ("raw", "stored"),
    [
        ("1", "01"),
        ("01", "01"),
        (" 1 ", "01"),
        ("1.0", "01"),
        ("001", "01"),
        ("10", "10"),
        ("100", "100"),
        ("01a", "01A"),
        ("dis  01a", "DIS 01A"),
        ("x" * 20, "X" * 20),
        ("", None),
        ("  ", None),
    ],
)
def test_a_section_is_stored_one_way(raw, stored):
    assert section_name(raw) == stored


@pytest.mark.parametrize("raw", ["01/02", "é", "-1", "1-", "x" * 21, "1" * 21, "9" * 5000])
def test_a_name_the_database_would_refuse_is_refused(raw):
    with pytest.raises(ValueError, match="^Unknown section: "):
        section_name(raw)


# ------------------------------------------------------- the file's Section column


def test_a_blank_section_is_the_files_only_one():
    assert _read("1,ann@example.edu,Enrolled,,\n,wu@example.edu,Waiting,,\n") == [
        ("ann@example.edu", "01", "enrolled"),
        ("wu@example.edu", "01", "waitlisted"),
    ]


def test_a_blank_section_is_refused_when_the_file_names_several():
    assert _refusal(
        "1,ann@example.edu,Enrolled,,\n2,cy@example.edu,Enrolled,,\n,wu@example.edu,Waiting,,\n"
    ) == (400, "Row 4: No section, and this file lists more than one")


def test_the_last_row_of_a_section_wins_and_another_section_keeps_its_own():
    assert _read(
        "1,bo@example.edu,Enrolled,,\n2,bo@example.edu,Enrolled,,\n1,bo@example.edu,Dropped,,\n"
    ) == [("bo@example.edu", "01", "dropped"), ("bo@example.edu", "02", "enrolled")]


def test_a_blank_row_and_a_row_that_names_the_files_only_section_are_one_row():
    assert _read(",bo@example.edu,Enrolled,,\n1.0,bo@example.edu,Dropped,,\n") == [
        ("bo@example.edu", "01", "dropped")
    ]


@pytest.mark.parametrize(
    ("header", "rows"),
    [
        ("Email Address,Status\n", "ann@example.edu,Enrolled\n"),
        (HEADER, ",ann@example.edu,Enrolled,,\n"),
    ],
    ids=["no-column", "empty-column"],
)
def test_a_file_that_names_no_section_gives_none(header, rows):
    assert _read(rows, header) == [("ann@example.edu", None, "enrolled")]


def test_an_unknown_section_is_refused_with_its_row():
    assert _refusal("01/02,ann@example.edu,Enrolled,,\n") == (
        400,
        "Row 2: Unknown section: '01/02'",
    )


def test_a_row_without_an_email_is_skipped_whatever_its_section():
    # Neither its section nor a mistake in it counts: 01 is still the file's only one.
    students, skipped = classes._parse_roster_csv(
        HEADER + "1,ann@example.edu,Enrolled,,\n"
        "2,,Enrolled,Nora,Mail\n"
        "01/02,,Enrolled,Ian,\n"
        ",,Enrolled,Una,\n"
        ",wu@example.edu,Waiting,,\n"
    )
    assert [(s["email"], s["section"]) for s in students] == [
        ("ann@example.edu", "01"),
        ("wu@example.edu", "01"),
    ]
    assert skipped == [
        {"row": 3, "name": "Nora Mail"},
        {"row": 4, "name": "Ian"},
        {"row": 5, "name": "Una"},
    ]


def test_ucscs_own_export_is_read():
    row = ",1,0000000,Ann,B,Lee,Graded,Senior,CMPSBS,,Crown,,ann@example.edu,Waiting,Pos # 3,,,\n"
    students, skipped = classes._parse_roster_csv(UCSC_HEADER + row)
    assert (students, skipped) == (
        [
            {
                "email": "ann@example.edu",
                "status": "waitlisted",
                "section": "01",
                "first_name": "Ann",
                "last_name": "Lee",
            }
        ],
        [],
    )


@pytest.mark.parametrize("second", ["Section", "section "])
def test_a_file_with_two_section_columns_is_refused(second):
    header = f"Section,Email Address,Status,{second}\n"
    with pytest.raises(HTTPException) as refused:
        _read("1,ann@example.edu,Enrolled,\n", header)
    assert (refused.value.status_code, refused.value.detail) == (
        400,
        "CSV has more than one 'Section' column",
    )


def test_a_header_with_a_space_after_it_is_read():
    assert _read("1,ann@example.edu,Enrolled,,\n", HEADER.replace("Section,", "Section ,")) == [
        ("ann@example.edu", "01", "enrolled")
    ]


# ----------------------------------------------------------- what an upload would do
#
# Rosters and files are written "ann 01, bo 01 dropped": a name, a section ("-" for none) and a
# status, enrolled unless it says so. A roster row's id is its name and section.


def _rows(text: str) -> list[dict]:
    rows = []
    for item in filter(None, text.split(", ")):
        name, section, *status = item.split()
        rows.append(
            {
                "email": f"{name}@example.edu",
                "section": None if section == "-" else section,
                "status": status[0] if status else "enrolled",
            }
        )
    return rows


def _roster(text: str, profiles: dict[str, str] | None = None) -> list[dict]:
    return [
        {
            **row,
            "id": f"{row['email'].split('@')[0]} {row['section'] or '-'}",
            "matched_profile_id": (profiles or {}).get(row["email"]),
            "is_manual": False,
        }
        for row in _rows(text)
    ]


def _accounts(ids: dict[str, str]) -> dict[str, dict]:
    """What looking the file's emails up finds: an account for each of ``ids``, by that email."""
    return {email: {"id": uid, "email": email, "edu_email": None} for email, uid in ids.items()}


def _written(rows: list[dict]) -> str:
    """Rows as they are written above, sorted."""
    return ", ".join(
        sorted(
            f"{row['email'].split('@')[0]} {row['section'] or '-'}"
            + ("" if row["status"] == "enrolled" else f" {row['status']}")
            for row in rows
        )
    )


def _counted(sections: list[dict]) -> str:
    return ", ".join(f"{s['name'] or '-'}: {s['students']}" for s in sections)


def _said(plan) -> dict:
    return {
        "added": _written(plan.insert),
        "deleted": ", ".join(sorted(plan.delete_ids)),
        "sections": _counted(plan.sections),
        "replaced": _counted(plan.replaced),
        "kept": _counted(plan.kept),
        "left_out": str(plan.left_out),
    }


#: One upload a line: the class's roster, its file and the sections to remove, then what comes of it.
UPLOADS = """
case                         | roster                          | file                         | remove | added                        | deleted                     | sections     | replaced     | kept  | left_out
second section               | ann 01, bo 01                   | cy 02                        |        | cy 02                        |                             | 02: 1        |              | 01: 2 | 0
first one again              | ann 01, bo 01, cy 02            | ann 01, bo 01 dropped        |        | ann 01, bo 01 dropped        | ann 01, bo 01               | 01: 1        | 01: 2        | 02: 1 | 0
both at once                 | ann 01, bo 01, cy 02            | ann 01, cy 02                |        | ann 01, cy 02                | ann 01, bo 01, cy 02        | 01: 1, 02: 1 | 01: 2, 02: 1 |       | 1
roster without sections      | ann -, zed -                    | ann 01                       |        | ann 01                       | ann -, zed -                | 01: 1        | -: 2         |       | 1
... and a file with both     | ann -, bo -                     | ann 01, bo 02                |        | ann 01, bo 02                | ann -, bo -                 | 01: 1, 02: 1 | -: 2         |       | 0
file without sections        | ann 01, bo 01, cy 02            | ann -                        |        | ann -                        | ann 01, bo 01, cy 02        | -: 1         | 01: 2, 02: 1 |       | 2
moved, in one file           | ann 01, bo 01                   | bo 01 dropped, bo 02         |        | bo 02                        | ann 01, bo 01               | 01: 0, 02: 1 | 01: 2        |       | 1
... the dropped row last     | ann 01, bo 01                   | bo 02, bo 01 dropped         |        | bo 02                        | ann 01, bo 01               | 01: 0, 02: 1 | 01: 2        |       | 1
moved, the old file second   | ann 01, bo 01, bo 02            | ann 01, bo 01 dropped        |        | ann 01                       | ann 01, bo 01               | 01: 1        | 01: 2        | 02: 1 | 0
moved, the old file first    | ann 01, bo 01                   | ann 01, bo 01 dropped        |        | ann 01, bo 01 dropped        | ann 01, bo 01               | 01: 1        | 01: 2        |       | 0
... and then the new one     | ann 01, bo 01 dropped           | bo 02                        |        | bo 02                        | bo 01                       | 02: 1        |              | 01: 1 | 0
in from 01's waitlist        | ann 01, wu 01 waitlisted, cy 02 | ann 01, wu 01                |        | ann 01, wu 01                | ann 01, wu 01               | 01: 2        | 01: 2        | 02: 1 | 0
in 02, waits for 01          | ann 01, wu 02                   | ann 01, wu 01 waitlisted     |        | ann 01, wu 01 waitlisted     | ann 01                      | 01: 2        | 01: 1        | 02: 1 | 0
... and stops waiting        | ann 01, wu 01 waitlisted, wu 02 | ann 01, wu 01 dropped        |        | ann 01                       | ann 01, wu 01               | 01: 1        | 01: 2        | 02: 1 | 0
remove 02                    | ann 01, bo 01, bo 02, cy 02     | ann 01, bo 01 dropped        | 02     | ann 01, bo 01 dropped        | ann 01, bo 01, bo 02, cy 02 | 01: 1        | 01: 2, 02: 2 |       | 1
dropped in both              | ann 01, bo 01                   | bo 01 dropped, bo 02 dropped |        | bo 01 dropped, bo 02 dropped | ann 01, bo 01               | 01: 0, 02: 0 | 01: 2        |       | 1
no roster yet                |                                 | bo 02, ann 01                |        | ann 01, bo 02                |                             | 01: 1, 02: 1 |              |       | 0
remove one listed or unknown | ann 01                          | bo 02                        | 02, 03 | bo 02                        |                             | 02: 1        |              | 01: 1 | 0
"""
_COLUMNS, *_UPLOADS = [
    [cell.strip() for cell in line.split("|")] for line in UPLOADS.strip().splitlines()
]


@pytest.mark.parametrize("line", _UPLOADS, ids=lambda line: line[0])
def test_an_upload_replaces_the_sections_its_file_lists(line):
    upload = dict(zip(_COLUMNS, line, strict=True))
    remove = {name for name in upload["remove"].split(", ") if name}
    plan = plan_upload(_rows(upload["file"]), _roster(upload["roster"]), {}, remove)
    assert _said(plan) == {column: upload[column] for column in _COLUMNS[4:]}


@pytest.mark.parametrize(
    ("looked_up", "on_the_row"),
    [
        ({"bo.new@example.edu": "P"}, {"bo.old@example.edu": "P"}),
        ({"bo.new@example.edu": "P", "bo.old@example.edu": "P"}, None),
        ({"bo.new@example.edu": "P", "bo.old@example.edu": "P"}, {"bo.old@example.edu": "Q"}),
    ],
    ids=["by-the-rows-own-match", "by-the-files-lookup", "the-files-lookup-first"],
)
def test_one_person_under_two_addresses_is_one_student(looked_up, on_the_row):
    plan = plan_upload(
        _rows("bo.new 01 dropped"), _roster("bo.old 02", on_the_row), _accounts(looked_up)
    )
    assert _said(plan) == {
        "added": "",
        "deleted": "",
        "sections": "01: 0",
        "replaced": "",
        "kept": "02: 1",
        "left_out": "0",
    }


def test_a_row_from_before_someone_signed_up_does_not_hide_who_they_are():
    # bo.old's row in 02 matched their account; the one in 03, saved earlier, matched nobody.
    roster = _roster("bo.old 02, bo.old 03", {"bo.old@example.edu": "P"})
    roster[1]["matched_profile_id"] = None
    plan = plan_upload(_rows("bo.new 01 dropped"), roster, _accounts({"bo.new@example.edu": "P"}))
    assert (_said(plan)["added"], _said(plan)["kept"]) == ("", "02: 1, 03: 1")


@pytest.mark.parametrize(("login", "school"), [("bo.new", "bo.old"), ("bo.old", "bo.new")])
def test_an_account_found_by_one_address_is_known_by_its_other_one(login, school):
    # bo.old's row was saved before they had an account, so it names none.
    account = {
        "id": "P",
        "email": f"{login}@example.edu",
        "edu_email": f"{school.title()}@Example.edu ",
    }
    plan = plan_upload(
        _rows("bo.new 01 dropped"), _roster("bo.old 02"), {"bo.new@example.edu": account}
    )
    assert (_said(plan)["added"], _said(plan)["kept"]) == ("", "02: 1")


@pytest.mark.parametrize(
    ("looked_up", "on_the_row"),
    [
        ({"bo.old@example.edu": "Q"}, {}),
        ({}, {"bo.old@example.edu": "Q"}),
    ],
    ids=["the-files-lookup", "the-rows-own-match"],
)
def test_an_accounts_other_address_comes_after_what_is_known_of_a_row(looked_up, on_the_row):
    # P's school address is bo.old, but bo.old is Q here: two students.
    found = {
        "bo.new@example.edu": {
            "id": "P",
            "email": "bo.new@example.edu",
            "edu_email": "bo.old@example.edu",
        },
        **_accounts(looked_up),
    }
    plan = plan_upload(_rows("bo.new 01 dropped"), _roster("bo.old 02", on_the_row), found)
    assert _said(plan)["added"] == "bo.new 01 dropped"


def test_a_new_row_has_the_account_the_lookup_finds_else_the_one_on_a_row_with_its_email():
    roster = _roster("ann 01, bo 01, cy 01, di 02", {f"{n}@example.edu": n for n in ("ann", "bo")})
    roster[3]["matched_profile_id"] = "di"  # in a section that stays
    plan = plan_upload(
        _rows("ann 01, bo 01, cy 01, di 01"), roster, _accounts({"bo@example.edu": "new-bo"})
    )
    assert [(row["email"][:3], row["matched_profile_id"]) for row in plan.insert] == [
        ("ann", "ann"),
        ("bo@", "new-bo"),
        ("cy@", None),
        ("di@", "di"),
    ]


def test_a_student_counts_once_in_a_section_whatever_rows_they_have():
    # bo is listed under two addresses, and a delete that failed left two rows of ann's.
    both = {"bo@example.edu": "P", "bo.new@example.edu": "P"}
    roster = [
        *_roster("ann 01, bo 01, bo.new 01, cy 02", both),
        {**_roster("ann 01")[0], "id": "x"},
    ]
    roster += _roster("bo 02, bo.new 02", both)
    plan = plan_upload(_rows("ann 01, bo 01, bo.new 01"), roster, _accounts(both))
    assert _said(plan) == {
        "added": "ann 01, bo 01, bo.new 01",
        "deleted": "ann 01, bo 01, bo.new 01, x",
        "sections": "01: 2",
        "replaced": "01: 2",
        "kept": "02: 2",
        "left_out": "0",
    }


def test_a_student_counts_once_whatever_sections_they_are_in():
    plan = plan_upload(
        _rows("ann 01, bo 02, wu 01 waitlisted, wu 02, zed 01 dropped"),
        _roster("ann 01, wu 01 waitlisted, wu 02, cy 02 dropped"),
        {},
    )
    assert (plan.student_count, _counted(plan.sections)) == (3, "01: 2, 02: 2")
    assert (plan.replaced_count, _counted(plan.replaced)) == (2, "01: 2, 02: 1")


def test_two_addresses_without_a_profile_are_two_students():
    plan = plan_upload(_rows("bo.new 01 dropped"), _roster("bo.old 02"), {})
    assert (_said(plan)["added"], plan.left_out) == ("bo.new 01 dropped", 0)


def test_the_plan_keeps_what_the_file_says_of_a_student():
    [cy] = [{**row, "first_name": "Cy", "last_name": "Park"} for row in _rows("cy 02")]
    assert plan_upload([cy], _roster("ann 01"), {}).insert == [{**cy, "matched_profile_id": None}]


# ------------------------------------------------------------ a student's rows as one


def _merged(text: str) -> list[tuple]:
    """The class's rows, uploaded in the order they are written, as one per student."""
    rows = [{**row, "uploaded_at": f"2026-01-{n:02d}"} for n, row in enumerate(_roster(text), 1)]
    return [
        (row["id"], ", ".join(f"{s['name']} {s['status']}" for s in row["sections"]))
        for row in one_per_student(rows, {})
    ]


@pytest.mark.parametrize(
    ("rows", "one"),
    [
        ("wu 01 waitlisted, wu 02", ("wu 02", "01 waitlisted, 02 enrolled")),
        ("wu 02, wu 01", ("wu 02", "01 enrolled, 02 enrolled")),
        ("wu 02 dropped, wu 01 dropped", ("wu 02", "01 dropped, 02 dropped")),
        ("wu 01 dropped, wu 02 waitlisted", ("wu 02", "02 waitlisted")),
        ("wu -", ("wu -", "")),
        # Copies that a delete left behind when it failed.
        ("wu 01 dropped, wu 01 waitlisted, wu 01", ("wu 01", "01 enrolled")),
        ("wu -, wu 01", ("wu -", "01 enrolled")),
    ],
    ids=[
        "the-best-status",
        "then-the-first-upload",
        "dropped-in-all",
        "dropped-in-one",
        "no-section",
        "copies-of-one-section",
        "a-copy-without-a-section",
    ],
)
def test_a_students_rows_become_one(rows, one):
    assert _merged(rows) == [one]


def test_students_stay_apart_and_in_order():
    assert _merged("bo 02, ann 01, bo 01") == [
        ("bo 02", "01 enrolled, 02 enrolled"),
        ("ann 01", "01 enrolled"),
    ]


def test_a_row_added_by_hand_comes_back_as_it_is():
    by_hand = {**_roster("ann -")[0], "status": "manual", "is_manual": True, "uploaded_at": "1"}
    uploaded = {**_roster("ann 01")[0], "uploaded_at": "2"}
    assert one_per_student([by_hand, uploaded], {}) == [
        {**by_hand, "sections": []},
        {**uploaded, "sections": [{"name": "01", "status": "enrolled"}]},
    ]


@pytest.mark.parametrize(
    ("matched", "accounts"),
    [
        ({"bo@example.edu": "P", "bo.new@example.edu": "P"}, {}),
        ({"bo@example.edu": "P"}, {"bo.new@example.edu": {"id": "P"}}),
        (None, {"bo@example.edu": {"id": "P"}, "bo.new@example.edu": {"id": "P"}}),
        (
            {"bo@example.edu": "Q"},
            {"bo@example.edu": {"id": "P"}, "bo.new@example.edu": {"id": "P"}},
        ),
    ],
    ids=["by-the-rows-own-match", "by-one-of-each", "by-the-class", "the-class-first"],
)
def test_one_person_under_two_addresses_has_one_row(matched, accounts):
    rows = [{**row, "uploaded_at": "1"} for row in _roster("bo 01, ann 01, bo.new 02", matched)]
    assert [
        (row["id"], [section["name"] for section in row["sections"]])
        for row in one_per_student(rows, accounts)
    ] == [("bo 01", ["01", "02"]), ("ann 01", ["01"])]
