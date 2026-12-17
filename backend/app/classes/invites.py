"""Planning a class invite: whose each address is, what it enrolls, and what its email says.

Shared by the class's invite routes (``app.classes.controller``) and the scheduled invites
(``app.outbox.invite_jobs``), which both import it at the top: it imports neither of them.
"""

from __future__ import annotations

import logging
from dataclasses import dataclass, field
from typing import Literal

from app.institutions.controller import institution_name
from app.utils.profiles import profile_display_name

logger = logging.getLogger(__name__)

#: Addresses or ids per ``in.(...)`` filter. Keeps every lookup URL short even when
#: an instructor invites a whole roster at once.
_LOOKUP_BATCH = 100
_PROFILE_LOOKUP_COLUMNS = "id, email, edu_email, first_name, last_name"

#: The class row plus its instructor's profile for invite emails, in one read. The
#: foreign-key hint names the relationship so the embed cannot become ambiguous.
INVITE_CLASS_COLUMNS = (
    "id, name, course_code, created_by, term, year, institution_id, "
    "instructor:profiles!classes_created_by_fkey(id, email, first_name, last_name)"
)


def postgrest_value(value: str) -> str:
    """Quote a value for a PostgREST ``or=(...)`` expression when it contains a
    reserved character (the rule postgrest-py applies to ``.in_()`` values),
    escaping quotes and backslashes inside."""
    if any(ch in value for ch in ',:()"\\'):
        escaped = value.replace("\\", "\\\\").replace('"', '\\"')
        return f'"{escaped}"'
    return value


def find_student_profiles_by_email(client, emails) -> dict[str, dict]:
    """Map each address to its profile, preferring an ``edu_email`` match over ``email``.

    Matching is exact, like the per-address ``.eq`` lookups this replaced: callers
    pass stripped, lower-cased addresses, and a stored address with capitals does
    not match. Addresses without a profile are left out. One round trip per
    ``_LOOKUP_BATCH`` addresses.
    """
    wanted = list(dict.fromkeys(e for e in emails if e))
    by_edu: dict[str, dict] = {}
    by_email: dict[str, dict] = {}
    for start in range(0, len(wanted), _LOOKUP_BATCH):
        values = ",".join(postgrest_value(e) for e in wanted[start : start + _LOOKUP_BATCH])
        rows = (
            client.table("profiles")
            .select(_PROFILE_LOOKUP_COLUMNS)
            .or_(f"edu_email.in.({values}),email.in.({values})")
            .execute()
        ).data or []
        for profile in rows:
            if profile.get("edu_email"):
                by_edu.setdefault(profile["edu_email"], profile)
            if profile.get("email"):
                by_email.setdefault(profile["email"], profile)
    found = {}
    for address in wanted:
        profile = by_edu.get(address) or by_email.get(address)
        if profile:
            found[address] = profile
    return found


def find_student_profile_by_email(client, email: str) -> dict | None:
    """Look up a student profile by school email (edu_email) first, then primary email (one read)."""
    normalized = email.strip().lower()
    return find_student_profiles_by_email(client, [normalized]).get(normalized)


def term_label(class_row: dict) -> str | None:
    """A class's term as people say it ("Fall 2026"), from whichever of term and year it has."""
    term = (class_row.get("term") or "").strip()
    year = class_row.get("year")
    parts = [term, str(int(year)) if year else ""]
    return " ".join(part for part in parts if part) or None


def invite_email_context(class_row: dict) -> dict:
    """Shared invite-email fields from a class row read with ``INVITE_CLASS_COLUMNS``. The
    school's name comes from the institutions cache, not a read."""
    context = {
        "class_name": class_row.get("name") or "your class",
        "course_code": class_row.get("course_code") or "",
        "instructor_name": profile_display_name(class_row.get("instructor") or {}),
    }
    # Said only when known: an invite reads fine without either.
    about = {
        "term_label": term_label(class_row),
        "school_name": institution_name(class_row.get("institution_id")),
    }
    return {**context, **{key: value for key, value in about.items() if value}}


def _enrolled_user_ids(client, class_id: str, user_ids: list[str]) -> set[str]:
    """The ids in ``user_ids`` that already have an enrollment row (student or TA)."""
    enrolled: set[str] = set()
    for start in range(0, len(user_ids), _LOOKUP_BATCH):
        rows = (
            client.table("class_enrollments")
            .select("user_id")
            .eq("class_id", class_id)
            .in_("user_id", user_ids[start : start + _LOOKUP_BATCH])
            .execute()
        ).data or []
        enrolled.update(str(row["user_id"]) for row in rows)
    return enrolled


