"""The ⌘K search index: what each caller may see, where each item opens, and what it costs.

One world, five callers. ``UID`` is a student in Alpha on project P1 with ``S2``; ``TA1`` (no
name on the profile) TAs Alpha; ``INSTR`` teaches it. Beta is ``OTHER_INSTR``'s class with
``S3`` and project P3 — nothing from Beta may reach an Alpha caller. ``NOBODY`` is in no class
but still has a DM with ``S3``.
"""

from __future__ import annotations

import pytest

from app.core import db as core_db
from app.core.db import fan_out
from app.limiter import limiter
from app.search import controller, views
from tests.conftest import make_token
from tests.fake_supabase import FakeSupabase

UID = "30000000-0000-0000-0000-000000000001"
S2 = "30000000-0000-0000-0000-000000000002"
S3 = "30000000-0000-0000-0000-000000000003"
INSTR = "10000000-0000-0000-0000-000000000001"
OTHER_INSTR = "10000000-0000-0000-0000-000000000002"
TA1 = "20000000-0000-0000-0000-000000000001"
NOBODY = "40000000-0000-0000-0000-000000000001"
ALPHA, BETA = "class-alpha", "class-beta"
P1, P2, P3 = "proj-1", "proj-2", "proj-3"
SP1 = "sprint-1"

RELATIONS = {
    ("classes", "profiles!classes_created_by_fkey"): ("created_by", "id", False),
    ("classes", "class_enrollments!class_enrollments_class_id_fkey"): ("id", "class_id", True),
    ("class_enrollments", "profiles!class_enrollments_user_id_fkey"): ("user_id", "id", False),
    ("class_enrollments", "classes!class_enrollments_class_id_fkey"): ("class_id", "id", False),
    ("projects", "project_members"): ("id", "project_id", True),
    ("user_stories", "sprints"): ("sprint_id", "id", False),
}


def profile(uid: str, first: str, last: str, email: str) -> dict:
    return {"id": uid, "first_name": first, "last_name": last, "email": email, "image_url": None}


def story(
    sid: str,
    key: str,
    title: str,
    *,
    sprint_id,
    reporter,
    assignee,
    points=None,
    archived=None,
    project_id=P1,
):
    return {
        "id": sid,
        "key": key,
        "title": title,
        "points": points,
        "project_id": project_id,
        "sprint_id": sprint_id,
        "reporter_id": reporter,
        "assignee_id": assignee,
        "updated_at": "2026-10-05T00:00:00Z",
        "archived_at": archived,
    }


def task(
    tid: str,
    key: str,
    title: str,
    *,
    story_id,
    assignee,
    reporter,
    status="todo",
    project_id=P1,
    **extra,
):
    return {
        "id": tid,
        "key": key,
        "title": title,
        "status": status,
        "points": extra.get("points"),
        "tags": extra.get("tags", []),
        "project_id": project_id,
        "story_id": story_id,
        "assignee_id": assignee,
        "reporter_id": reporter,
        "updated_at": "2026-10-06T00:00:00Z",
    }


def rpc_row(cid: str, kind: str, participants: list[dict], **extra) -> dict:
    """A raw ``messages_inbox`` row, as the Postgres function returns it."""
    return {
        "id": cid,
        "type": kind,
        "project_id": extra.get("project_id"),
        "team_name": extra.get("team_name"),
        "participants": participants,
        "last_message": None,
        "unread_count": extra.get("unread", 0),
        "can_send": True,
        "last_message_at": extra.get("last_message_at"),
    }


def participant(uid: str) -> dict:
    p = PROFILES[uid]
    return {**p, "last_read_at": None}


PROFILES = {
    UID: profile(UID, "Tony", "Wu", "tony@ucsc.edu"),
    S2: profile(S2, "Ashton", "Liu", "aliu@ucsc.edu"),
    S3: profile(S3, "Priya", "Raman", "praman@ucsc.edu"),
    INSTR: profile(INSTR, "Richard", "Jullig", "rjullig@ucsc.edu"),
    OTHER_INSTR: profile(OTHER_INSTR, "Other", "Prof", "other@ucsc.edu"),
    TA1: profile(TA1, "", "", "ta1@ucsc.edu"),
    NOBODY: profile(NOBODY, "Sam", "Okafor", "sokafor@ucsc.edu"),
}

