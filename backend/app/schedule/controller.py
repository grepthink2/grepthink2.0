"""The caller's schedule in one class, for a range of instants.

One read model over what the feature modules already store; nothing here is written, and nothing
is computed that those modules would disagree with:

* **TA meeting**: a team's weekly slot (``meetings`` with ``cadence = 'weekly'``, as every TA query
  filters; ``app/attendance`` owns them) expanded into dated occurrences in the school's zone, from
  the later of the class's ``start_date`` and the day the slot was created, through the term's
  last day. Past attendance uses ``app/attendance``'s term-week numbering.
* **Team meeting**: a team's one-off meeting (``kind = 'team_meeting'``, ``app/team_meetings``).
* **Final review**: ``projects.final_review_at`` (written only by the slot booking in
  ``app/tas/review_slots``), an hour long, with the Home TA and the Review TA.
* **Deadline**: a published assignment, one minute before its ``due_at`` (the last minute of the
  closing day, which the app shows as 11:59 PM).
* **Sprint edge**: an all-day rule on the day a sprint starts or ends, sent as that day in the
  school's calendar (``date``): the team's own sprints for a student and the class's schedule
  (``app.scrum.schedule``) for staff.
* **Office hours**: a host's weekly slot (``office_hours``, ``app/office_hours``), expanded like a
  TA meeting (``app.schedule.recurrence``). A week the host called off
  (``office_hour_cancellations``) is still sent, with ``status: "cancelled"``.

What each lens gets:

============  ===============  ===========================  ===================
kind          student          ta                           instructor
============  ===============  ===========================  ===================
ta_meeting    their teams'     the teams they are assigned  none
meeting       their teams'     none                         none
final_review  their teams'     where Home TA or Review TA   every booked team
deadline      published        published                    published
sprint        their teams'     the class schedule           the class schedule
office_hours  every host's     every host's                 every host's
============  ===============  ===========================  ===================

Access: the class instructor or anyone enrolled; 404 for no such class, 403 otherwise. The lens is
the caller's role in the class.

Round trips: one wave reads the class, the caller's enrollment, the teams with their member ids,
the Review TAs, the published assignments, both kinds of meeting and the office hours (their hosts'
profiles and cancelled days embedded); a second reads the people named on the items, the
attendance for the TA-meeting occurrences, and a student's sprints. Two waves, at most eleven
requests. Before the office hours tables exist the schedule is sent without them. The school's
zone comes from the institutions list, which its in-process cache usually answers without a query.

The builder (``class_items``, or ``class_reads`` then ``build_items``) serves any caller that
already holds a class row and a lens, over any range, and for fewer kinds: the calendar feed
(``app/calendar_feed``) builds its events from it, so Home and a person's calendar never disagree.
``team_items`` asks the same builder for the items of named teams, as a member gets them but with
no people and no attendance read: the Discord reminders (``app/discord``) are planned from it.
"""

from __future__ import annotations

from collections.abc import Collection, Iterable, Iterator
from datetime import UTC, date, datetime, timedelta
from zoneinfo import ZoneInfo

from fastapi import HTTPException

from app.assignments import deadlines
from app.attendance.controller import _current_term_week, _parse_date
from app.core import authz
from app.core.db import MISSING_TABLE_CODES, fan_out, get_client
from app.core.errors import DatabaseError
from app.institutions.controller import institution_timezone
from app.office_hours import controller as office_hours
from app.schedule.recurrence import (
    WEEKDAY_SHORT,
    midnight,
    occurrence_bounds,
    overlaps,
    weekly_occurrences,
)
from app.scrum import schedule as sprint_schedule
from app.tas.controller import REVIEW_TA_TABLE

LENS_STUDENT = "student"
LENS_TA = "ta"
LENS_INSTRUCTOR = "instructor"

