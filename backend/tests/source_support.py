"""The web client's constants and the database's CHECKs, read from their own files, for the tests that
hold two sides to the same values: a typed copy goes on passing when only one side changes.

A reader that finds nothing, or something it cannot read, fails the test.
"""

from __future__ import annotations

import ast
import re
from pathlib import Path
from typing import Any

REPO = Path(__file__).resolve().parents[2]

#: The pieces of a plain TypeScript literal. Python reads the same strings, numbers and brackets,
#: once the bare keys are quoted and the comments are out.
_PIECE = re.compile(
    r"""(?P<same>'(?:\\.|[^'\\\n])*'|"(?:\\.|[^"\\\n])*"|-?\d[\d_.]*|[\[\]{}:,])
    |(?P<key>[A-Za-z_$][\w$]*)(?=\s*:)
    |(?P<dropped>\s+|//[^\n]*|/\*.*?\*/|as\s+const\b)""",
    re.VERBOSE | re.DOTALL,
)


def web_constant(file: str, name: str) -> Any:
    """The value of ``export const <name>`` in a file of ``frontend/src``: a string, a number, or
    lists and objects of them."""
    source = (REPO / "frontend" / "src" / file).read_text(encoding="utf-8")
    declared = re.search(rf"^export const {name}\b[^=]*=", source, re.MULTILINE)
    assert declared, f"{file} exports no const {name}"
    literal, at = "", declared.end()
    while source[at] != ";":
        piece = _PIECE.match(source, at)
        assert piece, f"{file}: {name} is not a plain literal at {source[at : at + 20]!r}"
        literal += repr(piece["key"]) if piece["key"] else piece["same"] or ""
        at = piece.end()
    return ast.literal_eval(literal)


def check_strings(constraint: str) -> list[str]:
    """The quoted strings of a CHECK in ``supabase/schema.sql``, in its order."""
    schema = (REPO / "supabase" / "schema.sql").read_text(encoding="utf-8")
    check = re.search(
        rf'\bCONSTRAINT\s+"?{constraint}"?\s+CHECK\b(.*?)(?:\bCONSTRAINT\b|;)', schema, re.DOTALL
    )
    strings = re.findall(r"'([^']*)'", check[1]) if check else []
    assert strings, f"schema.sql has no CHECK {constraint} that names a string"
    return strings
