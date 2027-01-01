"""
Assignment business logic
"""

import datetime
import logging
from uuid import UUID
from zoneinfo import ZoneInfo

from fastapi import HTTPException

from app.assignments import deadlines, text_checks
from app.core import authz, events
from app.core.db import fan_out, get_client, paged
from app.database.client import (
    retry_on_disconnect,
)
from app.forms import blocks as form_blocks
from app.institutions.controller import institution_timezone
from app.notifications import controller as notifications
from app.tsr.scrum_master import NOT_TSR_SCRUM_MASTER, TERMS_EMBED, tsr_bounds, tsr_scrum_master
from app.utils.profiles import PROFILE_SELECT, profile_display_name, profile_name

logger = logging.getLogger(__name__)
ALLOWED_ASSIGNMENT_TYPES = {"tsr", "interest_form", "feedback", "custom"}
#: An assignment whose questions are a form (``app.forms``), one ``forms`` row per assignment.
CUSTOM_TYPE = "custom"

DEADLINE_PASSED = "The deadline has passed; set a late-submission window instead"
DEADLINE_PASSED_UNPUBLISH = "The deadline has passed; the assignment can no longer be unpublished"
ACCEPT_UNTIL_BEFORE_DEADLINE = "accept_until must be after the deadline"
NO_DEADLINE_TO_EXTEND = "This assignment has no deadline"
ASSIGNMENT_CLOSED = "This assignment is closed"
ASSIGNMENT_NOT_OPEN = "This assignment is not open yet"
#: 403: a TA (with the class's late-window permission) on an assignment that is not a TSR.
TA_LATE_WINDOW_TSR_ONLY = "TAs may change the late window of TSR assignments only"
#: 400: the late-window route on a draft.
LATE_WINDOW_NEEDS_PUBLISHED = "Only a published assignment can take a late window"
#: 400: an ``accept_until`` whose UTC time falls outside the years 1 to 9999.
ACCEPT_UNTIL_OUT_OF_RANGE = "accept_until is out of range"

#: 400: a custom form is created as a draft, and published once its form is.
CUSTOM_CREATED_AS_DRAFT = "A custom form is published from its form"
CUSTOM_NEEDS_PUBLISHED_FORM = "Publish the form first"
#: 400: an assignment's type never changes to or from ``custom``.
CUSTOM_STAYS_CUSTOM = "A custom form cannot become another type"
NOT_A_CUSTOM_FORM = "This assignment cannot become a custom form"

#: What a controller must select from ``assignments`` to run ``_require_window_open``.
WINDOW_COLUMNS = "open_date, due_at, accept_until"


def _require_window_open(assignment: dict, institution_id) -> None:
    """403 unless now is inside the assignment's submission window.

    The window opens at the start of ``open_date`` in the school's zone and closes at
    ``accept_until`` when set, else at ``due_at``. An assignment without those bounds never
    closes (legacy rows, drafts without dates).
    """
    tz = institution_timezone(institution_id)
    now = deadlines.now_utc()
    open_date = assignment.get("open_date")
    opens = deadlines.opens_at(datetime.date.fromisoformat(open_date) if open_date else None, tz)
    if opens is not None and now < opens:
        raise HTTPException(status_code=403, detail=ASSIGNMENT_NOT_OPEN)
    if not deadlines.is_open(
        now,
        opens=opens,
        due_at=deadlines.parse_ts(assignment.get("due_at")),
        accept_until=deadlines.parse_ts(assignment.get("accept_until")),
    ):
        raise HTTPException(status_code=403, detail=ASSIGNMENT_CLOSED)


def submission_window(assignment: dict) -> dict:
    """The assignment's window as a student's page gets it. Needs the columns it names."""
    return {
        key: assignment.get(key) for key in ("open_date", "close_date", "due_at", "accept_until")
    }


def _require_class_instructor(user_id: str, class_id: str) -> dict:
    """The class row (id, created_by, institution_id). 404 if the class does not exist, 403
    unless the user is its instructor."""
    return authz.require_class_instructor(
        get_client(), user_id, class_id, columns="id, created_by, institution_id"
    )


def _tsr_overview_scope(
    user_id: str,
    class_row: dict | None,
    enrollment_role: str | None,
    projects: list[dict],
    *,
    detail: str = "You do not have access to this assignment's TSR responses",
) -> set[str] | None:
    """Which of these projects of the class have TSR responses the caller may read: the one rule
    for the overview, a team's own route and the check of answers.

    ``None`` means every project (the class instructor). A TA
    (``class_enrollments.enrollment_role == 'ta'``) sees the teams they are the
    assigned TA of (``projects.assigned_ta_id`` — the one operational TA who runs
    meetings, takes attendance and reviews TSRs): a set, empty when they have none here, which
    refuses nobody by itself. Anyone else gets a 403 with ``detail``, and a
    missing class a 404. Pure: callers load the rows (concurrently).
    """
    if not class_row:
        raise HTTPException(status_code=404, detail=authz.CLASS_NOT_FOUND)
    if str(class_row.get("created_by")) == str(user_id):
        return None
    if enrollment_role != authz.ROLE_TA:
        raise HTTPException(status_code=403, detail=detail)
    return {str(p["id"]) for p in projects if str(p.get("assigned_ta_id")) == str(user_id)}


def create_assignment(
    user_id: str,
    class_id: UUID,
    title: str,
    open_date: datetime.date,
    close_date: datetime.date,
    status: str,
    assignment_type: str | None = None,
) -> dict:
    """
    Create a new assignment for a class (the class instructor only).

    Uses the assignments.class_id FK column to link the assignment to its class.

    Returns the created assignment row, whose ``due_at`` is the first instant after
    ``close_date`` in the school's zone. A custom form can only be created as a draft (400).
    """
    cls = _require_class_instructor(user_id, str(class_id))

    if assignment_type == CUSTOM_TYPE and status == "publish":
        raise HTTPException(status_code=400, detail=CUSTOM_CREATED_AS_DRAFT)
    if open_date > close_date:
        raise HTTPException(status_code=400, detail="open_date must be on or before close_date")

    try:
        assignment_data = {
            "Title": title,
            "open_date": open_date.isoformat(),
            "close_date": close_date.isoformat(),
            "status": status,
            "class_id": str(class_id),
        }
        due_at = deadlines.due_at_for(close_date, institution_timezone(cls.get("institution_id")))
        assignment_data["due_at"] = due_at.isoformat() if due_at else None
        if assignment_type is not None:
            normalized_type = assignment_type.strip().lower()
            if normalized_type not in ALLOWED_ASSIGNMENT_TYPES:
                raise HTTPException(
                    status_code=400,
                    detail="assignment_type must be one of: tsr, interest_form, feedback, custom",
                )
            assignment_data["assignment_type"] = normalized_type

        result = get_client().table("assignments").insert(assignment_data).execute()
        if not result.data:
            raise HTTPException(status_code=500, detail="Failed to create assignment")

        logger.info(
            "Assignment created | assignment_id=%s class_id=%s title=%r type=%s created_by=%s",
            result.data[0].get("id"),
            class_id,
            title,
            assignment_type,
            user_id,
        )
        return result.data[0]
    except HTTPException:
        raise
    except Exception:
        logger.exception(
            "Error creating assignment | class_id=%s title=%r user_id=%s",
            class_id,
            title,
            user_id,
        )
        raise HTTPException(status_code=500, detail="Failed to create assignment")


def _serialize_tsr_entry(row: dict, profile_map: dict) -> dict:
    """Build the canonical TSR entry shape from a row + profile lookup map.

    Always includes tsr_id, evaluator_id, evaluator_name, evaluatee_name,
    percent_contribution, positive_feedback, constructive_feedback, and
    Scrum Master fields, plus submitted_at (the row's created_at) and
    updated_at; every caller's rows include both columns.
    """
    evaluator_profile = profile_map.get(row["evaluator_id"], {})
    evaluatee_profile = profile_map.get(row["evaluatee_id"], {})
    entry = {
        "tsr_id": row["id"],
        "evaluator_id": row["evaluator_id"],
        "evaluatee_id": row["evaluatee_id"],
        "project_id": row.get("project_id"),
        "evaluator_name": profile_display_name(evaluator_profile),
        "evaluatee_name": profile_display_name(evaluatee_profile),
        "percent_contribution": row["percent_contribution"],
        "positive_feedback": row["positive_feedback"],
        "constructive_feedback": row.get("constructive_feedback") or "",
        "scrum_master_tickets": row.get("scrum_master_tickets") or "",
        "scrum_master_assessment": row.get("scrum_master_assessment") or "",
        "scrum_master_notes": row.get("scrum_master_notes") or "",
        "submitted_at": row.get("created_at"),
        "updated_at": row.get("updated_at"),
    }
    return entry


def _latest_tsr_rows(rows: list) -> list:
    """Keep one row per (evaluator, evaluatee, project); prefer newest created_at."""
    best: dict[tuple, dict] = {}
    for row in rows:
        key = (row.get("evaluator_id"), row.get("evaluatee_id"), row.get("project_id"))
        if not key[0] or not key[1]:
            continue
        prev = best.get(key)
        if not prev or (row.get("created_at") or "") >= (prev.get("created_at") or ""):
            best[key] = row
    return list(best.values())


_TSR_COLUMNS = (
    "id, evaluator_id, evaluatee_id, project_id, percent_contribution, "
    "positive_feedback, constructive_feedback, scrum_master_tickets, "
    "scrum_master_assessment, scrum_master_notes, created_at, updated_at"
)