INBOX = {
    UID: [
        rpc_row(
            "c-dm",
            "dm",
            [participant(UID), participant(S2)],
            unread=1,
            last_message_at="2026-10-07T17:00:00Z",
        ),
        rpc_row("c-ghost", "dm", [participant(UID)]),  # peer profile gone
        rpc_row(
            "c-team",
            "team_members",
            [participant(UID), participant(S2)],
            project_id=P1,
            team_name="Grepthink 2.0",
            unread=3,
            last_message_at="2026-10-08T17:00:00Z",
        ),
        rpc_row(
            "c-instr",
            "team_instructor",
            [participant(UID), participant(INSTR)],
            project_id=P1,
            team_name="Grepthink 2.0",
        ),
    ],
    # A DM outlives the class the two shared: NOBODY is in no class now.
    NOBODY: [
        rpc_row(
            "c-old",
            "dm",
            [participant(NOBODY), participant(S3)],
            last_message_at="2026-06-01T17:00:00Z",
        )
    ],
}


def world() -> FakeSupabase:
    return FakeSupabase(
        relations=RELATIONS,
        rpc={"messages_inbox": lambda params: INBOX.get(params["p_user"], [])},
        profiles=list(PROFILES.values()),
        classes=[
            {
                "id": ALPHA,
                "name": "CSE 115B",
                "term": "Fall",
                "year": 2026.0,
                "description": None,
                "created_by": INSTR,
                "created_at": "2026-09-20T00:00:00Z",
            },
            {
                "id": BETA,
                "name": "CSE 101",
                "term": None,
                "year": None,
                "description": "Algorithms",
                "created_by": OTHER_INSTR,
                "created_at": "2026-09-21T00:00:00Z",
            },
        ],
        class_enrollments=[
            {"id": "e1", "class_id": ALPHA, "user_id": UID, "enrollment_role": "student"},
            {"id": "e2", "class_id": ALPHA, "user_id": S2, "enrollment_role": "student"},
            {"id": "e3", "class_id": ALPHA, "user_id": TA1, "enrollment_role": "ta"},
            {"id": "e4", "class_id": BETA, "user_id": S3, "enrollment_role": "student"},
        ],
        projects=[
            {
                "id": P1,
                "name": "Grepthink 2.0",
                "class_id": ALPHA,
                "created_at": "2026-10-01T00:00:00Z",
            },
            {
                "id": P2,
                "name": "Roster Radar",
                "class_id": ALPHA,
                "created_at": "2026-10-02T00:00:00Z",
            },
            {
                "id": P3,
                "name": "Slug Dining",
                "class_id": BETA,
                "created_at": "2026-10-03T00:00:00Z",
            },
        ],
        project_members=[
            {"id": "m1", "project_id": P1, "user_id": UID},
            {"id": "m2", "project_id": P1, "user_id": S2},
            {"id": "m3", "project_id": P2, "user_id": S2},
            {"id": "m4", "project_id": P3, "user_id": S3},
        ],
        sprints=[{"id": SP1, "name": "Sprint 3", "project_id": P1}],
        user_stories=[
            story(
                "st1",
                "US-4",
                "Instructor imports a roster",
                sprint_id=SP1,
                reporter=S2,
                assignee=UID,
                points=8,
            ),
            story(
                "st2",
                "US-9",
                "Student searches the roster",
                sprint_id=None,
                reporter=UID,
                assignee=None,
                points=5,
            ),
            story("st3", "US-2", "Not my story", sprint_id=SP1, reporter=S2, assignee=S2),
            story(
                "st5",
                "US-5",
                "Export roster as CSV",
                sprint_id=SP1,
                reporter=S2,
                assignee=S2,
                points=3,
            ),  # reached only through task t5
            # A legacy archived row that still names its old sprint: the board lists it in
            # the backlog, so search must too (never the stale sprint).
            story(
                "st9",
                "US-1",
                "Old idea",
                sprint_id=SP1,
                reporter=UID,
                assignee=UID,
                points=1,
                archived="2026-09-01T00:00:00Z",
            ),
            # Reached only through tasks: UID's t6 and t7 (on boards UID cannot open) and the
            # staff's t8, t9 and t10.
            story(
                "st6",
                "US-6",
                "Old team's story",
                project_id=P2,
                sprint_id=None,
                reporter=S2,
                assignee=S2,
            ),
            story(
                "st7",
                "US-7",
                "Beta story",
                project_id=P3,
                sprint_id=None,
                reporter=S3,
                assignee=S3,
            ),
        ],
        tasks=[
            task(
                "t1",
                "GT-12",
                "Roster CSV importer rejects UTF-8 BOM",
                story_id="st1",
                assignee=UID,
                reporter=S2,
                status="in_progress",
                points=3,
                tags=["backend", "bug"],
            ),
            task(
                "t2",
                "GT-18",
                "Roster table sticky header",
                story_id="st2",
                assignee=None,
                reporter=UID,
                points=2,
            ),
            task("t3", "GT-7", "Someone else's task", story_id="st3", assignee=S2, reporter=S2),
            task(
                "t4",
                "GT-2",
                "Task of an archived story",
                story_id="st9",
                assignee=UID,
                reporter=UID,
            ),
            task(
                "t5",
                "GT-30",
                "Write the CSV exporter",
                story_id="st5",
                assignee=UID,
                reporter=S2,
                status="done",
                points=1,
                tags=["backend"],
            ),
            # UID's own tasks on boards UID cannot open: P2 is a team in Alpha that UID (a
            # student, not staff) is not on; P3 is in Beta, which UID is not in.
            task(
                "t6",
                "GT-40",
                "Task on my old team",
                story_id="st6",
                project_id=P2,
                assignee=UID,
                reporter=S2,
            ),
            task(
                "t7",
                "GT-50",
                "Beta task",
                story_id="st7",
                project_id=P3,
                assignee=UID,
                reporter=S3,
            ),
            # The staff's own tasks on a team they are not on. Alpha's TA and instructor can
            # open every Alpha board; P3 is in Beta, which is not TA1's class.
            task(
                "t8",
                "GT-60",
                "TA's own task",
                story_id="st6",
                project_id=P2,
                assignee=TA1,
                reporter=S2,
            ),
            task(
                "t9",
                "GT-70",
                "TA's task in Beta",
                story_id="st7",
                project_id=P3,
                assignee=TA1,
                reporter=S3,
            ),
            task(
                "t10",
                "GT-80",
                "Instructor's task",
                story_id="st6",
                project_id=P2,
                assignee=INSTR,
                reporter=S2,
            ),
        ],
        assignments=[
            {
                "id": "a1",
                "Title": "TSR 3",
                "assignment_type": "tsr",
                "status": "publish",
                "close_date": "2026-10-12",
                "class_id": ALPHA,
            },
            {
                "id": "a2",
                "Title": "Peer feedback",
                "assignment_type": "feedback",
                "status": "draft",
                "close_date": None,
                "class_id": ALPHA,
            },
            {
                "id": "a3",
                "Title": "Beta TSR",
                "assignment_type": "tsr",
                "status": "publish",
                "close_date": "2026-10-20",
                "class_id": BETA,
            },
            {
                "id": "a4",
                "Title": "Interest form",
                "assignment_type": "interest_form",
                "status": "publish",
                "close_date": "2026-10-20",
                "class_id": ALPHA,
            },
            {
                "id": "a5",
                "Title": "Survey",
                "assignment_type": None,
                "status": "publish",
                "close_date": None,
                "class_id": ALPHA,
            },
        ],
    )


