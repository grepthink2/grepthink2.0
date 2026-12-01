"""What an invite email is told about its class (``classes.controller._invite_email_context``)."""

from __future__ import annotations

import pytest

from app.classes.controller import _invite_email_context, _term_label
from app.core.errors import DatabaseUnavailableError
from app.institutions import controller as institutions
from tests.conftest import UCSC_INSTITUTION

CLASS_ROW = {
    "name": "CSE 115A",
    "course_code": "K7Q2MX",
    "instructor": {"first_name": "Dana", "last_name": "Whitfield", "email": "dana@ucsc.edu"},
    "term": "Fall",
    "year": 2026.0,
    "institution_id": UCSC_INSTITUTION["id"],
}


@pytest.mark.parametrize(
    ("term", "year", "label"),
    [
        ("Fall", 2026.0, "Fall 2026"),
        (" Fall ", None, "Fall"),
        (None, 2026, "2026"),
        ("", None, None),
        (None, None, None),
    ],
)
def test_the_term_as_people_say_it(term, year, label):
    assert _term_label({"term": term, "year": year}) == label


def test_the_context_names_the_term_and_the_school():
    assert _invite_email_context(CLASS_ROW) == {
        "class_name": "CSE 115A",
        "course_code": "K7Q2MX",
        "instructor_name": "Dana Whitfield",
        "term_label": "Fall 2026",
        "school_name": "UC Santa Cruz",
    }


def test_what_is_not_known_is_left_out():
    row = {**CLASS_ROW, "term": None, "year": None, "institution_id": None}
    assert set(_invite_email_context(row)) == {"class_name", "course_code", "instructor_name"}


def test_a_schools_name():
    assert institutions.institution_name(UCSC_INSTITUTION["id"]) == "UC Santa Cruz"
    assert institutions.institution_name(UCSC_INSTITUTION["id"].upper()) == "UC Santa Cruz"
    assert institutions.institution_name(None) is None
    assert institutions.institution_name("00000000-0000-4000-8000-000000000000") is None


def test_a_name_is_never_worth_failing_for(monkeypatch):
    def unreadable():
        raise DatabaseUnavailableError(operation="read", target="institutions")

    monkeypatch.setattr(institutions, "load_institutions", unreadable)
    assert institutions.institution_name(UCSC_INSTITUTION["id"]) is None
    assert "school_name" not in _invite_email_context(CLASS_ROW)