def _tsr_rows_for_assignment(client, assignment_id: str) -> list:
    """The latest TSR row per (evaluator, evaluatee, project) for an assignment.

    Paged by ``id``, so a TSR past PostgREST's row cap is read whole: one request per
    1,000 rows.
    """
    return _latest_tsr_rows(
        paged(
            lambda count: (
                client.table("TSRs")
                .select(_TSR_COLUMNS, count=count)
                .eq("assignment_id", assignment_id)
                .order("id")
            )
        )
    )


def _members_due(
    members: list[dict], due_at: datetime.datetime | None, submitted: set[str]
) -> list[str]:
    """The team members a TSR expects a submission from, in first-seen order.

    A member counts when they joined the team (``created_at``) at or before ``due_at``, or
    when they submitted it. Without a ``due_at`` every member counts. A student listed twice
    counts once, from their first join; a row without a user counts for nothing.
    """
    joined: dict[str, datetime.datetime | None] = {}
    for member in members:
        uid = member.get("user_id")
        if not uid:
            continue
        at = deadlines.parse_ts(member.get("created_at"))
        # The first join wins; a row without a join time always counts.
        first = joined.get(uid, at)
        joined[uid] = None if first is None or at is None else min(first, at)
    return [
        uid
        for uid, at in joined.items()
        if due_at is None or at is None or at <= due_at or uid in submitted
    ]


def _people_in(rows: list) -> set[str]:
    """Every evaluator and evaluatee id mentioned by these TSR rows."""
    return {r["evaluator_id"] for r in rows if r.get("evaluator_id")} | {
        r["evaluatee_id"] for r in rows if r.get("evaluatee_id")
    }


def _profiles_by_id(client, user_ids) -> dict:
    """``{id: profile}`` (PROFILE_SELECT columns) — one round trip, none for no ids."""
    ids = sorted({str(u) for u in user_ids if u})
    if not ids:
        return {}
    rows = (client.table("profiles").select(PROFILE_SELECT).in_("id", ids).execute()).data or []
    return {p["id"]: p for p in rows}


def _fetch_tsr_entries(client, assignment_id: str) -> list:
    """
    Return TSR data for all submissions linked to a given assignment_id.

    Each entry always includes tsr_id, evaluator_id, evaluator_name,
    evaluatee_name, percent_contribution, and positive_feedback.
    constructive_feedback and Scrum Master fields are always included.

    Because every project member evaluates every other member independently,
    multiple entries can exist for the same evaluatee (one per evaluator).
    evaluator_id is included so callers can identify their own submission
    when using the update endpoint.
    """
    rows = _tsr_rows_for_assignment(client, assignment_id)
    if not rows:
        return []
    profile_map = _profiles_by_id(client, _people_in(rows))
    return [_serialize_tsr_entry(row, profile_map) for row in rows]


# A late window is ``accept_until``: the time until which an assignment still takes submissions
# after its deadline (``due_at``). Two routes write it: PATCH /api/assignments/{id} for the class
# instructor, and PUT /api/assignments/{id}/late-window for the instructor or a TA with the
# class's late-window permission. Both go through the helpers below, so they validate, record and
# notify the same way.


def _as_utc(value: datetime.datetime) -> datetime.datetime:
    """``value`` as an aware UTC datetime; a naive value is read as UTC.

    400 ``ACCEPT_UNTIL_OUT_OF_RANGE`` when its UTC time falls outside the years 1 to 9999, which an
    offset can cause at either end (11 PM on 9999-12-31 at UTC-8 is in the year 10000 in UTC).
    """
    if value.tzinfo is None:
        value = value.replace(tzinfo=datetime.UTC)
    try:
        return value.astimezone(datetime.UTC)
    except (OverflowError, ValueError):
        raise HTTPException(status_code=400, detail=ACCEPT_UNTIL_OUT_OF_RANGE) from None


def _validate_late_window(
    accept_until: datetime.datetime, due_at: datetime.datetime | None
) -> None:
    """400 unless ``accept_until`` can end a late window on a deadline at ``due_at``: there must
    be a deadline (``NO_DEADLINE_TO_EXTEND``), and the window must end after it
    (``ACCEPT_UNTIL_BEFORE_DEADLINE``)."""
    if due_at is None:
        raise HTTPException(status_code=400, detail=NO_DEADLINE_TO_EXTEND)
    if accept_until <= due_at:
        raise HTTPException(status_code=400, detail=ACCEPT_UNTIL_BEFORE_DEADLINE)


def _record_reopening(
    actor_id: str,
    assignment: dict,
    accept_until_iso: str,
    due_at: datetime.datetime | None,
    now: datetime.datetime,
) -> None:
    """Record ``assignment_reopened`` for a late window set or moved on ``assignment`` (the row as
    written): who, the class, the assignment, the window's end, and whether the deadline
    ``due_at`` had already passed at ``now``. ``due_at`` is the deadline as it stood before the
    request, so a request that also moves the deadline is judged by the one in force when it
    came in."""
    events.record(
        "assignment_reopened",
        actor_id=actor_id,
        class_id=assignment["class_id"],
        meta={
            "assignment_id": assignment["id"],
            "accept_until": accept_until_iso,
            "after_deadline": due_at is not None and now >= due_at,
        },
    )


def _notify_late_window_opened(client, assignment: dict, institution_id) -> None:
    """Tell the class's students that ``assignment``'s late window opened or now ends later, with
    its end in the school's zone: the students who have not submitted a TSR; for other assignment
    types, every student. ``assignment`` is the row as written, with its new ``accept_until``.

    The recipients are the class's ``student`` enrollments, less, for a TSR assignment, everyone
    with a TSR row as its evaluator; TAs and the instructor are never told. Two reads side by side
    (one for an assignment of another type), then one insert, and none when nobody is left.
    Best effort: the window is already written, so a failure is logged with ids and never raised.
    """
    class_id = str(assignment["class_id"])
    try:
        jobs = {
            "students": lambda: (
                (
                    client.table("class_enrollments")
                    .select("user_id")
                    .eq("class_id", class_id)
                    .eq("enrollment_role", authz.ROLE_STUDENT)
                    .execute()
                ).data
                or []
            )
        }
        if assignment.get("assignment_type") == "tsr":
            jobs["submitted"] = lambda: (
                (
                    client.table("TSRs")
                    .select("evaluator_id")
                    .eq("assignment_id", str(assignment["id"]))
                    .execute()
                ).data
                or []
            )
        reads = fan_out(jobs)
        submitted = {
            str(r["evaluator_id"]) for r in reads.get("submitted", []) if r.get("evaluator_id")
        }
        recipient_ids = list(
            dict.fromkeys(
                str(r["user_id"])
                for r in reads["students"]
                if r.get("user_id") and str(r["user_id"]) not in submitted
            )
        )
        if not recipient_ids:
            return
        notifications.notify_late_window_opened(
            recipient_ids=recipient_ids,
            class_id=class_id,
            assignment_title=assignment.get("Title") or "",
            accept_until=deadlines.parse_ts(assignment["accept_until"]),
            tz=institution_timezone(institution_id),
        )
    except Exception as exc:
        logger.warning(
            "Late-window notice failed | assignment_id=%s class_id=%s error=%s",
            assignment.get("id"),
            class_id,
            type(exc).__name__,
        )


def _after_late_window_set(
    client,
    actor_id: str,
    row: dict,
    accept_until: datetime.datetime,
    *,
    previous: datetime.datetime | None,
    due_at: datetime.datetime | None,
    now: datetime.datetime,
    institution_id,
) -> None:
    """What follows writing a new late window, ``accept_until``, on ``row`` (the assignment as
    written), for both routes that write one.

    The ``assignment_reopened`` event is always recorded (``due_at``: the deadline before the
    request). The students are told only on a published assignment, and only when the window
    opened (``previous``, the window before the request, is ``None``) or now ends later. Students
    cannot see a draft, and a shortened window tells nobody: their page already shows its new end.
    """
    _record_reopening(actor_id, row, accept_until.isoformat(), due_at, now)
    if row.get("status") == "publish" and (previous is None or accept_until > previous):
        _notify_late_window_opened(client, row, institution_id)


def _require_same_kind(assignment: dict, assignment_type: str | None) -> None:
    """400 when ``assignment_type`` would turn a custom form into another type, or the other way."""
    if assignment_type is None or assignment_type == assignment.get("assignment_type"):
        return
    if assignment.get("assignment_type") == CUSTOM_TYPE:
        raise HTTPException(status_code=400, detail=CUSTOM_STAYS_CUSTOM)
    if assignment_type == CUSTOM_TYPE:
        raise HTTPException(status_code=400, detail=NOT_A_CUSTOM_FORM)


def _forms_in_use(client, assignment_ids: list) -> dict[str, dict]:
    """``{assignment id: its form's assignment_id, filled_in_by and published_version}``, for the custom
    assignments among them that have a form."""
    rows = (
        client.table("forms")
        .select("assignment_id, filled_in_by, published_version")
        .in_("assignment_id", [str(aid) for aid in assignment_ids])
        .execute()
    ).data or []
    return {str(row["assignment_id"]): row for row in rows}


def _is_published(form: dict | None) -> bool:
    return form is not None and form["published_version"] is not None


