"""Roster writes: uploading a roster, taking its dropped students off their teams,
and removing a student from a class (by the instructor, or by leaving).

Before: ``_remove_dropped_roster_students_from_teams`` handled one membership at a
time: re-read the team, delete the row, recount ``num_members`` and insert one
notification per teammate (3 reads + about 6 round trips per removal).
``_purge_student_from_class`` read the memberships before deleting them and did
a read-then-write decrement of ``num_members`` per project.
"""

from __future__ import annotations

from collections import Counter

import pytest
from fastapi import HTTPException

from app.classes import controller as classes
from app.core.errors import DatabaseError
from tests.fake_supabase import FakeSupabase

INSTR, OTHER_INSTR = "instr", "instr-2"
S1, S2, S3, S4, S5, S6, S7, TA1 = "s1", "s2", "s3", "s4", "s5", "s6", "s7", "ta-1"
CLASS, OTHER_CLASS = "class-1", "class-2"
P1, P2, P3, P9 = "proj-1", "proj-2", "proj-3", "proj-9"

WRITE_OPS = {"insert", "update", "upsert", "delete"}
UPLOADED = "2026-01-05T00:00:00+00:00"


def _profile(uid: str) -> dict:
    return {
        "id": uid,
        "email": f"{uid}@ucsc.edu",
        "edu_email": None,
        "role": "student",
        "first_name": "",
        "last_name": "",
    }


def _roster(email, status, matched, first=None, last=None) -> dict:
    return {
        "id": f"r-{email}",
        "course_id": CLASS,
        "email": email,
        "status": status,
        "matched_profile_id": matched,
        "first_name": first,
        "last_name": last,
        "uploaded_at": UPLOADED,
        "is_manual": False,
    }


def _member(pid: str, uid: str) -> dict:
    return {"id": f"m-{pid}-{uid}", "project_id": pid, "user_id": uid, "role": "member"}


def _request(rid: str, uid: str, pid: str, status: str) -> dict:
    return {"id": rid, "user_id": uid, "project_id": pid, "request_status": status}


@pytest.fixture
def db(monkeypatch):
    """P1 Alpha = S1, S3, S4; P2 Beta = S2, S5, S7; P3 Gamma = S6 with TA1 as its TA.
    The roster marks S3, S2 and S5 dropped (S5's row has no name) and has a dropped
    row that matches no profile. S3 is also on P9, a team in another class."""
    fake = FakeSupabase(
        profiles=[_profile(u) for u in (INSTR, OTHER_INSTR, S1, S2, S3, S4, S5, S6, S7, TA1)],
        classes=[
            {"id": CLASS, "created_by": INSTR, "name": "CSE 115C"},
            {"id": OTHER_CLASS, "created_by": OTHER_INSTR, "name": "CSE 110"},
        ],
        class_enrollments=[
            {
                "id": f"e-{u}",
                "class_id": CLASS,
                "user_id": u,
                "enrollment_role": "ta" if u == TA1 else "student",
            }
            for u in (S1, S2, S3, S4, S5, S6, S7, TA1)
        ],
        roster_entries=[
            _roster("s1@ucsc.edu", "enrolled", S1, "Sam", "One"),
            _roster("s3@ucsc.edu", "dropped", S3, "Sid", "Three"),
            _roster("s2@ucsc.edu", "dropped", S2, "Sara", "Two"),
            _roster("s5@ucsc.edu", "dropped", S5),
            _roster("unknown@ucsc.edu", "dropped", None),
        ],
        projects=[
            {
                "id": P1,
                "class_id": CLASS,
                "name": "Alpha",
                "num_members": 3,
                "assigned_ta_id": None,
            },
            {"id": P2, "class_id": CLASS, "name": "Beta", "num_members": 3, "assigned_ta_id": None},
            {"id": P3, "class_id": CLASS, "name": "Gamma", "num_members": 1, "assigned_ta_id": TA1},
            {
                "id": P9,
                "class_id": OTHER_CLASS,
                "name": "Other",
                "num_members": 1,
                "assigned_ta_id": None,
            },
        ],
        project_members=[
            _member(P1, S1),
            _member(P1, S3),
            _member(P1, S4),
            _member(P2, S2),
            _member(P2, S5),
            _member(P2, S7),
            _member(P3, S6),
            _member(P9, S3),
        ],
        project_join_requests=[
            _request("jr-s3-p3", S3, P3, "pending"),
            _request("jr-s3-p9", S3, P9, "pending"),
            _request("jr-s2-p1", S2, P1, "approved"),
            _request("jr-s1-p2", S1, P2, "pending"),
            _request("jr-s1-p3", S1, P3, "approved"),
        ],
        project_review_tas=[
            {"id": "prt-1", "class_id": CLASS, "project_id": P3, "user_id": TA1},
            {"id": "prt-2", "class_id": OTHER_CLASS, "project_id": P9, "user_id": TA1},
        ],
        notifications=[],
        relations={("projects", "project_members"): ("id", "project_id", True)},
    )
    monkeypatch.setattr("app.core.db.service_client", fake)
    return fake


