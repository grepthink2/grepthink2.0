"""Round-trip budgets + behaviour for app.messages after batching.

Before:

* ``has_shared_class`` read the classes each user owns and each user's
  enrollments one user at a time — four sequential round trips on every DM
  send (``can_message`` = one role read + those four).
* ``list_contacts`` made five sequential reads: the caller's owned classes, the
  caller's enrollments, every enrollment of those classes, their owners, and
  the profiles of everyone found.
* ``_require_participant`` (thread reads, mark-read, hide, channel sends) read
  the conversation, then its participants.
* ``send_message`` read a conversation's participants again after
  ``_require_participant`` had, and each recipient's notification read the
  sender's profile.
* ``notify_recipients`` wrote each recipient's notification (a lookup, then an
  update or an insert) one recipient after another.

``FakeSupabase`` counts every ``.execute()``; each test pins the answer and an
upper bound on round trips. Reads fanned out with ``fan_out`` run on the query
pool, so traces are compared sorted.
"""

from __future__ import annotations

import threading

import pytest
from fastapi import HTTPException

from app.messages import controller as messages
from tests.conftest import make_token
from tests.fake_supabase import FakeSupabase

INSTR, OTHER_INSTR = "instr-1", "instr-2"
THIRD = "instr-3"  # owns C4, which nobody joined: no class in common with anyone
TA = "ta-1"
S1, S2, S3 = "stu-1", "stu-2", "stu-3"
ORPHAN = "stu-orphan"  # enrolled, but has no profiles row
NOBODY = "nobody"  # no rows anywhere
C1, C2, C3, C4 = "class-1", "class-2", "class-3", "class-4"
# A class of the old GrepThink, and someone in it who has no account here.
OLD_CLASS = "01d01d01-0002-8000-8000-000000000007"
OLD_PERSON = "01d01d01-0001-8000-8000-000000000042"

#: The foreign keys list_contacts embeds over (all in supabase/schema.sql).
CONTACT_RELATIONS = {
    ("classes", "profiles!classes_created_by_fkey"): ("created_by", "id", False),
    ("classes", "class_enrollments!class_enrollments_class_id_fkey"): ("id", "class_id", True),
    ("class_enrollments", "classes!class_enrollments_class_id_fkey"): ("class_id", "id", False),
    ("class_enrollments", "profiles!class_enrollments_user_id_fkey"): ("user_id", "id", False),
}


def _trace(db) -> list[str]:
    return sorted(f"{q['table']}:{q['op']}" for q in db.queries)


def _profile(uid, first, last, role="student", email=None):
    return {
        "id": uid,
        "email": email or f"{uid}@ucsc.edu",
        "role": role,
        "first_name": first,
        "last_name": last,
        "image_url": f"https://img.example/{uid}.png",
    }


def _enroll(db, uid, class_id, role="student"):
    db.rows("class_enrollments").append(
        {"id": f"e-{class_id}-{uid}", "class_id": class_id, "user_id": uid, "enrollment_role": role}
    )


@pytest.fixture
def db(monkeypatch):
    """C1 (owned by INSTR): TA and OTHER_INSTR as TAs; S1, S2 and ORPHAN as students.
    C2 (owned by OTHER_INSTR): S1 and S3. C3 (owned by INSTR) and C4 (owned by THIRD):
    nobody enrolled."""
    fake = FakeSupabase(
        profiles=[
            _profile(INSTR, "Ina", "Irwin", role="instructor"),
            _profile(OTHER_INSTR, "Ivo", "Olsen", role="instructor"),
            _profile(THIRD, "Una", "Ueda", role="instructor"),
            _profile(TA, "Tara", "Tran"),
            _profile(S1, "Sam", "Stone"),
            _profile(S2, None, None, email="bea@ucsc.edu"),  # no name: sorts by email
            _profile(S3, "Zed", "Zhou"),
        ],
        classes=[
            {"id": C1, "created_by": INSTR},
            {"id": C2, "created_by": OTHER_INSTR},
            {"id": C3, "created_by": INSTR},
            {"id": C4, "created_by": THIRD},
        ],
        relations={
            **CONTACT_RELATIONS,
            # The participant check reads a team channel's class with the conversation.
            ("conversations", "projects"): ("project_id", "id", False),
        },
    )
    for uid, role in ((TA, "ta"), (OTHER_INSTR, "ta"), (S1, "student"), (S2, "student")):
        _enroll(fake, uid, C1, role)
    _enroll(fake, ORPHAN, C1)
    _enroll(fake, S1, C2)
    _enroll(fake, S3, C2)
    monkeypatch.setattr("app.core.db.service_client", fake, raising=False)
    return fake


