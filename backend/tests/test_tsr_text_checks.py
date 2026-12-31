"""The check of TSR answers by a model outside this server: who may ask and about which answers,
what is sent, and what comes of a failure. No request leaves the test: a handler takes them all."""

from __future__ import annotations

import json
import logging
import re
import threading
import time
from collections.abc import Callable
from concurrent.futures import ThreadPoolExecutor

import httpx2
import pytest

from app.assignments import text_checks
from app.assignments.controller import TEXTS_NOT_COMPARABLE
from app.assignments.text_checks import Pair, ask, masked
from app.config import settings
from app.limiter import limiter
from tests.assignments_support import (
    A_FB,
    A_TSR,
    INSTR,
    OTHER_INSTR,
    OUTSIDER,
    P1,
    S1,
    S2,
    S3,
    TA1,
)
from tests.conftest import header_for
from tests.tsr_staff_support import (
    A_TSR3,
    MISSING,
    NOW,
    S4,
    S5,
    TA2,
    TA3,
    read_overview,
    read_team,
    staff_db,
)

ACCOUNT = "0123456789abcdef0123456789abcdef"
BASE_URL = f"https://api.cloudflare.com/client/v4/accounts/{ACCOUNT}/ai/v1"
KEY = "key-for-tests"
OVERVIEW_DENIED = "You do not have access to this assignment's TSR responses"
CURLY = chr(0x2019)  # a typographic apostrophe
ACUTE = chr(0x0301)  # an accent as a character of its own

BY_S1 = (
    "José's API work: Dee O'Marsh and dee finished https://github.com/josenunez/app, "
    "see github.com/dee/x. Mail dee@example.edu, ping @dee.codes, commit 9fceb02d0ae5. "
    "MARY-ANN LEE reviewed; JOSE NUNEZ and Nuñez agreed with Finn."
)
BY_S4 = f"Dee finished the API. dee o{CURLY}marsh's tests (Jose) passed. Mary Ann helped."


def verdict(value: object) -> httpx2.Response:
    return httpx2.Response(200, json={"result": {"answers": {"same_text": {"noul": value}}}})


class Model:
    """Clef 2's stand-in: keeps every request and answers with ``reply(request)``."""

    def __init__(self) -> None:
        self.requests: list[httpx2.Request] = []
        self.reply: Callable[[httpx2.Request], httpx2.Response] = lambda request: verdict(0.93)

    def handle(self, request: httpx2.Request) -> httpx2.Response:
        self.requests.append(request)
        return self.reply(request)

    def states(self) -> list[str]:
        return [state_of(request) for request in self.requests]


def state_of(request: httpx2.Request) -> str:
    return json.loads(request.content)["state"]


@pytest.fixture
def model(monkeypatch) -> Model:
    """The check switched on, with every request going to a ``Model``."""
    stand_in = Model()
    monkeypatch.setattr(settings, "TSR_TEXT_CHECKS", True)
    monkeypatch.setattr(settings, "AI_API_KEY", KEY)
    monkeypatch.setattr(settings, "AI_BASE_URL", BASE_URL)

    def client_for(timeout: float) -> httpx2.Client:
        return httpx2.Client(transport=httpx2.MockTransport(stand_in.handle), timeout=timeout)

    monkeypatch.setattr(text_checks, "_client", client_for)
    return stand_in


@pytest.fixture
def db(monkeypatch, fixed_school, clock):
    fake = staff_db(fixed_school["id"])
    for row in fake.rows("TSRs"):
        if row["id"] == "t-new":
            row.update(positive_feedback=BY_S1, constructive_feedback="Dee could test sooner")
        elif row["id"] == "t-s4":
            row.update(positive_feedback=BY_S4)
    monkeypatch.setattr("app.core.db.service_client", fake)
    clock(NOW)
    limiter.reset()
    yield fake
    limiter.reset()


def check(client, user_id: str, *pairs: tuple[str, str], question: str = "went_well", tsr=A_TSR):
    return client.post(
        f"/api/assignments/{tsr}/tsr-text-checks",
        headers=header_for(sub=user_id),
        json={"question": question, "pairs": [{"a": a, "b": b} for a, b in pairs]},
    )


GOOD = ("t-new", "t-s4")  # S1 and S4 about S2, for TSR 1


# --------------------------------------------------------- who, and which pairs