def _members(db, pid: str) -> list[str]:
    return sorted(m["user_id"] for m in db.rows("project_members") if m["project_id"] == pid)


def _num_members(db, pid: str) -> int:
    return next(p for p in db.rows("projects") if p["id"] == pid)["num_members"]


def _notified(db, pid: str) -> Counter:
    return Counter(n["user_id"] for n in db.rows("notifications") if n["entity_id"] == pid)


# -------------------------------------------------- dropped students on teams


def _drop(db) -> int:
    """Take the fixture roster's dropped students off their teams. What it costs to read them and
    the teams is not counted: an upload has read both."""
    dropped = {
        r["matched_profile_id"]: r
        for r in db.rows("roster_entries")
        if r["status"] == "dropped" and r["matched_profile_id"]
    }
    projects = classes._projects_with_member_ids(db, CLASS)
    db.reset_counter()
    return classes._remove_dropped_roster_students_from_teams(db, CLASS, dropped, projects)


def test_dropped_students_leave_their_teams_and_only_those_who_stay_hear_about_it(db):
    assert _drop(db) == 3

    # Counted before anything below touches the fake: one request delete, one membership delete,
    # a recount read and one update per affected project (2), one notification insert.
    assert db.executes <= 6, db.trace()
    assert [q["op"] for q in db.queries if q["table"] == "notifications"] == ["insert"]
    assert [
        q["op"] for q in db.queries if q["table"] == "project_members" and q["op"] in WRITE_OPS
    ] == ["delete"]

    assert _members(db, P1) == [S1, S4]
    assert _members(db, P2) == [S7]
    assert _members(db, P3) == [S6]
    assert _members(db, P9) == [S3]  # other classes' teams are untouched
    assert (_num_members(db, P1), _num_members(db, P2), _num_members(db, P3)) == (2, 1, 1)

    alpha = [n for n in db.rows("notifications") if n["entity_id"] == P1]
    assert sorted(n["user_id"] for n in alpha) == [S1, S4]
    keys = ("type", "title", "body", "entity_type", "entity_id", "class_id", "project_id")
    for note in alpha:
        assert {k: note.get(k) for k in (*keys, "actor_id")} == {
            "type": "member_removed",
            "title": "Sid Three was removed from Alpha",
            "body": 'Sid Three has dropped the course and was removed from "Alpha".',
            "entity_type": "project",
            "entity_id": P1,
            "class_id": CLASS,
            "project_id": P1,
            "actor_id": S3,
        }
    assert sorted(
        (n["title"], n["body"], n["actor_id"])
        for n in db.rows("notifications")
        if n["user_id"] == S7
    ) == [
        (
            "Sara Two was removed from Beta",
            'Sara Two has dropped the course and was removed from "Beta".',
            S2,
        ),
        # no name on the roster row: "Someone" and "A student", never the row's email
        (
            "Someone was removed from Beta",
            'A student has dropped the course and was removed from "Beta".',
            S5,
        ),
    ]
    assert not any("@" in n["title"] + n["body"] for n in db.rows("notifications"))
    # S2 and S5 both left Beta. Only S7, who stays, is told (about each of them).
    assert _notified(db, P2) == Counter({S7: 2})

    # Their pending join requests are cancelled; nothing else is.
    assert sorted(r["id"] for r in db.rows("project_join_requests")) == [
        "jr-s1-p2",
        "jr-s1-p3",
        "jr-s2-p1",  # not pending
        "jr-s3-p9",  # another class's project
    ]