# ------------------------------------------------------------ has_shared_class


@pytest.mark.parametrize(
    ("a", "b", "shared"),
    [
        pytest.param(INSTR, S1, True, id="owner-and-student"),
        pytest.param(S1, INSTR, True, id="student-and-owner"),
        pytest.param(S1, S2, True, id="two-students"),
        pytest.param(S1, S3, True, id="students-sharing-a-second-class"),
        pytest.param(TA, S2, True, id="ta-and-student"),
        pytest.param(TA, INSTR, True, id="ta-and-owner"),
        pytest.param(INSTR, OTHER_INSTR, True, id="owner-and-instructor-enrolled-as-ta"),
        pytest.param(ORPHAN, S2, True, id="enrollment-without-a-profile-row"),
        pytest.param(S2, S3, False, id="students-of-different-classes"),
        pytest.param(INSTR, S3, False, id="owner-and-student-of-another-class"),
        pytest.param(INSTR, THIRD, False, id="owners-of-unrelated-classes"),
        pytest.param(NOBODY, S1, False, id="unknown-user"),
        pytest.param(NOBODY, "nobody-2", False, id="both-unknown"),
    ],
)
def test_has_shared_class(db, a, b, shared):
    assert messages.has_shared_class(a, b) is shared
    assert db.executes <= 2, _trace(db)


def test_has_shared_class_reads_each_table_once_for_both_users(db):
    messages.has_shared_class(S1, S3)
    assert _trace(db) == ["class_enrollments:select", "classes:select"]


def test_rows_are_matched_back_to_users_the_way_postgres_compares_uuids():
    """Per-user ``.eq()`` reads let Postgres compare uuids (case, braces, hyphens).
    Rows read for both users with ``.in_()`` are matched back in Python on this key,
    so a non-canonical request id must still find its rows. The fake compares
    strings exactly, which is why this is pinned on the key itself."""
    canonical = "0f8c1a2b-3c4d-4e5f-8a9b-0c1d2e3f4a5b"
    assert messages._id_key(canonical) == canonical
    assert messages._id_key(canonical.upper()) == canonical
    assert messages._id_key("{" + canonical + "}") == canonical
    assert messages._id_key(canonical.replace("-", "")) == canonical
    assert messages._id_key(S1) == S1  # not a uuid: compared as a plain string


# ----------------------------------------------------------------- can_message


@pytest.mark.parametrize(
    ("a", "b", "allowed", "reads"),
    [
        pytest.param(S1, INSTR, True, 2, id="a-student-and-their-instructor"),
        pytest.param(S1, S2, True, 2, id="two-students-of-one-class"),
        pytest.param(S2, S3, False, 2, id="no-shared-class"),
        pytest.param(S1, S1, False, 0, id="yourself"),
    ],
)
def test_can_message(db, a, b, allowed, reads):
    assert messages.can_message(a, b) is allowed
    assert db.executes <= reads, _trace(db)  # owned classes + enrollments; no role read


def test_can_message_two_instructor_accounts_who_share_a_class(db):
    """OTHER_INSTR is a TA in INSTR's C1: two instructor accounts, one shared class."""
    assert messages.can_message(INSTR, OTHER_INSTR) is True
    assert _trace(db) == ["class_enrollments:select", "classes:select"]