@pytest.mark.parametrize("reader", [INSTR, TA1])
def test_whoever_reads_the_answers_may_have_them_checked(client, db, model, reader):
    res = check(client, reader, GOOD)
    assert res.status_code == 200
    assert res.json() == {"checks": [{"a": "t-new", "b": "t-s4", "same_text": 0.93}]}
    assert len(model.requests) == 1


@pytest.mark.parametrize("switched_on", [True, False])
@pytest.mark.parametrize(
    "reader",
    [S1, OUTSIDER, OTHER_INSTR, S3],
    ids=["a member", "an outsider", "another instructor", "a student who teaches elsewhere"],
)
def test_nobody_else_may(client, db, model, monkeypatch, reader, switched_on):
    monkeypatch.setattr(settings, "TSR_TEXT_CHECKS", switched_on)
    res = check(client, reader, GOOD)
    assert (res.status_code, res.json()["detail"]) == (403, OVERVIEW_DENIED)
    assert model.requests == []


def test_a_former_ta_who_is_still_the_team_s_assigned_ta_is_refused(client, db, model):
    enrollment = next(e for e in db.rows("class_enrollments") if e["user_id"] == TA1)
    enrollment["enrollment_role"] = "student"
    res = check(client, TA1, GOOD)
    assert (res.status_code, res.json()["detail"]) == (403, OVERVIEW_DENIED)
    assert model.requests == []


@pytest.mark.parametrize("reader", [TA2, TA3], ids=["another team's TA", "a TA without teams"])
def test_a_ta_has_only_their_own_teams_answers_checked(client, db, model, reader):
    res = check(client, reader, GOOD)
    assert (res.status_code, res.json()["detail"]) == (404, TEXTS_NOT_COMPARABLE)
    assert model.requests == []


@pytest.mark.parametrize(
    "pair",
    [
        ("t-new", "t3-s4"),
        ("t3-s1", "t3-s4"),
        ("t-new", "t-p2c"),
        ("t-new", "t-other"),
        ("t-new", "t-s2"),
        ("t-old", "t-s4"),
        ("t-new", "nothing"),
    ],
    ids=[
        "one of another assignment",
        "both of another assignment",
        "of another team, about the same person",
        "of another class, about the same person",
        "about another person",
        "an older row than the latest",
        "an unknown id",
    ],
)
@pytest.mark.parametrize("switched_on", [True, False])
def test_one_wrong_pair_refuses_them_all(client, db, model, monkeypatch, pair, switched_on):
    monkeypatch.setattr(settings, "TSR_TEXT_CHECKS", switched_on)
    for pairs in ([pair], [GOOD, pair, ("t-new", "t-s5")], [GOOD, pair[::-1]]):
        res = check(client, INSTR, *pairs)
        assert (res.status_code, res.json()["detail"]) == (404, TEXTS_NOT_COMPARABLE)
    assert model.requests == []


def test_an_answer_whose_team_is_not_in_the_class_is_refused(client, db, model):
    for row in db.rows("TSRs"):
        if row["id"] in GOOD:
            row["project_id"] = MISSING
    assert check(client, INSTR, GOOD).status_code == 404
    assert model.requests == []


def test_an_unknown_assignment_and_one_that_is_no_tsr_are_refused(client, db, model):
    assert check(client, INSTR, GOOD, tsr=MISSING).status_code == 404
    assert check(client, INSTR, GOOD, tsr=A_FB).status_code == 400
    assert model.requests == []


@pytest.mark.parametrize(
    ("pairs", "question"),
    [
        ([], "went_well"),
        ([GOOD] * 41, "went_well"),
        ([GOOD], "positive_feedback"),
        ([GOOD, ("t-new", "t-new")], "went_well"),
        ([("t-new", "x" * 65)], "went_well"),
    ],
    ids=["no pair", "41 pairs", "an unknown question", "the same id twice", "a long id"],
)
def test_a_malformed_request_is_a_422(client, db, model, pairs, question):
    assert check(client, INSTR, *pairs, question=question).status_code == 422
    assert model.requests == []


def test_forty_pairs_are_checked(client, db, model):
    res = check(client, INSTR, *[GOOD] * 40)
    assert len(res.json()["checks"]) == len(model.requests) == 40


def test_a_signed_out_caller_is_refused(client, db, model):
    body = {"question": "went_well", "pairs": [{"a": "t-new", "b": "t-s4"}]}
    assert client.post(f"/api/assignments/{A_TSR}/tsr-text-checks", json=body).status_code == 401
    assert model.requests == []


