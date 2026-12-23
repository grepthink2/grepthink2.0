"""Asks Clef 2, a model on Cloudflare Workers AI, whether two TSR answers come from one text.

The only place where a student's answer leaves this server for a model: ``ask`` masks both texts of
a pair itself, so nothing is sent with a name, link, email, handle or commit hash that ``masked``
knows. Off unless ``enabled``. Knows nothing about users, routes or the database; callers authorize
first. Nothing is stored, and the log gets counts, timings and status codes only: a text cannot be
scrubbed out of a log, and httpx puts the address, which holds the account id, in its messages. So an
exception is logged as its type, and httpx's own line about each request is dropped.
"""

from __future__ import annotations

import functools
import logging
import re
import time
import unicodedata
from collections import Counter
from collections.abc import Sequence
from concurrent.futures import ThreadPoolExecutor, wait
from dataclasses import dataclass
from typing import Literal

import httpx

from app.config import settings

logger = logging.getLogger(__name__)

Question = Literal["went_well", "to_improve"]

#: Seconds for all of a request's calls together, waiting for a place in the pool included.
TIME_LIMIT_S = 4.0
MAX_CALLS = 8

#: A pool of its own: a slow model must not hold the threads the database reads run on.
_pool = ThreadPoolExecutor(max_workers=MAX_CALLS, thread_name_prefix="tsr-text-check")

#: Cloudflare's OpenAI-compatible address, as ``AI_BASE_URL`` holds it.
_CLOUDFLARE = re.compile(
    r"(https://api\.cloudflare\.com/client/v4/accounts/[0-9a-fA-F]{32}/ai)/v1/?"
)
_MODEL_PATH = "/run/@cf/cloudflare/clef-2"

logging.getLogger("httpx").addFilter(lambda record: _MODEL_PATH not in record.getMessage())

_ASKED_ABOUT = {
    "went_well": "what the teammate did well",
    "to_improve": "what the teammate could improve",
}
_INSTRUCTIONS = (
    "Do both texts come from one piece of writing? Answer yes if one is the other copied, "
    "shortened, extended or reworded, or if both follow the same source, such as one list of "
    "tasks turned into sentences. Answer no if two people describe the same work, or give the "
    "same common advice, each in their own words."
)


@dataclass(frozen=True)
class Pair:
    """Two answers to compare, and the full names to leave out of them."""

    a: str
    b: str
    people: Sequence[str]


# ------------------------------------------------------------------ switch ----


def _run_url() -> str | None:
    """Clef 2's address on the account in ``AI_BASE_URL``; None when that is another provider's."""
    match = _CLOUDFLARE.fullmatch(settings.AI_BASE_URL.strip())
    return f"{match[1]}{_MODEL_PATH}" if match else None


def enabled() -> bool:
    """Whether checks run: switched on, with a key, and with Cloudflare's address."""
    has_key = bool(settings.AI_API_KEY.strip())
    return settings.TSR_TEXT_CHECKS and has_key and _run_url() is not None


# ----------------------------------------------------------------- masking ----

# Tried in this order at each place in the text. A bare domain counts with a path (github.com/x/y)
# or a well-known ending, so "done.The next" stays as it is. Each part starts only where its run of
# characters does, which keeps a long unbroken text quick to read. The punctuation after a link stays.
_IDENTIFIERS = re.compile(
    r"""
      (?P<link> (?<![a-z0-9+.-])[a-z][a-z0-9+.-]*://[^\s<>"]+(?<![.,;:!?)'])
              | (?<![\w.-])www\.[^\s<>"]+(?<![.,;:!?)'])
              | (?<![\w.+-])[\w.+-]+@[\w.-]+:[^\s<>"]*/[^\s<>"]+(?<![.,;:!?)']) )
    | (?P<email> (?<![\w.+%-])[\w.+%-]+@[\w-]+(?:\.[\w-]+)* )
    | (?P<domain> (?<![\w.-])(?:[\w-]+\.)+
                  (?: [a-z]{2,}(?::\d+)?/[^\s<>"]*(?<![.,;:!?)'])
                    | (?:com|org|net|edu|gov|io|dev|app|ai|co|gg|us|uk)\b ) )
    | (?P<handle> @\w+(?:[.-]\w+)* )
    | (?P<commit> (?<![^\W_])(?=[a-f]*\d)[0-9a-f]{7,40}(?![^\W_]) )
    """,
    re.VERBOSE | re.IGNORECASE,
)
_PLACEHOLDERS = {
    "link": "[link]",
    "email": "[email]",
    "domain": "[link]",
    "handle": "[handle]",
    "commit": "[commit]",
}

