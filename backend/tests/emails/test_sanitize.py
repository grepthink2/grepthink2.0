"""An instructor's invite message: what survives, and what its tokens become."""

from __future__ import annotations

import re

from app.emails import render_email
from app.emails.render import _env
from app.emails.samples import SAMPLE_APP_URL
from app.emails.sanitize import invite_message

SIGNUP = f"{SAMPLE_APP_URL}/studentsignup"
PARTS = _env.get_template("_parts.html").module


def _token(kind: str, value: str) -> str:
    return (
        f'<span contenteditable="false" data-token="{kind}" data-value="{value}" '
        f'class="invite-modal__token">{value}</span>'
    )


def _clean(html: str):
    return invite_message(html, "text", signup_url=SIGNUP, parts=PARTS)


def _bare(html: str) -> str:
    """The markup without its inline styles and classes, to compare structure."""
    return re.sub(r' (style|class)="[^"]*"', "", html)


def test_allowed_tags_stay_and_lose_their_attributes() -> None:
    message = _clean(
        '<p id="a" onclick="x()">One <strong class="k">two</strong> <em>three</em> <u>four</u></p>'
        '<ul data-x="1"><li>five</li></ul><ol><li>six</li></ol><div>seven<br>eight</div>'
    )
    assert _bare(message.html) == (
        "<p>One <strong>two</strong> <em>three</em> <u>four</u></p>"
        "<ul><li>five</li></ul><ol><li>six</li></ol><div>seven<br>eight</div>"
    )
    assert "onclick" not in message.html and "data-x" not in message.html


def test_unknown_tags_go_and_their_text_stays() -> None:
    assert _bare(_clean("<h2>Title</h2><table><tr><td>cell</td></tr></table>").html) == "Titlecell"


def test_scripts_and_styles_go_with_their_content() -> None:
    message = _clean(
        "<div>a<script>alert(1)</script><style>p{color:red}</style>"
        "<iframe src=x>inner</iframe>b</div>"
    )
    assert _bare(message.html) == "<div>ab</div>"


def test_a_link_keeps_only_a_safe_href() -> None:
    message = _clean(
        '<a href="https://example.edu/a?b=1&c=2" target="_blank" onclick="x()">ok</a>'
        '<a href="javascript:alert(1)">bad</a><a href=" JAVASCRIPT:x">worse</a>'
        '<a href="mailto:ta@example.edu">mail</a><a>none</a><a href="data:text/html,x">data</a>'
    )
    assert _bare(message.html) == (
        '<a href="https://example.edu/a?b=1&amp;c=2">ok</a>badworse'
        '<a href="mailto:ta@example.edu">mail</a>nonedata'
    )


def test_text_is_escaped() -> None:
    assert _bare(_clean("<div>1 &lt; 2 &amp; <b>x</b> &quot;q&quot;</div>").html) == (
        '<div>1 &lt; 2 &amp; <b>x</b> "q"</div>'
    )


def test_unbalanced_markup_is_balanced() -> None:
    assert _bare(_clean("<div><b>bold <i>both</div> after</i>").html) == (
        "<div><b>bold <i>both</i></b></div> after"
    )
    assert _bare(_clean("<ul><li>one<li>two").html).endswith("</li></li></ul>")
    assert _bare(_clean("</div></p>stray").html) == "stray"


def test_the_first_sign_up_token_is_the_button_and_splits_its_paragraph() -> None:
    message = _clean(
        f"<div>Start here: {_token('SIGNUP_LINK', 'http://evil.test/x')} then read on.</div>"
    )
    bare = _bare(message.html)
    assert message.had_signup
    assert bare.startswith("<div>Start here: </div><table")
    assert bare.endswith("<div> then read on.</div>")
    assert ">Create your account</a>" in bare
    assert "evil.test" not in message.html
    assert message.html.count(f'href="{SIGNUP}"') == 2  # the button, and the URL under it


def test_a_later_sign_up_token_is_a_link() -> None:
    message = _clean(
        f"<div>{_token('SIGNUP_LINK', SIGNUP)}</div><div>Again: {_token('SIGNUP_LINK', SIGNUP)}</div>"
    )
    assert message.html.count("Create your account") == 1
    assert _bare(message.html).endswith(f'<div>Again: <a href="{SIGNUP}">{SIGNUP}</a></div>')


def test_a_sign_up_token_in_a_list_is_a_link_and_the_button_follows_the_list() -> None:
    message = _clean(
        f"<ul><li>Sign up: {_token('SIGNUP_LINK', SIGNUP)}</li><li>Then join</li></ul><div>Bye</div>"
    )
    bare = _bare(message.html)
    assert bare.startswith(
        f'<ul><li>Sign up: <a href="{SIGNUP}">{SIGNUP}</a></li><li>Then join</li></ul><table'
    )
    assert bare.endswith("<div>Bye</div>")
    assert message.html.count("Create your account") == 1