def update_assignment(
    user_id: str,
    assignment_id: UUID,
    title: str | None,
    open_date: datetime.date | None,
    close_date: datetime.date | None,
    status: str | None,
    assignment_type: str | None = None,
    accept_until: datetime.datetime | None = None,
    clear_accept_until: bool = False,
) -> dict:
    """
    Edit an existing assignment's title, dates, or status (the class instructor only).

    Before the deadline (``due_at``) a new ``close_date`` reschedules it and ``due_at`` follows;
    once a published assignment's deadline has passed, moving ``close_date`` or unpublishing it is
    refused (400) and ``accept_until`` sets a late-submission window instead, recorded as an
    ``assignment_reopened`` event. On a published assignment, opening the window or making it end
    later notifies (``late_window_opened``) the students who have not submitted a TSR; for other
    assignment types, every student. Shortening it notifies nobody. Re-sending an unchanged
    ``close_date`` or ``accept_until`` changes nothing.

    A custom form is published only once its form has a published version, and no assignment changes
    its type to or from ``custom`` (400).

    Only the instructor who owns the class the assignment belongs to may edit it.
    Returns the updated assignment row. If the assignment type is 'tsr', a
    'tsrs' key is also included containing all linked TSR submissions with
    evaluatee_name, percent_contribution, constructive_feedback, and positive_feedback (always present)
    plus Scrum Master fields.
    """
    try:
        client = get_client()

        assignment_result = (
            client.table("assignments").select("*").eq("id", str(assignment_id)).execute()
        )
        if not assignment_result.data:
            raise HTTPException(status_code=404, detail="Assignment not found")

        assignment = assignment_result.data[0]
        cls = _require_class_instructor(user_id, assignment.get("class_id"))
        _require_same_kind(assignment, assignment_type)
        if status == "publish" and assignment.get("assignment_type") == CUSTOM_TYPE:
            aid = str(assignment_id)
            if not _is_published(_forms_in_use(client, [aid]).get(aid)):
                raise HTTPException(status_code=400, detail=CUSTOM_NEEDS_PUBLISHED_FORM)

        updates: dict = {}
        if title is not None:
            updates["Title"] = title
        if open_date is not None:
            updates["open_date"] = open_date.isoformat()
        now = deadlines.now_utc()
        current_due_at = deadlines.parse_ts(assignment.get("due_at"))
        current_accept_until = deadlines.parse_ts(assignment.get("accept_until"))
        # Only a published deadline is frozen: a draft is invisible to students, so moving its
        # date rewrites nothing anyone could have submitted against.
        deadline_passed = (
            assignment.get("status") == "publish"
            and current_due_at is not None
            and now >= current_due_at
        )
        if status == "draft" and deadline_passed:
            # Unpublish → move → republish would rewrite a frozen deadline with no event. Deleting
            # the assignment is still how an instructor removes it from view.
            raise HTTPException(status_code=400, detail=DEADLINE_PASSED_UNPUBLISH)
        if accept_until is not None:
            accept_until = _as_utc(accept_until)
            if accept_until == current_accept_until:
                # The editor re-sends the window it loaded; an unchanged value is as if absent
                # (so it is neither re-validated nor recorded as a reopening).
                accept_until = None
        # The deadline every later check compares against: the new one when this request moves it.
        effective_due_at = current_due_at
        if close_date is not None and close_date.isoformat() != assignment.get("close_date"):
            if deadline_passed:
                raise HTTPException(status_code=400, detail=DEADLINE_PASSED)
            updates["close_date"] = close_date.isoformat()
            tz = institution_timezone(cls.get("institution_id"))
            effective_due_at = deadlines.due_at_for(close_date, tz)
            updates["due_at"] = effective_due_at.isoformat() if effective_due_at else None
            # A late window the new deadline has reached or passed would close the assignment
            # before its deadline: drop it (unless this request also sets a new one, checked below).
            if (
                accept_until is None
                and current_accept_until is not None
                and effective_due_at is not None
                and current_accept_until <= effective_due_at
            ):
                updates["accept_until"] = None
        reopened = False
        if accept_until is not None:
            _validate_late_window(accept_until, effective_due_at)
            updates["accept_until"] = accept_until.isoformat()
            reopened = True
        elif clear_accept_until and current_accept_until is not None:
            updates["accept_until"] = None
        if status is not None:
            updates["status"] = status
        if assignment_type is not None:
            updates["assignment_type"] = assignment_type

        if updates:
            effective_open = open_date or (
                datetime.date.fromisoformat(assignment["open_date"])
                if assignment.get("open_date")
                else None
            )
            close_iso = updates.get("close_date") or assignment.get("close_date")
            effective_close = datetime.date.fromisoformat(close_iso) if close_iso else None
            if effective_open and effective_close and effective_open > effective_close:
                raise HTTPException(
                    status_code=400, detail="open_date must be on or before close_date"
                )

            result = (
                client.table("assignments").update(updates).eq("id", str(assignment_id)).execute()
            )
            if not result.data:
                raise HTTPException(status_code=500, detail="Failed to update assignment")
            assignment = result.data[0]
            if reopened:
                _after_late_window_set(
                    client,
                    user_id,
                    assignment,
                    accept_until,
                    previous=current_accept_until,
                    due_at=current_due_at,
                    now=now,
                    institution_id=cls.get("institution_id"),
                )

        effective_type = assignment_type or assignment.get("assignment_type")
        if effective_type == "tsr":
            assignment["tsrs"] = _fetch_tsr_entries(client, str(assignment_id))

        if updates:
            logger.info(
                "Assignment updated | assignment_id=%s user_id=%s fields=%s",
                assignment_id,
                user_id,
                list(updates.keys()),
            )
        return assignment
    except HTTPException:
        raise
    except Exception:
        logger.exception(
            "Error updating assignment | assignment_id=%s user_id=%s",
            assignment_id,
            user_id,
        )
        raise HTTPException(status_code=500, detail="Failed to update assignment")


def set_late_window(
    user_id: str, assignment_id: UUID, accept_until: datetime.datetime | None
) -> dict:
    """Set, move or remove an assignment's late window (``accept_until``).

    Who can call: the class instructor, on any published assignment of the class; a TA of the
    class whose enrollment carries ``can_extend_deadlines``, on its published TSR assignments.
    Nobody may change anything else about the assignment here.

    A time sets or moves the window. It must be after the deadline (``due_at``), and a time
    without an offset is read as UTC. The write is recorded as ``assignment_reopened``. Opening the
    window or making it end later notifies the students who have not submitted a TSR; for other
    assignment types, every student. Shortening it notifies nobody. ``None`` removes the window,
    recorded as ``late_window_removed`` and told to nobody. Re-sending the current window, or
    removing a window that is not there, writes nothing.

    Returns the assignment row as it now stands (without the ``tsrs`` that PATCH adds).

    Raises: 404 for a missing assignment or class; 403 ``authz.NOT_LATE_WINDOW_EDITOR`` for anyone
    without the permission, ``TA_LATE_WINDOW_TSR_ONLY`` for a TA on another type of assignment;
    400 ``LATE_WINDOW_NEEDS_PUBLISHED`` for a draft, ``ACCEPT_UNTIL_OUT_OF_RANGE``,
    ``NO_DEADLINE_TO_EXTEND`` or ``ACCEPT_UNTIL_BEFORE_DEADLINE`` for a window that cannot be.
    """
    try:
        client = get_client()
        found = client.table("assignments").select("*").eq("id", str(assignment_id)).execute()
        if not found.data:
            raise HTTPException(status_code=404, detail="Assignment not found")
        assignment = found.data[0]
        cls = authz.require_late_window_access(
            client, user_id, assignment["class_id"], columns="id, created_by, institution_id"
        )
        is_instructor = str(cls["created_by"]) == str(user_id)
        if not is_instructor and assignment.get("assignment_type") != "tsr":
            raise HTTPException(status_code=403, detail=TA_LATE_WINDOW_TSR_ONLY)
        if assignment.get("status") != "publish":
            raise HTTPException(status_code=400, detail=LATE_WINDOW_NEEDS_PUBLISHED)

        current = deadlines.parse_ts(assignment.get("accept_until"))
        if accept_until is None:
            if current is None:
                return assignment
            result = (
                client.table("assignments")
                .update({"accept_until": None})
                .eq("id", str(assignment_id))
                .execute()
            )
            if not result.data:
                raise HTTPException(status_code=500, detail="Failed to set the late window")
            events.record(
                "late_window_removed",
                actor_id=user_id,
                class_id=assignment["class_id"],
                meta={"assignment_id": str(assignment_id)},
            )
            logger.info(
                "Late window removed | assignment_id=%s class_id=%s user_id=%s",
                assignment_id,
                assignment["class_id"],
                user_id,
            )
            return result.data[0]

        accept_until = _as_utc(accept_until)
        if accept_until == current:
            return assignment
        # This route never moves the deadline: the row's due_at stands before and after the write.
        due_at = deadlines.parse_ts(assignment.get("due_at"))
        _validate_late_window(accept_until, due_at)
        now = deadlines.now_utc()
        result = (
            client.table("assignments")
            .update({"accept_until": accept_until.isoformat()})
            .eq("id", str(assignment_id))
            .execute()
        )
        if not result.data:
            raise HTTPException(status_code=500, detail="Failed to set the late window")
        row = result.data[0]
        _after_late_window_set(
            client,
            user_id,
            row,
            accept_until,
            previous=current,
            due_at=due_at,
            now=now,
            institution_id=cls.get("institution_id"),
        )
        logger.info(
            "Late window set | assignment_id=%s class_id=%s user_id=%s",
            assignment_id,
            row.get("class_id"),
            user_id,
        )
        return row
    except HTTPException:
        raise
    except Exception:
        logger.exception(
            "Error setting the late window | assignment_id=%s user_id=%s",
            assignment_id,
            user_id,
        )
        raise HTTPException(status_code=500, detail="Failed to set the late window")


def delete_assignment(user_id: str, assignment_id: UUID) -> None:
    """Delete an assignment (instructor who owns the class only)."""
    try:
        client = get_client()
        assignment_result = (
            client.table("assignments")
            .select("id, class_id")
            .eq("id", str(assignment_id))
            .execute()
        )
        if not assignment_result.data:
            raise HTTPException(status_code=404, detail="Assignment not found")
        _require_class_instructor(user_id, assignment_result.data[0]["class_id"])
        client.table("assignments").delete().eq("id", str(assignment_id)).execute()
        logger.info("Assignment deleted | assignment_id=%s user_id=%s", assignment_id, user_id)
    except HTTPException:
        raise
    except Exception:
        logger.exception(
            "Error deleting assignment | assignment_id=%s user_id=%s", assignment_id, user_id
        )
        raise HTTPException(status_code=500, detail="Failed to delete assignment")