#: Letters Unicode does not take apart into a plain letter and an accent, and the typographic
#: apostrophes and hyphens, each as a plain keyboard types it. By number: some look alike.
_PLAIN = {
    0x00F8: "o",  # o with stroke
    0x0142: "l",  # l with stroke
    0x0111: "d",  # d with stroke
    0x00F0: "d",  # eth
    0x0127: "h",  # h with stroke
    0x0131: "i",  # dotless i
    0x00E6: "ae",
    0x0153: "oe",
    0x00FE: "th",
    0x2018: "'",
    0x2019: "'",
    0x02BC: "'",
    0x2010: "-",
    0x2011: "-",
    0x2013: "-",
}

#: From Thai on, scripts are mostly written without spaces: a name there has no word end to check.
_UNSPACED_FROM = 0x0E00


def _folded(text: str) -> tuple[str, list[int]]:
    """``text`` in lower case without accents, and for each letter of that, its place in ``text``."""
    letters: list[str] = []
    places: list[int] = []
    for place, original in enumerate(text):
        for part in unicodedata.normalize("NFKD", original.casefold()):
            if unicodedata.combining(part):
                continue
            for letter in _PLAIN.get(ord(part), part):
                letters.append(letter)
                places.append(place)
    return "".join(letters), places


def _letters_only(word: str) -> str:
    return "".join(ch for ch in word if ch.isalpha())


def _full_names(words: list[str]) -> set[tuple[str, ...]]:
    """A name's words in full, and its first and last alone, each in both orders."""
    if len(words) < 2:
        return set()
    first, last = words[0], words[-1]
    return {tuple(words), (last, *words[:-1]), (first, last), (last, first)}


def _single_names(words: list[str]) -> set[str]:
    """Each part of a name with two letters or more. O'Neil is "o'neil", "neil" and "oneil"."""
    parts: set[str] = set()
    for word in words:
        parts |= {word, _letters_only(word), *re.split(r"\W", word)}
    return {part for part in parts if len(_letters_only(part)) >= 2}


def _whole_word(pattern: str, name: str) -> str:
    """``pattern``, which matches ``name``, with no other letter right before or after it."""
    before = r"(?<![^\W\d_])" if ord(name[0]) < _UNSPACED_FROM else ""
    after = r"(?![^\W\d_])" if ord(name[-1]) < _UNSPACED_FROM else ""
    return f"{before}{pattern}{after}"


def _label(index: int) -> str:
    """The name to send instead: Person A to Person Z, then Person AA."""
    letters = ""
    index += 1
    while index:
        index, rest = divmod(index - 1, 26)
        letters = chr(ord("A") + rest) + letters
    return f"Person {letters}"


@functools.lru_cache(maxsize=64)
def _name_matcher(people: tuple[str, ...]) -> tuple[re.Pattern[str] | None, dict[str, str]]:
    """One pattern for every way to write one of the names, full names first and longer ones
    before shorter, and the label that each of its groups stands for."""
    fulls: dict[str, tuple[str, str]] = {}  # a name -> its pattern and its label
    singles: dict[str, tuple[str, str]] = {}
    for index, person in enumerate(people):
        words = _folded(person)[0].split()
        for name in _full_names(words):
            pattern = r"(?:\s+|[._-]?)".join(re.escape(word) for word in name)
            fulls.setdefault(" ".join(name), (pattern, _label(index)))
        for name in _single_names(words):
            singles.setdefault(name, (re.escape(name), _label(index)))
    groups: list[str] = []
    labels: dict[str, str] = {}
    for names in (fulls, singles):
        for name in sorted(names, key=lambda n: (-len(n), n)):
            pattern, label = names[name]
            group = f"n{len(groups)}"
            groups.append(f"(?P<{group}>{_whole_word(pattern, name)})")
            labels[group] = label
    return (re.compile("|".join(groups)) if groups else None), labels