def test_the_limit_is_thirty_a_minute_per_signed_in_user(client, db, model):
    for _ in range(30):
        assert check(client, INSTR, GOOD).status_code == 200
    assert check(client, INSTR, GOOD).status_code == 429
    assert len(model.requests) == 30
    assert check(client, TA1, GOOD).status_code == 200


def test_a_check_costs_six_database_requests_and_five_while_off(client, db, model, monkeypatch):
    check(client, INSTR, GOOD)
    assert db.executes == 6, db.trace()
    monkeypatch.setattr(settings, "TSR_TEXT_CHECKS", False)
    db.reset_counter()
    check(client, INSTR, GOOD)
    assert db.executes == 5, db.trace()


# ------------------------------------------------------------- what is sent


def test_the_request_is_the_model_s(client, db, model):
    check(client, INSTR, GOOD)
    [request] = model.requests
    assert request.method == "POST"
    assert request.url.host == "api.cloudflare.com"
    assert request.url.path == f"/client/v4/accounts/{ACCOUNT}/ai/run/@cf/cloudflare/clef-2"
    assert request.headers["Authorization"] == f"Bearer {KEY}"
    assert json.loads(request.content) == {
        "model": "clef-2",
        "state": (
            "Two students each wrote feedback about the same teammate for the same week: "
            "what the teammate did well.\n\n"
            "Text A:\n"
            "Person A's API work: Person B and Person B finished [link], see [link]. "
            "Mail [email], ping [handle], commit [commit]. "
            "Person C reviewed; Person A and Person A agreed with Person D.\n\n"
            "Text B:\n"
            "Person B finished the API. Person B's tests (Person A) passed. "
            "Person C Person C helped."
        ),
        "questions": {
            "same_text": {
                "type": "noul",
                "instructions": (
                    "Do both texts come from one piece of writing? Answer yes if one is the "
                    "other copied, shortened, extended or reworded, or if both follow the same "
                    "source, such as one list of tasks turned into sentences. Answer no if two "
                    "people describe the same work, or give the same common advice, each in "
                    "their own words."
                ),
            }
        },
    }


def test_the_other_question_sends_the_other_answer(client, db, model):
    check(client, INSTR, GOOD, question="to_improve")
    [state] = model.states()
    assert "what the teammate could improve.\n\n" in state
    assert "Text A:\nPerson B could test sooner\n\n" in state
    assert state.endswith("Text B:\nAsk for help sooner")


def test_a_pair_with_a_blank_answer_is_left_out(client, db, model):
    # S5 left "to improve" empty.
    res = check(client, INSTR, ("t-new", "t-s5"), GOOD, question="to_improve")
    assert [(c["a"], c["b"]) for c in res.json()["checks"]] == [GOOD]
    assert len(model.requests) == 1
    assert check(client, INSTR, ("t-s5", "t-new"), question="to_improve").json() == {"checks": []}
    assert len(model.requests) == 1


def test_nothing_that_names_someone_is_sent(client, db, model):
    check(client, INSTR, GOOD, ("t-s4", "t-new"), ("t-new", "t-s5"))
    assert len(model.requests) == 3
    names = {"josé", "jose", "núñez", "nuñez", "nunez", "josenunez", "dee", "o", "marsh"}
    names |= {"mary", "ann", "lee", "finn", "grove", "omarsh"}
    for request in model.requests:
        assert names.isdisjoint(re.findall(r"\w+", state_of(request).lower()))
        body = request.content.decode().lower()
        for part in ("@example", "http", "github", ".codes", "9fceb02"):
            assert part not in body
        for part in (*GOOD, "t-s5", S1, S2, S4, S5, P1, A_TSR, "37", "alpha", "tsr", INSTR):
            assert part.lower() not in body


def test_a_person_has_the_same_letter_in_both_texts_whatever_their_order(client, db, model):
    check(client, INSTR, GOOD)
    check(client, INSTR, GOOD[::-1])
    one, other = (re.split(r"Text [AB]:\n", state)[1:] for state in model.states())
    assert [text.strip() for text in one] == [text.strip() for text in other[::-1]]


# ----------------------------------------------------------------- masking

PEOPLE = ["Ana Ruiz", "Al Strand", "Łucja Øster", "Zoe J", "Jean-Luc O'Neil"]