#: The counts ``tsr_submission_stats`` answers for each TSR, by the field the list gives them.
_TSR_STAT_FIELDS = (
    "teams_total",
    "teams_complete",
    "teams_partial",
    "students_total",
    "students_submitted",
)


def _apply_tsr_stats(assignments: list, stats_rows: list) -> None:
    """Attach the TSR submission counts to each TSR assignment.

    ``stats_rows`` are ``tsr_submission_stats`` rows, one per TSR: teams counted, complete and
    partial, students counted and submitted, and ``has_responses`` (``has_tsr_responses`` here).
    A TSR the function answered no row for gets zeros and ``False``.
    """
    by_id = {str(row.get("assignment_id")): row for row in stats_rows}
    for assignment in assignments:
        if assignment.get("assignment_type") != "tsr":
            continue
        row = by_id.get(str(assignment["id"]), {})
        for field in _TSR_STAT_FIELDS:
            assignment[field] = int(row.get(field) or 0)
        assignment["has_tsr_responses"] = bool(row.get("has_responses"))


def _feedback_people_jobs(client, class_id: str) -> dict:
    """The two reads ``_feedback_people`` takes, for a ``fan_out``."""
    return {
        "enrolled": lambda: paged(
            lambda count: (
                client.table("class_enrollments")
                .select("id, user_id, enrollment_role", count=count)
                .eq("class_id", class_id)
                .order("id")
            )
        ),
        "dropped": lambda: paged(
            lambda count: (
                client.table("roster_entries")
                .select("id, matched_profile_id", count=count)
                .eq("course_id", class_id)
                .eq("status", "dropped")
                .order("id")
            )
        ),
    }


def _feedback_people(reads: dict) -> dict[str, str]:
    """``{user id: "student" | "ta" | "dropped"}`` for everyone enrolled in the class.

    A feedback form counts the ``student`` ones, the people a deadline reminder goes to
    (``app.outbox.reminders``): a TA may answer too, and a student the roster marks dropped keeps
    their enrollment, but neither is counted or missing."""
    dropped = {
        str(row["matched_profile_id"]) for row in reads["dropped"] if row.get("matched_profile_id")
    }
    return {
        str(row["user_id"]): "ta"
        if row["enrollment_role"] == authz.ROLE_TA
        else "dropped"
        if str(row["user_id"]) in dropped
        else "student"
        for row in reads["enrolled"]
        if row.get("user_id")
    }


def _apply_feedback_stats(assignments: list, people: dict[str, str], submissions: list) -> None:
    """Attach feedback_submitted / feedback_total (of ``_feedback_people``, the students) and
    has_feedback_responses (anyone's, a TA's too) to feedback assignments."""
    students = {user_id for user_id, kind in people.items() if kind == "student"}
    answered_by: dict[str, set[str]] = {}
    for row in submissions:
        answered_by.setdefault(str(row["assignment_id"]), set()).add(str(row["student_id"]))
    for assignment in assignments:
        if assignment.get("assignment_type") != "feedback":
            continue
        answered = answered_by.get(str(assignment["id"]), set())
        assignment["feedback_submitted"] = len(answered & students)
        assignment["feedback_total"] = len(students)
        assignment["has_feedback_responses"] = bool(answered)


def class_students_and_teams(client, class_id: str) -> dict:
    """``{"students": {id: profile}, "teams": [{id, name, project_members: [{user_id}]}]}`` of the class,
    in one read. The students are its ``student`` enrollments: never a TA, nor the instructor."""
    rows = (
        client.table("classes")
        .select(
            "id, class_enrollments!class_enrollments_class_id_fkey(user_id, enrollment_role, "
            f"profile:profiles!class_enrollments_user_id_fkey({PROFILE_SELECT})), "
            "projects(id, name, project_members(user_id))"
        )
        .eq("id", str(class_id))
        .limit(1)
        .execute()
    ).data
    cls = rows[0] if rows else {"class_enrollments": [], "projects": []}
    return {
        "students": {
            str(row["user_id"]): row["profile"]
            for row in cls["class_enrollments"]
            if row["enrollment_role"] == authz.ROLE_STUDENT
        },
        "teams": cls["projects"],
    }


def teams_with_students(people: dict) -> list[dict]:
    """The teams of ``class_students_and_teams`` that at least one student is on."""
    return [
        team
        for team in people["teams"]
        if any(str(member["user_id"]) in people["students"] for member in team["project_members"])
    ]


def custom_form_counts(filled_in_by: str | None, people: dict, submissions: list) -> tuple:
    """(submitted, total) of a custom form: the class's students, or for a form filled in one per team
    the teams with a student on them. Only who is counted in the total can count as submitted, so
    someone who left the class is in neither."""
    if filled_in_by == "team":
        asked = {str(team["id"]) for team in teams_with_students(people)}
        submitted = {str(row["project_id"]) for row in submissions}
    else:
        asked = set(people["students"])
        submitted = {str(row["respondent_id"]) for row in submissions}
    return len(submitted & asked), len(asked)


def _forms_with_submissions(client, class_id: str) -> list:
    """The forms of the class's custom assignments, each with who submitted it and its two newest
    versions: the one in use, and one that a publish may have left without pointing at it."""
    return (
        client.table("forms")
        .select(
            "assignment_id, filled_in_by, published_version, draft, "
            "form_submissions!form_submissions_form_id_fkey(project_id, respondent_id), "
            "form_versions!form_versions_form_id_fkey(version, blocks)"
        )
        .eq("class_id", class_id)
        .eq("use", "assignment")
        .order("version", desc=True, foreign_table="form_versions")
        .limit(2, foreign_table="form_versions")
        .execute()
    ).data or []


def _apply_custom_stats(assignments: list, forms: list, people: dict) -> None:
    """Attach the form's state and the ``form_submitted`` / ``form_total`` counts to custom forms."""
    by_assignment = {str(form["assignment_id"]): form for form in forms}
    for assignment in assignments:
        if assignment.get("assignment_type") != CUSTOM_TYPE:
            continue
        form = by_assignment.get(str(assignment["id"]))
        filled_in_by = form["filled_in_by"] if form else None
        in_use = [
            version["blocks"]
            for version in (form["form_versions"] if form else [])
            if version["version"] == form["published_version"]
        ]
        submitted, total = custom_form_counts(
            filled_in_by, people, form["form_submissions"] if form else []
        )
        assignment.update(
            form_status="none" if not form else "published" if _is_published(form) else "draft",
            form_has_changes=bool(in_use) and form_blocks.differs(in_use[0], form["draft"]),
            form_filled_in_by=filled_in_by,
            form_submitted=submitted,
            form_total=total,
        )


def _with_form_kinds(client, assignments: list) -> list:
    """What a student or TA sees of the class's published assignments: each custom form says who fills
    it in, and one whose form was never published is left out. One read, none without a custom form."""
    ids = [a["id"] for a in assignments if a.get("assignment_type") == CUSTOM_TYPE]
    if not ids:
        return assignments
    forms = _forms_in_use(client, ids)
    seen = []
    for assignment in assignments:
        if assignment.get("assignment_type") == CUSTOM_TYPE:
            form = forms.get(str(assignment["id"]))
            if not _is_published(form):
                continue
            assignment["form_filled_in_by"] = form["filled_in_by"]
        seen.append(assignment)
    return seen


def _with_instructor_stats(client, class_id: str, assignments: list) -> list:
    """Load (concurrently) and attach the instructor's per-assignment stats.

    Stat keys are only added when the class has assignments of that type, so
    the UI can tell "no feedback assignment" from "0 submissions". The TSR counts come from
    one ``tsr_submission_stats`` call (each TSR counts the team members who joined by its due
    date, and anyone who submitted it); feedback takes three reads (the enrollments, the roster's
    dropped students and the submissions), and custom forms two (the forms with their submissions,
    and the class's people). At most 6 round trips in one wave, a read past 1,000 rows aside.
    """
    tsr_ids = [a["id"] for a in assignments if a.get("assignment_type") == "tsr"]
    feedback_ids = [a["id"] for a in assignments if a.get("assignment_type") == "feedback"]
    jobs = {}
    if tsr_ids:
        # Postgres counts the TSRs: one row per TSR, far under PostgREST's row cap.
        jobs["tsr_stats"] = lambda: (
            client.rpc("tsr_submission_stats", {"p_assignment_ids": tsr_ids}).execute().data or []
        )
    if feedback_ids:
        jobs |= _feedback_people_jobs(client, class_id)
        jobs["feedback"] = lambda: paged(
            lambda count: (
                client.table("feedback_submissions")
                .select("id, assignment_id, student_id", count=count)
                .in_("assignment_id", feedback_ids)
                .order("id")
            )
        )
    has_custom = any(a.get("assignment_type") == CUSTOM_TYPE for a in assignments)
    if has_custom:
        jobs["forms"] = lambda: _forms_with_submissions(client, class_id)
        jobs["people"] = lambda: class_students_and_teams(client, class_id)
    data = fan_out(jobs)
    if has_custom:
        _apply_custom_stats(assignments, data["forms"], data["people"])
    if tsr_ids:
        _apply_tsr_stats(assignments, data["tsr_stats"])
    if feedback_ids:
        _apply_feedback_stats(assignments, _feedback_people(data), data["feedback"])
    return assignments


