"""Every sample case of every email, against the family's rules."""

from __future__ import annotations

import re
import unicodedata
from pathlib import Path

import pytest

from app.emails import render_email
from app.emails.catalog import CATALOG
from app.emails.render import TEMPLATES
from app.emails.samples import SAMPLE_APP_URL, load_samples, render_case
from app.emails.tokens import LAYOUT, TOKENS
from tests.emails.support import CASES, read

SAMPLES = load_samples()
COLOUR = re.compile(r"#[0-9a-fA-F]{3,8}\b|rgba?\([^)]*\)")


def _rendered(name: str, case: str):
    return render_case(name, SAMPLES[name][case])


def test_every_email_has_samples_and_both_templates() -> None:
    assert list(SAMPLES) == list(CATALOG)
    for name in CATALOG:
        assert (TEMPLATES / f"{name}.html").is_file() and (TEMPLATES / f"{name}.txt").is_file()
        assert SAMPLES[name], name


@pytest.mark.parametrize(("name", "case"), CASES)
def test_weight(name: str, case: str) -> None:
    html = _rendered(name, case).html
    page = read(html)
    assert len(html.encode()) < 20_000
    assert len(page.styles) == 1 and len(page.styles[0].encode()) < 1_000
    assert len(page.all("img")) <= 1
    assert page.table_depth <= 3  # the page, the column, and one part
    assert not page.comments
    for banned in ("<!--[if", "v:roundrect", "@font-face", "@import", "background-image", "url("):
        assert banned not in html


@pytest.mark.parametrize(("name", "case"), CASES)
def test_structure(name: str, case: str) -> None:
    rendered = _rendered(name, case)
    html = rendered.html
    page = read(html)
    assert html.startswith("<!doctype html>")
    assert page.all("html")[0]["lang"] == "en"
    assert page.title == rendered.subject
    assert len(page.all("h1")) == 1
    assert all(table.get("role") == "presentation" for table in page.all("table"))
    for image in page.all("img"):
        assert image["width"] and image["height"] and "alt" in image
    column = page.all("table")[1]
    assert column["width"] == str(LAYOUT["column"])
    assert f"max-width:{LAYOUT['column']}px" in column["style"]
    for tag in ("script", "form", "iframe", "svg", "object", "embed", "video", "link"):
        assert not page.all(tag), tag
    for banned in ("position:", "display:flex", "display:grid", "float:", "calc(", "var(", "utm_"):
        assert banned not in html, banned


@pytest.mark.parametrize(("name", "case"), CASES)
def test_no_invisible_character(name: str, case: str) -> None:
    rendered = _rendered(name, case)
    for text in (rendered.subject, rendered.text, rendered.html):
        bad = [c for c in text if unicodedata.category(c) in ("Cf", "Cc") and c not in "\n"]
        assert not bad


@pytest.mark.parametrize(("name", "case"), CASES)
def test_links(name: str, case: str) -> None:
    rendered = _rendered(name, case)
    hrefs = [anchor["href"] for anchor in read(rendered.html).all("a")]
    assert hrefs
    lines = rendered.text.splitlines()
    for href in hrefs:
        assert href.startswith(("https://", "mailto:")), href
        if name == "custom_invite":
            # Its text is the instructor's own, with links where the instructor put them.
            assert href in rendered.text
        elif href.startswith("https://"):
            assert href in lines, f"{href} is not on a line of its own in the text"


@pytest.mark.parametrize(("name", "case"), CASES)
def test_every_colour_is_a_token(name: str, case: str) -> None:
    allowed = {value.lower() for value in TOKENS.values()}
    html = _rendered(name, case).html
    # A sample's own links and codes can look like colours; only styles are checked.
    styles = re.findall(r'style="([^"]*)"', html) + re.findall(r'bgcolor="([^"]*)"', html)
    styles += read(html).styles
    for style in styles:
        for colour in COLOUR.findall(style):
            assert colour.lower() in allowed, colour


def test_no_template_writes_a_colour() -> None:
    for path in sorted(Path(TEMPLATES).iterdir()):
        assert not COLOUR.search(path.read_text(encoding="utf-8")), path.name


def test_an_empty_layout_is_light() -> None:
    lightest = min((len(_rendered(name, case).html.encode()) for name, case in CASES), default=0)
    body = _rendered("school_email_code", "default").html
    shell = body[: body.index("<h1")] + body[body.rindex('<div class="h"') :]
    assert len(shell.encode()) < 5_000
    assert lightest < 8_000


HOSTILE = '<script>alert("x")</script> & {{ 7*7 }}\nsecond line'


def test_typed_values_are_text() -> None:
    rendered = render_email(
        "class_invite_new",
        {"class_name": HOSTILE, "course_code": "K7Q2MX", "instructor_name": '"><img src=x>'},
        recipient_email="sam@example.edu",
        app_url=SAMPLE_APP_URL,
    )
    page = read(rendered.html)
    assert not page.all("script") and len(page.all("img")) == 1
    assert "{{ 7*7 }}" in rendered.html and "49" not in rendered.subject
    assert rendered.subject == 'Join <script>alert("x")</script> & {{ 7*7 }} second line'
    assert "\n" not in rendered.subject and "&amp;" not in rendered.subject
    assert "<title>Join &lt;script&gt;" in rendered.html
    assert "&amp; {{ 7*7 }}" in rendered.html