def index_for(monkeypatch, caller: str) -> tuple[list[dict], FakeSupabase]:
    fake = world()
    monkeypatch.setattr("app.core.db.service_client", fake)
    return controller.build_index(caller)["items"], fake


@pytest.fixture
def waves(monkeypatch) -> list[tuple[int, int]]:
    """Each ``fan_out`` wave build_index issues, in order: (jobs, round trips run inside it)."""
    seen: list[tuple[int, int]] = []

    def recording(jobs):
        before = core_db.service_client.executes
        out = fan_out(jobs)
        seen.append((len(jobs), core_db.service_client.executes - before))
        return out

    monkeypatch.setattr(controller, "fan_out", recording)
    return seen


def summary(items: list[dict]) -> dict:
    """(type, id) → (title, subtitle, href): the three things every row shows and does."""
    return {(i["type"], i["id"]): (i["title"], i.get("subtitle"), i["href"]) for i in items}


def by_id(items: list[dict], item_id: str) -> dict:
    return next(i for i in items if i["id"] == item_id)


BOARD = f"/app/projects/{P1}/board"

EXPECTED_STUDENT = {
    ("person", S2): ("Ashton Liu", "Student · CSE 115B", "/app/messages/c-dm"),
    ("person", INSTR): (
        "Richard Jullig",
        "Instructor · CSE 115B",
        f"/app/messages/compose?to={INSTR}&name=Richard%20Jullig",
    ),
    ("person", TA1): (
        "ta1@ucsc.edu",
        "TA · CSE 115B",
        f"/app/messages/compose?to={TA1}&name=ta1%40ucsc.edu",
    ),
    ("project", P1): ("Grepthink 2.0", "CSE 115B · 2 members", f"/app/projects/{P1}"),
    ("project", P2): ("Roster Radar", "CSE 115B · 1 member", f"/app/projects/{P2}"),
    ("task", "t1"): (
        "Roster CSV importer rejects UTF-8 BOM",
        "Grepthink 2.0",
        f"{BOARD}?sprint={SP1}&task=t1",
    ),
    ("task", "t2"): (
        "Roster table sticky header",
        "Grepthink 2.0",
        f"{BOARD}?view=backlog&task=t2",
    ),
    ("task", "t5"): ("Write the CSV exporter", "Grepthink 2.0", f"{BOARD}?sprint={SP1}&task=t5"),
    ("task", "t4"): ("Task of an archived story", "Grepthink 2.0", f"{BOARD}?view=backlog&task=t4"),
    ("story", "st1"): (
        "Instructor imports a roster",
        "Sprint 3 · 8 pts · Grepthink 2.0",
        f"{BOARD}?sprint={SP1}&story=st1",
    ),
    ("story", "st2"): (
        "Student searches the roster",
        "5 pts · Grepthink 2.0",
        f"{BOARD}?view=backlog&story=st2",
    ),
    ("story", "st5"): (
        "Export roster as CSV",
        "Sprint 3 · 3 pts · Grepthink 2.0",
        f"{BOARD}?sprint={SP1}&story=st5",
    ),
    ("story", "st9"): ("Old idea", "1 pts · Grepthink 2.0", f"{BOARD}?view=backlog&story=st9"),
    ("conversation", "c-dm"): ("Ashton Liu", "Direct message", "/app/messages/c-dm"),
    ("conversation", "c-ghost"): ("Direct message", "Direct message", "/app/messages/c-ghost"),
    ("conversation", "c-team"): ("Grepthink 2.0", "Team channel", "/app/messages/c-team"),
    ("conversation", "c-instr"): ("Grepthink 2.0", "Instructor channel", "/app/messages/c-instr"),
    ("class", ALPHA): ("CSE 115B", "Fall 2026", "/app/home"),
    # The class's list, not /app/assignments/<id>: the detail page reads the assignment's type,
    # project and dates from router state, which a link cannot carry.
    ("assignment", "a1"): ("TSR 3", "TSR · due Oct 12", "/app/assignments"),
    ("assignment", "a4"): ("Interest form", "Interest form · due Oct 20", "/app/assignments"),
    ("assignment", "a5"): ("Survey", "Assignment", "/app/assignments"),
}