def test_nothing_happens_without_dropped_students(db):
    db.rows("roster_entries")[:] = [
        r for r in db.rows("roster_entries") if r["status"] != "dropped"
    ]
    assert _drop(db) == 0
    assert db.executes == 0, db.trace()


def test_dropped_students_on_no_team_still_lose_their_pending_requests(db):
    db.rows("project_members")[:] = [
        m for m in db.rows("project_members") if m["user_id"] not in (S2, S3, S5)
    ]
    db.rows("project_join_requests").append(  # an invitation counts too
        {**_request("inv-s5-p1", S5, P1, "pending"), "invited_by": S1}
    )
    assert _drop(db) == 0
    assert sorted(r["id"] for r in db.rows("project_join_requests")) == [
        "jr-s1-p2",
        "jr-s1-p3",
        "jr-s2-p1",  # not pending
        "jr-s3-p9",  # another class's project
    ]
    assert db.rows("notifications") == []
    assert [q["table"] for q in db.queries if q["op"] in WRITE_OPS] == ["project_join_requests"]


def test_roster_upload_reports_how_many_students_left_teams(db):
    csv = (
        "Email Address,Status,First Name,Last Name\n"
        "s1@ucsc.edu,Enrolled,Sam,One\n"
        "s3@ucsc.edu,Dropped,Sid,Three\n"
        "unknown@ucsc.edu,Dropped,Una,Known\n"  # no account: on no team
    )
    out = classes.upload_class_roster(CLASS, csv, INSTR)
    assert out == {
        "inserted_count": 3,
        "matched_count": 2,
        "removed_from_teams": 1,
        "skipped_rows": [],
        "sections": [{"name": None, "students": 1}],
        "replaced": [{"name": None, "students": 1}],
        "kept": [],
        "student_count": 1,
        "replaced_count": 1,
        "left_out": 0,
        "leaving_teams": [{"name": "Sid Three", "project_name": "Alpha"}],
    }
    # The class, the accounts, the roster and the teams; the new rows, then the old ones; the
    # reminder; and the team it takes one student off: requests, membership, recount, notice.
    assert db.executes <= 12, db.trace()
    assert _members(db, P1) == [S1, S4]
    assert _notified(db, P1) == Counter({S1: 1, S4: 1})


def test_roster_upload_names_the_rows_it_skips_for_having_no_email(db, caplog):
    csv = (
        "Email Address,Status,First Name,Last Name\n"
        "s1@ucsc.edu,Enrolled,Sam,One\n"
        ",Enrolled,Nora,Mail\n"
        "\n"  # a blank line still counts towards the line numbers
        "  ,Waitlisted,,\n"  # not even a name
        ",,,\n"  # nothing in it: not a student
        ",Not a status,Ian,\n"
    )
    with caplog.at_level("INFO"):
        out = classes.upload_class_roster(CLASS, csv, INSTR)
    assert out["inserted_count"] == 1
    assert out["skipped_rows"] == [
        {"row": 3, "name": "Nora Mail"},
        {"row": 5, "name": None},
        {"row": 7, "name": "Ian"},
    ]
    assert [r["email"] for r in db.rows("roster_entries") if r["course_id"] == CLASS] == [
        "s1@ucsc.edu"
    ]
    assert "Nora" not in caplog.text