#: How long a final review lasts: the slots are an hour.
FINAL_REVIEW_MINUTES = 60
#: The longest team meeting the database allows (meetings_team_meeting_shape).
_LONGEST_TEAM_MEETING = timedelta(minutes=240)

#: The class columns the items need.
CLASS_COLUMNS = (
    "id, created_by, term, start_date, end_date, institution_id, meetings_per_week, "
    "meeting_duration_minutes, review_zoom_url, sprints_start_on, sprint_count, sprint_frequency"
)
_PROJECT_COLUMNS = "id, name, assigned_ta_id, final_review_at, project_members(user_id)"
_SLOT_COLUMNS = (
    "id, project_id, sequence, day_of_week, start_time, duration_minutes, zoom_url, location, "
    "created_at"
)
_TEAM_MEETING_COLUMNS = (
    "id, project_id, title, scheduled_at, duration_minutes, location, zoom_url, note, created_by"
)
_PROFILE_COLUMNS = "id, email, first_name, last_name, image_url"


# ------------------------------------------------------------------ calendar ----


def day_touches(day: date, zone: ZoneInfo, lo: datetime, hi: datetime) -> bool:
    """Whether ``day``, in the school's ``zone``, shares any instant with ``[lo, hi)``."""
    return overlaps(midnight(day, zone), midnight(day + timedelta(days=1), zone), lo, hi)


def deadline_instant(due_at: datetime) -> datetime:
    """Where a deadline lists: the last minute of its closing day, one minute before ``due_at``."""
    return due_at - timedelta(minutes=1)


def class_sprint_edges(class_row: dict) -> list[tuple[str, str, date]]:
    """``(name, edge, day)`` for each start and end of the class's sprint schedule.

    The windows ``app.scrum.schedule.sprint_windows`` gives, named "Sprint N". None when the
    class has no sprint schedule (or one this code cannot read).
    """
    sched = sprint_schedule.Schedule.from_class(class_row)
    if sched is None:
        return []
    try:
        windows = sprint_schedule.sprint_windows(sched.start_on, sched.count, sched.frequency)
    except (ValueError, OverflowError):
        return []
    edges = []
    for k, (starts, ends) in enumerate(windows, start=1):
        name = sprint_schedule.SPRINT_NAME.format(k=k)
        edges += [(name, "start", starts), (name, "end", ends)]
    return edges


def _office_hours_rows(client, class_id: str) -> list[dict]:
    """The class's office hours with their hosts and cancelled days, or none while the table is
    missing (its migration not applied yet): Home's schedule keeps working without them."""
    try:
        return (
            client.table(office_hours.TABLE)
            .select(office_hours.SELECT)
            .eq("class_id", class_id)
            .execute()
        ).data or []
    except DatabaseError as exc:
        if exc.pg_code in MISSING_TABLE_CODES:
            return []
        raise


# -------------------------------------------------------------------- items ----


def _iso(instant: datetime) -> str:
    return instant.astimezone(UTC).isoformat()


def _person(
    profiles: dict[str, dict], user_id, viewer: str, *, email_fallback: bool = True, **extra
) -> dict | None:
    """A person as the items name them; ``None`` for no one, or for an account that is gone.

    The name is ``office_hours.person_name``'s: the email stands in for a missing name only with
    ``email_fallback``, else the name is ``None``.
    """
    if not user_id:
        return None
    profile = profiles.get(str(user_id))
    if profile is None:
        return None
    return {
        "id": str(user_id),
        "name": office_hours.person_name(profile, email_fallback=email_fallback),
        "avatar_url": profile.get("image_url"),
        "you": str(user_id) == viewer,
        **extra,
    }


def _member_ids(project: dict) -> set[str]:
    return {str(m["user_id"]) for m in (project.get("project_members") or []) if m.get("user_id")}