def test_student_sees_own_work_and_class_only_in_two_waves(monkeypatch, waves):
    items, fake = index_for(monkeypatch, UID)

    # Nothing from Beta; not t3/t6/t7 or st3/st6/st7 (someone else's, or on a board UID cannot
    # open); not the draft a2. The archived st9 and its task t4 open in the backlog.
    assert summary(items) == EXPECTED_STUDENT
    assert by_id(items, S2)["same_project"] is True
    assert by_id(items, INSTR)["same_project"] is False
    assert by_id(items, S2)["keywords"] == ["aliu@ucsc.edu"]
    t1 = by_id(items, "t1")
    assert (t1["status"], t1["tags"], t1["points"], t1["project_id"], t1["updated_at"]) == (
        "in_progress",
        ["backend", "bug"],
        3,
        P1,
        "2026-10-06T00:00:00Z",
    )
    assert by_id(items, "t2")["tags"] is None
    assert by_id(items, "st1")["sprint"] == "Sprint 3"
    assert by_id(items, "c-team")["unread"] == 3
    assert by_id(items, "c-team")["last_message_at"] == "2026-10-08T17:00:00Z"
    assert by_id(items, "a1")["due_at"] == "2026-10-12"
    assert by_id(items, ALPHA)["class_id"] == ALPHA
    # Two concurrent waves, about two round trips of latency: every read ran inside one, and
    # none ran more reads than it had jobs.
    assert len(waves) == 2, waves
    assert all(ran <= jobs for jobs, ran in waves), waves
    assert fake.executes == sum(ran for _, ran in waves) <= 8, waves


