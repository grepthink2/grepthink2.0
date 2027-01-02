"""
Class management business logic
"""

import csv
import datetime
import io
import logging
from collections.abc import Collection
from uuid import UUID, uuid4

from fastapi import HTTPException

from app.assignments import deadlines
from app.classes import invites, terms
from app.classes.models import END_BEFORE_START, END_TOO_LATE, UpdateClassSprintsRequest
from app.classes.roster_sections import one_per_student, plan_upload, section_name
from app.config import settings
from app.core import authz
from app.core.db import fan_out, get_client, paged, retry_on_disconnect
from app.institutions.controller import (
    institution_summaries,
    institution_timezone,
    is_known_institution,
    load_institutions,
)
from app.outbox import controller as outbox
from app.outbox import invite_jobs
from app.scrum.controller import (
    SPRINT_WORK_EMBEDS,
    SPRINTS_IN_USE,
    ensure_project_sprints,
    sprint_in_use,
)
from app.scrum.schedule import Schedule, latest_sprint_end, schedule_end, schedule_problem
from app.tas.controller import delete_office_hours_of
from app.utils import class_image
from app.utils.class_banner import upload_class_banner
from app.utils.generators import generate_course_code, normalize_course_code

logger = logging.getLogger(__name__)

#: Roster rows deleted in one request: their ids travel in its address.
_ROSTER_IDS_PER_DELETE = 100


def normalize_roster_status(raw: str) -> str:
    """Map a UCSC roster Status cell to our classStatus enum value."""
    key = raw.strip().lower()
    if key in ("enrolled", "e"):
        return "enrolled"
    if key in ("waitlisted", "wait list", "waitlist", "waiting"):
        return "waitlisted"
    if key in ("dropped", "drop"):
        return "dropped"
    raise ValueError(f"Unknown roster status: {raw!r}")


def _roster_entry_name(entry: dict | None) -> str | None:
    """Build a display name from roster entry first/last name columns."""
    if not entry:
        return None
    first = (entry.get("first_name") or "").strip()
    last = (entry.get("last_name") or "").strip()
    full = f"{first} {last}".strip()
    return full or None


def _resolve_roster_export_names(
    profile: dict | None,
    roster_entry: dict | None,
) -> tuple[str, str]:
    """First/last for CSV export: roster CSV names, then profile, then empty."""
    if roster_entry:
        first = (roster_entry.get("first_name") or "").strip()
        last = (roster_entry.get("last_name") or "").strip()
        if first or last:
            return first, last
    if profile:
        first = (profile.get("first_name") or "").strip()
        last = (profile.get("last_name") or "").strip()
        if first or last:
            return first, last
    return "", ""


def _format_project_export(project_names: list[str]) -> str:
    return ", ".join(project_names) if project_names else ""


def _resolve_roster_display_name(
    profile: dict | None,
    roster_entry: dict | None,
    email: str,
) -> str:
    """
    Display name for a roster row.

    Prefer the matched profile name; if empty, use the roster CSV name;
    otherwise derive from email.
    """
    if profile:
        first = (profile.get("first_name") or "").strip()
        last = (profile.get("last_name") or "").strip()
        full = f"{first} {last}".strip()
        if full:
            return full

    roster_name = _roster_entry_name(roster_entry)
    if roster_name:
        return roster_name

    local = email.split("@")[0]
    if not local:
        return email
    return local.replace(".", " ").replace("_", " ").title()


def _require_owner(client, user_id: str, class_id, *, columns: str = authz.CLASS_COLUMNS) -> dict:
    """Return the class row when ``user_id`` created the class.

    One round trip. 404 when the class does not exist, 403 when someone else
    created it.
    """
    return authz.require_class_instructor(client, user_id, class_id, columns=columns)


def _email_invites(
    client, cid: str, class_row: dict, plans: list[invites.InvitePlan], instructor_id: str
) -> list[str | None]:
    """Email every plan that has an address to email, through the outbox. The outcome per plan.

    One ``class_invite`` row per email, inserted by ``outbox.enqueue`` and leased to the calling
    request, which sends them before it answers, for up to
    ``settings.EMAIL_INLINE_BUDGET_SECONDS``. What that leaves unsent, and what fails for now,
    the dispatcher retries. When the rows cannot be queued, the failure is raised and this
    request sends nothing; of a list long enough for several inserts, the rows already in go out
    from the dispatcher.

    Returns, in the order of ``plans``: "sent", "queued", "failed" or "skipped", and ``None`` for
    a plan with nothing to send.
    """
    context = invites.invite_email_context(class_row)
    rows = [
        outbox.OutboxRow(
            kind="class_invite",
            to_email=plan.deliver_to,
            payload={**context, "registered": plan.registered},
            user_id=plan.user_id,
            class_id=cid,
            created_by=instructor_id,
        )
        if plan.deliver_to
        else None
        for plan in plans
    ]
    to_send = [row for row in rows if row is not None]
    if not to_send:
        return [None] * len(plans)
    inserted = outbox.enqueue(client, to_send, owned=True)
    outcomes = outbox.deliver_owned_rows(
        client, inserted, budget_seconds=settings.EMAIL_INLINE_BUDGET_SECONDS
    )
    # Without a dedupe key every row is inserted; one that somehow was not was never sent.
    return [None if row is None else outcomes.get(row.id, "failed") for row in rows]


def _reported_status(plan: invites.InvitePlan, outcome: str | None) -> str:
    """The status ``bulk_invite_students`` reports for ``plan`` once its email's ``outcome`` is in.

    A new enrollment stands whatever became of its email. An invite or a reminder is ``queued``
    while the outbox keeps trying, and ``email_failed`` once it gave up or skipped the address.
    """
    if plan.status not in ("invited", "already_enrolled") or outcome == "sent":
        return plan.status
    return "queued" if outcome == "queued" else "email_failed"


#: The answer ``invite_student_to_class`` gives for each plan status and email outcome. An
#: outcome missing here answers 502.
_INVITE_ANSWERS: dict[str, dict[str, str]] = {
    "invited": {
        "sent": "Invitation email sent",
        "queued": "Invitation email queued; it will be sent shortly",
    },
    "enrolled": {
        "sent": "Student invited successfully",
        "queued": "Student enrolled; the notification email is queued and will be retried",
        "failed": "Student enrolled, but the notification email could not be sent",
        "skipped": "Student enrolled, but the notification email could not be sent",
    },
    "already_enrolled": {
        "sent": "Student already enrolled; invitation email resent",
        "queued": "Student already enrolled; invitation email queued",
    },
}


def _build_profile_email_map(profiles: list[dict]) -> dict[str, dict]:
    """Map lowercase roster email → profile row (edu_email takes precedence)."""
    email_map: dict[str, dict] = {}
    for profile in profiles:
        primary = (profile.get("email") or "").strip().lower()
        edu = (profile.get("edu_email") or "").strip().lower()
        if edu:
            email_map[edu] = profile
        if primary and primary not in email_map:
            email_map[primary] = profile
    return email_map


def _parse_roster_csv(csv_text: str) -> tuple[list[dict], list[dict]]:
    """Parse a UCSC roster CSV into ``(students, skipped)``.

    ``students`` holds one row per email and section (the last one wins). A row without a section
    belongs to the file's only one; a file that names several is refused, and one that names none
    gives ``None``. ``skipped`` holds the rows with no email as ``{row, name}``: the row's line in
    the file, and the student's name or ``None``. An email is what a roster entry is matched and
    invited by, so those rows can't be added, and their sections don't count. A row with nothing
    in it is ignored.
    """
    if csv_text.startswith("\ufeff"):
        csv_text = csv_text[1:]

    reader = csv.DictReader(io.StringIO(csv_text))
    if not reader.fieldnames:
        raise HTTPException(status_code=400, detail="CSV has no header row")

    headers = [h.strip().lower() for h in reader.fieldnames if h]
    if headers.count("section") > 1:
        # Reading one of them would be a guess, and a blank one would replace every section.
        raise HTTPException(status_code=400, detail="CSV has more than one 'Section' column")
    field_map = {h.strip().lower(): h for h in reader.fieldnames if h}
    email_col = field_map.get("email address") or field_map.get("email")
    status_col = field_map.get("status")
    first_name_col = field_map.get("first name")
    last_name_col = field_map.get("last name")
    section_col = field_map.get("section")
    if not email_col or not status_col:
        raise HTTPException(
            status_code=400,
            detail="CSV must include 'Email Address' and 'Status' columns",
        )

    listed: list[tuple[int, dict]] = []
    skipped: list[dict] = []
    for row in reader:
        row_num = reader.line_num
        email_raw = (row.get(email_col) or "").strip()
        status_raw = (row.get(status_col) or "").strip()
        first_name = (row.get(first_name_col) or "").strip() if first_name_col else ""
        last_name = (row.get(last_name_col) or "").strip() if last_name_col else ""
        section_raw = (row.get(section_col) or "").strip() if section_col else ""
        if not email_raw:
            if any(isinstance(cell, str) and cell.strip() for cell in row.values()):
                name = " ".join(part for part in (first_name, last_name) if part)
                skipped.append({"row": row_num, "name": name or None})
            continue
        email = email_raw.lower()
        try:
            status = normalize_roster_status(status_raw)
            section = section_name(section_raw)
        except ValueError as exc:
            raise HTTPException(
                status_code=400,
                detail=f"Row {row_num}: {exc}",
            ) from exc
        student = {
            "email": email,
            "status": status,
            "section": section,
            "first_name": first_name,
            "last_name": last_name,
        }
        listed.append((row_num, student))

    if not listed:
        if skipped:
            raise HTTPException(
                status_code=400, detail="No row in this CSV has an email, so no student was added"
            )
        raise HTTPException(status_code=400, detail="CSV contains no student rows")

    named = sorted({student["section"] for _, student in listed} - {None})
    for row_num, student in listed:
        if student["section"] is None and named:
            if len(named) > 1:
                raise HTTPException(
                    status_code=400,
                    detail=f"Row {row_num}: No section, and this file lists more than one",
                )
            student["section"] = named[0]

    deduped = {(student["email"], student["section"]): student for _, student in listed}
    return list(deduped.values()), skipped


def _generate_tsr_assignments(
    client,
    class_id: str,
    term: str,
    start_date: datetime.date,
    tsr_count: int | None = None,
    institution_id: UUID | str | None = None,
) -> None:
    """
    Auto-create TSR assignments for a new class.

    Assignments open after the first 2 weeks of class (start_date + 14 days)
    and are each one week long, one per sprint week.
    Each assignment also gets `due_at`, the first instant after its close_date in the school's zone.
    One whose `due_at` has already passed (a back-dated start) is created as a draft: published,
    it would be frozen the moment it exists. The instructor publishes it if wanted.

    Default counts (overridable via tsr_count; see ``terms.default_tsr_count``):
      Fall / Winter / Spring  →  5 TSR assignments
      Summer                  →  3 TSR assignments
    """
    count = tsr_count if tsr_count is not None else terms.default_tsr_count(term)
    count = max(1, min(count, 20))  # safety clamp

    first_open = start_date + datetime.timedelta(days=14)
    tz = institution_timezone(institution_id)
    now = deadlines.now_utc()

    assignments = []
    for week in range(1, count + 1):
        anchor = first_open + datetime.timedelta(weeks=week - 1)
        # Snap to the Sunday that starts the anchor's week (US convention: week starts Sunday)
        days_since_sunday = (anchor.weekday() + 1) % 7
        open_date = anchor - datetime.timedelta(days=days_since_sunday)
        close_date = open_date + datetime.timedelta(days=3)  # Wednesday
        due_at = deadlines.due_at_for(close_date, tz)
        assignments.append(
            {
                "Title": f"TSR {week}",
                "open_date": open_date.isoformat(),
                "close_date": close_date.isoformat(),
                "due_at": due_at.isoformat() if due_at else None,
                "status": "draft" if due_at is not None and due_at <= now else "publish",
                "class_id": class_id,
                "assignment_type": "tsr",
            }
        )

    try:
        client.table("assignments").insert(assignments).execute()
        logger.info(
            "Auto-created %d TSR assignments for class %s (term=%r)",
            len(assignments),
            class_id,
            term,
        )
    except Exception:
        # WARN: If TSR auto-creation fails, the class still exists but has no
        # TSR schedule. Tracked as a silent-failure risk.
        logger.warning(
            "Failed to auto-create TSR assignments for class %s (term=%r) — "
            "class was created but TSR schedule is missing",
            class_id,
            term,
            exc_info=True,
        )