def get_assignments_for_class(user_id: str, class_id: UUID) -> list:
    """
    Return all assignments that belong to a class.

    - The class instructor (``classes.created_by``) sees every status, with TSR,
      feedback and custom form submission stats.
    - Anyone enrolled (student or TA) sees published assignments; a custom form
      among them says who fills it in (``form_filled_in_by``).
    - Anyone else: 403 ``NOT_ENROLLED``, whatever their account role.

    404 when the class does not exist.

    Round trips: the class, the caller's enrollment and the assignments are read
    concurrently; the instructor's stats take one more concurrent wave, at most 9
    round trips in 2 waves. A student or TA has one more read when the class has a
    custom form.
    """
    try:
        client = get_client()
        cid = str(class_id)
        reads = fan_out(
            {
                "class": lambda: authz.load_class(client, cid),
                "enrolled": lambda: bool(
                    (
                        client.table("class_enrollments")
                        .select("id")
                        .eq("class_id", cid)
                        .eq("user_id", user_id)
                        .limit(1)
                        .execute()
                    ).data
                ),
                "assignments": lambda: (
                    (
                        client.table("assignments")
                        .select("*")
                        .eq("class_id", cid)
                        .order("created_at", desc=True)
                        .execute()
                    ).data
                    or []
                ),
            }
        )
        assignments = reads["assignments"]
        cls = reads["class"]
        if cls is None:
            raise HTTPException(status_code=404, detail=authz.CLASS_NOT_FOUND)

        if str(cls.get("created_by")) == str(user_id):
            return _with_instructor_stats(client, cid, assignments)

        if not reads["enrolled"]:
            raise HTTPException(status_code=403, detail=authz.NOT_ENROLLED)
        return _with_form_kinds(client, [a for a in assignments if a.get("status") == "publish"])
    except HTTPException:
        raise
    except Exception:
        logger.exception(
            "Error fetching assignments | class_id=%s user_id=%s",
            class_id,
            user_id,
        )
        raise HTTPException(status_code=500, detail="Failed to fetch assignments")


#: What ``get_assignment`` answers about the assignment itself.
_DETAIL_COLUMNS = (
    "id, Title, assignment_type, status, class_id, open_date, close_date, due_at, accept_until"
)
ASSIGNMENT_NOT_FOUND = "Assignment not found"


def get_assignment(user_id: str, assignment_id: UUID) -> dict:
    """One assignment, for the page that opens it by its id (``/app/assignments/<id>``, the link
    a deadline reminder carries), with ``teams``: for a TSR, the caller's teams in its class, each
    ``{id, name, submitted, scrum_master_id}`` (whether the caller has a TSR row for it, a row with
    no team counting for every team, and the TSR's scrum master on that team
    (``app.tsr.scrum_master``), or None), by name; ``[]`` otherwise and for the instructor. A custom
    form also has ``form_filled_in_by``: ``each_student``, ``team``, or None while it has no form.

    Who can call: the class instructor, whatever the status; anyone enrolled in the class
    (student or TA) once it is published. Anyone else gets the 404 of an assignment that does not
    exist, as a member does for a draft: an id outside your classes says nothing about itself.

    Round trips: the assignment, then side by side the class, the caller's enrollment and, for a
    TSR, the caller's teams and TSR rows, or for a custom form its form: two waves, at most five
    requests.
    """
    client = get_client()
    aid = str(assignment_id)
    found = (
        client.table("assignments").select(_DETAIL_COLUMNS).eq("id", aid).limit(1).execute()
    ).data
    if not found:
        raise HTTPException(status_code=404, detail=ASSIGNMENT_NOT_FOUND)
    assignment = found[0]
    cid = str(assignment.get("class_id"))
    is_tsr = assignment.get("assignment_type") == "tsr"
    is_custom = assignment.get("assignment_type") == CUSTOM_TYPE
    jobs = {
        "class": lambda: authz.load_class(client, cid, "id, created_by, institution_id"),
        "role": lambda: authz.get_enrollment_role(client, cid, user_id),
    }
    if is_tsr:
        jobs["teams"] = lambda: (
            (
                client.table("project_members")
                .select(f"project_id, projects(id, name, class_id, {TERMS_EMBED})")
                .eq("user_id", user_id)
                .execute()
            ).data
            or []
        )
        jobs["tsrs"] = lambda: (
            (
                client.table("TSRs")
                .select("project_id")
                .eq("assignment_id", aid)
                .eq("evaluator_id", user_id)
                .execute()
            ).data
            or []
        )
    if is_custom:
        jobs["form"] = lambda: _forms_in_use(client, [aid]).get(aid)
    reads = fan_out(jobs)
    cls = reads["class"]
    if cls is None:
        raise HTTPException(status_code=404, detail=ASSIGNMENT_NOT_FOUND)
    is_instructor = str(cls.get("created_by")) == str(user_id)
    if not is_instructor and (reads["role"] is None or assignment.get("status") != "publish"):
        raise HTTPException(status_code=404, detail=ASSIGNMENT_NOT_FOUND)
    if is_custom and not is_instructor and not _is_published(reads["form"]):
        raise HTTPException(status_code=404, detail=ASSIGNMENT_NOT_FOUND)

    teams: list[dict] = []
    if is_tsr and not is_instructor:
        bounds = tsr_bounds(assignment, institution_timezone(cls.get("institution_id")))
        evaluated = {
            str(r["project_id"]).lower() if r.get("project_id") else None for r in reads["tsrs"]
        }
        for row in reads["teams"]:
            team = row.get("projects") or {}
            if str(team.get("class_id")) != cid:
                continue
            submitted = None in evaluated or str(team.get("id")).lower() in evaluated
            teams.append(
                {
                    "id": team["id"],
                    "name": team.get("name") or "",
                    "submitted": submitted,
                    "scrum_master_id": tsr_scrum_master(
                        team.get("scrum_master_terms") or [], *bounds
                    ),
                }
            )
        teams.sort(key=lambda team: (team["name"].lower(), str(team["id"])))
    detail = {
        **{key: assignment.get(key) for key in _DETAIL_COLUMNS.split(", ")},
        "teams": teams,
    }
    if is_custom:
        detail["form_filled_in_by"] = (reads["form"] or {}).get("filled_in_by")
    return detail


def update_tsr_entry(
    user_id: str,
    assignment_id: UUID,
    tsr_id: UUID,
    percent_contribution: int | None = None,
    positive_feedback: str | None = None,
    constructive_feedback: str | None = None,
    scrum_master_tickets: str | None = None,
    scrum_master_assessment: str | None = None,
    scrum_master_notes: str | None = None,
) -> dict:
    """
    Update the editable fields of a single TSR linked to an assignment.

    Who can update:
    - The evaluator who originally submitted the TSR, while the assignment's
      submission window is open (403 otherwise, see ``_require_window_open``), and Scrum Master
      answers only when they are the TSR's scrum master (``app.tsr.scrum_master``; 403
      otherwise); the instructor's are not checked.
    - The class instructor, at any time.

    At least one field must be provided. Returns the updated TSR entry in the
    same shape as _fetch_tsr_entries (including its project_id), and records a
    ``tsr_updated`` event.

    Round trips: the TSR with its project, class and assignment window embedded,
    the update (which returns the row with both people's profiles embedded) and
    the event — 3 for the evaluator and the instructor alike.
    """
    try:
        client = get_client()

        tsr_result = (
            client.table("TSRs")
            .select(
                "id, evaluator_id, evaluatee_id, project_id, assignment_id, "
                f"projects(class_id, classes(created_by), {TERMS_EMBED}), "
                f"assignment:assignments(id, class_id, {WINDOW_COLUMNS}, classes(institution_id))"
            )
            .eq("id", str(tsr_id))
            .limit(1)
            .execute()
        )
        if not tsr_result.data:
            raise HTTPException(status_code=404, detail="TSR not found")

        tsr = tsr_result.data[0]
        if tsr.get("assignment_id") != str(assignment_id):
            raise HTTPException(status_code=400, detail="TSR does not belong to this assignment")

        project = tsr.get("projects")
        if not project:
            raise HTTPException(status_code=404, detail="Project linked to TSR not found")

        # Permission: evaluator or class instructor
        is_evaluator = tsr["evaluator_id"] == user_id
        is_instructor = str((project.get("classes") or {}).get("created_by")) == str(user_id)
        if not is_evaluator and not is_instructor:
            raise HTTPException(
                status_code=403,
                detail="Only the TSR submitter or class instructor can update this TSR",
            )

        updates: dict = {}
        if percent_contribution is not None:
            updates["percent_contribution"] = percent_contribution
        if positive_feedback is not None:
            updates["positive_feedback"] = positive_feedback
        if constructive_feedback is not None:
            updates["constructive_feedback"] = constructive_feedback
        if scrum_master_tickets is not None:
            updates["scrum_master_tickets"] = scrum_master_tickets
        if scrum_master_assessment is not None:
            updates["scrum_master_assessment"] = scrum_master_assessment
        if scrum_master_notes is not None:
            updates["scrum_master_notes"] = scrum_master_notes

        if not updates:
            raise HTTPException(status_code=400, detail="No fields provided to update")

        # The evaluator edits only inside the submission window; the instructor always may.
        if is_evaluator and not is_instructor:
            window = tsr.get("assignment")
            if not window:  # no assignment to check against: fail closed rather than skip it
                raise HTTPException(status_code=404, detail="Assignment not found")
            institution_id = (window.get("classes") or {}).get("institution_id")
            _require_window_open(window, institution_id)
            # Scrum Master answers (an empty string is an answer) come only from the TSR's scrum
            # master: who held the role when the assignment opened.
            answers = (scrum_master_tickets, scrum_master_assessment, scrum_master_notes)
            if any(answer is not None for answer in answers):
                bounds = tsr_bounds(window, institution_timezone(institution_id))
                if tsr_scrum_master(project.get("scrum_master_terms") or [], *bounds) != user_id:
                    raise HTTPException(status_code=403, detail=NOT_TSR_SCRUM_MASTER)

        # The update answers with the row and both people; a self-review names one person twice.
        result = (
            client.table("TSRs")
            .update(updates)
            .eq("id", str(tsr_id))
            .select(
                f"{_TSR_COLUMNS}, "
                f"evaluator:profiles!TSRs_evaluator_id_fkey({PROFILE_SELECT}), "
                f"evaluatee:profiles!TSRs_evaluatee_id_fkey({PROFILE_SELECT})"
            )
            .execute()
        )
        if not result.data:
            raise HTTPException(status_code=404, detail="TSR not found")
        row = result.data[0]
        people = (row.pop("evaluator", None), row.pop("evaluatee", None))
        profile_map = {p["id"]: p for p in people if p}
        entry = _serialize_tsr_entry(row, profile_map)
        events.record(
            "tsr_updated",
            actor_id=user_id,
            class_id=project.get("class_id"),
            project_id=tsr.get("project_id"),
            meta={"assignment_id": str(assignment_id), "evaluatee_id": row["evaluatee_id"]},
        )

        logger.info(
            "TSR entry updated | tsr_id=%s assignment_id=%s user_id=%s fields=%s",
            tsr_id,
            assignment_id,
            user_id,
            list(updates.keys()),
        )
        return entry
    except HTTPException:
        raise
    except Exception:
        logger.exception(
            "Error updating TSR entry | tsr_id=%s assignment_id=%s user_id=%s",
            tsr_id,
            assignment_id,
            user_id,
        )
        raise HTTPException(status_code=500, detail="Failed to update TSR")