def test_route_returns_the_index(client, monkeypatch):
    fake = world()
    monkeypatch.setattr("app.core.db.service_client", fake)
    headers = {"Authorization": f"Bearer {make_token(sub=NOBODY)}"}

    res = client.get("/api/search/index", headers=headers)

    assert res.status_code == 200
    body = res.json()
    assert [(i["type"], i["id"]) for i in body["items"]] == [("conversation", "c-old")]
    assert isinstance(body["generated_at"], str) and body["generated_at"]

    student = client.get(
        "/api/search/index", headers={"Authorization": f"Bearer {make_token(sub=UID)}"}
    )

    assert student.status_code == 200
    items = student.json()["items"]
    assert any(i["type"] == "task" for i in items)  # so the checks below are not vacuous
    assert all("sprint" not in i for i in items if i["type"] == "task")
    assert [(i["id"], key) for i in items for key, value in i.items() if value is None] == []


def test_the_index_is_rate_limited_per_signed_in_user():
    [rule] = limiter._route_limits["app.search.views.get_search_index"]
    assert str(rule.limit) == "60 per 1 minute"
    assert rule.key_func is views._search_rate_key


def test_one_users_searches_never_use_up_another_users_limit(client, monkeypatch):
    # On Vercel every caller arrives from the proxy's address, so a limit keyed by address would
    # be one bucket for everybody: one busy user would lock the rest out of search.
    monkeypatch.setattr("app.core.db.service_client", world())
    student = {"Authorization": f"Bearer {make_token(sub=UID)}"}
    classmate = {"Authorization": f"Bearer {make_token(sub=S2)}"}
    limiter.reset()
    try:
        for _ in range(60):
            assert client.get("/api/search/index", headers=student).status_code == 200
        assert client.get("/api/search/index", headers=student).status_code == 429
        assert client.get("/api/search/index", headers=classmate).status_code == 200
    finally:
        limiter.reset()


P2_BOARD = f"/app/projects/{P2}/board"

EXPECTED_TA_ASSIGNMENTS = {
    ("assignment", "a1"): ("TSR 3", "TSR · due Oct 12", "/app/ta-review/a1"),
    ("assignment", "a4"): ("Interest form", "Interest form · due Oct 20", "/app/ta-review"),
    ("assignment", "a5"): ("Survey", "Assignment", "/app/ta-review"),
}

EXPECTED_INSTRUCTOR_ASSIGNMENTS = {
    ("assignment", "a1"): ("TSR 3", "TSR · due Oct 12", "/app/modules/tsr/a1"),
    ("assignment", "a2"): ("Peer feedback", "Feedback · Draft", "/app/modules/feedback/a2"),
    ("assignment", "a4"): ("Interest form", "Interest form · due Oct 20", "/app/modules"),
    ("assignment", "a5"): ("Survey", "Assignment", "/app/modules"),
}


def only(items: list[dict], kind: str) -> dict:
    return {k: v for k, v in summary(items).items() if k[0] == kind}


def test_ta_gets_review_routes_and_no_drafts(monkeypatch):
    items, fake = index_for(monkeypatch, TA1)

    assert only(items, "assignment") == EXPECTED_TA_ASSIGNMENTS
    assert only(items, "class") == {("class", ALPHA): ("CSE 115B", "Fall 2026", "/app/home")}
    assert only(items, "person") == {
        ("person", UID): (
            "Tony Wu",
            "Student · CSE 115B",
            f"/app/messages/compose?to={UID}&name=Tony%20Wu",
        ),
        ("person", S2): (
            "Ashton Liu",
            "Student · CSE 115B",
            f"/app/messages/compose?to={S2}&name=Ashton%20Liu",
        ),
        ("person", INSTR): (
            "Richard Jullig",
            "Instructor · CSE 115B",
            f"/app/messages/compose?to={INSTR}&name=Richard%20Jullig",
        ),
    }
    assert set(only(items, "project")) == {("project", P1), ("project", P2)}
    # A TA opens every board in the class, P2's too, though not on that team; not t9 or st7,
    # whose board is in Beta.
    assert only(items, "task") == {
        ("task", "t8"): ("TA's own task", "Roster Radar", f"{P2_BOARD}?view=backlog&task=t8")
    }
    assert only(items, "story") == {
        ("story", "st6"): ("Old team's story", "Roster Radar", f"{P2_BOARD}?view=backlog&story=st6")
    }
    assert only(items, "conversation") == {}  # the stub has no inbox for TA1
    assert fake.executes <= 8