def test_a_missing_required_key_raises() -> None:
    with pytest.raises(KeyError, match="course_code"):
        render_email("class_invite_new", {"class_name": "CSE 115A"}, app_url=SAMPLE_APP_URL)


def test_optional_keys_can_be_absent() -> None:
    rendered = render_email(
        "class_invite_new",
        {"class_name": "CSE 115A", "course_code": "K7Q2MX"},
        app_url=SAMPLE_APP_URL,
    )
    assert "Your instructor invited you" in rendered.text
    assert "Term:" not in rendered.text and "Instructor:" not in rendered.text
    assert ">Term<" not in rendered.html and ">Instructor<" not in rendered.html
    assert "Sent to" not in rendered.text
    assert "your instructor added this address" in rendered.text


def test_a_document_email_from_only_its_first_keys() -> None:
    rendered = render_email(
        "document_finalized",
        {"project_name": "Falcon", "document_title": "Sprint 2 report", "link": "https://x.test/d"},
        app_url=SAMPLE_APP_URL,
    )
    assert rendered.subject == "Falcon finalized Sprint 2 report"
    assert "You got this because you're a TA for Falcon." in rendered.text
    assert "Finalized:" not in rendered.text


def test_a_document_email_names_the_role_and_the_school_time() -> None:
    rendered = _rendered("document_finalized", "sprint-report")
    assert "Team Falcon's Meeting TA in CSE 115A." in rendered.text
    assert "Friday, Oct 9, 11:59 PM PDT" in rendered.text
    assert "Review TA" in _rendered("document_finalized", "release-summary").text


def test_a_category_email_can_be_turned_off_and_a_transactional_one_cannot() -> None:
    digest = _rendered("message_digest", "five-conversations")
    assert "Turn off message digests" in digest.html and "Email settings" in digest.html
    assert "unsubscribe?token=sample" in digest.text
    invite = render_email(
        "class_invite_member",
        {"class_name": "CSE 115A"},
        unsubscribe_url="https://x.test/unsubscribe",
        app_url=SAMPLE_APP_URL,
    )
    assert "unsubscribe" not in invite.html and "Email settings" not in invite.text


def test_an_email_to_the_maintainers_has_no_reader_footer() -> None:
    contact = _rendered("contact_message", "default")
    assert "Sent to" not in contact.text and "Contact us" not in contact.text
    assert "mailto:jordan.ellis@example.edu" in contact.html


def test_the_subjects() -> None:
    subjects = {
        ("class_invite_new", "default"): "Join CSE 115A",
        ("class_invite_member", "default"): "You've been added to CSE 115A",
        ("school_email_code", "default"): "482913 is your school email code",
        ("contact_message", "default"): "Contact: Jordan Ellis",
        ("issue_report", "filed"): "Issue #412: Roster import skips rows with two addresses",
        (
            "issue_report",
            "not-filed",
        ): "Issue (not filed): Roster import skips rows with two addresses",
        ("deadline_reminder", "tonight"): "TSR 3 closes tonight",
        ("deadline_reminder", "late-window"): "Late submissions for TSR 3 close Saturday",
        ("deadline_reminder", "several"): "3 deadlines close soon",
        ("message_digest", "one-conversation"): "2 unread messages",
        ("message_digest", "nine-conversations"): "31 unread messages",
        ("supabase_change_email", "default"): "Confirm your email change",
    }
    for (name, case), subject in subjects.items():
        assert _rendered(name, case).subject == subject


def test_the_digest_caps_its_rows_and_says_no_message_text() -> None:
    nine = _rendered("message_digest", "nine-conversations")
    assert nine.html.count(">Reply<") == 5
    assert "and 4 more conversations" in nine.text
    assert "Mentions you" in nine.text
    assert 'aria-label="Reply to Team Falcon"' in nine.html


def test_the_issue_email_without_an_issue_has_no_button() -> None:
    not_filed = _rendered("issue_report", "not-filed")
    assert "Open issue" not in not_filed.text
    assert "GitHub didn't take this report. File it by hand." in not_filed.text
    assert "Open issue #412" in _rendered("issue_report", "filed").html


def test_a_reminder_item_and_a_conversation_can_leave_out_what_they_lack() -> None:
    item = {
        "title": "TSR 3",
        "kind": "tsr",
        "class_name": "CSE 115A",
        "due_at": "Thursday",
        "when": "tonight",
        "link": "https://x.test/a",
    }
    one = render_email("deadline_reminder", {"items": [item]}, app_url=SAMPLE_APP_URL)
    assert one.subject == "TSR 3 closes tonight"
    several = render_email("deadline_reminder", {"items": [item, item]}, app_url=SAMPLE_APP_URL)
    assert several.subject == "2 deadlines close soon"
    conversation = {
        "name": "Team Falcon",
        "kind": "team",
        "unread_count": 1,
        "latest_sender": "Priya",
        "latest_at": "today",
        "link": "https://x.test/m",
    }
    digest = render_email(
        "message_digest",
        {"total_unread": 1, "conversations": [conversation]},
        app_url=SAMPLE_APP_URL,
    )
    assert digest.subject == "1 unread message" and "Mentions you" not in digest.text
