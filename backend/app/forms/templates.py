"""GrepThink's own starting points for a form. Starting from one copies its blocks into the new form's draft,
so editing a form never changes these. Their keys and block ids are stored with the forms made from them:
change neither.
"""

from __future__ import annotations

from dataclasses import dataclass

from app.forms.blocks import normalise


@dataclass(frozen=True)
class Template:
    key: str
    use: str
    title: str
    about: str
    blocks: list[dict]


def _section(block_id: str, title: str, intro_md: str = "") -> dict:
    return {"id": block_id, "kind": "section", "title": title, "intro_md": intro_md}


def _question(block_id: str, kind: str, question: str, placeholder: str = "", **fields) -> dict:
    """A question asked once, of each student or team."""
    return {
        "id": block_id,
        "kind": kind,
        "question": question,
        "placeholder": placeholder,
        "asked": "once",
        **fields,
    }


def _note(block_id: str, question: str, placeholder: str, asked: str = "once") -> dict:
    """A question of the review worksheet: a Long answer the Review TA writes."""
    return _question(
        block_id, "long_answer", question, placeholder, asked=asked, answered_by=["review_ta"]
    )


_WORKSHEET = [
    _section("s-scope", "Scope"),
    _note(
        "b-project-scope",
        "Project scope",
        "What the product is, MVP boundaries, special features…",
    ),
    _section("s-demo", "Demo"),
    _note(
        "b-demo",
        "Demo walkthrough",
        "What was shown, what worked, gaps vs. real-world usage…",
    ),
    _section("s-code", "Code"),
    _note("b-code-review", "Code review", "Architecture, organization, readability, docs…"),
    _note(
        "b-testing",
        "Testing & CI/CD",
        "Unit / integration / e2e coverage, manual testing, pipelines…",
    ),
    _section("s-team", "Team", "Contributions as presented during the review."),
    _note(
        "b-contrib-overview",
        "Overall contributions",
        "How balanced was the work? Anything notable?",
    ),
    _note("b-contrib-member", "Contribution", "What did they build / own?", asked="each_member"),
    _section("s-scrum", "Scrum Process", "Plans, reports, and working agreements."),
    _note(
        "b-process-overview",
        "Scrum documents overview",
        "Overall state of the docs — burnup charts, consistency…",
    ),
    _note("b-style-guides", "Style guide(s)", "Present? Followed?"),
    _note("b-dod", "Definition of Done", "Present? Actually used?"),
    _note("b-release-plan", "Release Plan", "Quality, iteration, story points…"),
    _note("b-sprint-plan", "Sprint Plan", "Task breakdown, estimates…"),
    _note("b-sprint-report", "Sprint Report", "Retro quality, burnup charts, actions…"),
    _section("s-release-docs", "Release Documents"),
    _note("b-test-plan-report", "Test Plan & Report", "Present? One test per story?"),
    _note("b-release-summary", "Release Summary", "Present? Accurate?"),
    _section("s-discussion", "Discussion"),
    _note(
        "b-discussion",
        "Discussion with the team",
        "Understanding of the codebase, reflections…",
    ),
    _note(
        "b-ai-tools",
        "Use of AI tools",
        "Which tools, how rigorously (rules/skills, review discipline)…",
    ),
    _section("s-comments", "Comments"),
    _note("b-comments", "Closing comments", "Anything else worth recording…"),
]

