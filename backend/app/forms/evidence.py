"""What GrepThink already holds about a team, for the staff who review it: six sources, each a card on the
review form.

Who may: the class instructor and any class TA. Attendance is the instructor's and the team's Meeting TA's
alone; anyone else is told it is withheld, and it is not read for them.

Reading here writes nothing and records no event: the burnup comes from the rows, never from
``scrum.controller.get_board``, which saves a snapshot and records a view. A repository's token is never
selected.
"""

from __future__ import annotations

from collections import Counter
from uuid import UUID

from fastapi import HTTPException

from app.core import authz
from app.core.db import fan_out, get_client
from app.forms.blocks import SOURCES
from app.institutions.controller import institution_timezone
from app.scrum.burnup import default_unit, holds_unit
from app.scrum.controller import (
    burnup_totals,
    done_tasks,
    school_today,
    select_sprint,
    sprint_days,
)

#: 403: the caller is neither the class instructor nor a TA of the class.
STAFF_ONLY = "Only the instructor or a class TA can read this"
#: 422: a source that does not exist.
UNKNOWN_SOURCE = "Unknown evidence source"

WITHHELD = {"state": "withheld"}

_DOCUMENT = "id, kind, status, updated_at, finalized_at"


def _staff_project(client, user_id: str, project_id: UUID) -> dict:
    """The project with its class, once the caller is known to be the class's instructor or one of its TAs.

    Not ``scrum.board_access``: it answers "member" for staff who are on the team, and "staff" for a team's
    TA who is no longer a TA of the class."""
    project = authz.load_project(
        client,
        project_id,
        columns="id, class_id, assigned_ta_id, progress_unit",
        class_columns="created_by, institution_id",
    )
    if (
        not _is_instructor(project, user_id)
        and authz.get_enrollment_role(client, project["class_id"], user_id) != authz.ROLE_TA
    ):
        raise HTTPException(status_code=403, detail=STAFF_ONLY)
    return project


def _is_instructor(project: dict, user_id: str) -> bool:
    return str(project["classes"]["created_by"]) == str(user_id)


# ----------------------------------------------------------------- sources ----


def _document_out(document: dict | None) -> dict:
    if document is None:
        return {"state": "none", "updated_at": None, "finalized_at": None, "document_id": None}
    return {
        "state": "final" if document["status"] == "final" else "draft",
        "updated_at": document["updated_at"],
        "finalized_at": document["finalized_at"],
        "document_id": document["id"],
    }


def _sprint_report(client, project: dict) -> dict:
    """The report of the sprint that starts latest among those that have one."""
    sprints = (
        client.table("sprints")
        .select(f"name, starts_at, project_documents({_DOCUMENT})")
        .eq("project_id", project["id"])
        .order("starts_at")
        .execute()
    ).data or []
    reports = [
        (sprint["name"], document)
        for sprint in sprints
        for document in sprint["project_documents"]
        if document["kind"] == "sprint_report"
    ]
    name, document = reports[-1] if reports else (None, None)
    return {
        **_document_out(document),
        "sprint_name": name,
        "made": len(reports),
        "sprints": len(sprints),
    }


def _project_document(client, project: dict, kind: str) -> dict | None:
    rows = (
        client.table("project_documents")
        .select(f"{_DOCUMENT}, head_revision, finalized_revision")
        .eq("project_id", project["id"])
        .eq("kind", kind)
        .limit(1)
        .execute()
    ).data
    return rows[0] if rows else None


def _release_summary(client, project: dict) -> dict:
    return _document_out(_project_document(client, project, "release_summary"))


def _test_report(client, project: dict) -> dict:
    """The report, with how many of its scenarios passed: in the revision that was handed in, which is the
    one staff open, else in the latest. One that has not been run has not passed; when
    none has been run there is no result to give."""
    document = _project_document(client, project, "test_report")
    passed = total = None
    if document is not None:
        revisions = (
            client.table("project_document_revisions")
            .select("body")
            .eq("document_id", document["id"])
            .eq("number", document["finalized_revision"] or document["head_revision"])
            .limit(1)
            .execute()
        ).data
        scenarios = (revisions[0]["body"].get("scenarios") or []) if revisions else []
        results = [scenario.get("result") for scenario in scenarios]
        if any(results):
            passed, total = results.count("pass"), len(results)
    return {**_document_out(document), "tests_passed": passed, "tests_total": total}


