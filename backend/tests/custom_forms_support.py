"""A made-up class with one custom assignment, for the tests of custom forms.

``S1`` is on two teams, Alpha and Beta; ``S2`` is on Alpha, ``S3`` on Beta, ``S5`` on Gamma and ``S4`` on none.
The ``TA`` is alone on Delta, a team no student is on. The school is on UTC-8 all year, so the assignment, due
Dec 10, closes at 08:00 UTC on Dec 11.
"""

from __future__ import annotations

import copy
from datetime import UTC, datetime

from app.forms.answers import answer_row, submission_id
from tests.forms_support import FormsFake, class_row, form_row, version_row

INSTR = "10000000-0000-4000-8000-000000000001"
OTHER_INSTR = "10000000-0000-4000-8000-000000000002"
TA = "20000000-0000-4000-8000-000000000001"
S1, S2, S3, S4, S5 = (f"30000000-0000-4000-8000-00000000000{n}" for n in range(1, 6))
OUTSIDER = "40000000-0000-4000-8000-000000000001"
CLASS = "c0000000-0000-4000-8000-000000000001"
OTHER_CLASS = "c0000000-0000-4000-8000-000000000002"
ALPHA, BETA, GAMMA, DELTA = (f"b0000000-0000-4000-8000-00000000000{n}" for n in range(1, 5))
ELSEWHERE = "b0000000-0000-4000-8000-000000000009"  # S1's team in the other class
CUSTOM = "a0000000-0000-4000-8000-000000000001"
TSR = "a0000000-0000-4000-8000-000000000002"
FORM = "f0000000-0000-4000-8000-000000000001"
MISSING = "a0000000-0000-4000-8000-00000000dead"

IN_TIME = datetime(2026, 12, 10, 20, tzinfo=UTC)
DUE_AT = datetime(2026, 12, 11, 8, tzinfo=UTC)
LATE = datetime(2026, 12, 12, 8, tzinfo=UTC)

RELATIONS = {
    ("assignments", "classes"): ("class_id", "id", False),
    ("assignments", "forms!forms_assignment_id_fkey"): ("id", "assignment_id", False),
    ("classes", "class_enrollments!class_enrollments_class_id_fkey"): ("id", "class_id", True),
    ("classes", "projects"): ("id", "class_id", True),
    ("class_enrollments", "profiles!class_enrollments_user_id_fkey"): ("user_id", "id", False),
    ("projects", "project_members"): ("id", "project_id", True),
    ("project_members", "projects"): ("project_id", "id", False),
    ("project_members", "profiles!project_members_user_id_fkey"): ("user_id", "id", False),
    ("projects", "form_submissions!form_submissions_project_id_fkey"): ("id", "project_id", True),
    ("forms", "form_submissions!form_submissions_form_id_fkey"): ("id", "form_id", True),
    ("forms", "form_versions!form_versions_form_id_fkey"): ("id", "form_id", True),
    ("form_submissions", "forms!form_submissions_form_id_fkey"): ("form_id", "id", False),
    ("form_answers", "profiles!form_answers_subject_id_fkey"): ("subject_id", "id", False),
}

BLOCKS = [
    {"id": "sec", "kind": "section", "title": "This sprint", "intro_md": "Be **brief**"},
    {
        "id": "done",
        "kind": "short_answer",
        "question": "What did you finish?",
        "guidelines_md": "One line",
        "placeholder": "We shipped",
        "required": True,
        "asked": "once",
    },
    {
        "id": "mate",
        "kind": "long_answer",
        "question": "What did they do?",
        "guidelines_md": "",
        "placeholder": "",
        "required": True,
        "asked": "each_member",
    },
    {
        "id": "mood",
        "kind": "number",
        "question": "How did it go?",
        "guidelines_md": "",
        "required": False,
        "asked": "once",
        "min": 1,
        "max": 5,
        "step": 1,
        "unit": "of 5",
    },
    {
        "id": "next",
        "kind": "choice",
        "question": "What is next?",
        "guidelines_md": "",
        "required": False,
        "asked": "once",
        "options": [{"id": "a", "label": "Ship"}, {"id": "b", "label": "Fix"}],
        "multiple": False,
    },
    {"id": "thanks", "kind": "text", "body_md": "Thank you"},
]


def _person(user_id: str, first: str) -> dict:
    return {"id": user_id, "first_name": first, "last_name": "X", "email": f"{first}@ucsc.edu"}