_COURSE_CODE_ATTEMPTS = 5


def _pick_course_code(client) -> str | None:
    """A freshly generated course code that no class uses yet, or ``None``.

    Generates ``_COURSE_CODE_ATTEMPTS`` candidates and probes them in one read
    (it used to be one read per attempt). The probe stays case-insensitive: a code
    stored in lower case still blocks the same letters in upper case.
    """
    candidates = list(
        dict.fromkeys(generate_course_code().upper() for _ in range(_COURSE_CODE_ATTEMPTS))
    )
    probe = ",".join(f"course_code.ilike.{invites.postgrest_value(code)}" for code in candidates)
    rows = client.table("classes").select("course_code").or_(probe).execute().data or []
    taken = {(row.get("course_code") or "").upper() for row in rows}
    return next((code for code in candidates if code not in taken), None)


def _day_label(day: datetime.date) -> str:
    """A day as the class routes' refusals name it: "Dec 4, 2026"."""
    return f"{day:%b} {day.day}, {day.year}"


#: 422: a class's sprint schedule (spec D20) must fit the class's dates. Its first sprint can't
#: start before the class's first week of term, nor after the latest last day of classes the class
#: allows (the end of week 53, as ``END_TOO_LATE`` bounds the last day itself), and its last one
#: can't end after the Sunday of the week that holds the last day of classes, ``end``. Days are
#: named as :func:`_day_label` names them ("Dec 4, 2026"), as the attendance refusal does.
SPRINTS_BEFORE_START = "The first sprint starts before the class does"
SPRINTS_START_TOO_LATE = "The first sprint must start within a year of the first week of term"
SPRINTS_PAST_END = "The sprints run past the last day of classes ({end})"
#: 409: a last day of classes whose week ends before the class's last sprint does (spec D20). ``k``
#: is the sprint count and ``end`` the last sprint's last day ("Dec 6, 2026").
END_DATE_BEFORE_SPRINTS = "Sprint {k} ends {end}; change the sprint schedule first"


def _require_schedule_fits(
    schedule: Schedule,
    *,
    class_start: datetime.date | None,
    class_end: datetime.date | None,
) -> None:
    """422 when ``schedule`` does not fit the class's dates, with the sentence for the first
    problem :func:`~app.scrum.schedule.schedule_problem` finds:

    - :data:`SPRINTS_BEFORE_START`: it starts before ``class_start``;
    - :data:`SPRINTS_START_TOO_LATE`: it starts after the latest last day of classes
      ``class_start`` allows, or so late that its days would pass the end of the calendar, which
      bounds a class with no dates too (a day that late can only be a typo, so the same sentence);
    - :data:`SPRINTS_PAST_END`: its last sprint ends after the Sunday of the week (Monday to
      Sunday) that holds ``class_end`` (:func:`~app.scrum.schedule.latest_sprint_end`).

    A class date that is not set allows any day on its side. No first day makes this raise anything
    else, so a stored schedule's days can always be worked out. Reads nothing."""
    problem = schedule_problem(
        start_on=schedule.start_on,
        count=schedule.count,
        frequency=schedule.frequency,
        class_start=class_start,
        class_end=class_end,
    )
    if problem == "SPRINTS_BEFORE_START":
        raise HTTPException(status_code=422, detail=SPRINTS_BEFORE_START)
    if problem == "SPRINTS_START_TOO_LATE":
        raise HTTPException(status_code=422, detail=SPRINTS_START_TOO_LATE)
    if problem == "SPRINTS_PAST_END":
        raise HTTPException(
            status_code=422, detail=SPRINTS_PAST_END.format(end=_day_label(class_end))
        )


def create_class(
    name: str,
    description: str | None,
    term: str,
    start_date: datetime.date,
    user_id: str,
    tsr_count: int | None = None,
    institution_id: UUID | str | None = None,
    external_tasks_url: str | None = None,
    end_date: datetime.date | None = None,
    *,
    sprint_count: int,
    sprint_frequency: str,
    sprints_start_on: datetime.date | None = None,
) -> dict:
    """
    Create a new class with a unique course code and auto-generate TSR assignments.

    After the class is created, TSR assignments are automatically generated
    starting after the first 2 weeks of class. tsr_count overrides the
    term-based default (5 for Fall/Winter/Spring, 3 for Summer). ``institution_id`` must name
    an existing institution (400 otherwise); omitted, the class has none.
    ``external_tasks_url`` (validated by the request model) is the class's "Tasks - External"
    sidebar link; omitted, the class has none. ``end_date`` (the request model refuses one before
    ``start_date``) is the class's last day of classes; omitted, none is stored and the class
    keeps its term's fixed length.

    ``sprint_count``, ``sprint_frequency`` and ``sprints_start_on`` (``start_date`` when omitted)
    are the class's sprint schedule (spec D20). It must start on or after ``start_date``, within a
    year of it, and end by the Sunday of the week that holds ``end_date`` when there is one: 422
    otherwise (:func:`_require_schedule_fits`), before anything is read or written.

    Returns the class row.
    """
    schedule = Schedule(sprints_start_on or start_date, sprint_count, sprint_frequency)
    try:
        _require_schedule_fits(schedule, class_start=start_date, class_end=end_date)
        if institution_id is not None and not is_known_institution(institution_id):
            raise HTTPException(status_code=400, detail="Unknown institution")

        client = get_client()

        year = start_date.year

        course_code = _pick_course_code(client)

        if not course_code:
            raise HTTPException(status_code=500, detail="Failed to generate unique course code")

        class_data: dict = {
            "name": name,
            "created_by": user_id,
            "course_code": course_code,
            "year": year,
            "term": term,
            "start_date": start_date.isoformat(),
            "status": "active",
            "sprint_count": schedule.count,
            "sprint_frequency": schedule.frequency,
            "sprints_start_on": schedule.start_on.isoformat(),
        }
        if description is not None:
            class_data["description"] = description
        if institution_id is not None:
            class_data["institution_id"] = str(institution_id)
        if external_tasks_url is not None:
            class_data["external_tasks_url"] = external_tasks_url
        if end_date is not None:
            class_data["end_date"] = end_date.isoformat()

        result = client.table("classes").insert(class_data).execute()
        new_class = result.data[0]
        class_id = new_class["id"]

        image_url = upload_class_banner(client, str(class_id))
        if image_url:
            update_result = (
                client.table("classes")
                .update({"image_url": image_url})
                .eq("id", class_id)
                .execute()
            )
            if update_result.data:
                new_class = update_result.data[0]

        logger.info(
            "Class created | class_id=%s name=%r course_code=%s term=%r created_by=%s",
            class_id,
            name,
            course_code,
            term,
            user_id,
        )

        # Auto-generate TSR assignments for this class
        _generate_tsr_assignments(client, class_id, term, start_date, tsr_count, institution_id)

        return new_class
    except HTTPException:
        raise
    except Exception:
        logger.exception("Error creating class | name=%r user_id=%s", name, user_id)
        raise HTTPException(status_code=500, detail="Failed to create class")


def _enrollment_counts_by_class(client, class_ids: list) -> dict[str, int]:
    """Count enrolled students per class_id (empty list → empty dict).

    TAs (``enrollment_role == 'ta'``) are overseers, not part of the student
    population, so they're excluded from the count surfaced as ``enrolled_count``.

    Paged: a professor's finished classes alone can hold more enrollments than one answer does.
    """
    if not class_ids:
        return {}
    enrollments = paged(
        lambda count: (
            client.table("class_enrollments")
            .select("id, class_id, enrollment_role", count=count)
            .in_("class_id", class_ids)
            .order("id")
        )
    )
    counts: dict[str, int] = {}
    for row in enrollments:
        if (row.get("enrollment_role") or "student") == "ta":
            continue
        cid = row["class_id"]
        counts[cid] = counts.get(cid, 0) + 1
    return counts


def _attach_enrolled_counts(classes: list[dict], count_by_class: dict[str, int]) -> None:
    for cls in classes:
        cls["enrolled_count"] = count_by_class.get(cls["id"], 0)


#: The class columns an enrolled student or TA may see (no review Zoom room, no settings). The
#: "Tasks - External" link is for everyone in the class: it is their sidebar's item. So is the last
#: day of classes: TA Meetings run through it, for the team's students as much as for its TA.
_ENROLLED_CLASS_COLUMNS = (
    "id, name, description, created_by, created_at, course_code, status, term, start_date, "
    "end_date, year, image_url, external_tasks_url"
)


def get_classes_for_user(user_id: str) -> list:
    """Every class the user created or is enrolled in, each with ``my_role``.

    ``my_role`` is ``'instructor'`` for a class the user created, else the enrollment role
    (``'ta'``, or ``'student'`` for anything else). A class the user both created and is
    enrolled in is listed once, as taught. Created classes come first with the full row;
    enrolled ones carry the columns students may see plus ``teacher_email``. Every class carries
    ``enrolled_count`` (students, not TAs) and ``institution`` (``{id, name, slug}`` or ``None``).

    Round trips: the created and the enrolled classes in one concurrent wave, then the
    enrollment counts. Institutions come from their in-process cache.
    """
    try:
        client = get_client()
        institutions = load_institutions()
        reads = fan_out(
            {
                "owned": lambda: (
                    (client.table("classes").select("*").eq("created_by", user_id).execute()).data
                    or []
                ),
                "enrolled": lambda: (
                    (
                        client.table("class_enrollments")
                        .select(
                            f"enrollment_role, classes({_ENROLLED_CLASS_COLUMNS}, institution_id, "
                            "instructor:profiles!classes_created_by_fkey(email))"
                        )
                        .eq("user_id", user_id)
                        .execute()
                    ).data
                    or []
                ),
            }
        )

        classes: list[dict] = []
        seen: set[str] = set()
        for cls in reads["owned"]:
            cls["my_role"] = authz.ROLE_INSTRUCTOR
            classes.append(cls)
            seen.add(str(cls["id"]))
        for row in reads["enrolled"]:
            cls = row.get("classes")
            if not cls or str(cls["id"]) in seen:
                continue
            instructor = cls.pop("instructor", None) or {}
            cls["teacher_email"] = instructor.get("email")
            cls["my_role"] = (
                authz.ROLE_TA if row.get("enrollment_role") == authz.ROLE_TA else authz.ROLE_STUDENT
            )
            classes.append(cls)
            seen.add(str(cls["id"]))
        if not classes:
            return []

        summaries = institution_summaries(institutions)
        for cls in classes:
            institution_id = cls.get("institution_id")
            cls["institution"] = summaries.get(str(institution_id)) if institution_id else None

        _attach_enrolled_counts(
            classes, _enrollment_counts_by_class(client, [c["id"] for c in classes])
        )
        return classes
    except HTTPException:
        raise
    except Exception:
        logger.exception("Error fetching classes | user_id=%s", user_id)
        raise HTTPException(status_code=500, detail="Failed to fetch classes")