@pytest.mark.parametrize(
    ("rows", "detail"),
    [
        (",Enrolled,Nora,Mail\n", "No row in this CSV has an email, so no student was added"),
        (",,,\n", "CSV contains no student rows"),
    ],
    ids=["no-emails", "no-students"],
)
def test_a_roster_with_nobody_to_add_is_refused_and_writes_nothing(db, rows, detail):
    csv = "Email Address,Status,First Name,Last Name\n" + rows
    with pytest.raises(HTTPException) as exc:
        classes.upload_class_roster(CLASS, csv, INSTR)
    assert (exc.value.status_code, exc.value.detail) == (400, detail)
    assert not [q for q in db.queries if q["op"] in WRITE_OPS]


# ------------------------------------------------- a roster for each section
#
# S3 is on Alpha and S2 on Beta. The fixture's roster names no sections, so the first upload of a
# file that names them replaces all of it.


def _csv(*rows: str) -> str:
    return "Section,Email Address,Status,First Name,Last Name\n" + "\n".join(rows)


ONE = _csv("1,s1@ucsc.edu,Enrolled,Sam,One", "1,s3@ucsc.edu,Enrolled,Sid,Three")
TWO = _csv("2,s2@ucsc.edu,Enrolled,Sara,Two")
LEFT_ONE = _csv("1,s1@ucsc.edu,Enrolled,Sam,One", "1,s3@ucsc.edu,Dropped,Sid,Three")
LEFT_TWO = _csv("2,s2@ucsc.edu,Dropped,Sara,Two")
JOINED_TWO = _csv("2,s2@ucsc.edu,Enrolled,Sara,Two", "2,s3@ucsc.edu,Enrolled,Sid,Three")
NO_SECTIONS = "Email Address,Status\ns1@ucsc.edu,Enrolled\n"


def _account(db, uid: str) -> dict:
    return next(p for p in db.rows("profiles") if p["id"] == uid)


def _uploaded(db) -> list[tuple]:
    return sorted((r["email"][:2], r["section"], r["status"]) for r in db.rows("roster_entries"))


def _ids(db) -> list[str]:
    return [r["id"] for r in db.rows("roster_entries")]


def _roster_writes(db) -> list[str]:
    return [q["op"] for q in db.writes() if q["table"] == "roster_entries"]


def test_a_second_section_leaves_the_first_alone(db):
    classes.upload_class_roster(CLASS, ONE, INSTR)
    first = _ids(db)
    out = classes.upload_class_roster(CLASS, TWO, INSTR)
    assert _uploaded(db) == [
        ("s1", "01", "enrolled"),
        ("s2", "02", "enrolled"),
        ("s3", "01", "enrolled"),
    ]
    assert _ids(db)[:2] == first
    assert (out["sections"], out["replaced"], out["kept"]) == (
        [{"name": "02", "students": 1}],
        [],
        [{"name": "01", "students": 2}],
    )


@pytest.mark.parametrize("csv", [ONE, LEFT_ONE, NO_SECTIONS], ids=["one", "left-one", "none"])
def test_the_same_file_twice_gives_one_set_of_rows(db, csv):
    classes.upload_class_roster(CLASS, csv, INSTR)
    once = _uploaded(db)
    classes.upload_class_roster(CLASS, csv, INSTR)
    assert _uploaded(db) == once


def test_a_dry_run_changes_nothing_and_the_upload_does_what_it_said(db):
    classes.upload_class_roster(CLASS, ONE, INSTR)
    db.reset_counter()
    asked = classes.upload_class_roster(CLASS, LEFT_ONE, INSTR, dry_run=True)
    assert db.writes() == []
    assert db.executes <= 4, db.trace()  # the class, the accounts, the roster, the teams
    assert asked["leaving_teams"] == [{"name": "Sid Three", "project_name": "Alpha"}]
    assert asked["removed_from_teams"] == 1
    assert S3 in _members(db, P1)

    assert classes.upload_class_roster(CLASS, LEFT_ONE, INSTR) == asked
    assert _members(db, P1) == [S1, S4]


def test_a_student_who_moves_section_keeps_their_team(db):
    for csv in (ONE, JOINED_TWO, LEFT_ONE):
        out = classes.upload_class_roster(CLASS, csv, INSTR)
        assert (out["leaving_teams"], out["removed_from_teams"]) == ([], 0)
    assert S3 in _members(db, P1)
    assert ("s3", "01", "dropped") not in _uploaded(db)


