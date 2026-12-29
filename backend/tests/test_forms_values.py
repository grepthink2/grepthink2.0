"""What an answer may be (``app.forms.values``): one value against the block it answers."""

from __future__ import annotations

import pytest

from app.forms.values import LONG_MAX, SHORT_MAX, check_value, is_empty

REFUSED = object()

SHORT = {"id": "q", "kind": "short_answer"}
LONG = {"id": "q", "kind": "long_answer"}
OPTIONS = [{"id": f"o-{n}", "label": label} for n, label in enumerate(("Red", "Green", "Blue"))]
ONE = {"id": "q", "kind": "choice", "options": OPTIONS, "multiple": False}
SEVERAL = ONE | {"multiple": True}


def number(low, high, step) -> dict:
    return {"id": "q", "kind": "number", "min": low, "max": high, "step": step}


def check(block, value, stored) -> None:
    if stored is REFUSED:
        with pytest.raises(ValueError) as refused:
            check_value(block, value)
        assert str(refused.value)
    else:
        found = check_value(block, value)
        assert (found, type(found)) == (stored, type(stored))


@pytest.mark.parametrize(
    ("value", "stored"),
    [
        (" hi ", "hi"),
        ("x" * SHORT_MAX, "x" * SHORT_MAX),
        ("x" * (SHORT_MAX + 1), REFUSED),
        (5, REFUSED),
        (None, REFUSED),
        ("  ", REFUSED),
        ("a\x00b", REFUSED),
        ("a\ud800b", REFUSED),
    ],
)
def test_a_short_answer(value, stored):
    check(SHORT, value, stored)


@pytest.mark.parametrize(
    ("value", "stored"),
    [("x" * LONG_MAX, "x" * LONG_MAX), ("x" * (LONG_MAX + 1), REFUSED), (["x"], REFUSED)],
)
def test_a_long_answer(value, stored):
    check(LONG, value, stored)


@pytest.mark.parametrize(
    ("block", "value", "stored"),
    [
        (number(1, 5, 0.1), 4.26, 4.3),
        (number(1, 5, 0.1), 5.04, 5.0),
        (number(1, 5, 0.1), 5.06, REFUSED),
        (number(1, 5, 0.1), 0.9, REFUSED),
        (number(1, 5, 0.1), 3, 3.0),
        (number(1, 5, 0.1), "4", REFUSED),
        (number(1, 5, 0.1), True, REFUSED),
        (number(1, 5, 0.1), None, REFUSED),
        (number(1, 5, 0.1), float("nan"), REFUSED),
        (number(1, 5, 0.1), float("inf"), REFUSED),
        (number(1, 5, 0.1), 10**400, REFUSED),
        (number(-1, 1, 0.1), -0.04, 0.0),
        (number(0, 40, 0.5), 7.5, 7.5),
        (number(0, 40, 0.5), 7.3, REFUSED),
        (number(1, 5, 1), 3.0, 3),
        (number(1.0, 5.0, 1), 3, 3),
        (number(1, 5, 1), 3.4, REFUSED),
        (number(0.5, 5, 1), 1.5, 1.5),
    ],
)
def test_a_number(block, value, stored):
    check(block, value, stored)


def test_every_step_of_a_tenth_is_a_whole_step():
    tenths = [n / 10 for n in range(10, 51)]

    assert [check_value(number(1, 5, 0.1), value) for value in tenths] == tenths


@pytest.mark.parametrize(
    ("value", "stored"),
    [("o-1", "o-1"), ("Green", REFUSED), ("o-9", REFUSED), (["o-1"], REFUSED), (1, REFUSED)],
)
def test_a_choice_of_one(value, stored):
    check(ONE, value, stored)


@pytest.mark.parametrize(
    ("value", "stored"),
    [
        (["o-2", "o-0"], ["o-0", "o-2"]),
        (["o-1"], ["o-1"]),
        (["o-1", "o-1"], REFUSED),
        (["o-1", "o-9"], REFUSED),
        ([["o-1"]], REFUSED),
        ([], REFUSED),
        ("o-1", REFUSED),
    ],
)
def test_a_choice_of_several(value, stored):
    check(SEVERAL, value, stored)


@pytest.mark.parametrize("kind", ["section", "text", "evidence"])
@pytest.mark.parametrize("value", ["x", 1, None, []])
def test_a_block_that_asks_nothing_takes_no_answer(kind, value):
    check({"id": "b", "kind": kind}, value, REFUSED)


@pytest.mark.parametrize(
    ("value", "empty"),
    [(None, True), ("", True), (" \n", True), ([], True), (0, False), ("x", False), (["o"], False)],
)
def test_is_empty(value, empty):
    assert is_empty(value) is empty