@retry_on_disconnect()
def get_my_tsr_entries(user_id: str, assignment_id: UUID) -> list:
    """
    Return all TSR submissions the requesting user made for a given assignment.

    Each entry is in the same shape as _fetch_tsr_entries (tsr_id,
    evaluator_id, evaluator_name, evaluatee_name, percent_contribution,
    positive_feedback, plus Scrum Master fields).
    """
    try:
        client = get_client()

        assignment_result = (
            client.table("assignments")
            .select("id, assignment_type, status")
            .eq("id", str(assignment_id))
            .execute()
        )
        if not assignment_result.data:
            raise HTTPException(status_code=404, detail="Assignment not found")
        assignment_type = assignment_result.data[0].get("assignment_type")
        if assignment_type == "interest_form":
            # Interest forms do not write TSR rows; keep response shape stable.
            return []
        if assignment_type != "tsr" or assignment_result.data[0].get("status") != "publish":
            raise HTTPException(
                status_code=400, detail="Assignment is not a published TSR assignment"
            )

        tsr_result = (
            client.table("TSRs")
            .select(_TSR_COLUMNS)
            .eq("assignment_id", str(assignment_id))
            .eq("evaluator_id", user_id)
            .execute()
        )
        rows = _latest_tsr_rows(tsr_result.data or [])
        if not rows:
            return []

        profile_map = _profiles_by_id(client, _people_in(rows))
        return [_serialize_tsr_entry(row, profile_map) for row in rows]
    except HTTPException:
        raise
    except Exception:
        logger.exception(
            "Error fetching user TSR entries | assignment_id=%s user_id=%s",
            assignment_id,
            user_id,
        )
        raise HTTPException(status_code=500, detail="Failed to fetch TSR entries")


# Staff read TSR responses through three routes: an assignment's overview, one team's TSRs and the
# check of answers. The helpers below keep them alike: ``_tsr_overview_scope`` decides who may read
# what for all three, and a team's part of a TSR is put together the same way in the first two.

_OVERVIEW_COLUMNS = (
    "id, Title, open_date, close_date, due_at, accept_until, status, class_id, assignment_type"
)
_TEAM_COLUMNS = f"id, name, assigned_ta_id, project_members(user_id, created_at), {TERMS_EMBED}"

#: 403: neither the class instructor nor a class TA who is the team's assigned TA.
TEAM_TSRS_DENIED = "You do not have access to this team's TSRs"
#: 404: a pair names an answer the caller may not read here, or two that are not about one person.
TEXTS_NOT_COMPARABLE = "These answers can't be compared"

#: The answer each question of the check is about, as the API and the ``TSRs`` columns call it.
_QUESTION_COLUMNS = {"went_well": "positive_feedback", "to_improve": "constructive_feedback"}


def _read_tsr_responses(client, user_id: str, assignment_id: str) -> dict:
    """What the caller may read of a TSR: ``assignment``, ``class`` (id, created_by,
    institution_id), ``projects`` (``_TEAM_COLUMNS``, by name) and ``rows`` (the latest per
    evaluator, evaluatee and project), the last two only of the teams ``_tsr_overview_scope``
    allows; it raises for a caller who may read none.

    404 when the assignment does not exist, 400 when it is not a TSR. Round trips: the
    assignment, then four reads side by side, plus one per further 1,000 TSR rows.
    """
    found = (
        client.table("assignments")
        .select(_OVERVIEW_COLUMNS)
        .eq("id", assignment_id)
        .limit(1)
        .execute()
    ).data
    if not found:
        raise HTTPException(status_code=404, detail=ASSIGNMENT_NOT_FOUND)
    assignment = found[0]
    if assignment.get("assignment_type") != "tsr":
        raise HTTPException(status_code=400, detail="Assignment is not a TSR-type assignment")

    cid = str(assignment["class_id"])
    reads = fan_out(
        {
            "class": lambda: authz.load_class(client, cid, "id, created_by, institution_id"),
            "role": lambda: authz.get_enrollment_role(client, cid, user_id),
            "projects": lambda: (
                (
                    client.table("projects")
                    .select(_TEAM_COLUMNS)
                    .eq("class_id", cid)
                    .order("name")
                    .execute()
                ).data
                or []
            ),
            "tsrs": lambda: _tsr_rows_for_assignment(client, assignment_id),
        }
    )
    # Instructor -> every project (None); TA -> only the teams they oversee.
    allowed = _tsr_overview_scope(user_id, reads["class"], reads["role"], reads["projects"])
    projects, rows = reads["projects"], reads["tsrs"]
    if allowed is not None:
        projects = [p for p in projects if str(p["id"]) in allowed]
        rows = [r for r in rows if str(r.get("project_id")) in allowed]
    return {"assignment": assignment, "class": reads["class"], "projects": projects, "rows": rows}


def _grouped(rows: list, column: str) -> dict[str, list]:
    """The rows under each value of ``column``, in their order; rows without one are left out."""
    groups: dict[str, list] = {}
    for row in rows:
        if row.get(column):
            groups.setdefault(row[column], []).append(row)
    return groups


def _published_and_opened(assignment: dict, tz: ZoneInfo) -> bool:
    opens, _closes = tsr_bounds(assignment, tz)
    opened = opens is None or opens <= deadlines.now_utc()
    return opened and assignment.get("status") == "publish"


def _by_due_date(assignment: dict) -> tuple:
    """Sorts assignments by when they are due, one without a due date before the rest."""
    due_at = deadlines.parse_ts(assignment.get("due_at"))
    never = datetime.datetime.min.replace(tzinfo=datetime.UTC)
    return due_at or never, assignment.get("open_date") or "", str(assignment["id"])


def _due_and_missing(project: dict, assignment: dict, rows: list) -> tuple[list[str], list[str]]:
    """The members a TSR expects a submission from (``_members_due``), and those of them who did
    not submit it. ``rows`` are the team's own for that TSR."""
    submitted = {r["evaluator_id"] for r in rows}
    due_at = deadlines.parse_ts(assignment.get("due_at"))
    due = _members_due(project.get("project_members") or [], due_at, submitted)
    return due, [uid for uid in due if uid not in submitted]


def _named_by_name(user_ids: list[str], profile_map: dict) -> list[dict]:
    """``{id, name}`` for each user, sorted by name."""
    people = [
        {"id": uid, "name": profile_display_name(profile_map.get(uid, {}))} for uid in user_ids
    ]
    return sorted(people, key=lambda person: person["name"])


def _team_scrum_master(project: dict, assignment: dict, tz: ZoneInfo) -> str | None:
    """The team's scrum master for this TSR: who held the role when it opened."""
    return tsr_scrum_master(project.get("scrum_master_terms") or [], *tsr_bounds(assignment, tz))