def _burnup(client, project: dict) -> dict:
    """The sprint the board opens on, in the unit it opens in: its live values, and the days of it that were
    saved, as the board's chart takes them. The board goes on saving a day at each view after a sprint has
    ended: those are not the sprint's. One saved before hours were kept holds none (``holds_unit``)."""
    sprints = (
        client.table("sprints")
        .select(
            "id, name, starts_at, ends_at, "
            "user_stories(archived_at, tasks(points, estimate_hours, status)), "
            "sprint_burnup_days(day, scope_points, completed_points, scope_hours, completed_hours)"
        )
        .eq("project_id", project["id"])
        .order("starts_at")
        .execute()
    ).data or []
    today = school_today(institution_timezone(project["classes"]["institution_id"]))
    sprint = select_sprint(sprints, None, today)
    if sprint is None or sprint_days(sprint)[0] > today:
        return {
            "state": "none",
            "sprint": None,
            "unit": "hours",
            "done": 0,
            "total": 0,
            "days": [],
        }
    stories = [story for story in sprint["user_stories"] if not story["archived_at"]]
    totals = burnup_totals(stories, done_tasks(stories))
    unit = default_unit(totals, project["progress_unit"] or "points")
    live = totals.values()
    first, last = str(sprint["starts_at"]), str(sprint["ends_at"])  # ISO dates, which sort as text
    saved = sorted(
        (row for row in sprint["sprint_burnup_days"] if first <= str(row["day"]) <= last),
        key=lambda row: str(row["day"]),
    )
    return {
        "state": "data",
        "sprint": {key: sprint[key] for key in ("name", "starts_at", "ends_at")},
        "unit": unit,
        "done": live[f"completed_{unit}"],
        "total": live[f"scope_{unit}"],
        "days": [
            {
                "day": row["day"],
                "scope": row[f"scope_{unit}"],
                "completed": row[f"completed_{unit}"],
            }
            for row in saved
            if holds_unit(row, unit)
        ],
    }


def _attendance(client, project: dict) -> dict:
    """The weekly TA meetings that have a mark, and each current member's marks. One read, unpaged:
    a team has a few hundred marks at most in a term."""
    found = (
        client.table("projects")
        .select(
            "project_members(user_id), "
            "attendance(user_id, status, week_number, meeting_id, meetings(kind, cadence))"
        )
        .eq("id", project["id"])
        .limit(1)
        .execute()
    ).data
    row = found[0] if found else {"project_members": [], "attendance": []}
    marks = [
        mark
        for mark in row["attendance"]
        if mark["meetings"]  # a mark from before marks named their meeting
        and mark["meetings"]["kind"] == "ta_meeting"
        and mark["meetings"]["cadence"] == "weekly"
    ]
    if not marks:
        return {"state": "none", "meetings": 0, "by_member": []}
    counts = Counter((str(mark["user_id"]), mark["status"]) for mark in marks)
    members = sorted(str(m["user_id"]) for m in row["project_members"] if m["user_id"])
    return {
        "state": "data",
        "meetings": len({(str(mark["meeting_id"]), mark["week_number"]) for mark in marks}),
        "by_member": [
            {
                "user_id": member,
                **{status: counts[member, status] for status in ("present", "late", "absent")},
            }
            for member in members
        ],
    }


def _repositories(client, project: dict) -> dict:
    rows = (
        client.table("scrum_repos")
        .select("repo_url, provider")
        .eq("project_id", project["id"])
        .order("created_at")
        .execute()
    ).data or []
    return {"state": "data" if rows else "none", "repos": rows}


_READERS = {
    "sprint_report": _sprint_report,
    "release_summary": _release_summary,
    "test_report": _test_report,
    "burnup": _burnup,
    "attendance": _attendance,
    "repositories": _repositories,
}


def get_evidence(user_id: str, project_id: UUID, sources: list[str]) -> dict:
    """``{source: what GrepThink holds}`` for each of ``sources``, read at once; nothing else is read."""
    if not set(sources) <= set(SOURCES):
        raise HTTPException(status_code=422, detail=UNKNOWN_SOURCE)
    client = get_client()
    project = _staff_project(client, user_id, project_id)
    sees_attendance = _is_instructor(project, user_id) or (
        str(project["assigned_ta_id"]) == str(user_id)
    )
    withheld = {"attendance"} if not sees_attendance else set()
    reads = fan_out(
        {
            source: lambda read=_READERS[source]: read(client, project)
            for source in sources
            if source not in withheld
        }
    )
    return {
        "evidence": {
            source: dict(WITHHELD) if source in withheld else reads[source] for source in sources
        }
    }