def _without_names(text: str, people: tuple[str, ...]) -> str:
    matcher, labels = _name_matcher(people)
    if matcher is None:
        return text
    folded, places = _folded(text)
    out: list[str] = []
    done = 0
    for match in matcher.finditer(folded):
        start, end = places[match.start()], places[match.end() - 1] + 1
        while end < len(text) and unicodedata.combining(text[end]):
            end += 1  # an accent that is a character of its own goes with its letter
        out += [text[done:start], labels[match.lastgroup]]
        done = end
    out.append(text[done:])
    return "".join(out)


def masked(text: str, people: Sequence[str]) -> str:
    """``text`` as it may leave the server.

    Links, emails, @handles and commit hashes become ``[link]``, ``[email]``, ``[handle]`` and
    ``[commit]``. Then the names in ``people`` (full names) become "Person A", "Person B" and so
    on, by their place in ``people``: the same list gives a person the same letter in every text.
    Full names go before single ones; each part with two letters or more is a name, as a whole
    word, in any case, with or without its accents. A possessive keeps its ``'s``.
    """
    names = tuple(people)
    out: list[str] = []
    done = 0
    for match in _IDENTIFIERS.finditer(text):
        out += [_without_names(text[done : match.start()], names), _PLACEHOLDERS[match.lastgroup]]
        done = match.end()
    out.append(_without_names(text[done:], names))
    return "".join(out)


# ------------------------------------------------------------------ asking ----


#: Made once: building it reads the certificate store, and every call opens a client.
_tls_context = functools.cache(httpx.create_ssl_context)


def _client(timeout: float) -> httpx.Client:
    return httpx.Client(timeout=timeout, verify=_tls_context())


def _state(question: Question, pair: Pair) -> str:
    return (
        "Two students each wrote feedback about the same teammate for the same week: "
        f"{_ASKED_ABOUT[question]}.\n\n"
        f"Text A:\n{masked(pair.a, pair.people)}\n\n"
        f"Text B:\n{masked(pair.b, pair.people)}"
    )


def _probability(body: object) -> float | None:
    """``result.answers.same_text.noul`` when it is a number from 0 to 1."""
    for key in ("result", "answers", "same_text", "noul"):
        if not isinstance(body, dict):
            return None
        body = body.get(key)
    if isinstance(body, bool) or not isinstance(body, int | float) or not 0 <= body <= 1:
        return None
    return float(body)


def _ask_one(url: str, state: str, deadline: float) -> tuple[str, float | None]:
    """What came of one call, for the log (a status code or an exception's type), and its answer."""
    left = deadline - time.monotonic()
    if left <= 0:
        return "unsent", None
    try:
        with _client(left) as http:
            response = http.post(
                url,
                headers={"Authorization": f"Bearer {settings.AI_API_KEY.strip()}"},
                json={
                    "model": "clef-2",
                    "state": state,
                    "questions": {"same_text": {"type": "noul", "instructions": _INSTRUCTIONS}},
                },
            )
        answer = _probability(response.json()) if response.status_code == 200 else None
        return str(response.status_code), answer
    except Exception as exc:  # whatever it was, it only leaves this pair without an answer
        return type(exc).__name__, None


def ask(question: Question, pairs: Sequence[Pair]) -> list[float | None]:
    """For each pair, the model's probability that both texts come from one piece of writing, or
    None where it gave none in time. Sends nothing while the check is off.

    One call per pair, at most ``MAX_CALLS`` at once in the whole process, ``TIME_LIMIT_S`` for all
    of them: what has answered by then is used, and a call still waiting its turn is never sent.
    """
    url = _run_url()
    if not pairs or url is None or not enabled():
        return [None] * len(pairs)
    started = time.monotonic()
    deadline = started + TIME_LIMIT_S
    calls = [_pool.submit(_ask_one, url, _state(question, pair), deadline) for pair in pairs]
    done, _ = wait(calls, timeout=max(0.0, deadline - time.monotonic()))
    outcomes: list[tuple[str, float | None]] = []
    for call in calls:
        if call in done:
            outcomes.append(call.result())
        else:
            outcomes.append(("unsent" if call.cancel() else "late", None))
    answers = [answer for _, answer in outcomes]
    counts = Counter(outcome for outcome, _ in outcomes)
    logger.info(
        "tsr text checks | asked=%d answered=%d ms=%d outcomes=%s",
        len(pairs),
        sum(answer is not None for answer in answers),
        round((time.monotonic() - started) * 1000),
        ",".join(f"{outcome}:{count}" for outcome, count in sorted(counts.items())),
    )
    return answers