@pytest.mark.parametrize(
    ("text", "sent"),
    [
        ("Ana Ruiz did it", "Person A did it"),
        ("ana did it, and RUIZ too", "Person A did it, and Person A too"),
        ("Ruiz Ana, ana.ruiz, AnaRuiz", "Person A, Person A, Person A"),
        ("Ana's and Ruiz" + CURLY + "s work", "Person A's and Person A" + CURLY + "s work"),
        ("Analysis was also banal", "Analysis was also banal"),
        ("Al also helped", "Person B also helped"),
        ("Lucja and łucja oster", "Person C and Person C"),
        ("Zoe J and part j", "Person D and part j"),
        ("Jean, Luc, jeanluc, ONeil, Neil", "Person E, Person E, Person E, Person E, Person E"),
        ("", ""),
    ],
)
def test_names_are_masked_as_whole_words(text, sent):
    assert masked(text, PEOPLE) == sent


def test_an_accent_goes_with_its_letter():
    typed = f"Jose{ACUTE} fixed it, resume{ACUTE} too"
    assert masked(typed, ["José Núñez"]) == f"Person A fixed it, resume{ACUTE} too"
    assert masked("José fixed it", ["Jose Nunez"]) == "Person A fixed it"


def test_a_name_in_a_script_without_spaces_is_found_inside_a_sentence():
    assert masked("李明做得很好", ["明 李"]) == "Person A做得很好"


def test_a_shared_first_name_is_one_person_s_and_full_names_stay_apart():
    sent = masked("Sam Roe and Sam Lee, then Sam", ["Sam Lee", "Sam Roe"])
    assert sent == "Person B and Person A, then Person A"


@pytest.mark.parametrize(
    ("text", "sent"),
    [
        ("see https://x.example/a?b=1.", "see [link]."),
        ("(www.example.com/a)", "([link])"),
        ("github.com/x/y and demo.vercel.app", "[link] and [link]"),
        ("git@github.com:ana/app.git", "[link]"),
        ("Mail ana.r+1@mail.example.edu!", "Mail [email]!"),
        ("ask @ana_r, @ana.r.", "ask [handle], [handle]."),
        ("in 9fceb02 and 9FCEB02D0AE5", "in [commit] and [commit]"),
        ("done.The next one, v1.4.2, us-12", "done.The next one, v1.4.2, us-12"),
        ("defaced facade 12345", "defaced facade 12345"),
    ],
)
def test_links_emails_handles_and_hashes_are_replaced(text, sent):
    assert masked(text, []) == sent


def test_a_twenty_seventh_person_has_two_letters():
    people = [f"Q{chr(97 + n // 26)}{chr(97 + n % 26)}x" for n in range(28)]
    assert masked(" ".join(people[25:]), people) == "Person Z Person AA Person AB"


# --------------------------------------------------------------------- off


@pytest.mark.parametrize(
    ("name", "value"),
    [
        ("TSR_TEXT_CHECKS", False),
        ("AI_API_KEY", ""),
        ("AI_API_KEY", " "),
        ("AI_BASE_URL", ""),
        ("AI_BASE_URL", "https://api.example.com/openai/v1"),
        ("AI_BASE_URL", BASE_URL.replace(".com", ".com.example.org")),
        ("AI_BASE_URL", BASE_URL.replace(ACCOUNT, "my-account")),
    ],
)
def test_it_is_off_without_any_of_its_settings(client, db, model, monkeypatch, name, value):
    monkeypatch.setattr(settings, name, value)
    res = check(client, INSTR, GOOD)
    assert (res.status_code, res.json()) == (200, {"checks": []})
    assert ask("went_well", [Pair("one text", "another text", [])]) == [None]
    assert model.requests == []
    assert read_team(client, INSTR).json()["text_checks"] is False
    assert read_overview(client, INSTR).json()["text_checks"] is False


@pytest.mark.parametrize("ending", ["", "/"])
def test_both_reads_say_when_it_is_on(client, db, model, monkeypatch, ending):
    monkeypatch.setattr(settings, "AI_BASE_URL", BASE_URL + ending)
    assert read_team(client, INSTR).json()["text_checks"] is True
    assert read_overview(client, INSTR, A_TSR3).json()["text_checks"] is True
    assert model.requests == []
    check(client, INSTR, GOOD)
    assert model.requests[0].url.path.endswith("/ai/run/@cf/cloudflare/clef-2")


# ---------------------------------------------------------------- failures


def _timeout(request: httpx2.Request) -> httpx2.Response:
    raise httpx2.ReadTimeout(f"no answer from {request.url}", request=request)