def update_class_status(class_id: UUID, status: str, instructor_id: str) -> dict:
    """
    Update a class lifecycle status. Only the class instructor may change status.
    """
    if status not in {"active", "complete"}:
        raise HTTPException(status_code=400, detail="Status must be 'active' or 'complete'")

    try:
        client = get_client()
        cid = str(class_id)

        _require_owner(client, instructor_id, cid)

        update_result = client.table("classes").update({"status": status}).eq("id", cid).execute()
        if not update_result.data:
            raise HTTPException(status_code=500, detail="Failed to update class status")

        updated = update_result.data[0]
        logger.info(
            "Class status updated | class_id=%s status=%s updated_by=%s",
            class_id,
            status,
            instructor_id,
        )
        return updated
    except HTTPException:
        raise
    except Exception:
        logger.exception(
            "Error updating class status | class_id=%s status=%s",
            class_id,
            status,
        )
        raise HTTPException(status_code=500, detail="Failed to update class status")


def update_class_external_tasks_url(
    class_id: UUID, external_tasks_url: str | None, instructor_id: str
) -> dict:
    """Set, change or remove (``None``) the class's "Tasks - External" sidebar link.

    Only the class instructor may (404 for a missing class, 403 for anyone else). The link
    arrives validated by the request model. Returns the updated class row.
    """
    try:
        client = get_client()
        cid = str(class_id)

        _require_owner(client, instructor_id, cid)

        update_result = (
            client.table("classes")
            .update({"external_tasks_url": external_tasks_url})
            .eq("id", cid)
            .execute()
        )
        if not update_result.data:
            raise HTTPException(status_code=500, detail="Failed to update the tasks link")

        logger.info(
            "Class tasks link %s | class_id=%s updated_by=%s",
            "set" if external_tasks_url else "removed",
            class_id,
            instructor_id,
        )
        return update_result.data[0]
    except HTTPException:
        raise
    except Exception:
        logger.exception("Error updating class tasks link | class_id=%s", class_id)
        raise HTTPException(status_code=500, detail="Failed to update the tasks link")


def set_class_image(class_id: UUID, data: bytes, instructor_id: str) -> dict:
    """Store ``data`` as the class's image, in place of the one it has.

    Only the class instructor may (404 for a missing class, 403 for anyone else), checked before
    anything is stored. The file must be a JPEG, PNG or WebP by its content (400) of at most
    :data:`~app.utils.class_image.MAX_IMAGE_BYTES` (413).

    The old file goes last, once the class points at the new one. When the update raises, the new
    file stays: the write may have gone through, and the card would then show a deleted image.
    Returns the updated class row.
    """
    client = get_client()
    cid = str(class_id)
    class_row = _require_owner(client, instructor_id, cid, columns=_CLASS_IMAGE_COLUMNS)

    if len(data) > class_image.MAX_IMAGE_BYTES:
        raise HTTPException(status_code=413, detail="The image is too large. The limit is 2 MB.")
    extension = class_image.image_extension(data)
    if extension is None:
        raise HTTPException(status_code=400, detail="Choose a JPEG, PNG or WebP image.")

    try:
        image_url = class_image.store(client, cid, data, extension)
    except Exception:
        logger.exception("Error storing a class image | class_id=%s", cid)
        raise HTTPException(status_code=500, detail="Failed to save the class image") from None

    return _point_class_at_image(client, class_row, image_url, instructor_id)


def remove_class_image(class_id: UUID, instructor_id: str) -> dict:
    """Clear the class's image; the web client then draws the class's gradient itself.

    Only the class instructor may (404 for a missing class, 403 for anyone else). Clearing a class
    that has none is not an error. Returns the updated class row.
    """
    client = get_client()
    class_row = _require_owner(client, instructor_id, class_id, columns=_CLASS_IMAGE_COLUMNS)
    return _point_class_at_image(client, class_row, None, instructor_id)


_CLASS_IMAGE_COLUMNS = f"{authz.CLASS_COLUMNS}, image_url"


def _point_class_at_image(
    client, class_row: dict, image_url: str | None, instructor_id: str
) -> dict:
    """Write ``image_url`` to the class, then delete the image it had. Returns the updated row."""
    cid = str(class_row["id"])
    result = client.table("classes").update({"image_url": image_url}).eq("id", cid).execute()
    if not result.data:
        class_image.delete_stored(client, cid, image_url)
        raise HTTPException(status_code=500, detail="Failed to update the class image")
    class_image.delete_stored(client, cid, class_row.get("image_url"))
    logger.info(
        "Class image %s | class_id=%s updated_by=%s",
        "set" if image_url else "removed",
        cid,
        instructor_id,
    )
    return result.data[0]


def _class_project_ids(client, class_id: str) -> list[str]:
    """The id of every project (team) in the class. One read."""
    rows = client.table("projects").select("id").eq("class_id", class_id).execute().data or []
    return [row["id"] for row in rows]


def _refuse_hiding_attendance(
    client,
    project_ids: list[str],
    term: str | None,
    start: datetime.date,
    end_date: datetime.date,
) -> None:
    """409 when ``end_date`` would leave a week that already has attendance past the term.

    TA Meetings counts its weeks from the last day (``terms.term_week_count``) and refuses a week
    past that count, so marks recorded there could no longer be opened. One read: the class's
    highest week above the new count, newest first. The detail names the first day of that week,
    the earliest last day that keeps every recorded week. A class with no teams has no attendance,
    so nothing is read.
    """
    if not project_ids:
        return
    weeks = terms.term_week_count(term, start, end_date)
    latest = (
        client.table("attendance")
        .select("week_number")
        .in_("project_id", project_ids)
        .gt("week_number", weeks)
        .order("week_number", desc=True)
        .limit(1)
        .execute()
    ).data
    if latest:
        week = int(latest[0]["week_number"])
        earliest = start + datetime.timedelta(weeks=week - 1)
        raise HTTPException(
            status_code=409,
            detail=f"Week {week} already has attendance. Pick {_day_label(earliest)} or later.",
        )


def update_class_end_date(class_id: UUID, end_date: datetime.date, instructor_id: str) -> dict:
    """Set or change the class's last day of classes (before finals).

    Only the class instructor may (404 for a missing class, 403 for anyone else). For a class with
    a ``start_date`` the day must also be:

    - from that first week of term to a year after it, that is, at most 370 days on (400);
    - late enough to keep every week that already has attendance (409; the detail names the
      earliest day that does). TA Meetings counts its weeks from the last day, so a week past it
      could no longer be opened.

    A class with no ``start_date`` has nothing to count from or to fall before, so any day goes
    there: its weeks stay the term's fixed length. A class with a sprint schedule, with or without
    a ``start_date``, also needs the day in the week (Monday to Sunday) its last sprint ends in, or
    later (:func:`~app.scrum.schedule.latest_sprint_end`; 409 :data:`END_DATE_BEFORE_SPRINTS`,
    naming that sprint and its last day): the instructor shortens the schedule first. Nothing is
    written when a day is refused.

    Round trips: the owner check (it reads ``term``, ``start_date`` and the sprint schedule with the
    class) runs beside the class's team ids; then one attendance read, only for a class with a
    start date and teams; then the update. At most 4 queries in 3 waves. Returns the updated class
    row.
    """
    try:
        client = get_client()
        cid = str(class_id)

        reads = fan_out(
            {
                "class": lambda: _require_owner(
                    client,
                    instructor_id,
                    cid,
                    columns=(
                        "id, created_by, term, start_date, "
                        "sprint_count, sprint_frequency, sprints_start_on"
                    ),
                ),
                "project_ids": lambda: _class_project_ids(client, cid),
            }
        )
        class_row = reads["class"]
        if class_row.get("start_date") is not None:
            start = datetime.date.fromisoformat(class_row["start_date"])
            if end_date < start:
                raise HTTPException(status_code=400, detail=END_BEFORE_START)
            if end_date > terms.latest_last_day(start):
                raise HTTPException(status_code=400, detail=END_TOO_LATE)
            _refuse_hiding_attendance(
                client, reads["project_ids"], class_row.get("term"), start, end_date
            )
        schedule = Schedule.from_class(class_row)
        if schedule is not None:
            last_day = schedule_end(schedule.start_on, schedule.count, schedule.frequency)
            if last_day > latest_sprint_end(end_date):
                raise HTTPException(
                    status_code=409,
                    detail=END_DATE_BEFORE_SPRINTS.format(
                        k=schedule.count, end=_day_label(last_day)
                    ),
                )

        update_result = (
            client.table("classes")
            .update({"end_date": end_date.isoformat()})
            .eq("id", cid)
            .execute()
        )
        if not update_result.data:
            raise HTTPException(status_code=500, detail="Failed to update the last day of classes")

        logger.info(
            "Class end date set | class_id=%s end_date=%s updated_by=%s",
            class_id,
            end_date,
            instructor_id,
        )
        return update_result.data[0]
    except HTTPException:
        raise
    except Exception:
        logger.exception("Error updating class end date | class_id=%s", class_id)
        raise HTTPException(status_code=500, detail="Failed to update the last day of classes")


def _class_day(class_row: dict, column: str) -> datetime.date | None:
    """A date column of a class row (ISO text from PostgREST), or None when it is not set."""
    value = class_row.get(column)
    return None if value is None else datetime.date.fromisoformat(str(value))


def _class_teams(client, class_id: str) -> list[dict]:
    """The ``id`` and ``name`` of every team in the class, by name and then id. One read."""
    rows = client.table("projects").select("id, name").eq("class_id", class_id).execute().data or []
    return sorted(rows, key=lambda team: (team["name"], str(team["id"])))


def _refuse_sprints_in_use(client, teams: list[dict], count: int) -> None:
    """409 :data:`~app.scrum.controller.SPRINTS_IN_USE` when a story or a document is in a team's
    sprint beyond ``count``, which a schedule of ``count`` sprints deletes; archived stories count, as
    in :func:`~app.scrum.controller.ensure_project_sprints`.

    The first such team in ``teams``' order is named, with its lowest such sprint. One read: the
    teams' sprints whose ``sequence`` is above ``count``, each with its stories' and documents' ids
    (:data:`~app.scrum.controller.SPRINT_WORK_EMBEDS`). None without teams. Sprints with no
    ``sequence`` are never deleted, so never read.
    """
    if not teams:
        return
    team_ids = [team["id"] for team in teams]
    beyond = (
        client.table("sprints")
        .select(f"project_id, sequence, {SPRINT_WORK_EMBEDS}")
        .in_("project_id", team_ids)
        .gt("sequence", count)
        .execute()
    ).data or []
    lowest: dict[str, int] = {}
    for sprint in beyond:
        if sprint_in_use(sprint):
            team_id, k = str(sprint["project_id"]), sprint["sequence"]
            lowest[team_id] = min(k, lowest.get(team_id, k))
    for team in teams:
        k = lowest.get(str(team["id"]))
        if k is not None:
            raise HTTPException(
                status_code=409, detail=SPRINTS_IN_USE.format(team=team["name"], k=k)
            )


