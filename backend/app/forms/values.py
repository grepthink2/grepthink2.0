"""One answer's value, checked against the block it answers. No database here.

What each kind stores: a string for a Short or Long answer, a number for a Number, an option's id for a Choice
of one, a list of option ids for a Choice of several. An empty value is never stored: clearing an answer
deletes its row, so a caller asks ``is_empty`` first.
"""

from __future__ import annotations

from decimal import ROUND_HALF_UP, Decimal

from app.forms.blocks import NUMBER_BOUND, is_storable

SHORT_MAX = 500
LONG_MAX = 10_000

_TENTH = Decimal("0.1")


def is_empty(value: object) -> bool:
    """Whether ``value`` clears an answer: null, a text with nothing in it, no option picked."""
    if isinstance(value, str):
        return not value.strip()
    return value is None or value == []


def _text(value: object, longest: int) -> str:
    if not isinstance(value, str):
        raise ValueError("The answer is a text")
    text = value.strip()
    if not text:
        raise ValueError("The answer is empty")
    if len(text) > longest:
        raise ValueError(f"Keep the answer under {longest:,} characters")
    if not is_storable(text):
        raise ValueError("The answer holds a character that cannot be saved")
    return text


def _number(block: dict, value: object) -> int | float:
    if isinstance(value, bool) or not isinstance(value, int | float):
        raise ValueError("The answer is a number")
    # Through its text: Decimal(4.3) is not 4.3. The bound first: rounding a huge number would fail.
    given = Decimal(str(value)) if abs(value) <= 10 * NUMBER_BOUND else Decimal("NaN")
    if not given.is_finite():
        raise ValueError("The answer is outside the range")
    low, high, step = (Decimal(str(block[key])) for key in ("min", "max", "step"))
    if step != 1:
        given = given.quantize(_TENTH, rounding=ROUND_HALF_UP)
    if not low <= given <= high:
        raise ValueError("The answer is outside the range")
    if (given - low) % step != 0:
        raise ValueError("The answer is between two steps")
    if step == 1 and given == given.to_integral_value():
        return int(given)
    return float(given) + 0.0  # -0.0 is 0


def _choice(block: dict, value: object) -> str | list[str]:
    ids = [option["id"] for option in block["options"]]
    if not block["multiple"]:
        if not isinstance(value, str) or value not in ids:
            raise ValueError("The answer is one of the options")
        return value
    if not isinstance(value, list) or not value or any(item not in ids for item in value):
        raise ValueError("The answer is a list of the options")
    picked = [option for option in ids if option in value]
    if len(picked) != len(value):
        raise ValueError("An option is picked twice")
    return picked


def check_value(block: dict, value: object) -> object:
    """The value to store for an answer to ``block`` (a published block): trimmed, rounded, in the options'
    order. ``ValueError``, with a message that holds nothing of the answer, when it does not fit.

    A Number of step 0.5 or 0.1 is rounded to one decimal place, then must be within the range and a whole
    number of steps from the lowest. One of step 1 is not rounded."""
    kind = block["kind"]
    if kind == "short_answer":
        return _text(value, SHORT_MAX)
    if kind == "long_answer":
        return _text(value, LONG_MAX)
    if kind == "number":
        return _number(block, value)
    if kind == "choice":
        return _choice(block, value)
    raise ValueError("This block asks nothing")