def get_instructor_tsr_overview(user_id: str, assignment_id: UUID) -> dict:
    """
    TSR responses for an assignment, grouped by project.

    The class instructor sees every project; a class TA sees the teams they are
    the assigned TA of. Returns the assignment row, the visible projects (each with
    ``scrum_master_id``, the TSR's scrum master on that team, or None), every
    TSR entry (latest row per evaluator/evaluatee/project) and, per project with
    members, who has not submitted yet. That list holds only members who joined the team by
    the TSR's ``due_at`` (every member without one); a member who submitted counts whenever
    they joined, as ``tsr_submission_stats`` counts them. ``text_checks`` says whether the
    check of close calls (``check_tsr_texts``) is on.

    Round trips: the assignment; then the class, the caller's enrollment, the
    projects (with member ids and join times embedded) and the TSR rows concurrently;
    then one profile read for evaluators, evaluatees and non-submitters. 6 in 3 waves,
    plus one per further 1,000 TSR rows.
    """
    try:
        client = get_client()
        read = _read_tsr_responses(client, user_id, str(assignment_id))
        assignment, projects, rows = read["assignment"], read["projects"], read["rows"]

        rows_by_project = _grouped(rows, "project_id")
        missing_by_project: dict[str, list[str]] = {}
        for p in projects:
            due, missing = _due_and_missing(p, assignment, rows_by_project.get(p["id"], []))
            if due:  # a team the TSR expects nothing from has no list, rather than an empty one
                missing_by_project[p["id"]] = missing
        people = _people_in(rows).union(*missing_by_project.values())
        profile_map = _profiles_by_id(client, people)

        tz = institution_timezone(read["class"].get("institution_id"))
        return {
            "assignment": assignment,
            "projects": [
                {
                    "id": p["id"],
                    "name": p.get("name"),
                    "scrum_master_id": _team_scrum_master(p, assignment, tz),
                }
                for p in projects
            ],
            "entries": [_serialize_tsr_entry(r, profile_map) for r in rows],
            "non_submitters_by_project": {
                pid: _named_by_name(missing, profile_map)
                for pid, missing in missing_by_project.items()
            },
            "text_checks": text_checks.enabled(),
        }
    except HTTPException:
        raise
    except Exception:
        logger.exception(
            "Error fetching instructor TSR overview | assignment_id=%s user_id=%s",
            assignment_id,
            user_id,
        )
        raise HTTPException(status_code=500, detail="Failed to fetch TSR overview")


def get_team_tsrs(user_id: str, project_id: UUID) -> dict:
    """
    One team's TSRs, newest due date first: ``{"tsrs": [...], "text_checks": bool}``. Each TSR
    has its ``assignment`` row, the team's ``scrum_master_id`` for it, the team's ``entries`` and
    its ``non_submitters``, all as the overview of that assignment gives them for the team.

    Who can call: the class instructor, and a TA of the class who is the team's assigned TA. A
    403 for anyone else, the team's members included; 404 when the project does not exist.

    Which TSRs: the class's published ones that have opened, by the school's calendar, and any
    other of the class that the team has answers for.

    Round trips: the project (its members, terms and class embedded); then the caller's
    enrollment, the class's TSRs and the team's TSR rows concurrently; then one profile read. 5 in
    3 waves, plus one per further 1,000 TSR rows.
    """
    client = get_client()
    project = authz.load_project(
        client,
        project_id,
        columns=_TEAM_COLUMNS,
        class_columns="id, created_by, institution_id",
    )
    cls = project.get("classes")
    if not cls:
        raise HTTPException(status_code=404, detail=authz.CLASS_NOT_FOUND)
    pid = str(project["id"])
    reads = fan_out(
        {
            "role": lambda: authz.get_enrollment_role(client, cls["id"], user_id),
            "assignments": lambda: (
                (
                    client.table("assignments")
                    .select(_OVERVIEW_COLUMNS)
                    .eq("class_id", cls["id"])
                    .eq("assignment_type", "tsr")
                    .execute()
                ).data
                or []
            ),
            "tsrs": lambda: paged(
                lambda count: (
                    client.table("TSRs")
                    .select(f"assignment_id, {_TSR_COLUMNS}", count=count)
                    .eq("project_id", pid)
                    .order("id")
                )
            ),
        }
    )
    allowed = _tsr_overview_scope(user_id, cls, reads["role"], [project], detail=TEAM_TSRS_DENIED)
    if allowed is not None and pid not in allowed:
        raise HTTPException(status_code=403, detail=TEAM_TSRS_DENIED)

    # The latest rows of each TSR on its own: one person writes about another in every one of them.
    all_rows = _grouped(reads["tsrs"], "assignment_id")
    rows_by_tsr = {aid: _latest_tsr_rows(rows) for aid, rows in all_rows.items()}
    tz = institution_timezone(cls.get("institution_id"))
    shown = [
        a for a in reads["assignments"] if rows_by_tsr.get(a["id"]) or _published_and_opened(a, tz)
    ]
    shown.sort(key=_by_due_date, reverse=True)

    missing_by_tsr = {
        a["id"]: _due_and_missing(project, a, rows_by_tsr.get(a["id"], []))[1] for a in shown
    }
    writers_and_receivers = [_people_in(rows_by_tsr.get(a["id"], [])) for a in shown]
    profile_map = _profiles_by_id(
        client, set().union(*writers_and_receivers, *missing_by_tsr.values())
    )
    return {
        "tsrs": [
            {
                "assignment": a,
                "scrum_master_id": _team_scrum_master(project, a, tz),
                "entries": [
                    _serialize_tsr_entry(r, profile_map) for r in rows_by_tsr.get(a["id"], [])
                ],
                "non_submitters": _named_by_name(missing_by_tsr[a["id"]], profile_map),
            }
            for a in shown
        ],
        "text_checks": text_checks.enabled(),
    }


def check_tsr_texts(
    user_id: str, assignment_id: UUID, question: str, pairs: list[tuple[str, str]]
) -> list[dict]:
    """
    How likely it is that the two answers of each pair come from one text, by a model outside this
    server: ``[{"a", "b", "same_text"}]``, without the pairs that got no answer. ``[]`` while the
    check is switched off (``text_checks.enabled``).

    Who can call: exactly who may read these answers in the overview, with its refusals. Each pair
    must be two of the answers it shows them, of one team and about one person; one that is not
    refuses the whole request with a 404. All of that comes first, also while the check is off,
    and only then does anything leave the server.

    What leaves it: the two texts and the question, without the names of anyone on the team or in
    the team's answers to this TSR (``text_checks.masked``). A pair with a blank answer is left out.

    Round trips: the overview's, 6 in 3 waves, or 5 while the check is off.
    """
    client = get_client()
    read = _read_tsr_responses(client, user_id, str(assignment_id))
    teams = {p["id"]: p for p in read["projects"]}
    answers = {r["id"]: r for r in read["rows"] if r.get("project_id") in teams}
    for a, b in pairs:
        one, other = answers.get(a), answers.get(b)
        if (
            one is None
            or other is None
            or one["project_id"] != other["project_id"]
            or one["evaluatee_id"] != other["evaluatee_id"]
        ):
            raise HTTPException(status_code=404, detail=TEXTS_NOT_COMPARABLE)
    if not text_checks.enabled():
        return []

    def text_of(answer_id: str) -> str:
        return (answers[answer_id].get(_QUESTION_COLUMNS[question]) or "").strip()

    asked = [(a, b) for a, b in pairs if text_of(a) and text_of(b)]
    rows_by_project = _grouped(read["rows"], "project_id")
    people_by_project = {
        pid: sorted(
            _people_in(rows_by_project[pid])
            | {m["user_id"] for m in teams[pid].get("project_members") or [] if m.get("user_id")}
        )
        for pid in {answers[a]["project_id"] for a, _ in asked}
    }
    profile_map = _profiles_by_id(client, set().union(*people_by_project.values()))
    names_by_project = {
        pid: [profile_name(profile_map.get(uid)) for uid in people]
        for pid, people in people_by_project.items()
    }
    found = text_checks.ask(
        question,
        [
            text_checks.Pair(text_of(a), text_of(b), names_by_project[answers[a]["project_id"]])
            for a, b in asked
        ],
    )
    return [
        {"a": a, "b": b, "same_text": same_text}
        for (a, b), same_text in zip(asked, found, strict=True)
        if same_text is not None
    ]


def submit_feedback(
    user_id: str,
    assignment_id: UUID,
    q1_liked: str,
    q2_frustrating: str,
    q3_missing_feature: str,
    q4_bugs: str,
    q5_suggestions: str,
) -> dict:
    """Upsert a student's feedback submission for a published feedback assignment.

    Refused (403, see ``_require_window_open``) outside the submission window; records a
    ``feedback_submitted`` event.
    """
    try:
        client = get_client()

        assignment_result = (
            client.table("assignments")
            .select(
                f"id, assignment_type, status, class_id, {WINDOW_COLUMNS}, classes(institution_id)"
            )
            .eq("id", str(assignment_id))
            .execute()
        )
        if not assignment_result.data:
            raise HTTPException(status_code=404, detail="Assignment not found")
        assignment = assignment_result.data[0]
        if assignment.get("assignment_type") != "feedback":
            raise HTTPException(status_code=400, detail="Assignment is not a feedback assignment")
        if assignment.get("status") != "publish":
            raise HTTPException(status_code=400, detail="Assignment is not published")

        enrollment = (
            client.table("class_enrollments")
            .select("id")
            .eq("class_id", assignment["class_id"])
            .eq("user_id", user_id)
            .execute()
        )
        if not enrollment.data:
            raise HTTPException(status_code=403, detail=authz.NOT_ENROLLED)
        # Only after every permission check: an outsider gets NOT_ENROLLED, never the window state.
        _require_window_open(assignment, (assignment.get("classes") or {}).get("institution_id"))

        row = {
            "assignment_id": str(assignment_id),
            "student_id": user_id,
            "q1_liked": q1_liked,
            "q2_frustrating": q2_frustrating,
            "q3_missing_feature": q3_missing_feature,
            "q4_bugs": q4_bugs,
            "q5_suggestions": q5_suggestions,
            "updated_at": deadlines.now_utc().isoformat(),
        }
        result = (
            client.table("feedback_submissions")
            .upsert(row, on_conflict="assignment_id,student_id")
            .execute()
        )
        if not result.data:
            raise HTTPException(status_code=500, detail="Failed to save feedback")
        events.record(
            "feedback_submitted",
            actor_id=user_id,
            class_id=assignment["class_id"],
            meta={"assignment_id": str(assignment_id)},
        )

        logger.info(
            "Feedback submitted | assignment_id=%s user_id=%s",
            assignment_id,
            user_id,
        )
        return result.data[0]
    except HTTPException:
        raise
    except Exception:
        logger.exception(
            "Error submitting feedback | assignment_id=%s user_id=%s",
            assignment_id,
            user_id,
        )
        raise HTTPException(status_code=500, detail="Failed to save feedback")