def _sprint_item(item_id: str, name: str, edge: str, day: date, zone: ZoneInfo, **extra) -> dict:
    return {
        "id": item_id,
        "kind": "sprint",
        "title": name,
        "starts_at": _iso(midnight(day, zone)),
        "ends_at": None,
        "all_day": True,
        # The school's calendar day: clients key and label an all-day item by it, never by
        # converting `starts_at` (school midnight) into their own zone.
        "date": day.isoformat(),
        "sprint": {"name": name, "edge": edge},
        **extra,
    }


def _deadline_items(assignments: Iterable[dict], lo: datetime, hi: datetime) -> Iterator[dict]:
    for a in assignments:
        due_at = deadlines.parse_ts(a.get("due_at"))
        if due_at is None:
            continue
        at = deadline_instant(due_at)
        if not overlaps(at, None, lo, hi):
            continue
        yield {
            "id": f"deadline:{a['id']}",
            "kind": "deadline",
            "title": f"{(a.get('Title') or 'Assignment').strip()} due",
            "starts_at": _iso(at),
            "ends_at": None,
            "all_day": False,
            "assignment_id": str(a["id"]),
            "assignment_type": a.get("assignment_type"),
        }


# ------------------------------------------------------------------ builder ----

#: Every kind of item the schedule holds. A caller may ask for fewer (the calendar feed leaves the
#: deadlines and sprints out), and a kind left out costs no read.
KINDS = frozenset({"ta_meeting", "meeting", "final_review", "office_hours", "deadline", "sprint"})


def lens_of(class_row: dict, enrollment_role: str | None, user_id: str) -> str:
    """The caller's lens in a class: instructor, TA or student. 403 for someone not in it."""
    if str(class_row.get("created_by")) == user_id:
        return LENS_INSTRUCTOR
    if enrollment_role is None:
        raise HTTPException(status_code=403, detail=authz.NOT_CLASS_MEMBER)
    return LENS_TA if enrollment_role == authz.ROLE_TA else LENS_STUDENT


def class_reads(
    client, class_id: str, lo: datetime, hi: datetime, kinds: frozenset[str] = KINDS
) -> dict:
    """The first wave's reads for one class, as ``fan_out`` jobs: only those ``kinds`` need.

    Teams (with their member ids), Review TAs, published assignments, weekly slots, team meetings
    and office hours: at most six requests, all independent of the caller.
    """
    cid = class_id
    jobs: dict = {}
    if kinds & {"ta_meeting", "meeting", "final_review", "sprint"}:
        jobs["projects"] = lambda: (
            (client.table("projects").select(_PROJECT_COLUMNS).eq("class_id", cid).execute()).data
            or []
        )
    if "final_review" in kinds:
        jobs["review_tas"] = lambda: (
            (
                client.table(REVIEW_TA_TABLE)
                .select("project_id, user_id")
                .eq("class_id", cid)
                .execute()
            ).data
            or []
        )
    if "deadline" in kinds:
        jobs["assignments"] = lambda: (
            (
                client.table("assignments")
                .select("id, Title, assignment_type, due_at, open_date")
                .eq("class_id", cid)
                .eq("status", "publish")
                .execute()
            ).data
            or []
        )
    if "ta_meeting" in kinds:
        # TA code reads weekly rows only: a team meeting is never one.
        jobs["slots"] = lambda: (
            (
                client.table("meetings")
                .select(_SLOT_COLUMNS)
                .eq("class_id", cid)
                .eq("cadence", "weekly")
                .execute()
            ).data
            or []
        )
    if "meeting" in kinds:
        jobs["team_meetings"] = lambda: (
            (
                client.table("meetings")
                .select(_TEAM_MEETING_COLUMNS)
                .eq("class_id", cid)
                .eq("kind", "team_meeting")
                .eq("cadence", "once")
                .gte("scheduled_at", _iso(lo - _LONGEST_TEAM_MEETING))
                .lt("scheduled_at", _iso(hi))
                .execute()
            ).data
            or []
        )
    if "office_hours" in kinds:
        jobs["office_hours"] = lambda: _office_hours_rows(client, cid)
    return jobs