@pytest.mark.parametrize(
    "failure",
    [
        _timeout,
        lambda request: httpx2.Response(429, json={"errors": ["used up"]}),
        lambda request: httpx2.Response(500, text="oops"),
        lambda request: httpx2.Response(200, text="<html>"),
        lambda request: httpx2.Response(200, json=[]),
        lambda request: httpx2.Response(200, json={"result": None}),
        lambda request: verdict(1.2),
        lambda request: verdict(-0.1),
        lambda request: verdict("0.9"),
        lambda request: verdict(True),
        lambda request: verdict(None),
    ],
    ids=[
        "a timeout",
        "a 429",
        "a 500",
        "a broken body",
        "a list",
        "no result",
        "above 1",
        "below 0",
        "text",
        "a boolean",
        "nothing",
    ],
)
def test_a_failure_leaves_out_its_own_pair_only(client, db, model, failure):
    # Only S5's text is "p", so only the last pair fails.
    model.reply = lambda request: (
        failure(request) if state_of(request).endswith("Text B:\np") else verdict(0.2)
    )
    res = check(client, INSTR, GOOD, ("t-new", "t-s5"))
    assert res.status_code == 200
    assert res.json() == {"checks": [{"a": "t-new", "b": "t-s4", "same_text": 0.2}]}
    assert len(model.requests) == 2


@pytest.mark.parametrize("edge", [0, 1])
def test_zero_and_one_are_answers(model, edge):
    model.reply = lambda request: verdict(edge)
    assert ask("went_well", [Pair("one text", "another text", [])]) == [edge]


@pytest.fixture
def held(monkeypatch):
    """A short time limit, and an event that a slow answer waits for; set when the test ends."""
    monkeypatch.setattr(text_checks, "TIME_LIMIT_S", 1.0)
    event = threading.Event()
    yield event
    event.set()


def test_one_slow_pair_does_not_hold_up_the_others(model, held):
    def reply(request: httpx2.Request) -> httpx2.Response:
        if "slow" in state_of(request):
            held.wait(10)
        return verdict(0.7)

    model.reply = reply
    started = time.monotonic()
    pairs = [Pair("quick", "one", []), Pair("slow", "two", []), Pair("quick", "three", [])]
    assert ask("went_well", pairs) == [0.7, None, 0.7]
    assert time.monotonic() - started < 5


def test_a_call_still_waiting_at_the_end_is_never_sent(model, held, monkeypatch):
    pool = ThreadPoolExecutor(max_workers=1)
    monkeypatch.setattr(text_checks, "_pool", pool)

    def reply(request: httpx2.Request) -> httpx2.Response:
        held.wait(10)
        return verdict(0.7)

    model.reply = reply
    assert ask("went_well", [Pair("one", "two", []), Pair("three", "four", [])]) == [None, None]
    held.set()
    pool.shutdown(wait=True)
    assert len(model.requests) == 1


def test_a_call_whose_turn_comes_too_late_is_not_sent(model):
    late = time.monotonic() - 1
    assert text_checks._ask_one("https://model.example", "text", late) == ("unsent", None)
    assert model.requests == []


def test_at_most_eight_calls_run_at_once(model):
    lock = threading.Lock()
    running: list[int] = [0, 0]  # now, and at most

    def reply(request: httpx2.Request) -> httpx2.Response:
        with lock:
            running[0] += 1
            running[1] = max(running)
        time.sleep(0.01)
        with lock:
            running[0] -= 1
        return verdict(0.5)

    model.reply = reply
    assert ask("went_well", [Pair("one", "two", [])] * 20) == [0.5] * 20
    assert running[1] <= 8


# -------------------------------------------------------------------- logs


def test_the_log_has_counts_and_no_text(client, db, model, caplog):
    caplog.set_level(logging.DEBUG)
    model.reply = lambda request: (
        _timeout(request) if state_of(request).endswith("Text B:\np") else verdict(0.9)
    )
    check(client, INSTR, GOOD, ("t-new", "t-s5"))
    [line] = [r.getMessage() for r in caplog.records if r.name == text_checks.__name__]
    assert line.startswith("tsr text checks | asked=2 answered=1 ms=")
    assert line.endswith("outcomes=200:1,ReadTimeout:1")
    for part in ("José", "Jose", "Núñez", "Marsh", "Mary", "Finn", "API work", "reviewed"):
        assert part not in caplog.text
    assert "Person" not in caplog.text
    assert "no answer from" not in caplog.text
    assert ACCOUNT not in caplog.text