def update_class_sprints(
    class_id: UUID, instructor_id: str, data: UpdateClassSprintsRequest
) -> dict:
    """Set or change the class's sprint schedule, and make every team's sprints follow it (spec
    D20).

    Who can call: the class instructor (404 for a missing class, 403 for anyone else).

    Raises, before anything is written:

    - 422 when the schedule does not fit the class's dates (:func:`_require_schedule_fits`, the
      rules a new class's schedule follows);
    - 409 :data:`~app.scrum.controller.SPRINTS_IN_USE` when a team has a story in a sprint the new
      count would delete. Teams are taken by name, then id: the first such team is named, with its
      lowest such sprint.

    Then it writes the class row, and each team's sprints follow the schedule
    (:func:`~app.scrum.controller.ensure_project_sprints`: the missing ones made, the changed ones
    rewritten in place, the ones beyond the count deleted), the teams fanned out. A team whose
    sprints already follow it costs one read and writes nothing, so the same schedule sent again
    changes no sprint.

    The class row goes first so it stays the source of truth: should a team's sprints fail to
    follow (an outage, or a story moved after the check into a sprint the change deletes), the
    request fails with the class and possibly other teams already changed. The same request again
    finishes the rest, and a team created meanwhile takes its sprints from the class row.

    Returns ``{"class": <the updated row>, "teams", "created", "updated", "deleted"}``: the number of
    teams and the sprints written, summed over them. Round trips: the owner check (the class's
    dates) beside the class's teams; their sprints beyond the count with their stories, when there
    are teams; the class update; then per team one read and at most a delete, an insert and an
    upsert.
    """
    schedule = Schedule(data.sprints_start_on, data.sprint_count, data.sprint_frequency)
    try:
        client = get_client()
        cid = str(class_id)

        reads = fan_out(
            {
                "class": lambda: _require_owner(
                    client, instructor_id, cid, columns="id, created_by, start_date, end_date"
                ),
                "teams": lambda: _class_teams(client, cid),
            }
        )
        class_row, teams = reads["class"], reads["teams"]
        _require_schedule_fits(
            schedule,
            class_start=_class_day(class_row, "start_date"),
            class_end=_class_day(class_row, "end_date"),
        )
        _refuse_sprints_in_use(client, teams, schedule.count)

        update_result = (
            client.table("classes")
            .update(
                {
                    "sprint_count": schedule.count,
                    "sprint_frequency": schedule.frequency,
                    "sprints_start_on": schedule.start_on.isoformat(),
                }
            )
            .eq("id", cid)
            .execute()
        )
        if not update_result.data:
            raise HTTPException(status_code=500, detail="Failed to update the sprint schedule")

        # Each job writes only its own team's sprints, so the teams' writes are independent.
        written = fan_out(
            {
                str(team["id"]): (
                    lambda team=team: ensure_project_sprints(
                        client,
                        project_id=str(team["id"]),
                        project_name=team["name"],
                        schedule=schedule,
                    )
                )
                for team in teams
            }
        )
        totals = {
            change: sum(counts[change] for counts in written.values())
            for change in ("created", "updated", "deleted")
        }
        logger.info(
            "Class sprint schedule set | class_id=%s count=%s frequency=%s start=%s teams=%s "
            "created=%s updated=%s deleted=%s updated_by=%s",
            class_id,
            schedule.count,
            schedule.frequency,
            schedule.start_on,
            len(teams),
            totals["created"],
            totals["updated"],
            totals["deleted"],
            instructor_id,
        )
        return {"class": update_result.data[0], "teams": len(teams), **totals}
    except HTTPException:
        raise
    except Exception:
        logger.exception("Error updating class sprint schedule | class_id=%s", class_id)
        raise HTTPException(status_code=500, detail="Failed to update the sprint schedule")


def join_class_by_code(course_code: str, user_id: str) -> dict:
    """
    Enroll the caller in a class using its course code (anyone but its instructor)

    Args:
        course_code: Course code to join
        user_id: the caller's user id

    Returns:
        Dictionary with message and class data

    Raises:
        HTTPException: If course code is invalid or database error occurs
    """
    try:
        # Exact match on a validated code. This used to be an ``ilike``, which made ``%``
        # (or ``Q%``) a valid "code" that joined whichever class PostgREST listed first.
        code = normalize_course_code(course_code)
        if code is None:
            raise HTTPException(status_code=404, detail="Invalid course code")
        course_code = code

        client = get_client()
        # The columns an enrolled student or TA may see: the instructor-only ones
        # (review_zoom_url, review_period_open, can_students_make_project, ...) never reach the
        # joiner, on this call or by re-posting the same code once already enrolled.
        class_result = (
            client.table("classes")
            .select(_ENROLLED_CLASS_COLUMNS)
            .eq("course_code", course_code)
            .execute()
        )
        if not class_result.data or len(class_result.data) == 0:
            raise HTTPException(status_code=404, detail="Invalid course code")

        class_row = class_result.data[0]

        if str(class_row.get("created_by")) == str(user_id):
            raise HTTPException(status_code=409, detail="You are the instructor of this class")

        # Check if already enrolled
        existing = (
            client.table("class_enrollments")
            .select("id")
            .eq("class_id", class_row["id"])
            .eq("user_id", user_id)
            .execute()
        )
        if existing.data and len(existing.data) > 0:
            logger.debug(
                "join_class_by_code: user already enrolled | user_id=%s class_id=%s",
                user_id,
                class_row["id"],
            )
            return {"message": "Already enrolled", "class": class_row}

        # Create enrollment
        enrollment_data = {"class_id": class_row["id"], "user_id": user_id}
        client.table("class_enrollments").insert(enrollment_data).execute()

        logger.info(
            "User joined class | user_id=%s class_id=%s course_code=%s",
            user_id,
            class_row["id"],
            course_code,
        )
        return {"message": "Joined class successfully", "class": class_row}
    except HTTPException:
        raise
    except Exception:
        logger.exception("Error joining class | course_code=%s user_id=%s", course_code, user_id)
        raise HTTPException(status_code=500, detail="Failed to join class")


def invite_student_to_class(class_id: UUID, student_email: str, instructor_id: str) -> dict:
    """
    Invite a student to a class by email.

    If the student already has a GrepThink account, enroll them and send a
    notification email. If they are on the roster but not registered yet, send
    a signup invitation with the class access code instead of returning 404.
    Any account can be enrolled, whatever its role (an account that teaches
    elsewhere can be enrolled here, and made a TA later), except the class
    instructor's own: 409, the answer ``join_class_by_code`` gives them too. That
    includes an account that has not picked a role yet, which joining by code
    refuses: here the instructor named the address, and the app sends such a user
    to /select before they can use anything.

    The address is planned as one address of a bulk invite is (``invites.plan_invites``)
    and the email goes through the outbox (``_email_invites``). The answer says
    whether it was sent or queued for the dispatcher to retry. An invitation or
    reminder that cannot be delivered answers 502; a new enrollment stands either
    way, and its answer says what became of the email. A lookup or an enrollment
    that fails answers with its failure: a database outage 503 with Retry-After
    (the ``DatabaseError`` handler), anything else 500.

    Round trips: the class with its instructor's profile, the profile lookup, one
    enrollment read and, for a student not enrolled yet, one enrollment upsert;
    then the outbox row's insert, the suppression read and its status write.
    """
    try:
        client = get_client()
        cid = str(class_id)
        normalized_email = student_email.strip().lower()

        class_row = _require_owner(client, instructor_id, cid, columns=invites.INVITE_CLASS_COLUMNS)
        [plan] = invites.plan_invites(
            client, cid, str(class_row.get("created_by")), [normalized_email]
        )
        if plan.status == "error":
            # A DatabaseError passes ``except HTTPException`` below and answers as one does;
            # anything else is logged there and answers 500.
            if plan.error is None:
                raise HTTPException(status_code=500, detail="Failed to invite student")
            raise plan.error
        if plan.status == "class_instructor":
            raise HTTPException(status_code=409, detail="You are the instructor of this class")

        [outcome] = _email_invites(client, cid, class_row, [plan], instructor_id)
        logger.info(
            "Student invited to class | class_id=%s invited_by=%s status=%s delivery=%s",
            class_id,
            instructor_id,
            plan.status,
            outcome,
        )
        message = _INVITE_ANSWERS[plan.status].get(outcome)
        if message is None:
            raise HTTPException(status_code=502, detail="Failed to send invitation email")
        return {"message": message, "student_email": normalized_email}
    except HTTPException:
        raise
    except Exception:
        logger.exception(
            "Error inviting student | class_id=%s invited_by=%s", class_id, instructor_id
        )
        raise HTTPException(status_code=500, detail="Failed to invite student")


# -------------------------------------------------------------- class reads
#
# Students, roster, projects and the projects overview are readable by the class
# instructor and by enrolled students / TAs. Each runs the access check alongside
# its data reads in one ``fan_out`` wave; profiles and project members arrive
# embedded in the enrollment and project rows.

_STUDENT_PROFILE_COLUMNS = "id, email, role, first_name, last_name"
_ROSTER_PROFILE_COLUMNS = "id, email, edu_email, first_name, last_name, role"
_ROSTER_ENTRY_COLUMNS = (
    "id, email, status, section, matched_profile_id, uploaded_at, first_name, last_name, is_manual"
)


def _require_member(client, user_id: str, class_id: str) -> dict:
    """Pass the class instructor and enrolled students / TAs.

    404 for a missing class, 403 for anyone else. One read for the instructor,
    two for everyone else.
    """
    return authz.require_class_access(client, user_id, class_id)


def _enrollments_with_profiles(
    client, class_id: str, profile_columns: str, columns: str = "user_id, enrollment_role"
) -> list[dict]:
    """The class's enrollment rows, each with the user's profile under ``profile``.

    One round trip. ``class_enrollments_user_id_fkey`` is the only foreign key from
    class_enrollments to profiles; naming it keeps the embed unambiguous.
    """
    return (
        client.table("class_enrollments")
        .select(f"{columns}, profile:profiles!class_enrollments_user_id_fkey({profile_columns})")
        .eq("class_id", class_id)
        .execute()
    ).data or []


def _projects_with_member_ids(client, class_id: str) -> list[dict]:
    """``id, name`` and meeting TA of every project in the class, with ``project_members(user_id)``."""
    return (
        client.table("projects")
        .select("id, name, assigned_ta_id, project_members(user_id)")
        .eq("class_id", class_id)
        .execute()
    ).data or []


def _enrolled_profiles(enrollments: list[dict]) -> list[dict]:
    return [e["profile"] for e in enrollments if e.get("profile")]


def _student_rows(enrollments: list[dict], projects: list[dict]) -> list[dict]:
    """One ``get_class_students`` row per enrolled user that has a profile."""
    project_names = {p["id"]: p.get("name") for p in projects}
    project_by_user = {
        m["user_id"]: p["id"]
        for p in projects
        for m in (p.get("project_members") or [])
        if m.get("user_id")
    }
    rows = []
    for enrollment in enrollments:
        profile = enrollment.get("profile")
        if not profile:
            continue
        pid = project_by_user.get(profile["id"])
        rows.append(
            {
                "id": profile["id"],
                "email": profile.get("email"),
                "role": profile.get("role", "student"),
                "enrollment_role": enrollment.get("enrollment_role") or "student",
                "first_name": profile.get("first_name"),
                "last_name": profile.get("last_name"),
                "project_id": pid,
                "project_name": project_names.get(pid) if pid else None,
            }
        )
    return rows