def assignment(assignment_id: str = CUSTOM, kind: str = "custom", **columns) -> dict:
    return {
        "id": assignment_id,
        "class_id": CLASS,
        "Title": "Sponsor check-in",
        "assignment_type": kind,
        "status": "publish",
        "open_date": "2026-12-01",
        "close_date": "2026-12-10",
        "due_at": DUE_AT.isoformat(),
        "accept_until": None,
        "created_at": "2026-12-01T00:00:00+00:00",
        **columns,
    }


def custom_db(school_id: str) -> FormsFake:
    """The class above, its custom assignment published with ``BLOCKS``, filled in by each student."""
    people = [(TA, "ta"), *((student, "student") for student in (S1, S2, S3, S4, S5))]
    teams = {ALPHA: (S1, S2), BETA: (S1, S3), GAMMA: (S5,), DELTA: (TA,), ELSEWHERE: (S1,)}
    names = {ALPHA: "Alpha", BETA: "Beta", GAMMA: "Gamma", DELTA: "Delta", ELSEWHERE: "Elsewhere"}
    fake = FormsFake(
        profiles=[
            _person(INSTR, "Ina"),
            _person(OTHER_INSTR, "Ivo"),
            _person(TA, "Tara"),
            _person(S1, "Sam"),
            _person(S2, "Sara"),
            _person(S3, "Sid"),
            _person(S4, "Sol"),
            _person(S5, "Sue"),
            _person(OUTSIDER, "Oz"),
        ],
        classes=[
            class_row(CLASS, INSTR) | {"institution_id": school_id},
            class_row(OTHER_CLASS, OTHER_INSTR) | {"institution_id": school_id},
        ],
        class_enrollments=[
            {"id": f"e-{user}", "class_id": CLASS, "user_id": user, "enrollment_role": role}
            for user, role in people
        ],
        projects=[
            {"id": team, "class_id": OTHER_CLASS if team == ELSEWHERE else CLASS, "name": name}
            for team, name in names.items()
        ],
        project_members=[
            {"id": f"m-{team}-{user}", "project_id": team, "user_id": user, "role": "member"}
            for team, users in teams.items()
            for user in users
        ],
        assignments=[assignment()],
        forms=[
            form_row(
                FORM,
                CLASS,
                use="assignment",
                assignment_id=CUSTOM,
                title="Sponsor check-in",
                filled_in_by="each_student",
                draft=copy.deepcopy(BLOCKS),
                published_version=1,
                published_at="2026-12-01T18:00:00+00:00",
            )
        ],
        form_versions=[version_row(FORM, 1, copy.deepcopy(BLOCKS))],
        form_answers=[],
        form_submissions=[],
        events=[],
    )
    fake.relations.update(RELATIONS)
    return fake


def the_form(db) -> dict:
    return db.rows("forms")[0]


def the_assignment(db) -> dict:
    return db.rows("assignments")[0]


def unpublish_form(db) -> None:
    the_form(db).update(published_version=None, published_at=None)
    db.rows("form_versions").clear()


def republish(db, blocks: list[dict]) -> None:
    """The form's next version, in use."""
    version = the_form(db)["published_version"] + 1
    db.rows("form_versions").append(version_row(FORM, version, copy.deepcopy(blocks)))
    the_form(db).update(published_version=version, draft=copy.deepcopy(blocks))


def leave(db, user_id: str, team: str) -> None:
    db.store["project_members"] = [
        row
        for row in db.rows("project_members")
        if (row["user_id"], row["project_id"]) != (user_id, team)
    ]


def seed_submission(db, team: str | None, student: str | None, by: str, at=IN_TIME) -> None:
    """A submission of version 1; ``student`` is None for a team's."""
    db.rows("form_submissions").append(
        {
            "id": submission_id(FORM, team, student),
            "form_id": FORM,
            "project_id": team,
            "respondent_id": student,
            "version": 1,
            "submitted_at": at.isoformat(),
            "updated_at": at.isoformat(),
            "submitted_by": by,
        }
    )


def seed_answer(db, team, student, block_id: str, value, subject=None) -> None:
    db.rows("form_answers").append(
        answer_row(
            form_id=FORM,
            project_id=team,
            role="student" if student else "team",
            respondent_id=student,
            block_id=block_id,
            subject_id=subject,
            value=value,
            version=1,
            updated_by=student,
            now=IN_TIME.isoformat(),
        )
    )