_SPONSOR_CHECKIN = [
    {
        "id": "t-intro",
        "kind": "text",
        "body_md": "Answer for **this week** only. Your sponsor never sees this form; your "
        "instructor does.",
    },
    _question(
        "c-last-met",
        "short_answer",
        "When did your team last meet the sponsor?",
        "Jan 21",
        guidelines_md="A date is enough, for example *Jan 21*.",
        required=True,
    ),
    _question(
        "c-hours",
        "number",
        "Hours you worked on the project this week",
        required=True,
        min=0,
        max=40,
        step=0.5,
        unit="h",
    ),
    _question(
        "c-clarity",
        "choice",
        "How clear are the sponsor's requirements right now?",
        required=True,
        multiple=False,
        options=[
            {"id": "o-clear", "label": "Clear"},
            {"id": "o-mostly", "label": "Mostly clear"},
            {"id": "o-unclear", "label": "Unclear"},
            {"id": "o-untold", "label": "We have not been told"},
        ],
    ),
    _question(
        "c-blockers",
        "choice",
        "What is slowing the team down?",
        guidelines_md="Pick every one that applies.",
        multiple=True,
        options=[
            {"id": "o-access", "label": "Access to the sponsor's systems"},
            {"id": "o-replies", "label": "Slow replies from the sponsor"},
            {"id": "o-scope", "label": "Changing scope"},
            {"id": "o-none", "label": "Nothing this week"},
        ],
    ),
    _question(
        "c-asked",
        "long_answer",
        "What did the sponsor ask for or change this week?",
        "New requests, changed priorities, feedback on the last demo…",
        guidelines_md="Name the story if there is one, for example `US-14`, or link the "
        "[thread](https://example.com/thread).",
    ),
    _section("s-teammates", "Your teammates"),
    _question(
        "c-teammate",
        "short_answer",
        "One thing this teammate did for the sponsor this week",
        "Ran the demo, answered their questions…",
        asked="each_member",
    ),
]

_SPRINT_RETROSPECTIVE = [
    _section("s-this-sprint", "This sprint"),
    _question("r-went-well", "long_answer", "What went well?"),
    _question("r-improve", "long_answer", "What should we improve?"),
    _question("r-pace", "number", "How sustainable was our pace?", min=1, max=5, step=1),
    _section("s-next-sprint", "Next sprint"),
    _question("r-action", "long_answer", "What is one action you will take?"),
    _question(
        "r-keep", "short_answer", "What should this teammate keep doing?", asked="each_member"
    ),
]

_PROJECT_PROPOSAL = [
    _section("s-problem", "The problem"),
    _question("p-problem", "long_answer", "What problem does this solve?"),
    _question("p-who", "long_answer", "Who has it today?"),
    _question("p-today", "long_answer", "What do they do about it now?"),
    _section("s-users", "The users"),
    _question("p-first-user", "short_answer", "Who is the first user?"),
    _question("p-able", "long_answer", "What will they be able to do?"),
    _section("s-first-release", "The first release"),
    _question("p-in", "long_answer", "What is in it?"),
    _question("p-out", "long_answer", "What is left out?"),
    _question("p-own", "short_answer", "What will this teammate own?", asked="each_member"),
]


# A project's description is written under these headings and read back by them: a change of a title or a
# question here would stop the descriptions that exist from being read into the prompts.
_PROJECT_DESCRIPTION = [
    _section(
        "s-overview",
        "Project Overview",
        "A concise summary of the problem, goals, scope, and tools behind this project.",
    ),
    _question("d-problem", "long_answer", "Problem Statement", "What problem are you solving?"),
    _question("d-goals", "long_answer", "Project Goals", "What should the project achieve?"),
    _question("d-scope", "long_answer", "Scope of Work", "What you'll be working on"),
    _question("d-stack", "short_answer", "Tech Stack", "e.g., React, Node.js, PostgreSQL"),
]


def _template(key: str, use: str, title: str, about: str, blocks: list[dict]) -> Template:
    return Template(key, use, title, about, normalise(blocks, use))


#: By key, in the order they are offered.
TEMPLATES: dict[str, Template] = {
    template.key: template
    for template in (
        _template(
            "worksheet",
            "final_review",
            "Final review worksheet",
            "The worksheet Review TAs fill in today",
            _WORKSHEET,
        ),
        _template(
            "sponsor_checkin",
            "assignment",
            "Sponsor check-in",
            "A weekly pulse on a sponsored project",
            _SPONSOR_CHECKIN,
        ),
        _template(
            "sprint_retrospective",
            "assignment",
            "Sprint retrospective",
            "What went well, what to improve, one action each",
            _SPRINT_RETROSPECTIVE,
        ),
        _template(
            "project_proposal",
            "assignment",
            "Project proposal",
            "The problem, the users, the first release",
            _PROJECT_PROPOSAL,
        ),
        _template(
            "project_description",
            "project_description",
            "Project description",
            "The prompts Create Project asks today",
            _PROJECT_DESCRIPTION,
        ),
    )
}