def _roster_payload(roster_rows: list[dict], enrollments: list[dict], projects: list[dict]) -> dict:
    """Merge roster rows with enrolled users into ``get_class_roster``'s payload.

    ``enrollments`` come from :func:`_enrollments_with_profiles` with
    ``_ROSTER_PROFILE_COLUMNS``; ``projects`` from :func:`_projects_with_member_ids`
    (pass ``[]`` when project names are not needed). A student in several sections has
    one row (``one_per_student``), and so has someone the roster knows only by their
    account, because their emails changed since. ``sections`` are for staff alone: see
    ``get_class_roster``. A TA's ``ta_projects`` are the teams they are the meeting TA of
    (``projects.assigned_ta_id``; being a Review TA does not count), and everyone else's
    are empty. No database access, so the attention summary counts exactly what the
    roster page shows.
    """
    enrollment_role_by_user = {
        e["user_id"]: (e.get("enrollment_role") or "student") for e in enrollments
    }
    profiles = _enrolled_profiles(enrollments)
    profile_by_id = {p["id"]: p for p in profiles}
    profile_by_email = _build_profile_email_map(profiles)
    roster_emails = {(r.get("email") or "").strip().lower() for r in roster_rows}

    projects_by_user: dict[str, list[str]] = {}
    ta_projects_by_user: dict[str, list[str]] = {}
    for project in projects:
        pname = project.get("name")
        if not pname:
            continue
        meeting_ta = project.get("assigned_ta_id")
        if enrollment_role_by_user.get(meeting_ta) == "ta":
            ta_projects_by_user.setdefault(meeting_ta, []).append(pname)
        for member in project.get("project_members") or []:
            if member.get("user_id") in enrollment_role_by_user:
                projects_by_user.setdefault(member["user_id"], []).append(pname)

    for names in ta_projects_by_user.values():
        names.sort(key=str.casefold)

    students: list[dict] = []
    listed_ids: set[str] = set()

    for entry in one_per_student(roster_rows, profile_by_email):
        email = (entry.get("email") or "").strip().lower()
        profile = profile_by_email.get(email)
        if not profile and entry.get("matched_profile_id"):
            profile = profile_by_id.get(entry["matched_profile_id"])

        profile_id = profile["id"] if profile else None
        if profile_id:
            listed_ids.add(profile_id)
        is_registered = bool(profile_id and profile_id in enrollment_role_by_user)
        project_names = projects_by_user.get(profile_id, []) if profile_id else []
        first_name, last_name = _resolve_roster_export_names(profile, entry)
        grepthink_email = (profile.get("email") or "").strip() if profile and is_registered else ""

        students.append(
            {
                "id": profile_id or entry["id"],
                "name": _resolve_roster_display_name(profile, entry, email),
                "email": email,
                "first_name": first_name,
                "last_name": last_name,
                "roster_email": email,
                "grepthink_email": grepthink_email,
                "project": _format_project_export(project_names),
                "class_status": entry.get("status") or "enrolled",
                "grepthink_status": "registered" if is_registered else "not_registered",
                "enrollment_role": enrollment_role_by_user.get(profile_id, "student")
                if is_registered
                else "student",
                "projects": project_names,
                "ta_projects": ta_projects_by_user.get(profile_id, []),
                # Manual rows can be deleted directly by roster_entries.id
                # regardless of whether the row's id above resolved to a
                # matched profile.
                "roster_entry_id": entry["id"] if entry.get("is_manual") else None,
                "sections": entry["sections"],
            }
        )

    for profile in profiles:
        if profile["id"] in listed_ids:
            continue
        edu = (profile.get("edu_email") or "").strip().lower()
        primary = (profile.get("email") or "").strip().lower()
        roster_email = edu or primary
        if not roster_email:
            continue
        if roster_email in roster_emails or primary in roster_emails or edu in roster_emails:
            continue

        uid = profile["id"]
        project_names = projects_by_user.get(uid, [])
        first_name, last_name = _resolve_roster_export_names(profile, None)
        students.append(
            {
                "id": uid,
                "name": _resolve_roster_display_name(profile, None, roster_email),
                "email": roster_email,
                "first_name": first_name,
                "last_name": last_name,
                "roster_email": "",
                "grepthink_email": (profile.get("email") or "").strip(),
                "project": _format_project_export(project_names),
                "class_status": "not_on_roster",
                "grepthink_status": "registered",
                "enrollment_role": enrollment_role_by_user.get(uid, "student"),
                "projects": project_names,
                "ta_projects": ta_projects_by_user.get(uid, []),
                "roster_entry_id": None,
                "sections": [],
            }
        )

    timestamps = [r.get("uploaded_at") for r in roster_rows if r.get("uploaded_at")]
    uploaded_at = max(timestamps) if timestamps else None

    students.sort(key=lambda s: (s["name"].lower(), s["email"]))
    return {"students": students, "uploaded_at": uploaded_at}


def get_class_students(class_id: UUID, user_id: str) -> list:
    """
    Get all students enrolled in a class, enriched with their project affiliation.

    Readable by the class instructor and enrolled students / TAs, the same rule
    as ``get_class_roster``.

    Returns a list of dicts with: id, email, role, enrollment_role, first_name,
    last_name, project_id, project_name.

    Round trips: the access check (1 for the instructor, 2 for a member), the
    enrollments with profiles, and the projects with member ids, all in one
    concurrent wave (was 5 in 2 waves).
    """
    try:
        client = get_client()
        cid = str(class_id)
        reads = fan_out(
            {
                "access": lambda: _require_member(client, user_id, cid),
                "enrollments": lambda: _enrollments_with_profiles(
                    client, cid, _STUDENT_PROFILE_COLUMNS
                ),
                "projects": lambda: _projects_with_member_ids(client, cid),
            }
        )
        result = _student_rows(reads["enrollments"], reads["projects"])
        logger.debug("get_class_students: class=%s count=%d", class_id, len(result))
        return result
    except HTTPException:
        raise
    except Exception:
        logger.exception("Error fetching students | class_id=%s", class_id)
        raise HTTPException(status_code=500, detail="Failed to fetch students")


def get_class_roster(class_id: UUID, user_id: str) -> dict:
    """
    Return the merged class roster for the UI.

    Combines uploaded roster_entries with enrolled GrepThink students who are
    not on the official roster (classStatus = not_on_roster). Readable by the
    class instructor and enrolled students / TAs. The instructor and the TAs also get
    each student's ``sections``, ``[{name, status}]``; a student's answer has no such key.

    Round trips: the access check (1 for the instructor, 2 for a member), the
    enrollments with profiles, the roster rows, and the projects with member ids,
    all in one concurrent wave (was 6 in 2 waves).
    """
    try:
        client = get_client()
        cid = str(class_id)
        reads = fan_out(
            {
                "access": lambda: _require_member(client, user_id, cid),
                "enrollments": lambda: _enrollments_with_profiles(
                    client, cid, _ROSTER_PROFILE_COLUMNS
                ),
                "roster": lambda: (
                    (
                        client.table("roster_entries")
                        .select(_ROSTER_ENTRY_COLUMNS)
                        .eq("course_id", cid)
                        .execute()
                    ).data
                    or []
                ),
                "projects": lambda: _projects_with_member_ids(client, cid),
            }
        )
        payload = _roster_payload(reads["roster"], reads["enrollments"], reads["projects"])
        access = reads["access"]
        if not access["is_instructor"] and access["enrollment_role"] != "ta":
            for student in payload["students"]:
                del student["sections"]
        logger.debug("get_class_roster: class=%s count=%d", class_id, len(payload["students"]))
        return payload
    except HTTPException:
        raise
    except Exception:
        logger.exception("Error fetching roster | class_id=%s", class_id)
        raise HTTPException(status_code=500, detail="Failed to fetch roster")


def _not_on_roster_count(students: list[dict]) -> int:
    """Roster rows the instructor home page flags: registered on GrepThink, not a TA,
    and not on the official roster (the frontend's ``summarizeRoster().notOnRoster``)."""
    return sum(
        1
        for s in students
        if s["enrollment_role"] != "ta"
        and s["grepthink_status"] == "registered"
        and s["class_status"] == "not_on_roster"
    )


@retry_on_disconnect()
def get_attention_summary(user_id: str) -> dict:
    """Roster alerts for every active class the caller created, for the instructor home page.

    Returns ``{"classes": [{"class_id", "roster_uploaded_at", "not_on_roster"}]}``.
    ``roster_uploaded_at`` is what ``get_class_roster`` returns as ``uploaded_at``
    (``None`` before any upload) and ``not_on_roster`` counts that roster's rows
    for registered students, not TAs, who are not on the official roster. A finished
    class asks for nothing, so it is not read. A caller with no active class gets an
    empty list.

    One query however many classes: those classes with their enrollments
    (profiles embedded) and roster rows embedded, merged by the same
    ``_roster_payload`` the roster page uses. The home page used to request the
    full roster of every class.
    """
    try:
        client = get_client()
        rows = (
            client.table("classes")
            .select(
                "id, "
                "class_enrollments(user_id, enrollment_role, "
                f"profile:profiles!class_enrollments_user_id_fkey({_ROSTER_PROFILE_COLUMNS})), "
                f"roster_entries({_ROSTER_ENTRY_COLUMNS})"
            )
            .eq("created_by", user_id)
            .eq("status", "active")
            .execute()
        ).data or []

        summary = []
        for cls in rows:
            roster = _roster_payload(
                cls.get("roster_entries") or [], cls.get("class_enrollments") or [], []
            )
            summary.append(
                {
                    "class_id": cls["id"],
                    "roster_uploaded_at": roster["uploaded_at"],
                    "not_on_roster": _not_on_roster_count(roster["students"]),
                }
            )
        return {"classes": summary}
    except HTTPException:
        raise
    except Exception:
        logger.exception("Error fetching attention summary | user_id=%s", user_id)
        raise HTTPException(status_code=500, detail="Failed to fetch attention summary")


def get_class_roster_timeline(class_id: UUID, instructor_id: str) -> dict:
    """Enrollment, team-join, and drop timestamps for roster students (class instructor only).

    - ``enrolled_at``: from ``class_enrollments.enrolled_at`` when the student joined
      the course on GrepThink.
    - ``team_joined_at`` / ``project_name``: earliest ``project_members.created_at``
      in this class (if the student joined a team).
    - ``dropped_at``: ``roster_entries.uploaded_at`` when the roster row status is
      ``dropped`` (reflects when the roster was updated to mark them dropped; the first
      of those uploads for a student dropped in every section they are in).

    Round trips: the class, the enrollments with profiles, the roster rows and the
    projects with their members, all in one concurrent wave (was 6 sequential).
    """
    try:
        client = get_client()
        cid = str(class_id)

        reads = fan_out(
            {
                "class": lambda: _require_owner(client, instructor_id, cid),
                "enrollments": lambda: _enrollments_with_profiles(
                    client,
                    cid,
                    "id, email, edu_email, first_name, last_name",
                    columns="user_id, enrolled_at, enrollment_role",
                ),
                "roster": lambda: (
                    (
                        client.table("roster_entries")
                        .select(_ROSTER_ENTRY_COLUMNS)
                        .eq("course_id", cid)
                        .execute()
                    ).data
                    or []
                ),
                "projects": lambda: (
                    (
                        client.table("projects")
                        .select("id, name, project_members(user_id, created_at)")
                        .eq("class_id", cid)
                        .execute()
                    ).data
                    or []
                ),
            }
        )
        enrollments = reads["enrollments"]
        roster_rows = reads["roster"]
        enrollment_by_user = {str(e["user_id"]): e for e in enrollments}
        profiles = _enrolled_profiles(enrollments)
        profile_by_id = {p["id"]: p for p in profiles}
        profile_by_email = _build_profile_email_map(profiles)

        # Earliest team join per enrolled student across the class's projects.
        team_join_by_user: dict[str, dict] = {}
        for project in reads["projects"]:
            for member in project.get("project_members") or []:
                uid = str(member.get("user_id"))
                ts = member.get("created_at")
                if not ts or uid not in enrollment_by_user:
                    continue
                prev = team_join_by_user.get(uid)
                if not prev or str(ts) < str(prev["joined_at"]):
                    team_join_by_user[uid] = {
                        "joined_at": ts,
                        "project_name": project.get("name"),
                    }

        roster_emails = {(r.get("email") or "").strip().lower() for r in roster_rows}
        seen_keys: set[str] = set()
        rows: list[dict] = []

        for entry in one_per_student(roster_rows, profile_by_email):
            email = (entry.get("email") or "").strip().lower()
            profile = profile_by_email.get(email)
            if not profile and entry.get("matched_profile_id"):
                profile = profile_by_id.get(entry["matched_profile_id"])
            profile_id = str(profile["id"]) if profile else None
            status = entry.get("status") or "enrolled"
            enrollment = enrollment_by_user.get(profile_id) if profile_id else None
            team = team_join_by_user.get(profile_id) if profile_id else None
            row_key = profile_id or email
            seen_keys.add(row_key)
            rows.append(
                {
                    "id": row_key,
                    "name": _resolve_roster_display_name(profile, entry, email),
                    "email": email,
                    "class_status": status,
                    "enrolled_at": enrollment.get("enrolled_at") if enrollment else None,
                    "team_joined_at": team["joined_at"] if team else None,
                    "project_name": team.get("project_name") if team else None,
                    "dropped_at": entry.get("uploaded_at") if status == "dropped" else None,
                }
            )

        for profile in profiles:
            uid = str(profile["id"])
            if uid in seen_keys:
                continue
            edu = (profile.get("edu_email") or "").strip().lower()
            primary = (profile.get("email") or "").strip().lower()
            roster_email = edu or primary
            if roster_email in roster_emails or primary in roster_emails or edu in roster_emails:
                continue
            enrollment = enrollment_by_user[uid]
            team = team_join_by_user.get(uid)
            rows.append(
                {
                    "id": uid,
                    "name": _resolve_roster_display_name(profile, None, roster_email),
                    "email": roster_email,
                    "class_status": "not_on_roster",
                    "enrolled_at": enrollment.get("enrolled_at"),
                    "team_joined_at": team["joined_at"] if team else None,
                    "project_name": team.get("project_name") if team else None,
                    "dropped_at": None,
                }
            )

        rows.sort(key=lambda r: (r["name"].lower(), r["email"]))
        return {"students": rows}
    except HTTPException:
        raise
    except Exception:
        logger.exception("Error fetching roster timeline | class_id=%s", class_id)
        raise HTTPException(status_code=500, detail="Failed to fetch roster timeline")