def test_owning_a_class_is_no_tie_to_another_class_instructor(db):
    """INSTR and THIRD each own a class; the classes share nobody. Neither can message the
    other, and THIRD, whose class nobody joined, has no contacts."""
    assert messages.can_message(INSTR, THIRD) is False
    assert messages.can_message(THIRD, INSTR) is False

    with pytest.raises(HTTPException) as exc:
        messages.send_message(sender_id=INSTR, body="Hello", to_user_id=THIRD)
    assert (exc.value.status_code, exc.value.detail) == (403, "Cannot message this user")
    assert not [q for q in db.queries if q["op"] in {"insert", "update", "upsert", "delete"}]

    assert messages.list_contacts(caller_id=THIRD) == []


# --------------------------------------------------- a class of the old GrepThink


@pytest.fixture
def old_class(db):
    """OLD_CLASS (owned by INSTR): S3, who has an account, and OLD_PERSON, who has none."""
    db.rows("classes").append({"id": OLD_CLASS, "created_by": INSTR})
    db.rows("profiles").append({**_profile(OLD_PERSON, "Olive", "Older"), "email": None})
    _enroll(db, S3, OLD_CLASS)
    _enroll(db, OLD_PERSON, OLD_CLASS)
    return db


@pytest.mark.parametrize("sender", [INSTR, S3], ids=["their-instructor", "their-classmate"])
@pytest.mark.parametrize("spelled", [OLD_PERSON, OLD_PERSON.upper()], ids=["plain", "in-capitals"])
def test_someone_without_an_account_is_refused_like_a_stranger(old_class, sender, spelled):
    assert messages.can_message(sender, spelled) is False
    assert messages.can_message(spelled, sender) is False

    with pytest.raises(HTTPException) as exc:
        messages.send_message(sender_id=sender, body="Hello", to_user_id=spelled)
    assert (exc.value.status_code, exc.value.detail) == (403, "Cannot message this user")
    assert old_class.writes() == []


def test_contacts_leave_out_who_has_no_account_and_keep_who_has(old_class):
    contacts = [c["id"] for c in messages.list_contacts(caller_id=S3)]
    assert INSTR in contacts  # the two share the old class and nothing else
    assert OLD_PERSON not in contacts
    assert messages.can_message(S3, INSTR) is True

    assert S3 in [c["id"] for c in messages.list_contacts(caller_id=INSTR)]
    assert OLD_PERSON not in [c["id"] for c in messages.list_contacts(caller_id=INSTR)]


# --------------------------------------------------------------- list_contacts


def test_list_contacts_shape_and_order_for_an_instructor(db):
    """INSTR owns C1 and C3. From C1: S2, OTHER_INSTR (an instructor account, a TA
    here), S1 and TA. ORPHAN has no profiles row, the caller is never listed.
    Sorted by name, else email, case-insensitively."""
    assert messages.list_contacts(caller_id=INSTR) == [
        {
            "id": S2,
            "name": None,
            "first_name": None,
            "last_name": None,
            "email": "bea@ucsc.edu",
            "image_url": f"https://img.example/{S2}.png",
            "role": "student",
        },
        {
            "id": OTHER_INSTR,
            "name": "Ivo Olsen",
            "first_name": "Ivo",
            "last_name": "Olsen",
            "email": f"{OTHER_INSTR}@ucsc.edu",
            "image_url": f"https://img.example/{OTHER_INSTR}.png",
            "role": "instructor",
        },
        {
            "id": S1,
            "name": "Sam Stone",
            "first_name": "Sam",
            "last_name": "Stone",
            "email": f"{S1}@ucsc.edu",
            "image_url": f"https://img.example/{S1}.png",
            "role": "student",
        },
        {
            "id": TA,
            "name": "Tara Tran",
            "first_name": "Tara",
            "last_name": "Tran",
            "email": f"{TA}@ucsc.edu",
            "image_url": f"https://img.example/{TA}.png",
            "role": "student",
        },
    ]
    assert db.executes <= 2, _trace(db)


def test_list_contacts_for_a_student_in_two_classes(db):
    """S1 is in C1 and C2: both owners and every classmate; OTHER_INSTR (owner of
    C2 and a TA in C1) is listed once."""
    contacts = messages.list_contacts(caller_id=S1)
    assert [c["id"] for c in contacts] == [S2, INSTR, OTHER_INSTR, TA, S3]
    assert next(c for c in contacts if c["id"] == INSTR)["role"] == "instructor"
    # Peers and their profiles are embedded: no separate enrollment, owner or profile reads.
    assert _trace(db) == ["class_enrollments:select", "classes:select"]