def test_a_list_left_open_still_gets_its_button() -> None:
    message = _clean(f"<ul><li>{_token('SIGNUP_LINK', SIGNUP)}")
    assert _bare(message.html).index("</ul>") < message.html.index("Create your account")


def test_the_access_code_token_shows_the_code_it_recorded() -> None:
    message = _clean(f"<div>Code: {_token('ACCESS_CODE', 'K7Q2MX')}</div>")
    assert message.had_code and not message.had_signup
    assert ">K7Q2MX</span>" in message.html
    assert message.html.count("K7Q2MX") == 1


def test_a_token_value_cannot_carry_markup() -> None:
    message = _clean(
        '<span data-token="ACCESS_CODE" data-value="&lt;b&gt;x">ignored <i>inner</i></span>!'
    )
    assert "&lt;b&gt;x" in message.html and "<b>" not in message.html
    assert "ignored" not in message.html and message.html.endswith("!")


def test_without_html_the_text_becomes_paragraphs() -> None:
    message = invite_message(None, "Hi <all>,\nline two\n\nBye", signup_url=SIGNUP, parts=PARTS)
    assert _bare(message.html) == "<p>Hi &lt;all&gt;,<br>line two</p><p>Bye</p>"
    assert not message.had_signup
    assert invite_message("", f"Go to {SIGNUP}", signup_url=SIGNUP, parts=PARTS).had_signup


def _invite(**data):
    return render_email(
        "custom_invite",
        {"subject": "Welcome", "body_text": "Hello there everyone", **data},
        recipient_email="sam@example.edu",
        app_url=SAMPLE_APP_URL,
    )


def test_a_message_without_a_sign_up_token_gets_a_join_block() -> None:
    rendered = _invite(body_html="<div>Hello</div>", course_code="K7Q2MX", class_name="CSE 115A")
    assert "New to GrepThink? Create your account" in rendered.html
    assert rendered.html.count("Create your account</a>") == 1
    assert "K7Q2MX" in rendered.html and f"{SIGNUP}\n" in rendered.text
    assert (
        "Already have an account? Sign in, choose Join a class and enter the code." in rendered.text
    )


def test_no_join_block_with_a_sign_up_token_or_without_the_code() -> None:
    with_token = _invite(
        body_html=f"<div>{_token('SIGNUP_LINK', SIGNUP)}</div>", course_code="K7Q2MX"
    )
    assert "New to GrepThink?" not in with_token.html
    queued_before = _invite(body_html="<div>Hello</div>")
    assert "New to GrepThink?" not in queued_before.html
    assert "an instructor invited sam@example.edu to a class on GrepThink." in queued_before.text


def test_the_context_line_and_the_preheader() -> None:
    long_text = "word " * 40
    rendered = _invite(body_text=long_text, class_name="CSE 115A", instructor_name="Dana Whitfield")
    assert "From Dana Whitfield about CSE 115A" in rendered.text
    preheader = re.search(r'mso-hide:all">([^&<]*)', rendered.html).group(1)
    assert 80 < len(preheader) <= 90 and long_text.startswith(preheader)
    assert "From " not in _invite().text.split("--")[0]


def test_markup_inside_a_dropped_element_goes_with_it() -> None:
    assert _bare(_clean("<div>a<svg><g><path d='M0 0'/><text>t</text></g></svg>b</div>").html) == (
        "<div>ab</div>"
    )


def test_a_plain_span_is_dropped_and_its_text_kept() -> None:
    assert _bare(_clean('<p><span style="color:red">red</span> text<br/></p>').html) == (
        "<p>red text<br></p>"
    )


def test_a_link_around_the_first_token_does_not_wrap_the_button() -> None:
    message = _clean(
        f'<div><a href="https://example.edu">{_token("SIGNUP_LINK", SIGNUP)} more</a></div>'
    )
    bare = _bare(message.html)
    assert bare.startswith('<div><a href="https://example.edu"></a></div><table')
    assert bare.endswith("<div> more</div>")


def test_an_element_with_no_end_tag_does_not_swallow_what_follows() -> None:
    assert _bare(_clean("<p>a<embed src=x>rest of the message</p><p>more</p>").html) == (
        "<p>arest of the message</p><p>more</p>"
    )


def test_the_text_version_links_to_the_app_too_whatever_the_composer_recorded() -> None:
    preview = "https://preview-123.example.app/studentsignup"
    rendered = _invite(
        body_text=f"Create your account: {preview}\nThen join.",
        body_html=f"<div>Create your account: {_token('SIGNUP_LINK', preview)}</div>",
    )
    assert "preview-123" not in rendered.text and "preview-123" not in rendered.html
    assert f"Create your account: {SIGNUP}" in rendered.text
    assert _clean(f"<div>{_token('SIGNUP_LINK', preview)}</div>").recorded_signup_urls == (preview,)