def class_items(
    client,
    class_row: dict,
    lens: str,
    user_id: str,
    start: datetime,
    end: datetime,
    *,
    kinds: frozenset[str] = KINDS,
    attendance: bool = True,
    email_fallback: bool = True,
) -> list[dict]:
    """The items of ``kinds`` one caller's ``lens`` gets in a class, over ``[start, end)``.

    For a caller who already holds the class row (read with ``CLASS_COLUMNS``) and knows their
    lens; no range limit. Two waves: ``class_reads``, then ``build_items``'s.
    """
    lo, hi = start.astimezone(UTC), end.astimezone(UTC)
    reads = fan_out(class_reads(client, str(class_row["id"]), lo, hi, kinds))
    return build_items(
        client,
        class_row,
        lens,
        user_id,
        lo,
        hi,
        reads,
        kinds=kinds,
        attendance=attendance,
        email_fallback=email_fallback,
    )


def build_items(
    client,
    class_row: dict,
    lens: str,
    user_id: str,
    lo: datetime,
    hi: datetime,
    reads: dict,
    *,
    kinds: frozenset[str] = KINDS,
    attendance: bool = True,
    email_fallback: bool = True,
    teams: Collection[str] | None = None,
) -> list[dict]:
    """The items from ``class_reads``'s results, in start order.

    A second wave reads the people the items name, the attendance for the TA-meeting
    occurrences (unless ``attendance`` is off) and a student's sprints: at most three requests.
    Without ``email_fallback`` a person with no first or last name has no name (``None``), rather
    than their email.

    With ``teams`` (``team_items``) the items are those teams', as a member of each gets them,
    whoever ``user_id`` is: no people and no attendance are read, each sprint edge is kept per
    team, and each item carries ``source``, the stored fields it was built from.
    """
    named = {"email_fallback": email_fallback}
    by_team = teams is not None
    attendance = attendance and not by_team
    cid, uid = str(class_row["id"]), str(user_id)
    zone = institution_timezone(class_row.get("institution_id"))

    projects = {str(p["id"]): p for p in reads.get("projects", [])}
    review_ta_of = {
        str(r["project_id"]): str(r["user_id"])
        for r in reads.get("review_tas", [])
        if r.get("project_id") and r.get("user_id")
    }
    if by_team:
        mine = {str(pid) for pid in teams} & set(projects)
        meeting_teams, team_meeting_teams, review_teams = mine, mine, mine
    elif lens == LENS_STUDENT:
        mine = {pid for pid, p in projects.items() if uid in _member_ids(p)}
        meeting_teams, team_meeting_teams, review_teams = mine, mine, mine
    elif lens == LENS_TA:
        meeting_teams = {
            pid for pid, p in projects.items() if str(p.get("assigned_ta_id") or "") == uid
        }
        team_meeting_teams = set()
        review_teams = meeting_teams | {pid for pid, ta in review_ta_of.items() if ta == uid}
    else:
        meeting_teams, team_meeting_teams, review_teams = set(), set(), set(projects)
    if "final_review" not in kinds:
        review_teams = set()

    # TA meetings: the slots of the lens's teams, expanded over the range.
    meetings_per_week = int(class_row.get("meetings_per_week") or 1)
    occurrences = []  # (slot, day, start, end, week)
    for slot in reads.get("slots", []):
        if str(slot.get("project_id")) not in meeting_teams:
            continue
        if int(slot.get("sequence") or 1) > meetings_per_week:
            continue  # a slot left over from a busier cadence
        bounds = occurrence_bounds(class_row, slot.get("created_at"), zone)
        if bounds is None:
            continue
        length = class_row.get("meeting_duration_minutes") or slot.get("duration_minutes") or 30
        for day, s, e in weekly_occurrences(
            day_of_week=slot.get("day_of_week"),
            start_time=slot.get("start_time"),
            length_minutes=int(length),
            first_day=bounds[0],
            last_day=bounds[1],
            zone=zone,
            lo=lo,
            hi=hi,
        ):
            occurrences.append((slot, day, s, e, _current_term_week(class_row, day)))

    team_meetings = []
    for m in reads.get("team_meetings", []):
        if str(m.get("project_id")) not in team_meeting_teams:
            continue
        s = deadlines.parse_ts(m.get("scheduled_at"))
        if s is None:
            continue
        e = s + timedelta(minutes=int(m.get("duration_minutes") or 30))
        if overlaps(s, e, lo, hi):
            team_meetings.append((m, s, e))

    reviews = []
    for pid in sorted(review_teams):
        s = deadlines.parse_ts(projects[pid].get("final_review_at")) if pid in projects else None
        if s is None:
            continue
        e = s + timedelta(minutes=FINAL_REVIEW_MINUTES)
        if overlaps(s, e, lo, hi):
            reviews.append((projects[pid], s, e))

    # Office hours: every slot in the class, for every lens, each with its host's profile.
    office_hour_items = []  # (row, day, start, end, cancelled)
    for row in reads.get("office_hours", []):
        called_off = office_hours.cancelled_days(row)
        for day, s, e in office_hours.occurrences(row, class_row, zone, lo, hi):
            office_hour_items.append((row, day, s, e, day in called_off))

    # Second wave: the people the items name, attendance, a student's own sprints.
    people = {projects[str(slot["project_id"])].get("assigned_ta_id") for slot, *_ in occurrences}
    people |= {m.get("created_by") for m, *_ in team_meetings}
    for p, *_ in reviews:
        people |= {p.get("assigned_ta_id"), review_ta_of.get(str(p["id"]))}
    people_ids = [] if by_team else sorted({str(i) for i in people if i})
    slot_ids = sorted({str(slot["id"]) for slot, *_ in occurrences})
    weeks = sorted({week for *_, week in occurrences})
    lo_day, hi_day = lo.astimezone(zone).date(), hi.astimezone(zone).date()

    def attendance_rows() -> list[dict]:
        query = (
            client.table("attendance")
            .select("meeting_id, user_id, week_number, status")
            .in_("meeting_id", slot_ids)
            .in_("week_number", weeks)
        )
        if lens == LENS_STUDENT:
            query = query.eq("user_id", uid)
        return query.execute().data or []

    jobs = {}
    if people_ids:
        jobs["profiles"] = lambda: (
            (client.table("profiles").select(_PROFILE_COLUMNS).in_("id", people_ids).execute()).data
            or []
        )
    if slot_ids and attendance:
        jobs["attendance"] = attendance_rows
    if (by_team or lens == LENS_STUDENT) and meeting_teams and "sprint" in kinds:
        jobs["sprints"] = lambda: (
            (
                client.table("sprints")
                .select("id, project_id, name, starts_at, ends_at")
                .in_("project_id", sorted(meeting_teams))
                .lte("starts_at", (hi_day + timedelta(days=1)).isoformat())
                .gte("ends_at", (lo_day - timedelta(days=1)).isoformat())
                .execute()
            ).data
            or []
        )
    second = fan_out(jobs) if jobs else {}
    profiles = {str(p["id"]): p for p in second.get("profiles", [])}

    items: list[dict] = []

    # TA meetings, with the attendance recorded so far: the caller's own status for a student,
    # the team's present count for staff. The client shows it once the meeting is over.
    own_status: dict[tuple[str, int], str] = {}
    present: dict[tuple[str, int], int] = {}
    for a in second.get("attendance", []):
        key = (str(a.get("meeting_id")), int(a.get("week_number") or 0))
        if str(a.get("user_id")) == uid:
            own_status[key] = a.get("status")
        if a.get("status") == "present":
            present[key] = present.get(key, 0) + 1
    for slot, day, s, e, week in occurrences:
        project = projects[str(slot["project_id"])]
        sid = str(slot["id"])
        item = {
            "id": f"ta_meeting:{sid}:{day.isoformat()}",
            "kind": "ta_meeting",
            "title": "TA meeting",
            "starts_at": _iso(s),
            "ends_at": _iso(e),
            "all_day": False,
            "project_id": str(project["id"]),
            "team_name": project.get("name"),
            "location": slot.get("location"),
            "zoom_url": slot.get("zoom_url"),
            "host": _person(profiles, project.get("assigned_ta_id"), uid, role="TA", **named),
            "recurrence_label": f"Weekly · {WEEKDAY_SHORT[day.weekday()]}",
        }
        if attendance:
            if lens == LENS_STUDENT:
                item["attendance"] = own_status.get((sid, week)) or "unmarked"
            else:
                total = len(_member_ids(project))
                item["attendance"] = {"present": present.get((sid, week), 0), "total": total}
        if meetings_per_week > 1:
            item["meeting_index"] = int(slot.get("sequence") or 1)
            item["meetings_per_week"] = meetings_per_week
        if by_team:
            item["source"] = {
                "id": sid,
                "day_of_week": slot.get("day_of_week"),
                "start_time": slot.get("start_time"),
            }
        items.append(item)

    for m, s, e in team_meetings:
        project = projects.get(str(m["project_id"])) or {}
        source = {"source": {"id": str(m["id"]), "scheduled_at": m.get("scheduled_at")}}
        items.append(
            {
                "id": f"meeting:{m['id']}",
                "kind": "meeting",
                "title": m.get("title") or "Team meeting",
                "starts_at": _iso(s),
                "ends_at": _iso(e),
                "all_day": False,
                "project_id": str(m["project_id"]),
                "team_name": project.get("name"),
                "location": m.get("location"),
                "zoom_url": m.get("zoom_url"),
                "host": _person(profiles, m.get("created_by"), uid, role="Organizer", **named),
                "note": m.get("note"),
                "scope": "team",
                **(source if by_team else {}),
            }
        )

    for project, s, e in reviews:
        pid = str(project["id"])
        reviewers = [
            _person(profiles, project.get("assigned_ta_id"), uid, slot="home", **named),
            _person(profiles, review_ta_of.get(pid), uid, slot="review", **named),
        ]
        source = {"source": {"project_id": pid, "final_review_at": project.get("final_review_at")}}
        items.append(
            {
                "id": f"final_review:{pid}",
                "kind": "final_review",
                "title": "Final review",
                "starts_at": _iso(s),
                "ends_at": _iso(e),
                "all_day": False,
                "project_id": pid,
                "team_name": project.get("name"),
                "zoom_url": class_row.get("review_zoom_url"),
                "reviewers": [r for r in reviewers if r is not None],
                **(source if by_team else {}),
            }
        )

    for row, day, s, e, cancelled in office_hour_items:
        item = {
            "id": f"office_hours:{row['id']}:{day.isoformat()}",
            "kind": "office_hours",
            "title": "Office hours",
            "starts_at": _iso(s),
            "ends_at": _iso(e),
            "all_day": False,
            "office_hour_id": str(row["id"]),
            "location": row.get("location"),
            "zoom_url": row.get("zoom_url"),
            "note": row.get("note"),
            "host": office_hours.host_person(row, class_row, uid, **named),
            "recurrence_label": f"Weekly · {WEEKDAY_SHORT[day.weekday()]}",
        }
        if cancelled:
            item["status"] = "cancelled"
        items.append(item)

    items.extend(_deadline_items(reads.get("assignments", []), lo, hi))

    if "sprint" in kinds and (by_team or lens == LENS_STUDENT):
        seen = set()
        for sprint in second.get("sprints", []):
            for edge, column in (("start", "starts_at"), ("end", "ends_at")):
                day = _parse_date(sprint.get(column))
                # A student on two teams sees a day both teams' sprints share once; asked for by
                # team, each team keeps its own.
                key = (sprint.get("name"), edge, day)
                if by_team:
                    key = (str(sprint["project_id"]), *key)
                if day is None or key in seen or not day_touches(day, zone, lo, hi):
                    continue
                seen.add(key)
                extra = {"project_id": str(sprint["project_id"])}
                if by_team:
                    extra["source"] = {"id": str(sprint["id"]), column: sprint.get(column)}
                items.append(
                    _sprint_item(
                        f"sprint:{sprint['id']}:{edge}",
                        sprint.get("name") or "Sprint",
                        edge,
                        day,
                        zone,
                        **extra,
                    )
                )
    elif "sprint" in kinds:
        for name, edge, day in class_sprint_edges(class_row):
            if day_touches(day, zone, lo, hi):
                items.append(_sprint_item(f"sprint:{cid}:{name}:{edge}", name, edge, day, zone))

    items.sort(key=lambda it: (deadlines.parse_ts(it["starts_at"]), it["kind"], it["id"]))
    return items