def test_list_contacts_for_an_instructor_who_is_a_ta_elsewhere(db):
    """OTHER_INSTR owns C2 and is a TA in C1: peers from both classes, C1's instructor too."""
    contacts = [c["id"] for c in messages.list_contacts(caller_id=OTHER_INSTR)]
    assert contacts == [S2, INSTR, S1, TA, S3]
    assert db.executes <= 2, _trace(db)


def test_list_contacts_for_a_caller_without_a_profile_row(db):
    """A caller without a profiles row still gets every nameable peer."""
    contacts = messages.list_contacts(caller_id=ORPHAN)
    assert [c["id"] for c in contacts] == [S2, INSTR, OTHER_INSTR, S1, TA]
    assert db.executes <= 2, _trace(db)


def test_list_contacts_breaks_name_ties_by_user_id(db):
    for uid in ("stu-b", "stu-a"):
        db.rows("profiles").append(_profile(uid, "Alex", "Kim"))
        _enroll(db, uid, C3)
    contacts = messages.list_contacts(caller_id=INSTR)
    assert [c["id"] for c in contacts] == ["stu-a", "stu-b", S2, OTHER_INSTR, S1, TA]


def test_list_contacts_query_matches_name_or_email(db):
    assert [c["id"] for c in messages.list_contacts(caller_id=S1, query="  ZHOU ")] == [S3]
    assert db.executes <= 2, _trace(db)
    db.reset_counter()
    assert [c["id"] for c in messages.list_contacts(caller_id=S1, query="bea@")] == [S2]
    assert db.executes <= 2, _trace(db)


def test_list_contacts_is_empty_without_classes_or_peers(db):
    assert messages.list_contacts(caller_id=NOBODY) == []
    assert db.executes <= 2, _trace(db)

    db.reset_counter()
    assert messages.list_contacts(caller_id=THIRD) == []  # owns a class nobody joined
    assert db.executes <= 2, _trace(db)


# -------------------------------------------------------- _require_participant

CONV_DM, CONV_TEAM = "conv-dm", "conv-team"


def _mid(i: int) -> str:
    """Message ``i``'s id: messages.id is a uuid, and so is a cursor's id half."""
    return f"00000000-0000-4000-8000-{i:012d}"


@pytest.fixture
def conv_db(monkeypatch):
    """A DM between S1 and S2; a TA channel for S1, S3 and TA holding five messages."""
    fake = FakeSupabase(
        conversations=[
            {"id": CONV_DM, "type": "dm", "user_a": S1, "user_b": S2, "project_id": None},
            {
                "id": CONV_TEAM,
                "type": "team_ta",
                "user_a": None,
                "user_b": None,
                "project_id": "proj-1",
            },
        ],
        conversation_participants=[
            {"conversation_id": CONV_DM, "user_id": S1, "role": "member"},
            {"conversation_id": CONV_DM, "user_id": S2, "role": "member"},
            {"conversation_id": CONV_TEAM, "user_id": S1, "role": "member"},
            {"conversation_id": CONV_TEAM, "user_id": S3, "role": "member"},
            {"conversation_id": CONV_TEAM, "user_id": TA, "role": "ta"},
        ],
        messages=[
            {
                "id": _mid(i),
                "conversation_id": CONV_TEAM,
                "sender_id": S1,
                "body": f"body {i}",
                "created_at": f"2026-07-10T00:00:0{i}+00:00",
            }
            for i in range(5)
        ],
        projects=[{"id": "proj-1", "class_id": C1}],
        relations={("conversations", "projects"): ("project_id", "id", False)},
    )
    monkeypatch.setattr("app.core.db.service_client", fake, raising=False)
    return fake


