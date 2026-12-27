"""PR URL parsing accept/reject table + state mapping, and the state read from GitHub and the
campus GitLab through a mocked transport: nothing here reaches the network."""

import logging
from types import SimpleNamespace

import httpx
import pytest

from app.config import settings
from app.scrum import pr_links
from app.scrum.pr_links import fetch_pr_state, map_github_state, map_gitlab_state, parse_pr_url


@pytest.mark.parametrize(
    "url,provider",
    [
        ("https://github.com/ucsc/grepthink2.0/pull/42", "github"),
        ("https://git.ucsc.edu/cse115a/team1/project/-/merge_requests/17", "gitlab"),
    ],
)
def test_parse_accepts(url, provider):
    parsed = parse_pr_url(url)
    assert parsed is not None and parsed["provider"] == provider


@pytest.mark.parametrize(
    "url",
    [
        "https://gitlab.com/x/y/-/merge_requests/1",  # wrong GitLab host
        "https://github.com/onlyowner/pull/42",  # malformed
        "http://github.com/o/r/pull/42",  # not https
        "https://evil.example/github.com/o/r/pull/42",
    ],
)
def test_parse_rejects(url):
    assert parse_pr_url(url) is None


def test_github_state_mapping():
    assert map_github_state({"state": "open", "draft": True, "merged": False}) == "draft"
    assert map_github_state({"state": "closed", "draft": False, "merged": True}) == "merged"
    assert map_github_state({"state": "closed", "draft": False, "merged": False}) == "closed"
    assert map_github_state({"state": "open", "draft": False, "merged": False}) == "open"


def test_gitlab_state_mapping():
    assert map_gitlab_state({"state": "opened", "draft": True}) == "draft"
    assert map_gitlab_state({"state": "merged", "draft": False}) == "merged"
    assert map_gitlab_state({"state": "closed", "draft": False}) == "closed"
    assert map_gitlab_state({"state": "opened", "draft": False}) == "open"


# ------------------------------------------------------------- reading a state ----

GITHUB_PR = parse_pr_url("https://github.com/ucsc/trailhead/pull/42")
GITLAB_MR = parse_pr_url("https://git.ucsc.edu/cse115a/team1/project/-/merge_requests/17")


@pytest.fixture
def host(monkeypatch):
    """GitHub and GitLab: each request is kept in ``requests`` and gets ``reply``, a response or
    an exception to raise. We have a token of our own for each."""
    state = SimpleNamespace(requests=[], reply=httpx.Response(200, json={}))

    def answer(request: httpx.Request) -> httpx.Response:
        state.requests.append(request)
        if isinstance(state.reply, Exception):
            raise state.reply
        return state.reply

    real = httpx.Client
    monkeypatch.setattr(
        pr_links.httpx, "Client", lambda **kw: real(transport=httpx.MockTransport(answer), **kw)
    )
    monkeypatch.setattr(settings, "GITHUB_TOKEN", "our-github-token")
    monkeypatch.setattr(settings, "GITLAB_UCSC_TOKEN", "our-gitlab-token")
    return state


@pytest.mark.parametrize(
    ("pr", "answer", "url"),
    [
        (
            GITHUB_PR,
            {"state": "closed", "merged": True},
            "https://api.github.com/repos/ucsc/trailhead/pulls/42",
        ),
        (
            GITLAB_MR,
            {"state": "merged"},
            "https://git.ucsc.edu/api/v4/projects/cse115a%2Fteam1%2Fproject/merge_requests/17",
        ),
    ],
    ids=["GitHub", "GitLab"],
)
def test_each_hosts_answer_is_read_in_its_own_terms(host, pr, answer, url):
    """Read the other host's way, these answers would be "closed" and "open"."""
    host.reply = httpx.Response(200, json=answer)
    assert fetch_pr_state(pr) == "merged"
    [request] = host.requests
    assert (request.method, str(request.url)) == ("GET", url)


@pytest.mark.parametrize(
    ("pr", "setting", "header", "teams", "ours"),
    [
        (
            GITHUB_PR,
            "GITHUB_TOKEN",
            "authorization",
            "Bearer team-token",
            "Bearer our-github-token",
        ),
        (GITLAB_MR, "GITLAB_UCSC_TOKEN", "private-token", "team-token", "our-gitlab-token"),
    ],
    ids=["GitHub", "GitLab"],
)
def test_the_teams_token_is_sent_or_else_our_own_for_that_host(
    host, monkeypatch, pr, setting, header, teams, ours
):
    fetch_pr_state(pr, token="team-token")
    fetch_pr_state(pr)
    monkeypatch.setattr(settings, setting, "")
    fetch_pr_state(pr)
    sent = [
        {name: r.headers[name] for name in ("authorization", "private-token") if name in r.headers}
        for r in host.requests
    ]
    assert sent == [{header: teams}, {header: ours}, {}]


@pytest.fixture
def our_log(caplog):
    """What this module logs, traceback included. (httpx logs each request's address itself.)"""
    caplog.set_level(logging.DEBUG, logger=pr_links.logger.name)

    def read() -> str:
        ours = [r for r in caplog.records if r.name == pr_links.logger.name]
        return "\n".join(logging.Formatter().format(r) for r in ours)

    return read


def _leaks(text: str) -> list[str]:
    """The team's repository or token, wherever ``text`` holds them."""
    return [p for p in ("trailhead", "cse115a", "team1", "team-token") if p in text]


@pytest.mark.parametrize("pr", [GITHUB_PR, GITLAB_MR], ids=["GitHub", "GitLab"])
@pytest.mark.parametrize("status", [404, 500])
def test_a_refusal_or_an_error_is_not_read_as_a_state(host, our_log, pr, status):
    # With no "state" in it, this body would read as an open pull request.
    host.reply = httpx.Response(status, json={"message": "Not Found"})
    assert fetch_pr_state(pr, token="team-token") is None
    assert _leaks(our_log()) == []


def test_a_host_that_does_not_answer_gives_no_state_and_is_logged_by_name(host, our_log):
    host.reply = httpx.ConnectTimeout("timed out")
    assert fetch_pr_state(GITLAB_MR, token="team-token") is None
    [request] = host.requests
    assert None not in request.extensions["timeout"].values()  # nobody waits for ever
    assert "provider=gitlab" in our_log()
    assert _leaks(our_log()) == []