def test_a_student_enrolled_under_one_address_and_dropped_under_another_keeps_their_team(db):
    _account(db, S3)["edu_email"] = "sid@school.example.edu"
    classes.upload_class_roster(CLASS, JOINED_TWO, INSTR)  # as s3@ucsc.edu
    before = _ids(db)
    out = classes.upload_class_roster(
        CLASS, _csv("1,sid@school.example.edu,Dropped,Sid,Three"), INSTR
    )
    assert (out["inserted_count"], out["leaving_teams"], out["removed_from_teams"]) == (0, [], 0)
    assert _ids(db) == before
    assert S3 in _members(db, P1)


def test_a_student_listed_before_they_had_an_account_is_known_by_its_other_address(db):
    sid = _account(db, S3)
    sid["email"] = "someone.else@example.com"  # nobody has the school address yet
    classes.upload_class_roster(CLASS, _csv("2,sid@school.example.edu,Enrolled,Sid,Three"), INSTR)
    assert [r["matched_profile_id"] for r in db.rows("roster_entries")] == [None]
    sid.update(email="sid@home.example.com", edu_email="sid@school.example.edu")

    out = classes.upload_class_roster(
        CLASS, _csv("1,sid@home.example.com,Dropped,Sid,Three"), INSTR
    )
    assert (out["leaving_teams"], out["removed_from_teams"]) == ([], 0)
    assert S3 in _members(db, P1)


def test_a_row_keeps_its_account_when_no_account_has_its_email_any_more(db):
    classes.upload_class_roster(CLASS, ONE, INSTR)
    _account(db, S3).update(email="sid@home.example.com", edu_email="sid@school.example.edu")

    out = classes.upload_class_roster(CLASS, ONE, INSTR)
    assert out["matched_count"] == 2
    assert {r["email"]: r["matched_profile_id"] for r in db.rows("roster_entries")} == {
        "s1@ucsc.edu": S1,
        "s3@ucsc.edu": S3,
    }
    asked = classes.upload_class_roster(CLASS, LEFT_ONE, INSTR, dry_run=True)
    assert asked["leaving_teams"] == [{"name": "Sid Three", "project_name": "Alpha"}]
    assert classes.upload_class_roster(CLASS, LEFT_ONE, INSTR) == asked
    assert _members(db, P1) == [S1, S4]


def test_a_student_whose_address_changed_and_who_moves_section_is_still_their_account(db):
    classes.upload_class_roster(CLASS, ONE, INSTR)
    _account(db, S3)["email"] = "sid@home.example.com"  # the files keep s3@ucsc.edu
    for csv in (JOINED_TWO, LEFT_ONE):
        classes.upload_class_roster(CLASS, csv, INSTR)
    assert [
        (r["section"], r["status"], r["matched_profile_id"])
        for r in db.rows("roster_entries")
        if r["email"] == "s3@ucsc.edu"
    ] == [("02", "enrolled", S3)]

    gone = _csv("2,s2@ucsc.edu,Enrolled,Sara,Two", "2,s3@ucsc.edu,Dropped,Sid,Three")
    asked = classes.upload_class_roster(CLASS, gone, INSTR, dry_run=True)
    assert asked["leaving_teams"] == [{"name": "Sid Three", "project_name": "Alpha"}]


def test_an_account_the_lookup_finds_wins_over_the_one_on_the_old_row(db):
    classes.upload_class_roster(CLASS, ONE, INSTR)
    _account(db, S3)["email"] = "sid@home.example.com"
    _account(db, S6)["email"] = "s3@ucsc.edu"
    classes.upload_class_roster(CLASS, LEFT_ONE, INSTR)
    assert S3 in _members(db, P1)
    assert _members(db, P3) == []


def test_a_student_put_back_on_a_team_keeps_it_when_another_section_is_uploaded(db):
    classes.upload_class_roster(CLASS, LEFT_TWO, INSTR)
    assert S2 not in _members(db, P2)
    db.rows("project_members").append(_member(P2, S2))

    out = classes.upload_class_roster(CLASS, ONE, INSTR)
    assert ("s2", "02", "dropped") in _uploaded(db)
    assert (out["leaving_teams"], out["removed_from_teams"]) == ([], 0)
    assert S2 in _members(db, P2)