@pytest.mark.parametrize(
    ("method", "path", "body"),
    [
        ("GET", f"/api/messages/conversations/{CONV_DM}/messages", None),
        ("POST", f"/api/messages/conversations/{CONV_DM}/read", None),
        ("DELETE", f"/api/messages/conversations/{CONV_DM}", None),
        ("POST", "/api/messages", {"conversation_id": CONV_DM, "body": "hi"}),
    ],
    ids=["read", "mark read", "delete", "send"],
)
def test_every_route_behind_the_participant_check_refuses_an_outsider(
    conv_db, client, method, path, body
):
    # S3 is in the team channel but not in the DM between S1 and S2.
    outsider = {"Authorization": f"Bearer {make_token(sub=S3)}"}
    res = client.request(method, path, headers=outsider, json=body)

    assert (res.status_code, res.json()["detail"]) == (403, "Not a participant")
    assert not [q for q in conv_db.queries if q["op"] in {"insert", "update", "upsert", "delete"}]


def _reads_wait_for_each_other(db, n: int = 2) -> None:
    """Let a read through only once ``n`` reads are in flight together.

    Reads issued one after another never get there: the first one times out
    with ``BrokenBarrierError``.
    """
    barrier = threading.Barrier(n, timeout=1)
    make_query = db.table

    def table(name):
        query = make_query(name)
        run = query.execute

        def execute():
            barrier.wait()
            return run()

        query.execute = execute
        return query

    db.table = table


def test_require_participant_returns_the_conversation_and_its_participants(conv_db):
    conv, participant_ids = messages._require_participant(CONV_TEAM, TA)
    assert conv == {
        "id": CONV_TEAM,
        "type": "team_ta",
        "user_a": None,
        "user_b": None,
        "project_id": "proj-1",
        "projects": {"class_id": C1},  # the channel's class, for its message notifications
    }
    assert participant_ids == [S1, S3, TA]
    assert conv_db.executes <= 2, _trace(conv_db)


def test_require_participant_reads_the_conversation_and_participants_in_one_wave(conv_db):
    """Both reads are in flight together; they used to run one after the other."""
    _reads_wait_for_each_other(conv_db)
    conv, _participant_ids = messages._require_participant(CONV_DM, S2)
    assert conv["type"] == "dm"


@pytest.mark.parametrize(
    ("conversation_id", "caller", "status", "detail"),
    [
        pytest.param("conv-missing", S1, 404, "Conversation not found", id="missing"),
        pytest.param(CONV_DM, S3, 403, "Not a participant", id="not-a-participant"),
        pytest.param(CONV_TEAM, NOBODY, 403, "Not a participant", id="unknown-user"),
    ],
)
def test_require_participant_denials(conv_db, conversation_id, caller, status, detail):
    with pytest.raises(HTTPException) as exc:
        messages._require_participant(conversation_id, caller)
    assert (exc.value.status_code, exc.value.detail) == (status, detail)
    assert conv_db.executes <= 2, _trace(conv_db)


def test_list_messages_pages_newest_first_with_the_keyset_cursor(conv_db):
    first = messages.list_messages(conversation_id=CONV_TEAM, caller_id=S3, limit=2)
    assert first == {
        "messages": [
            {
                "id": _mid(4),
                "sender_id": S1,
                "body": "body 4",
                "created_at": "2026-07-10T00:00:04+00:00",
            },
            {
                "id": _mid(3),
                "sender_id": S1,
                "body": "body 3",
                "created_at": "2026-07-10T00:00:03+00:00",
            },
        ],
        "next_cursor": f"2026-07-10T00:00:03+00:00|{_mid(3)}",
    }
    assert conv_db.executes <= 3, _trace(conv_db)  # conversation + participants, then the page

    conv_db.reset_counter()
    rest = messages.list_messages(
        conversation_id=CONV_TEAM, caller_id=S3, limit=2, before=first["next_cursor"]
    )
    assert [m["id"] for m in rest["messages"]] == [_mid(2), _mid(1)]
    assert rest["next_cursor"] == f"2026-07-10T00:00:01+00:00|{_mid(1)}"
    assert conv_db.executes <= 3, _trace(conv_db)

    last = messages.list_messages(
        conversation_id=CONV_TEAM, caller_id=S3, limit=2, before=rest["next_cursor"]
    )
    assert last == {
        "messages": [
            {
                "id": _mid(0),
                "sender_id": S1,
                "body": "body 0",
                "created_at": "2026-07-10T00:00:00+00:00",
            }
        ],
        "next_cursor": None,
    }