#: The kinds of item that belong to one team: what ``team_items`` answers.
TEAM_KINDS = frozenset({"ta_meeting", "meeting", "final_review", "sprint"})


def team_items(
    client,
    class_row: dict,
    project_ids: Collection[str],
    lo: datetime,
    hi: datetime,
    reads: dict,
) -> list[dict]:
    """The items of exactly those teams over ``[lo, hi)``, as a member of each gets them.

    For a job that acts for a team and no person (the Discord reminders): ``reads`` is
    ``class_reads``'s results, and one more request at most reads the teams' sprints. No attendance
    and no people are read, so a meeting's ``host`` is ``None`` and a review has no ``reviewers``.
    Every item has its ``project_id`` and ``source``, the stored fields it was built from:

    * ``ta_meeting``: ``{"id", "day_of_week", "start_time"}`` (the weekly slot)
    * ``meeting``: ``{"id", "scheduled_at"}``
    * ``final_review``: ``{"project_id", "final_review_at"}``
    * ``sprint``: ``{"id", "starts_at"}`` or ``{"id", "ends_at"}``, by its edge
    """
    items = build_items(
        client,
        class_row,
        LENS_STUDENT,
        "",
        lo.astimezone(UTC),
        hi.astimezone(UTC),
        reads,
        kinds=TEAM_KINDS,
        attendance=False,
        email_fallback=False,
        teams=project_ids,
    )
    return [item for item in items if item["kind"] in TEAM_KINDS]


# ----------------------------------------------------------------- endpoint ----


def get_schedule(user_id: str, class_id, start: datetime, end: datetime) -> dict:
    """The caller's schedule items in one class that overlap ``[start, end)``.

    Who can call: the class instructor or anyone enrolled in the class.
    Returns: ``{"lens": "student" | "ta" | "instructor", "items": [...]}``, items in start order.
    Raises: 404 when the class does not exist; 403 when the caller is neither.
    """
    client = get_client()
    cid, uid = str(class_id), str(user_id)
    lo, hi = start.astimezone(UTC), end.astimezone(UTC)

    # The class and the caller's enrollment ride in the same wave as the class's own reads.
    first = fan_out(
        {
            "class": lambda: authz.load_class(client, cid, CLASS_COLUMNS),
            "enrollment_role": lambda: authz.get_enrollment_role(client, cid, uid),
            **class_reads(client, cid, lo, hi),
        }
    )
    class_row = first["class"]
    if class_row is None:
        raise HTTPException(status_code=404, detail=authz.CLASS_NOT_FOUND)
    lens = lens_of(class_row, first["enrollment_role"], uid)
    return {"lens": lens, "items": build_items(client, class_row, lens, uid, lo, hi, first)}