def test_removing_a_section_takes_its_rows_off_and_nobody_off_a_team(db):
    classes.upload_class_roster(CLASS, ONE, INSTR)
    classes.upload_class_roster(CLASS, TWO, INSTR)
    out = classes.upload_class_roster(CLASS, ONE, INSTR, remove_sections=["2"])
    assert _uploaded(db) == [("s1", "01", "enrolled"), ("s3", "01", "enrolled")]
    assert out["replaced"] == [{"name": "01", "students": 2}, {"name": "02", "students": 1}]
    assert (out["kept"], out["left_out"], out["leaving_teams"]) == ([], 1, [])
    assert S2 in _members(db, P2)


def test_removing_a_section_the_roster_does_not_have_changes_nothing(db):
    classes.upload_class_roster(CLASS, ONE, INSTR)
    plain = classes.upload_class_roster(CLASS, TWO, INSTR, dry_run=True)
    asked = classes.upload_class_roster(
        CLASS, TWO, INSTR, dry_run=True, remove_sections=["03", " "]
    )
    assert asked == plain


def test_removing_a_section_by_a_name_no_section_can_have_is_refused(db):
    with pytest.raises(HTTPException) as refused:
        classes.upload_class_roster(CLASS, ONE, INSTR, remove_sections=["02", "01/02"])
    assert (refused.value.status_code, refused.value.detail) == (400, "Unknown section: '01/02'")
    assert db.writes() == []


def test_an_upload_that_cannot_save_leaves_the_old_roster(db):
    def _refuse(_db, _row):
        raise DatabaseError(operation="write", target="roster_entries")

    before = _ids(db)
    db.triggers[("roster_entries", "insert")] = _refuse
    with pytest.raises(DatabaseError):
        classes.upload_class_roster(CLASS, LEFT_ONE, INSTR)
    assert _ids(db) == before
    assert _members(db, P1) == [S1, S3, S4]
    assert [q["op"] for q in db.writes()] == ["insert"]


def test_every_old_row_of_a_large_section_goes(db):
    db.max_rows = 100  # a server that answers fewer rows than a page asks for
    classes.upload_class_roster(
        CLASS, _csv(*(f"1,st{i}@example.edu,Enrolled,," for i in range(450))), INSTR
    )
    assert len(_ids(db)) == 450
    assert _roster_writes(db) == ["insert", "delete"]
    db.reset_counter()
    three = _csv(*(f"1,st{i}@example.edu,Enrolled,," for i in range(3)))
    out = classes.upload_class_roster(CLASS, three, INSTR)
    assert sorted(r["email"] for r in db.rows("roster_entries")) == [
        "st0@example.edu",
        "st1@example.edu",
        "st2@example.edu",
    ]
    assert (out["replaced"], out["left_out"]) == ([{"name": "01", "students": 450}], 447)
    # One insert, so all of the new rows are saved or none is, and only then the old ones, their
    # ids a hundred at a time: they travel in the request's address.
    assert _roster_writes(db) == ["insert", *["delete"] * 5]
    deletes = [q for q in db.writes() if (q["table"], q["op"]) == ("roster_entries", "delete")]
    assert max(len(v) for q in deletes for col, _, v in q["filters"] if col == "id") == 100


def test_no_upload_touches_a_student_added_by_hand_or_another_class(db):
    by_hand = {**_roster("s4@ucsc.edu", "manual", S4, "Sky", "Four"), "is_manual": True}
    elsewhere = {**_roster("s1@ucsc.edu", "enrolled", S1), "id": "r-2", "course_id": OTHER_CLASS}
    db.rows("roster_entries").extend([by_hand, elsewhere])
    for csv, remove in [
        (ONE, ()),
        (TWO, ()),
        (LEFT_ONE, ()),
        (JOINED_TWO, ()),
        (ONE, ["02"]),
        (NO_SECTIONS, ()),
    ]:
        classes.upload_class_roster(CLASS, csv, INSTR, remove_sections=remove)
        assert [r for r in db.rows("roster_entries") if r["id"] in (by_hand["id"], "r-2")] == [
            by_hand,
            elsewhere,
        ]
    assert _ids(db)[:2] == [by_hand["id"], "r-2"] and len(_ids(db)) == 3