@pytest.mark.parametrize(
    ("before", "expected"),
    [
        pytest.param(None, [4, 3, 2, 1, 0], id="the-whole-history"),
        pytest.param(f"2026-07-10T00:00:02+00:00|{_mid(2)}", [1, 0], id="the-rest-of-it"),
    ],
)
def test_a_page_that_ends_at_the_oldest_message_has_no_cursor(conv_db, before, expected):
    """A page of exactly ``limit`` rows with nothing older gets no cursor, so a client does
    not fetch an empty page after it."""
    page = messages.list_messages(
        conversation_id=CONV_TEAM, caller_id=S3, limit=len(expected), before=before
    )
    assert [m["id"] for m in page["messages"]] == [_mid(i) for i in expected]
    assert page["next_cursor"] is None
    assert conv_db.executes <= 3, _trace(conv_db)


def test_a_page_holds_fifty_messages_unless_asked_otherwise(conv_db):
    # 51 messages in CONV_TEAM: a full page and one older.
    conv_db.rows("messages").extend(
        {
            "id": _mid(i),
            "conversation_id": CONV_TEAM,
            "sender_id": S1,
            "body": f"body {i}",
            "created_at": f"2026-07-10T00:00:{i:02d}+00:00",
        }
        for i in range(5, 51)
    )
    page = messages.list_messages(conversation_id=CONV_TEAM, caller_id=S3)
    assert [m["id"] for m in page["messages"]] == [_mid(i) for i in range(50, 0, -1)]
    assert page["next_cursor"] == f"2026-07-10T00:00:01+00:00|{_mid(1)}"


# ---------------------------------------------------------------- send_message

CONV_CHANNEL, CONV_SOLO = "conv-channel", "conv-solo"
TEAM = "team-1"  # the team both channels belong to, in C1


def _message_defaults(_db, row) -> None:
    """``messages.created_at`` defaults to now() in Postgres."""
    row.setdefault("created_at", "2026-07-11T00:00:00+00:00")


@pytest.fixture
def send_db(db):
    """``db`` plus a DM between S1 and S2, a TA channel for S1, S2, S3 and TA, and a team
    channel S1 has to themselves. Nothing has been sent yet."""
    db.relations[("messages", "profiles!messages_sender_id_fkey")] = ("sender_id", "id", False)
    db.triggers[("messages", "insert")] = _message_defaults
    db.store.update(
        projects=[{"id": TEAM, "class_id": C1, "name": "Trailhead"}],
        conversations=[
            {"id": CONV_DM, "type": "dm", "user_a": S1, "user_b": S2, "project_id": None},
            {
                "id": CONV_CHANNEL,
                "type": "team_ta",
                "user_a": None,
                "user_b": None,
                "project_id": TEAM,
            },
            {
                "id": CONV_SOLO,
                "type": "team_members",
                "user_a": None,
                "user_b": None,
                "project_id": TEAM,
            },
        ],
        conversation_participants=[
            {"conversation_id": CONV_DM, "user_id": S1, "role": "member"},
            {"conversation_id": CONV_DM, "user_id": S2, "role": "member"},
            *(
                {"conversation_id": CONV_CHANNEL, "user_id": uid, "role": "member"}
                for uid in (S1, S2, S3, TA)
            ),
            {"conversation_id": CONV_SOLO, "user_id": S1, "role": "member"},
        ],
        messages=[],
        conversation_reads=[],
        notifications=[],
    )
    return db


def _titles(db) -> dict[str, str]:
    return {n["user_id"]: n["title"] for n in db.rows("notifications")}


def _context(db) -> set[tuple]:
    return {
        (n.get("class_id"), n.get("project_id"), n.get("actor_id"), n.get("message_count"))
        for n in db.rows("notifications")
    }


