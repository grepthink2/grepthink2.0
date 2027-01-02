"""Which ids came from the old GrepThink (app.core.imported)."""

from __future__ import annotations

from uuid import UUID

import pytest

from app.core.imported import is_imported

OLD_PERSON = "01d01d01-0001-8000-8000-000000000042"
OLD_CLASS = "01d01d01-0002-8000-8000-000000000007"


@pytest.mark.parametrize(
    "row_id",
    [
        pytest.param(OLD_PERSON, id="a-person"),
        pytest.param(OLD_CLASS, id="a-class"),
        pytest.param(OLD_PERSON.upper(), id="in-capitals"),
        pytest.param(UUID(OLD_PERSON), id="a-uuid-object"),
        # Postgres reads these as the same id, so the checks must too.
        pytest.param(OLD_PERSON.replace("-", ""), id="without-hyphens"),
        pytest.param("{" + OLD_PERSON + "}", id="in-braces"),
        pytest.param("01d01d01-0000-0000-0000-000000000000", id="the-first"),
        pytest.param("01d01d01-ffff-ffff-ffff-ffffffffffff", id="the-last"),
    ],
)
def test_an_id_of_the_old_site_is_known(row_id):
    assert is_imported(row_id) is True


@pytest.mark.parametrize(
    "row_id",
    [
        pytest.param("0f8c1a2b-3c4d-4e5f-8a9b-0c1d2e3f4a5b", id="an-id-made-here"),
        pytest.param("01d01d00-ffff-ffff-ffff-ffffffffffff", id="just-before"),
        pytest.param("01d01d02-0000-0000-0000-000000000000", id="just-after"),
        pytest.param("0f8c1a2b-01d0-4d01-8a9b-01d01d010001", id="the-same-digits-elsewhere"),
        pytest.param("01d01d01", id="not-an-id"),
        pytest.param("", id="empty"),
        pytest.param(None, id="none"),
    ],
)
def test_any_other_value_is_not(row_id):
    assert is_imported(row_id) is False