def get_my_feedback(user_id: str, assignment_id: UUID) -> dict | None:
    """Return the student's own feedback submission, or None if not yet submitted."""
    try:
        client = get_client()

        assignment_result = (
            client.table("assignments")
            .select("id, assignment_type, status, class_id")
            .eq("id", str(assignment_id))
            .execute()
        )
        if not assignment_result.data:
            raise HTTPException(status_code=404, detail="Assignment not found")
        assignment = assignment_result.data[0]
        if assignment.get("assignment_type") != "feedback":
            raise HTTPException(status_code=400, detail="Assignment is not a feedback assignment")

        enrollment = (
            client.table("class_enrollments")
            .select("id")
            .eq("class_id", assignment["class_id"])
            .eq("user_id", user_id)
            .execute()
        )
        if not enrollment.data:
            raise HTTPException(status_code=403, detail=authz.NOT_ENROLLED)

        result = (
            client.table("feedback_submissions")
            .select("*")
            .eq("assignment_id", str(assignment_id))
            .eq("student_id", user_id)
            .execute()
        )
        return result.data[0] if result.data else None
    except HTTPException:
        raise
    except Exception:
        logger.exception(
            "Error fetching feedback submission | assignment_id=%s user_id=%s",
            assignment_id,
            user_id,
        )
        raise HTTPException(status_code=500, detail="Failed to fetch feedback submission")


def get_feedback_overview(user_id: str, assignment_id: UUID) -> dict:
    """Instructor view: every feedback submission with its author's name, and who has not answered.

    The counts and the non-submitters are the class's students (``_feedback_people``). Anyone else's
    answers are in ``submissions`` too, marked by ``respondent``: ``student``, ``ta``, ``dropped``
    (on the roster) or ``left`` (no longer enrolled).

    Round trips: the assignment; then the class, enrollments, dropped students and submissions
    concurrently; then one profile read for submitters and non-submitters — 6 in 3 waves.
    """
    try:
        client = get_client()
        aid = str(assignment_id)

        assignment_result = (
            client.table("assignments")
            .select("id, Title, open_date, close_date, status, class_id, assignment_type")
            .eq("id", aid)
            .limit(1)
            .execute()
        )
        if not assignment_result.data:
            raise HTTPException(status_code=404, detail="Assignment not found")
        assignment = assignment_result.data[0]
        if assignment.get("assignment_type") != "feedback":
            raise HTTPException(status_code=400, detail="Assignment is not a feedback assignment")

        cid = str(assignment["class_id"])
        reads = fan_out(
            {
                "class": lambda: authz.load_class(client, cid),
                **_feedback_people_jobs(client, cid),
                "submissions": lambda: (
                    (
                        client.table("feedback_submissions")
                        .select("*")
                        .eq("assignment_id", aid)
                        .execute()
                    ).data
                    or []
                ),
            }
        )
        cls = reads["class"]
        if cls is None:
            raise HTTPException(status_code=404, detail=authz.CLASS_NOT_FOUND)
        if str(cls.get("created_by")) != str(user_id):
            raise HTTPException(status_code=403, detail=authz.NOT_CLASS_INSTRUCTOR)

        people, submissions = _feedback_people(reads), reads["submissions"]
        students = {uid for uid, kind in people.items() if kind == "student"}
        submitted_ids = {str(s["student_id"]) for s in submissions}
        non_submitter_ids = students - submitted_ids
        profile_map = _profiles_by_id(client, submitted_ids | non_submitter_ids)

        non_submitters = [
            {"id": uid, "name": profile_display_name(profile_map.get(uid, {}))}
            for uid in non_submitter_ids
        ]
        non_submitters.sort(key=lambda x: x["name"])

        enriched = [
            {
                "id": s["id"],
                "student_id": s["student_id"],
                "student_name": profile_display_name(profile_map.get(s.get("student_id", ""), {})),
                "respondent": people.get(str(s["student_id"]), "left"),
                "q1_liked": s["q1_liked"],
                "q2_frustrating": s["q2_frustrating"],
                "q3_missing_feature": s["q3_missing_feature"],
                "q4_bugs": s["q4_bugs"],
                "q5_suggestions": s["q5_suggestions"],
                "created_at": s.get("created_at"),
                "updated_at": s.get("updated_at"),
            }
            for s in submissions
        ]

        return {
            "assignment": assignment,
            "submissions": enriched,
            "submitted_count": len(submitted_ids & students),
            "total_count": len(students),
            "non_submitters": non_submitters,
        }
    except HTTPException:
        raise
    except Exception:
        logger.exception(
            "Error fetching feedback overview | assignment_id=%s user_id=%s",
            assignment_id,
            user_id,
        )
        raise HTTPException(status_code=500, detail="Failed to fetch feedback overview")


def _own_form_submissions(client, user_id: str) -> list:
    """What the caller submitted for themselves, in any class."""
    return (
        client.table("form_submissions")
        .select("project_id, forms!form_submissions_form_id_fkey(assignment_id)")
        .eq("respondent_id", user_id)
        .execute()
    ).data or []


def _teams_with_form_submissions(client, user_id: str, class_id: str) -> list:
    """The caller's teams in the class, each with every submission made for it."""
    rows = (
        client.table("project_members")
        .select(
            "project_id, projects(id, class_id, "
            "form_submissions!form_submissions_project_id_fkey(respondent_id, "
            "forms!form_submissions_form_id_fkey(assignment_id)))"
        )
        .eq("user_id", user_id)
        .execute()
    ).data or []
    teams = [row["projects"] for row in rows if row.get("projects")]
    return [team for team in teams if str(team["class_id"]) == class_id]


def _submitted_places(own: list, teams: list, custom_ids: set[str]) -> list[dict]:
    """``[{assignment_id, project_id}]``: the caller's places that are submitted.

    A place is one of their teams, or no team for a student on none, so what they submitted for a
    team they have left is not among them."""
    places = {str(team["id"]) for team in teams} or {None}
    found = {
        (str(row["forms"]["assignment_id"]), str(row["project_id"]) if row["project_id"] else None)
        for row in own
    }
    found |= {
        (str(row["forms"]["assignment_id"]), str(team["id"]))
        for team in teams
        for row in team["form_submissions"]
        if row["respondent_id"] is None
    }
    return [
        {"assignment_id": aid, "project_id": pid}
        for aid, pid in sorted(found, key=lambda place: (place[0], place[1] or ""))
        if aid in custom_ids and pid in places
    ]


def get_my_submissions(user_id: str, class_id: UUID) -> dict:
    """The caller's own TSR, feedback and custom form submissions across a class's assignments.

    One request for what the student Assignments page and dashboard used to ask
    per assignment (``GET /{id}/tsrs`` for each TSR assignment plus
    ``GET /{id}/feedback/me`` for each feedback assignment) or per project.
    Readable by the class instructor or any enrolled member; only the caller's
    own rows are returned.

    Returns ``{"tsrs": [{assignment_id, project_id}], "feedback_assignment_ids": [...],
    "custom": [{assignment_id, project_id}]}``: one entry per (TSR assignment, project) the caller
    evaluated for, and one per place of a published custom form the caller, or a team of theirs for
    a form filled in one per team, submitted. At most 7 queries in 2 waves.
    """
    try:
        client = get_client()
        cid = str(class_id)
        reads = fan_out(
            {
                "access": lambda: authz.require_class_access(client, user_id, cid),
                "assignments": lambda: (
                    (
                        client.table("assignments")
                        .select("id, assignment_type, status")
                        .eq("class_id", cid)
                        .execute()
                    ).data
                    or []
                ),
            }
        )
        tsr_ids = sorted(a["id"] for a in reads["assignments"] if a.get("assignment_type") == "tsr")
        feedback_ids = sorted(
            a["id"] for a in reads["assignments"] if a.get("assignment_type") == "feedback"
        )
        custom_ids = {
            str(a["id"])
            for a in reads["assignments"]
            if a.get("assignment_type") == CUSTOM_TYPE and a.get("status") == "publish"
        }
        jobs = {}
        if custom_ids:
            jobs["own_forms"] = lambda: _own_form_submissions(client, user_id)
            jobs["teams"] = lambda: _teams_with_form_submissions(client, user_id, cid)
        if tsr_ids:
            jobs["tsrs"] = lambda: (
                (
                    client.table("TSRs")
                    .select("assignment_id, project_id")
                    .eq("evaluator_id", user_id)
                    .in_("assignment_id", tsr_ids)
                    .execute()
                ).data
                or []
            )
        if feedback_ids:
            jobs["feedback"] = lambda: (
                (
                    client.table("feedback_submissions")
                    .select("assignment_id")
                    .eq("student_id", user_id)
                    .in_("assignment_id", feedback_ids)
                    .execute()
                ).data
                or []
            )
        found = fan_out(jobs)

        pairs = sorted(
            {
                (r["assignment_id"], r.get("project_id"))
                for r in found.get("tsrs", [])
                if r.get("assignment_id")
            },
            key=lambda pair: (pair[0], pair[1] or ""),
        )
        return {
            "tsrs": [{"assignment_id": aid, "project_id": pid} for aid, pid in pairs],
            "feedback_assignment_ids": sorted(
                {r["assignment_id"] for r in found.get("feedback", []) if r.get("assignment_id")}
            ),
            "custom": _submitted_places(
                found.get("own_forms", []), found.get("teams", []), custom_ids
            ),
        }
    except HTTPException:
        raise
    except Exception:
        logger.exception(
            "Error fetching own submissions | class_id=%s user_id=%s", class_id, user_id
        )
        raise HTTPException(status_code=500, detail="Failed to fetch submissions")