def test_who_leaves_a_team_is_named_as_the_page_names_them_once_for_each_team(db):
    _account(db, S3).update(first_name="Zed", last_name="Three", edu_email="sid@school.example.edu")
    db.rows("project_members").append(_member(P3, S3))
    csv = _csv(
        "1,s3@ucsc.edu,Dropped,Sid,Three",
        "1,sid@school.example.edu,Dropped,Sid,Three",  # the same account
        "1,s2@ucsc.edu,Dropped,Sara,Two",
        "1,s5@ucsc.edu,Dropped,,",
    )
    asked = classes.upload_class_roster(CLASS, csv, INSTR, dry_run=True)
    assert asked["leaving_teams"] == [
        {"name": "S5", "project_name": "Beta"},
        {"name": "Sara Two", "project_name": "Beta"},
        {"name": "Zed Three", "project_name": "Alpha"},
        {"name": "Zed Three", "project_name": "Gamma"},
    ]
    assert classes.upload_class_roster(CLASS, csv, INSTR) == asked


def test_an_upload_logs_no_name_and_no_email(db, caplog):
    with caplog.at_level("INFO"):
        classes.upload_class_roster(CLASS, LEFT_ONE, INSTR)
    assert "Roster uploaded" in caplog.text
    assert not [text for text in ("Sid", "Sam", "@") if text in caplog.text]


# ---------------------------------------------------------- student removal


def test_removing_a_student_clears_their_class_state(db):
    next(p for p in db.rows("projects") if p["id"] == P1)["num_members"] = 9  # drifted

    out = classes.remove_student_from_class(CLASS, S1, INSTR)

    assert out == {"message": "Student removed successfully", "student_id": S1}
    # The memberships are deleted without being read first: class, projects, membership
    # delete, recount read + 1 update, join requests, assigned TA, review TAs, enrollment.
    assert [q["op"] for q in db.queries if q["table"] == "project_members"][0] == "delete"
    assert db.executes <= 10, db.trace()  # with the delete of any office hours they hosted
    assert _members(db, P1) == [S3, S4]
    assert _num_members(db, P1) == 2  # recounted from the rows, not decremented from 9
    # the pending request is cancelled; the approved one stays
    assert [r["id"] for r in db.rows("project_join_requests") if r["user_id"] == S1] == ["jr-s1-p3"]
    assert S1 not in {e["user_id"] for e in db.rows("class_enrollments")}


def test_removing_a_ta_clears_their_team_assignment_and_review_claims(db):
    classes.remove_student_from_class(CLASS, TA1, INSTR)
    assert next(p for p in db.rows("projects") if p["id"] == P3)["assigned_ta_id"] is None
    assert [r["id"] for r in db.rows("project_review_tas")] == ["prt-2"]
    assert TA1 not in {e["user_id"] for e in db.rows("class_enrollments")}
    # on no team: no recount; class, projects, delete, requests, TA, reviews, office hours,
    # enrollment
    assert db.executes <= 8, db.trace()
    assert ("office_hours", "delete") in [(q["table"], q["op"]) for q in db.queries]


def test_a_student_can_leave_once(db):
    out = classes.leave_class(CLASS, S4)
    assert out == {"message": "You have left the class", "class_id": CLASS}
    assert _members(db, P1) == [S1, S3]
    assert _num_members(db, P1) == 2
    assert db.executes <= 10, db.trace()

    db.reset_counter()
    with pytest.raises(HTTPException) as exc:
        classes.leave_class(CLASS, S4)
    assert (exc.value.status_code, exc.value.detail) == (404, "You are not enrolled in this class")
    assert not [q for q in db.queries if q["op"] in WRITE_OPS]