def _remove_dropped_roster_students_from_teams(
    client, class_id: str, dropped_by_user: dict[str, dict], projects: list[dict]
) -> int:
    """Take the students a roster upload marks dropped off the class's teams.

    ``dropped_by_user`` holds the file's Dropped students who have an account, as their rows by
    profile id, and ``projects`` the class's teams (``_projects_with_member_ids``). Each of the
    students is removed from every team in the class, and loses their pending join requests and
    invitations there, on a team or not. The teammates who stay on each team get one in-app
    notification per student who left it; students leaving the same team are not notified about
    each other. Answers how many memberships were removed.

    Round trips, however many students leave: one join-request delete, one membership delete, a
    recount (one read plus one update per affected project) and one notification insert.
    """
    if not dropped_by_user or not projects:
        return 0

    from app.notifications.controller import notify_members_of_dropped_students
    from app.projects.controller import recount_num_members

    cid = str(class_id)
    project_ids = [p["id"] for p in projects]
    # Everyone dropped loses their pending requests and invitations, on a team or not.
    client.table("project_join_requests").delete().in_(
        "user_id",
        list(dropped_by_user.keys()),
    ).in_("project_id", project_ids).eq("request_status", "pending").execute()

    members_by_project = {
        str(p["id"]): [
            str(m["user_id"]) for m in (p.get("project_members") or []) if m.get("user_id")
        ]
        for p in projects
    }
    on_teams = {
        uid for uids in members_by_project.values() for uid in uids if uid in dropped_by_user
    }
    if not on_teams:
        return 0

    removed = (
        client.table("project_members")
        .delete()
        .in_("user_id", sorted(on_teams))
        .in_("project_id", project_ids)
        .execute()
    ).data or []
    leavers_by_project: dict[str, set[str]] = {}
    for row in removed:
        leavers_by_project.setdefault(str(row["project_id"]), set()).add(str(row["user_id"]))
    if leavers_by_project:
        recount_num_members(client, list(leavers_by_project))

    project_names = {str(p["id"]): (p.get("name") or "Unknown project") for p in projects}
    removals = []
    for pid, leavers in leavers_by_project.items():
        staying = [uid for uid in members_by_project.get(pid, []) if uid not in leavers]
        removals.extend(
            {
                "project_id": pid,
                "project_name": project_names.get(pid, "Unknown project"),
                "student_id": uid,
                # a name or nothing: never the row's email
                "student_name": _roster_entry_name(dropped_by_user.get(uid, {})),
                "recipient_ids": staying,
            }
            for uid in sorted(leavers)
        )
    notify_members_of_dropped_students(class_id=cid, removals=removals)

    if removed:
        logger.info(
            "Removed dropped roster students from teams | class_id=%s count=%d",
            cid,
            len(removed),
        )
    return len(removed)


def _sections_to_remove(names: Collection[str]) -> set[str]:
    """``names`` as sections are stored, without the blank ones. 400 for one no section can have."""
    try:
        return {section for name in names if (section := section_name(name))}
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


def _uploaded_roster_rows(client, class_id: str) -> list[dict]:
    """The class's roster rows that came from a file, for ``plan_upload``. Paged: a row this read
    missed would stay on the roster."""
    return paged(
        lambda count: (
            client.table("roster_entries")
            .select("id, email, status, section, matched_profile_id", count=count)
            .eq("course_id", class_id)
            .eq("is_manual", False)
            .order("id")
        )
    )


def _leaving_teams(
    dropped_by_user: dict[str, dict], profiles: dict[str, dict], projects: list[dict]
) -> list[dict]:
    """``{name, project_name}`` for each dropped student and each team they are on, by name.

    Named as the roster page names them. ``profiles`` are by email; someone whose account has the
    row's email no more goes by the row's name.
    """
    leaving = []
    for project in projects:
        for member in project.get("project_members") or []:
            row = dropped_by_user.get(member.get("user_id"))
            if row:
                email = row["email"]
                leaving.append(
                    {
                        "name": _resolve_roster_display_name(profiles.get(email), row, email),
                        "project_name": project.get("name") or "Unknown project",
                    }
                )
    leaving.sort(key=lambda one: (one["name"].casefold(), one["project_name"].casefold()))
    return leaving


def upload_class_roster(
    class_id: UUID,
    csv_text: str,
    instructor_id: str,
    *,
    dry_run: bool = False,
    remove_sections: Collection[str] = (),
) -> dict:
    """
    Upload a UCSC roster CSV to a class (class instructor only).

    The file replaces the sections it lists and leaves the others alone; one that names no
    sections replaces everything uploaded before (``plan_upload`` has the rules).
    ``remove_sections`` takes other sections off with it. Rows added by hand always stay. The
    file's Dropped students leave their teams, and nobody else does.

    ``dry_run`` changes nothing and answers what the upload would do, in the same keys:

    - ``inserted_count``, ``matched_count``: the rows added, and those with an account.
    - ``skipped_rows``: the rows left out because they have no email (``_parse_roster_csv``).
    - ``sections``, ``replaced``, ``kept``: what the file lists, what goes and what stays, each
      ``[{name, students}]`` without the Dropped ones.
    - ``student_count``, ``replaced_count``, ``left_out``: how many students the file has, the
      rows that go have, and the roster loses. Each counts once, whatever sections they are in.
    - ``leaving_teams``: ``[{name, project_name}]``, and ``removed_from_teams``, how many.

    The new rows are saved in one insert before the old ones are deleted, so an upload that fails
    never leaves the class without a roster. If it fails in between, both are there until the same
    file is uploaded again, which replaces both. Two uploads of one class at the same moment can
    leave as much: each deletes only the rows it read, so a section in both files has both sets of
    rows, and a student one file marks Dropped can keep that row while the other lists them as
    active. The next upload of those sections repairs it. Nothing locks the roster.

    Round trips: the class; then the accounts behind the file's emails (one per 100), the
    uploaded rows and the teams, in one concurrent wave; then one insert, one delete per 100 old
    rows, the reminder, and what ``_remove_dropped_roster_students_from_teams`` costs.
    """
    try:
        client = get_client()
        cid = str(class_id)

        _require_owner(client, instructor_id, cid)

        parsed_rows, skipped_rows = _parse_roster_csv(csv_text)
        remove = _sections_to_remove(remove_sections)
        emails = [row["email"] for row in parsed_rows]
        reads = fan_out(
            {
                "profiles": lambda: invites.find_student_profiles_by_email(client, emails),
                "current": lambda: _uploaded_roster_rows(client, cid),
                "projects": lambda: _projects_with_member_ids(client, cid),
            }
        )
        profiles, projects = reads["profiles"], reads["projects"]

        plan = plan_upload(parsed_rows, reads["current"], profiles, remove)
        dropped_by_user = {
            row["matched_profile_id"]: row
            for row in plan.insert
            if row["status"] == "dropped" and row["matched_profile_id"]
        }
        leaving_teams = _leaving_teams(dropped_by_user, profiles, projects)
        answer = {
            "inserted_count": len(plan.insert),
            "matched_count": sum(bool(row["matched_profile_id"]) for row in plan.insert),
            "removed_from_teams": len(leaving_teams),
            "skipped_rows": skipped_rows,
            "sections": plan.sections,
            "replaced": plan.replaced,
            "kept": plan.kept,
            "student_count": plan.student_count,
            "replaced_count": plan.replaced_count,
            "left_out": plan.left_out,
            "leaving_teams": leaving_teams,
        }
        if dry_run:
            return answer

        now = datetime.datetime.now(datetime.UTC).isoformat()
        insert_rows = [
            {
                "course_id": cid,
                "email": row["email"],
                "status": row["status"],
                "section": row["section"],
                "first_name": row["first_name"] or None,
                "last_name": row["last_name"] or None,
                "matched_profile_id": row["matched_profile_id"],
                "uploaded_at": now,
                "is_manual": False,
            }
            for row in plan.insert
        ]
        if insert_rows:
            client.table("roster_entries").insert(insert_rows).execute()
        for i in range(0, len(plan.delete_ids), _ROSTER_IDS_PER_DELETE):
            client.table("roster_entries").delete().eq("course_id", cid).in_(
                "id", plan.delete_ids[i : i + _ROSTER_IDS_PER_DELETE]
            ).execute()

        logger.info(
            "Roster uploaded | class_id=%s rows=%d matched=%d skipped=%d deleted=%d uploaded_by=%s",
            class_id,
            answer["inserted_count"],
            answer["matched_count"],
            len(skipped_rows),
            len(plan.delete_ids),
            instructor_id,
        )

        from app.notifications.controller import dismiss_roster_upload_notification

        dismiss_roster_upload_notification(instructor_id, cid)

        removed_from_teams = _remove_dropped_roster_students_from_teams(
            client, cid, dropped_by_user, projects
        )
        return {**answer, "removed_from_teams": removed_from_teams}
    except HTTPException:
        raise
    except Exception:
        logger.exception("Error uploading roster | class_id=%s", class_id)
        raise HTTPException(status_code=500, detail="Failed to upload roster")


def add_manual_roster_student(
    class_id: UUID,
    first_name: str,
    last_name: str,
    email: str,
    instructor_id: str,
) -> dict:
    """
    Manually add a student to the class roster (class instructor only).

    Manual rows are flagged with ``is_manual = true`` so a later CSV roster
    upload — which replaces only rows from a file — never deletes them. Class
    status for these rows is surfaced to the UI as ``manual``.
    """
    try:
        client = get_client()
        cid = str(class_id)

        first_name = first_name.strip()
        last_name = last_name.strip()
        normalized_email = email.strip().lower()

        if not first_name or not last_name:
            raise HTTPException(status_code=400, detail="First and last name are required")
        if not normalized_email or "@" not in normalized_email:
            raise HTTPException(status_code=400, detail="A valid email is required")

        _require_owner(client, instructor_id, cid)

        existing = (
            client.table("roster_entries")
            .select("id")
            .eq("course_id", cid)
            .eq("email", normalized_email)
            .execute()
        )
        if existing.data:
            raise HTTPException(status_code=409, detail="This student is already on the roster")

        matched_profile = invites.find_student_profile_by_email(client, normalized_email)
        matched_id = matched_profile["id"] if matched_profile else None

        now = datetime.datetime.now(datetime.UTC).isoformat()
        insert_row = {
            "course_id": cid,
            "email": normalized_email,
            "status": "manual",
            "first_name": first_name,
            "last_name": last_name,
            "matched_profile_id": matched_id,
            "uploaded_at": now,
            "is_manual": True,
        }
        result = client.table("roster_entries").insert(insert_row).execute()
        if not result.data:
            raise HTTPException(status_code=500, detail="Failed to add student to roster")

        logger.info(
            "Manual roster student added | class_id=%s entry_id=%s added_by=%s",
            class_id,
            result.data[0].get("id"),
            instructor_id,
        )
        return {
            "message": "Student added to roster",
            "entry": result.data[0],
        }
    except HTTPException:
        raise
    except Exception:
        logger.exception(
            "Error adding manual roster student | class_id=%s added_by=%s", class_id, instructor_id
        )
        raise HTTPException(status_code=500, detail="Failed to add student to roster")