def test_instructor_gets_modules_drafts_and_the_dashboard(monkeypatch):
    items, fake = index_for(monkeypatch, INSTR)

    assert only(items, "assignment") == EXPECTED_INSTRUCTOR_ASSIGNMENTS
    assert only(items, "class") == {("class", ALPHA): ("CSE 115B", "Fall 2026", "/app/dashboard")}
    assert set(only(items, "person")) == {("person", UID), ("person", S2), ("person", TA1)}
    assert by_id(items, TA1)["subtitle"] == "TA · CSE 115B"
    assert set(only(items, "project")) == {("project", P1), ("project", P2)}
    # The owner opens every board in the class, P2's too, though not on that team.
    assert only(items, "task") == {
        ("task", "t10"): ("Instructor's task", "Roster Radar", f"{P2_BOARD}?view=backlog&task=t10")
    }
    assert only(items, "story") == {
        ("story", "st6"): ("Old team's story", "Roster Radar", f"{P2_BOARD}?view=backlog&story=st6")
    }
    assert fake.executes <= 8


def test_class_without_term_shows_its_description(monkeypatch):
    items, fake = index_for(monkeypatch, OTHER_INSTR)

    assert only(items, "class") == {("class", BETA): ("CSE 101", "Algorithms", "/app/dashboard")}
    assert only(items, "person") == {
        ("person", S3): (
            "Priya Raman",
            "Student · CSE 101",
            f"/app/messages/compose?to={S3}&name=Priya%20Raman",
        )
    }
    assert set(only(items, "project")) == {("project", P3)}
    assert fake.executes <= 8


def test_someone_without_an_account_is_not_among_the_people(monkeypatch):
    """The old GrepThink's people are in its classes, and nobody can message them."""
    old_person = "01d01d01-0001-8000-8000-000000000042"
    fake = world()
    monkeypatch.setattr("app.core.db.service_client", fake)
    fake.rows("profiles").append({**profile(old_person, "Olive", "Older", ""), "email": None})
    fake.rows("class_enrollments").append(
        {"id": "e-old", "class_id": ALPHA, "user_id": old_person, "enrollment_role": "student"}
    )

    people = {i["id"] for i in controller.build_index(UID)["items"] if i["type"] == "person"}

    assert people == {S2, INSTR, TA1}


@pytest.mark.parametrize("table", ["projects", "assignments"])
def test_every_row_of_the_callers_classes_is_indexed_past_the_row_limit(monkeypatch, table):
    """PostgREST answers 1,000 rows at most, and a professor's classes together can hold more."""
    fake = world()
    monkeypatch.setattr("app.core.db.service_client", fake)
    added = [f"more-{n:04}" for n in range(1050)]
    fake.rows(table).extend(
        {"id": row_id, "name": row_id, "Title": row_id, "class_id": ALPHA, "status": "publish"}
        for row_id in added
    )
    fake.max_rows = 1000

    items = controller.build_index(INSTR)["items"]

    kind = table.removesuffix("s")
    assert set(added) <= {i["id"] for i in items if i["type"] == kind}


def test_a_caller_in_no_class_keeps_only_their_conversations_after_one_wave(monkeypatch, waves):
    items, fake = index_for(monkeypatch, NOBODY)

    # The DM stays (the inbox does not depend on a shared class); nobody else can be reached.
    assert summary(items) == {
        ("conversation", "c-old"): ("Priya Raman", "Direct message", "/app/messages/c-old")
    }
    # build_index still calls fan_out a second time, but with no class or story ids every job
    # in it skips its read: all the round trips ran in the first wave.
    [(_, first), (_, second)] = waves
    assert second == 0, waves
    assert fake.executes == first <= 5, waves


def test_a_class_name_shared_by_two_classes_appears_once_in_a_subtitle():
    # Two quarters of one course carry the same name.
    def quarter(class_id: str, created_at: str) -> dict:
        return {
            "id": class_id,
            "name": "CSE 115A",
            "created_by": INSTR,
            "created_at": created_at,
            "owner": PROFILES[INSTR],
            "class_enrollments": [
                {"user_id": UID, "enrollment_role": "student", "profile": PROFILES[UID]},
                {"user_id": S2, "enrollment_role": "student", "profile": PROFILES[S2]},
            ],
        }

    classes = {
        c["id"]: c
        for c in (
            quarter("fall", "2026-09-20T00:00:00Z"),
            quarter("spring", "2026-03-30T00:00:00Z"),
        )
    }
    people = controller._people(UID, classes, [], set())

    assert {p["id"]: p["subtitle"] for p in people} == {
        INSTR: "Instructor · CSE 115A",
        S2: "Student · CSE 115A",
    }