def test_send_reply_in_a_dm_reads_the_participants_once(send_db):
    out = messages.send_message(sender_id=S1, body="hello", conversation_id=CONV_DM)

    assert out["conversation_id"] == CONV_DM
    # The sender's profile came back with the insert, and stays out of the answer.
    assert set(out["message"]) == {"id", "conversation_id", "sender_id", "body", "created_at"}
    assert _titles(send_db) == {S2: "New message from Sam Stone"}
    assert _context(send_db) == {(None, None, S1, 1)}  # a direct message has no team or class
    assert [q["table"] for q in send_db.queries].count("conversation_participants") == 1
    # The conversation and its participants, the two can_message reads, the insert, the
    # sender's read mark, and the recipient's notification lookup and insert.
    assert send_db.executes == 8, _trace(send_db)


def test_send_to_a_team_channel_costs_two_per_recipient(send_db):
    messages.send_message(sender_id=S1, body="standup at 10", conversation_id=CONV_CHANNEL)

    assert _titles(send_db) == dict.fromkeys((S2, S3, TA), "New message from Sam Stone")
    # The team and its class came with the conversation's read: no request of their own.
    assert _context(send_db) == {(C1, TEAM, S1, 1)}
    # The conversation and its participants, the insert and the read mark, then a
    # notification lookup and insert for each of the three recipients.
    assert send_db.executes == 10, _trace(send_db)


def test_send_to_a_team_channel_notifies_the_recipients_together(send_db):
    """The three recipients' notices are in flight together: each lookup, then each insert,
    waits for the other two. One recipient after another, the first lookup would time out and
    its notice would be dropped."""
    _reads_wait_for_each_other(send_db, n=3)
    messages.notify_recipients(
        recipient_ids=[S2, S3, TA],
        sender_name="Sam Stone",
        conversation_id=CONV_CHANNEL,
        body="standup at 10",
        sender_id=S1,
        project_id=TEAM,
        class_id=C1,
    )

    assert _titles(send_db) == dict.fromkeys((S2, S3, TA), "New message from Sam Stone")
    assert send_db.executes == 6, _trace(send_db)  # a lookup and an insert per recipient


def test_one_recipients_failed_notice_does_not_stop_the_others(send_db, monkeypatch, caplog):
    from app.notifications import controller as notifications

    notify = notifications.notify_new_message

    def failing_for_s3(*, recipient_id, **kwargs):
        if recipient_id == S3:
            raise RuntimeError("boom")
        notify(recipient_id=recipient_id, **kwargs)

    monkeypatch.setattr(notifications, "notify_new_message", failing_for_s3)
    out = messages.send_message(sender_id=S1, body="standup at 10", conversation_id=CONV_CHANNEL)

    assert out["conversation_id"] == CONV_CHANNEL  # the send itself still succeeds
    assert set(_titles(send_db)) == {S2, TA}
    assert f"recipient={S3}" in caplog.text


def test_send_to_a_channel_with_no_one_else_writes_no_notification(send_db):
    messages.send_message(sender_id=S1, body="note to self", conversation_id=CONV_SOLO)

    assert send_db.rows("notifications") == []
    assert send_db.executes == 4, _trace(send_db)


@pytest.mark.parametrize(
    "sender",
    [
        pytest.param(S2, id="no-names-and-never-the-email"),
        pytest.param(ORPHAN, id="no-profile-row"),
    ],
)
def test_send_by_a_sender_without_names_is_from_someone(send_db, sender):
    out = messages.send_message(sender_id=sender, body="hi", to_user_id=S1)

    assert _titles(send_db) == {S1: "New message from Someone"}
    assert "sender" not in out["message"]


def test_a_sender_with_no_name_is_someone_never_their_email(send_db):
    sender = next(p for p in send_db.rows("profiles") if p["id"] == S1)
    sender.update(first_name=None, last_name=None, email="sam@ucsc.edu")
    messages.send_message(sender_id=S1, body="standup at 10", conversation_id=CONV_CHANNEL)
    notes = send_db.rows("notifications")
    assert {n["title"] for n in notes} == {"New message from Someone"}
    assert not any("@" in n["title"] + n["body"] for n in notes)