def delete_manual_roster_entry(class_id: UUID, entry_id: str, instructor_id: str) -> dict:
    """
    Delete a manually-added roster row (class instructor only).

    Only rows with ``is_manual = true`` may be deleted this way — CSV-sourced
    rows are managed exclusively via roster re-upload.
    """
    try:
        client = get_client()
        cid = str(class_id)

        _require_owner(client, instructor_id, cid)

        existing = (
            client.table("roster_entries")
            .select("id, is_manual")
            .eq("id", entry_id)
            .eq("course_id", cid)
            .execute()
        )
        if not existing.data:
            raise HTTPException(status_code=404, detail="Roster entry not found")
        if not existing.data[0].get("is_manual"):
            raise HTTPException(
                status_code=400,
                detail="Only manually added roster entries can be deleted this way",
            )

        client.table("roster_entries").delete().eq("id", entry_id).eq("course_id", cid).execute()

        logger.info(
            "Manual roster entry deleted | class_id=%s entry_id=%s deleted_by=%s",
            class_id,
            entry_id,
            instructor_id,
        )
        return {"message": "Student removed from roster", "entry_id": entry_id}
    except HTTPException:
        raise
    except Exception:
        logger.exception(
            "Error deleting manual roster entry | class_id=%s entry_id=%s", class_id, entry_id
        )
        raise HTTPException(status_code=500, detail="Failed to remove student from roster")


def _purge_student_from_class(client, class_id: UUID, student_id: str) -> None:
    """
    Remove all of a student's class-scoped state. Caller is responsible for
    authorization and error handling.

    - Removes them from every project in the class (project_members) and
      recounts each affected project's num_members from its remaining rows.
    - Cancels all pending project_join_requests for projects in this class.
    - Removes any TA project assignments for the user in the class, and the
      office hours they hosted there.
    - Removes the class_enrollments row.

    The membership delete returns the rows it removed, which name the affected
    projects, so there is no membership read first and no read-then-write
    decrement per project.
    """
    from app.projects.controller import recount_num_members

    cid = str(class_id)
    projects_res = client.table("projects").select("id").eq("class_id", cid).execute()
    project_ids = [p["id"] for p in (projects_res.data or [])]

    if project_ids:
        removed = (
            client.table("project_members")
            .delete()
            .eq("user_id", student_id)
            .in_("project_id", project_ids)
            .execute()
        ).data or []
        affected = list(dict.fromkeys(str(row["project_id"]) for row in removed))
        if affected:
            recount_num_members(client, affected)

        # Cancel all pending join requests for projects in this class.
        client.table("project_join_requests").delete().eq("user_id", student_id).in_(
            "project_id", project_ids
        ).eq("request_status", "pending").execute()

    # A removed member no longer oversees any project in this class as its TA,
    # nor holds any end-of-quarter review claim.
    client.table("projects").update({"assigned_ta_id": None}).eq("class_id", cid).eq(
        "assigned_ta_id", student_id
    ).execute()
    client.table("project_review_tas").delete().eq("class_id", cid).eq(
        "user_id", student_id
    ).execute()
    # Only the instructor and the class's TAs host office hours.
    delete_office_hours_of(client, cid, student_id)

    # Remove class enrollment.
    client.table("class_enrollments").delete().eq("class_id", cid).eq(
        "user_id", student_id
    ).execute()


def remove_student_from_class(class_id: UUID, student_id: str, instructor_id: str) -> dict:
    """
    Remove a student's enrollment from a class (class instructor only).

    Cleans up all class-related state for the student via
    :func:`_purge_student_from_class`.
    """
    try:
        client = get_client()

        _require_owner(client, instructor_id, class_id)

        _purge_student_from_class(client, class_id, student_id)

        logger.info(
            "Student removed from class | class_id=%s student_id=%s removed_by=%s",
            class_id,
            student_id,
            instructor_id,
        )
        return {"message": "Student removed successfully", "student_id": student_id}
    except HTTPException:
        raise
    except Exception:
        logger.exception("Error removing student | class_id=%s student_id=%s", class_id, student_id)
        raise HTTPException(status_code=500, detail="Failed to remove student")


def leave_class(class_id: UUID, user_id: str) -> dict:
    """
    Remove the acting student's own enrollment from a class.

    Authorizes the user as themselves (must be enrolled) and then performs the
    same cleanup as an instructor-initiated removal.
    """
    try:
        client = get_client()

        enrollment = (
            client.table("class_enrollments")
            .select("id")
            .eq("class_id", str(class_id))
            .eq("user_id", user_id)
            .execute()
        )
        if not enrollment.data:
            raise HTTPException(
                status_code=404,
                detail="You are not enrolled in this class",
            )

        _purge_student_from_class(client, class_id, user_id)

        logger.info(
            "Student left class | class_id=%s user_id=%s",
            class_id,
            user_id,
        )
        return {"message": "You have left the class", "class_id": str(class_id)}
    except HTTPException:
        raise
    except Exception:
        logger.exception("Error leaving class | class_id=%s user_id=%s", class_id, user_id)
        raise HTTPException(status_code=500, detail="Failed to leave class")


def bulk_invite_students(class_id: UUID, emails: list[str], instructor_id: str) -> dict:
    """
    Invite a batch of roster students by email (class instructor only).

    For each email the possible statuses are:
    - ``enrolled``         – existing GrepThink account enrolled; the enrollment stands
      whether its email was sent, is queued or failed.
    - ``invited``          – no account yet; signup invitation email sent.
    - ``already_enrolled`` – student was already in the class; reminder email sent.
    - ``queued``           – the invitation or reminder is not sent yet and the outbox
      keeps trying (it failed for now, or this request ran out of time to send it).
    - ``class_instructor`` – the address belongs to the class instructor; nothing done.
    - ``email_failed``     – the invitation or reminder could not be delivered (the
      address was rejected or is suppressed).
    - ``error``            – the profile lookup or the enrollment failed for this email.

    Any account but the class instructor's is enrolled, whatever its role, including one
    that has not picked a role yet (joining by code refuses those): the instructor named
    the address, and the app sends such a user to /select before they can use anything.

    Addresses are handled in the order given, duplicates dropped. Two addresses of
    the same student report ``enrolled`` then ``already_enrolled`` and both are
    emailed, as when every address was handled on its own.

    Emails go through the outbox once the enrollments are written (``_email_invites``):
    this request sends what it can within ``settings.EMAIL_INLINE_BUDGET_SECONDS`` and
    the dispatcher retries the rest.

    Round trips: the class with its instructor's profile, then per 100 addresses at
    most one profile lookup, one enrollment read and one enrollment upsert: 4 for a
    typical batch (was 2 + up to 4 per address). Then the outbox: one insert for every
    email, one suppression read per 100 addresses, and one status write per email.
    """
    try:
        client = get_client()
        cid = str(class_id)
        class_row = _require_owner(client, instructor_id, cid, columns=invites.INVITE_CLASS_COLUMNS)
        clean_emails = list(dict.fromkeys(e.strip().lower() for e in emails if e.strip()))

        plans = invites.plan_invites(client, cid, str(class_row.get("created_by")), clean_emails)
        outcomes = _email_invites(client, cid, class_row, plans, instructor_id)
        results = [
            {"email": plan.email, "status": _reported_status(plan, outcome)}
            for plan, outcome in zip(plans, outcomes, strict=True)
        ]

        enrolled_count = sum(1 for r in results if r["status"] == "enrolled")
        invited_count = sum(1 for r in results if r["status"] == "invited")
        queued_count = sum(1 for r in results if r["status"] == "queued")
        logger.info(
            "bulk_invite_students: class=%s enrolled=%d invited=%d queued=%d total=%d",
            class_id,
            enrolled_count,
            invited_count,
            queued_count,
            len(results),
        )
        return {
            "results": results,
            "enrolled_count": enrolled_count,
            "invited_count": invited_count,
            "queued_count": queued_count,
        }
    except HTTPException:
        raise
    except Exception:
        logger.exception("Error in bulk_invite_students | class_id=%s", class_id)
        raise HTTPException(status_code=500, detail="Failed to bulk invite students")


def queue_invite(
    class_id: UUID,
    emails: list[str],
    instructor_id: str,
    delay_seconds: int = 60,
    cc: list[str] | None = None,
    bcc: list[str] | None = None,
    custom_subject: str | None = None,
    custom_body: str | None = None,
    custom_body_html: str | None = None,
) -> dict:
    """Store a pending invite batch; the email dispatcher sends it after ``delay_seconds``.

    Not retried whole: the owner check and the insert are each retried after a dropped
    connection on their own (``_require_owner_retried``, ``_insert_pending_invite``). The job's
    id is chosen here rather than by the database, so a retried insert cannot queue the batch
    twice. ``app.outbox.invite_jobs`` turns the job into emails once it is due.
    """
    try:
        client = get_client()
        _require_owner_retried(client, instructor_id, class_id)

        send_at = datetime.datetime.now(datetime.UTC) + datetime.timedelta(seconds=delay_seconds)
        payload: dict = {
            "id": str(uuid4()),
            "class_id": str(class_id),
            "instructor_id": instructor_id,
            "emails": emails,
            "send_at": send_at.isoformat(),
        }
        if cc:
            payload["cc"] = cc
        if bcc:
            payload["bcc"] = bcc
        if custom_subject is not None:
            payload["custom_subject"] = custom_subject
        if custom_body is not None:
            payload["custom_body"] = custom_body
        if custom_body_html is not None:
            payload["custom_body_html"] = custom_body_html
        _insert_pending_invite(client, payload)
        logger.info(
            "queue_invite: queued job=%s class=%s emails=%d", payload["id"], class_id, len(emails)
        )
        return {"job_id": payload["id"], "send_at": payload["send_at"]}
    except HTTPException:
        raise
    except Exception:
        logger.exception("Error in queue_invite | class_id=%s", class_id)
        raise HTTPException(status_code=500, detail="Failed to queue invite")


@retry_on_disconnect()
def _require_owner_retried(client, user_id: str, class_id) -> dict:
    """``_require_owner``, retried after a dropped connection: it only reads, so it is safe.

    For a function that is not retried whole (``queue_invite``). Its first request is the one
    most likely to meet a connection Supabase dropped while it sat idle.
    """
    return _require_owner(client, user_id, class_id)


@retry_on_disconnect()
def _insert_pending_invite(client, payload: dict) -> None:
    """Insert the ``pending_invites`` row ``payload``, whose ``id`` the caller chose.

    Retried after a dropped connection. When the first attempt did commit (only its answer
    was lost), the retry finds that id taken and leaves the row as it is
    (``ignore_duplicates``): the batch is queued once.
    """
    client.table("pending_invites").upsert(
        payload, on_conflict="id", ignore_duplicates=True
    ).execute()