def _enroll_students(client, class_id: str, user_ids) -> set[str]:
    """Enroll ``user_ids`` in the class; return the ids this call enrolled.

    One upsert on class_enrollments_class_id_user_id_key (class_id, user_id) that
    ignores existing rows. PostgREST returns only the rows it inserted, so an id
    missing from the result already had an enrollment (as a student or a TA) and
    that row is left as it was. A concurrent enrollment is therefore not an error.
    """
    ids = list(dict.fromkeys(str(uid) for uid in user_ids))
    if not ids:
        return set()
    res = (
        client.table("class_enrollments")
        .upsert(
            [{"class_id": class_id, "user_id": uid} for uid in ids],
            on_conflict="class_id,user_id",
            ignore_duplicates=True,
        )
        .execute()
    )
    return {str(row["user_id"]) for row in (res.data or [])}


InviteStatus = Literal["invited", "enrolled", "already_enrolled", "class_instructor", "error"]


@dataclass(frozen=True)
class InvitePlan:
    """What inviting one address comes to, decided before any email is sent (``plan_invites``)."""

    email: str  # the stripped, lower-cased address as given
    status: InviteStatus
    deliver_to: str | None  # the address to email; None = no email
    registered: bool  # the address belongs to an account
    user_id: str | None  # that account
    #: For an ``error`` plan, what the lookup or the enrollment raised.
    error: Exception | None = field(default=None, compare=False, repr=False)


def plan_invites(client, cid: str, owner_id: str, clean_emails: list[str]) -> list[InvitePlan]:
    """Look ``clean_emails`` up and enroll the accounts among them. One plan per address, in order.

    ``clean_emails`` are stripped, lower-cased and free of repeats. Any account but the class
    instructor's (``owner_id``: ``class_instructor``, nothing done) is enrolled, whatever its role.
    An address without an account is to get the signup invite (``invited``), an account the
    "added to the class" email at its primary address, or at the address given when it has none
    (``enrolled``, or ``already_enrolled`` when it was enrolled before). Two addresses of the same
    student plan ``enrolled`` then ``already_enrolled``, and both are emailed.

    Nothing is raised: a failed lookup makes every plan ``error``, a failed enrollment read every
    account's, a failed enrollment write every account's that was not enrolled before. Each such
    plan carries the exception (``error``), for a caller that answers with it.

    Round trips: per 100 addresses at most one profile lookup, one enrollment read and one
    enrollment upsert.
    """
    profiles: dict[str, dict] = {}
    lookup_error: Exception | None = None
    try:
        profiles = find_student_profiles_by_email(client, clean_emails)
    except Exception as err:
        logger.warning("invite: profile lookup failed | class=%s", cid, exc_info=True)
        lookup_error = err

    student_ids = list(
        dict.fromkeys(str(p["id"]) for p in profiles.values() if str(p["id"]) != owner_id)
    )
    enrolled_before: set[str] = set()
    newly_enrolled: set[str] = set()
    read_error: Exception | None = None
    write_error: Exception | None = None
    if student_ids:
        try:
            enrolled_before = _enrolled_user_ids(client, cid, student_ids)
        except Exception as err:
            logger.warning("invite: enrollment read failed | class=%s", cid, exc_info=True)
            read_error = err
        to_enroll = [uid for uid in student_ids if uid not in enrolled_before]
        if to_enroll and read_error is None:
            try:
                newly_enrolled = _enroll_students(client, cid, to_enroll)
            except Exception as err:
                logger.warning("invite: enrollment write failed | class=%s", cid, exc_info=True)
                write_error = err

    plans: list[InvitePlan] = []
    reported: set[str] = set()  # students an earlier address already reported on
    for email in clean_emails:
        if lookup_error is not None:
            plans.append(
                InvitePlan(email, "error", None, registered=False, user_id=None, error=lookup_error)
            )
            continue

        profile = profiles.get(email)
        if not profile:
            plans.append(InvitePlan(email, "invited", email, registered=False, user_id=None))
            continue

        uid = str(profile["id"])
        if uid == owner_id:
            plans.append(InvitePlan(email, "class_instructor", None, registered=True, user_id=uid))
            continue
        if read_error is not None or (write_error is not None and uid not in enrolled_before):
            failure = read_error if read_error is not None else write_error
            plans.append(
                InvitePlan(email, "error", None, registered=True, user_id=uid, error=failure)
            )
            continue

        already_enrolled = uid not in newly_enrolled or uid in reported
        reported.add(uid)
        plans.append(
            InvitePlan(
                email,
                "already_enrolled" if already_enrolled else "enrolled",
                (profile.get("email") or email).strip().lower(),
                registered=True,
                user_id=uid,
            )
        )
    return plans
