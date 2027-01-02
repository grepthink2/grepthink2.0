"""Sections on a class's roster: how a file's ``Section`` cells are read and stored."""

from __future__ import annotations

import pytest
from fastapi import HTTPException

from app.classes import controller as classes
from app.classes.roster_sections import section_name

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


def test_a_header_with_a_space_after_it_is_read():
    assert _read("1,ann@example.edu,Enrolled,,\n", HEADER.replace("Section,", "Section ,")) == [
        ("ann@example.edu", "01", "enrolled")
    ]