@retry_on_disconnect()
def cancel_invite(class_id: UUID, job_id: str, instructor_id: str) -> dict:
    """Cancel a queued invite batch before it is sent.

    404 when the class does not exist, 403 unless the caller created it. Then 404 when the
    caller queued no such job in this class, and 409 once it has been sent.

    The update cancels the job only while it is unsent, and the answer is ``cancelled`` only
    when it did. The dispatcher may mark the job sent between the read and the update: then the
    update changes nothing, and a second read says why (409, or 404 for a job gone meanwhile).
    Retrying the whole call after a dropped connection is safe: a cancelled job cancels again.

    Cancelling is final for every email of the job no dispatcher has claimed yet: rows a tick
    already queued for it (one that failed before it could mark the job sent) are cancelled too
    (``invite_jobs.cancel_pending_rows``). A dropped connection there is raised, so
    ``@retry_on_disconnect`` runs the whole cancel again; any other failure to cancel those rows
    is logged and the job stays cancelled. Students a standard job enrolled when it was expanded
    stay enrolled.
    """
    try:
        client = get_client()
        cid = str(class_id)
        _require_owner(client, instructor_id, cid)
        _refuse_uncancellable(_find_invite_job(client, job_id, cid, instructor_id))

        cancelled = (
            client.table("pending_invites")
            .update({"cancelled": True})
            .eq("id", job_id)
            .eq("class_id", cid)
            .eq("instructor_id", instructor_id)
            .eq("sent", False)
            .execute()
        ).data
        if not cancelled:
            _refuse_uncancellable(_find_invite_job(client, job_id, cid, instructor_id))
            # Still there and unsent, yet not cancelled: never claim it was.
            logger.error("cancel_invite: the job could not be cancelled | job=%s", job_id)
            raise HTTPException(status_code=500, detail="Failed to cancel invite")
        invite_jobs.cancel_pending_rows(client, job_id, raise_retryable=True)
        logger.info("cancel_invite: cancelled job=%s class=%s", job_id, class_id)
        return {"cancelled": True}
    except HTTPException:
        raise
    except Exception:
        logger.exception("Error in cancel_invite | job_id=%s", job_id)
        raise HTTPException(status_code=500, detail="Failed to cancel invite")


def _find_invite_job(client, job_id: str, class_id: str, instructor_id: str) -> dict | None:
    """The caller's ``pending_invites`` job in this class (its ``sent`` flag), or ``None``."""
    found = (
        client.table("pending_invites")
        .select("id, sent, cancelled")
        .eq("id", job_id)
        .eq("class_id", class_id)
        .eq("instructor_id", instructor_id)
        .execute()
    ).data
    return found[0] if found else None


def _refuse_uncancellable(job: dict | None) -> None:
    """404 for a job that is not there, 409 for one that has been sent."""
    if job is None:
        raise HTTPException(status_code=404, detail="Invite job not found")
    if job["sent"]:
        raise HTTPException(status_code=409, detail="Emails already sent")


@retry_on_disconnect()
def get_class_projects(class_id: UUID, user_id: str) -> list:
    """
    Get all projects for a class.

    Access rules: the class instructor and students / TAs enrolled in the class.

    Each project returns:
    - name, team_size, image_url, member_count, sentiment (class instructor only)
    - product_owner_name, product_owner_email
    - scrum_master_name, scrum_master_email (None if no scrum master assigned)

    Performance: the My Projects, Browse Projects and My Project pages call this
    on every navigation. The access check runs alongside one projects read that
    embeds every member with their profile, so the call is a single concurrent
    wave: 2 queries for the instructor, 3 for a member (was 5 in 3 waves).
    ``sentiment`` is always selected so that read does not wait on the access check; whether it
    is shown depends on ``reads["access"]["is_instructor"]`` — this class's instructor, never the
    caller's global ``profiles.role`` (an account can be an instructor elsewhere and only a
    student or TA here).
    """
    try:
        client = get_client()
        cid = str(class_id)
        reads = fan_out(
            {
                "access": lambda: _require_member(client, user_id, cid),
                "projects": lambda: (
                    (
                        client.table("projects")
                        .select(
                            "id, name, team_size, sentiment, image_url, project_members(user_id, role, "
                            "profile:profiles!project_members_user_id_fkey(email, first_name, last_name))"
                        )
                        .eq("class_id", cid)
                        .order("created_at", desc=True)
                        .execute()
                    ).data
                    or []
                ),
            }
        )
        show_sentiment = reads["access"]["is_instructor"]
        return _project_cards(reads["projects"], show_sentiment, lambda m: m.get("profile") or {})
    except HTTPException:
        raise
    except Exception:
        logger.exception(
            "Error fetching class projects | class_id=%s user_id=%s", class_id, user_id
        )
        raise HTTPException(status_code=500, detail="Failed to fetch projects")


def _key_role_name(profile: dict) -> str | None:
    """Display name for an owner / scrum-master profile, falling back to email."""
    if not profile:
        return None
    first = profile.get("first_name") or ""
    last = profile.get("last_name") or ""
    full = f"{first} {last}".strip()
    return full or profile.get("email")


def _project_cards(projects: list[dict], show_sentiment: bool, lead_profile) -> list[dict]:
    """Project cards in the shape ``get_class_projects`` returns.

    ``projects`` embed ``project_members(user_id, role, ...)``. ``lead_profile(member)``
    returns the profile that names an owner or scrum master (``{}`` when unknown).
    ``sentiment`` is shown only when ``show_sentiment`` — pass the caller's ``is_instructor``
    for *this class*, never their account-wide ``profiles.role``: an instructor-role account
    that is only a TA or student here must not see the room's sentiment.
    """
    key_roles = {"product owner", "owner", "scrum master"}
    cards = []
    for project in projects:
        members = project.get("project_members") or []
        leads = {m["role"]: lead_profile(m) for m in members if m.get("role") in key_roles}
        owner_profile = leads.get("product owner") or leads.get("owner") or {}
        scrum_profile = leads.get("scrum master") or {}
        cards.append(
            {
                "id": project["id"],
                "name": project.get("name"),
                "team_size": project.get("team_size"),
                "image_url": project.get("image_url"),
                "member_count": len(members),
                "sentiment": project.get("sentiment") if show_sentiment else None,
                "product_owner_name": _key_role_name(owner_profile),
                "product_owner_email": owner_profile.get("email"),
                "scrum_master_name": _key_role_name(scrum_profile) if scrum_profile else None,
                "scrum_master_email": scrum_profile.get("email") if scrum_profile else None,
            }
        )
    return cards


@retry_on_disconnect()
def get_class_projects_overview(class_id: UUID, user_id: str) -> dict:
    """Projects list + enrolled-student list for the Projects page in one call.

    Returns ``{"projects": [...], "students": [...]}`` in the shapes of
    ``get_class_projects`` and ``get_class_students``. Owners and scrum masters
    are named from the enrolled users' profiles, so a lead who is not enrolled in
    the class shows no name or email here. ``sentiment`` is shown only to this class's
    instructor (``reads["access"]["is_instructor"]``), never by the caller's account-wide role.

    Round trips: the access check (1 for the instructor, 2 for a member), the
    enrollments with profiles, and the projects with their members, all in one
    concurrent wave (was 5 in 2 waves).
    """
    try:
        client = get_client()
        cid = str(class_id)
        reads = fan_out(
            {
                "access": lambda: _require_member(client, user_id, cid),
                "enrollments": lambda: _enrollments_with_profiles(
                    client, cid, _STUDENT_PROFILE_COLUMNS
                ),
                "projects": lambda: (
                    (
                        client.table("projects")
                        .select(
                            "id, name, team_size, sentiment, image_url, project_members(user_id, role)"
                        )
                        .eq("class_id", cid)
                        .order("created_at", desc=True)
                        .execute()
                    ).data
                    or []
                ),
            }
        )
        enrollments, projects = reads["enrollments"], reads["projects"]
        profile_by_id = {p["id"]: p for p in _enrolled_profiles(enrollments)}
        show_sentiment = reads["access"]["is_instructor"]
        return {
            "projects": _project_cards(
                projects, show_sentiment, lambda m: profile_by_id.get(m.get("user_id"), {})
            ),
            "students": _student_rows(enrollments, projects),
        }
    except HTTPException:
        raise
    except Exception:
        logger.exception(
            "Error fetching class projects overview | class_id=%s user_id=%s",
            class_id,
            user_id,
        )
        raise HTTPException(status_code=500, detail="Failed to fetch projects overview")


def get_class_turn_in_stats(class_id: UUID, user_id: str) -> dict:
    """
    Turn-in stats for the class's current TSR assignment (class instructor only).

    The counts come from ``tsr_submission_stats``, as on the Modules list: the TSR counts
    the team members who joined by its due date and anyone who submitted it, and checks
    each counted member. A team is complete (``teamsSubmitted``) when every counted member
    submitted, partial when some did.

    The current TSR is the one whose open and due days hold today, in the school's zone
    (``institution_timezone``) at ``deadlines.now_utc()``: the dates are bare days there, so
    the host's date would move on to the next TSR at the school's evening.

    Round trips: the class and the published assignments concurrently, then the stats
    function for the current TSR. 3 in all, 2 without a current TSR.
    """
    try:
        client = get_client()
        cid = str(class_id)

        reads = fan_out(
            {
                "class": lambda: _require_owner(
                    client, user_id, cid, columns="id, created_by, institution_id"
                ),
                "assignments": lambda: (
                    (
                        client.table("assignments")
                        .select("id, Title, open_date, close_date, status, assignment_type")
                        .eq("class_id", cid)
                        .eq("status", "publish")
                        .order("close_date")
                        .execute()
                    ).data
                    or []
                ),
            }
        )
        tsr_assignments = [a for a in reads["assignments"] if a.get("assignment_type") == "tsr"]
        school_tz = institution_timezone(reads["class"].get("institution_id"))
        today = deadlines.now_utc().astimezone(school_tz).date()

        current: dict | None = None
        for assignment in tsr_assignments:
            open_d = datetime.date.fromisoformat(assignment["open_date"])
            close_d = datetime.date.fromisoformat(assignment["close_date"])
            if open_d <= today <= close_d:
                current = assignment
                break

        if not current and tsr_assignments:
            open_future = [
                a for a in tsr_assignments if datetime.date.fromisoformat(a["close_date"]) >= today
            ]
            if open_future:
                current = min(
                    open_future,
                    key=lambda a: datetime.date.fromisoformat(a["close_date"]),
                )
            else:
                current = max(
                    tsr_assignments,
                    key=lambda a: datetime.date.fromisoformat(a["close_date"]),
                )

        empty = {
            "rate": 0,
            "teamsSubmitted": {"count": 0, "total": 0},
            "partialSubmissions": {"count": 0, "total": 0},
            "currentAssignment": None,
            "closeDate": None,
        }
        if not current:
            return empty

        rows = (
            client.rpc("tsr_submission_stats", {"p_assignment_ids": [current["id"]]}).execute().data
            or []
        )
        row = next((r for r in rows if str(r.get("assignment_id")) == str(current["id"])), {})
        total_teams = int(row.get("teams_total") or 0)
        full_count = int(row.get("teams_complete") or 0)
        partial_count = int(row.get("teams_partial") or 0)
        rate = round((full_count / total_teams) * 100) if total_teams else 0

        return {
            "rate": rate,
            "teamsSubmitted": {"count": full_count, "total": total_teams},
            "partialSubmissions": {"count": partial_count, "total": total_teams},
            "currentAssignment": current.get("Title"),
            "closeDate": current.get("close_date"),
        }
    except HTTPException:
        raise
    except Exception:
        logger.exception(
            "Error fetching turn-in stats | class_id=%s user_id=%s",
            class_id,
            user_id,
        )
        raise HTTPException(status_code=500, detail="Failed to fetch turn-in stats")
