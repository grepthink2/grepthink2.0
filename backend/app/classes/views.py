"""
Classes views — parameter handling and responses
"""

from uuid import UUID

from fastapi import Depends, File, Form, HTTPException, UploadFile

from app.auth.controller import get_user_role
from app.classes import controller
from app.classes.models import (
    AddManualRosterStudentRequest,
    BulkInviteRequest,
    CancelInviteResponse,
    CreateClassRequest,
    InviteStudentRequest,
    JoinClassRequest,
    QueueInviteRequest,
    QueueInviteResponse,
    UpdateClassEndDateRequest,
    UpdateClassExternalTasksUrlRequest,
    UpdateClassSprintsRequest,
    UpdateClassStatusRequest,
)
from app.dependencies import require_instructor, require_user
from app.utils.class_image import MAX_IMAGE_BYTES


def create_class(data: CreateClassRequest, user_id: str = Depends(require_instructor)):
    """Create a class with its sprint schedule (an instructor account). Answers the class row."""
    return controller.create_class(
        data.name,
        data.description,
        data.term,
        data.start_date,
        user_id,
        tsr_count=data.tsr_count,
        institution_id=data.institution_id,
        external_tasks_url=data.external_tasks_url,
        end_date=data.end_date,
        sprint_count=data.sprint_count,
        sprint_frequency=data.sprint_frequency,
        sprints_start_on=data.sprints_start_on,
    )


def get_classes(user_id: str = Depends(require_user)):
    """Every class the caller created or is enrolled in, each with the caller's ``my_role``."""
    return {"classes": controller.get_classes_for_user(user_id)}


def update_class_status(
    class_id: UUID,
    data: UpdateClassStatusRequest,
    user_id: str = Depends(require_user),
):
    """Set class lifecycle status to active or complete (the class instructor; checked in
    the controller)."""
    updated = controller.update_class_status(class_id, data.status, user_id)
    return {"message": "Class status updated", "class": updated}


def update_class_external_tasks_url(
    class_id: UUID,
    data: UpdateClassExternalTasksUrlRequest,
    user_id: str = Depends(require_user),
):
    """Set, change or remove (null or blank) the class's "Tasks - External" sidebar link (the
    class instructor; checked in the controller)."""
    updated = controller.update_class_external_tasks_url(class_id, data.external_tasks_url, user_id)
    return {"message": "Tasks link updated", "class": updated}


def update_class_end_date(
    class_id: UUID,
    data: UpdateClassEndDateRequest,
    user_id: str = Depends(require_user),
):
    """Set or change the class's last day of classes (the class instructor; checked in the
    controller). Answers the class row."""
    return controller.update_class_end_date(class_id, data.end_date, user_id)


def update_class_sprints(
    class_id: UUID,
    data: UpdateClassSprintsRequest,
    user_id: str = Depends(require_user),
):
    """Set or change the class's sprint schedule, and every team's sprints follow it (the class
    instructor; checked in the controller). Answers ``{class, teams, created, updated, deleted}``:
    the class row, its number of teams and the sprints written across them."""
    return controller.update_class_sprints(class_id, user_id, data)


def set_class_image(
    class_id: UUID,
    file: UploadFile = File(...),
    user_id: str = Depends(require_user),
):
    """Set or replace the class's image with a JPEG, PNG or WebP of at most 2 MB (the class
    instructor; checked in the controller). Answers the class row."""
    # One byte past the limit is enough for the controller to refuse a larger file.
    return controller.set_class_image(class_id, file.file.read(MAX_IMAGE_BYTES + 1), user_id)


def remove_class_image(class_id: UUID, user_id: str = Depends(require_user)):
    """Remove the class's image, which brings its gradient back (the class instructor; checked in
    the controller). Answers the class row."""
    return controller.remove_class_image(class_id, user_id)


def join_class(data: JoinClassRequest, user_id: str = Depends(require_user)):
    """Join a class with its course code. Any account that has picked a role may join (as a
    student; the instructor can then make them a TA). The class instructor cannot join their own
    class (409, checked in the controller)."""
    if get_user_role(user_id) is None:
        raise HTTPException(
            status_code=403, detail="Choose whether you are a student or an instructor first"
        )
    return controller.join_class_by_code(data.course_code, user_id)


def invite_student(
    class_id: UUID,
    data: InviteStudentRequest,
    user_id: str = Depends(require_user),
):
    """Invite a student to the class by email (the class instructor; checked in the
    controller)."""
    return controller.invite_student_to_class(class_id, data.student_email, user_id)


def get_class_students(class_id: UUID, user_id: str = Depends(require_user)):
    """Enrolled students with their team (class instructor or enrolled members)."""
    students = controller.get_class_students(class_id, user_id)
    return {"students": students}


def get_class_roster(class_id: UUID, user_id: str = Depends(require_user)):
    """Merged official roster + GrepThink enrollment status."""
    return controller.get_class_roster(class_id, user_id)


def get_attention_summary(user_id: str = Depends(require_user)):
    """Roster upload date and registered-but-not-on-roster count for every class the
    caller created (instructor home page)."""
    return controller.get_attention_summary(user_id=user_id)


def get_class_roster_timeline(
    class_id: UUID,
    user_id: str = Depends(require_user),
):
    """Enrollment, team-join, and drop dates for each roster student (the class instructor;
    checked in the controller)."""
    return controller.get_class_roster_timeline(class_id, user_id)


async def _roster_csv_text(file: UploadFile) -> str:
    try:
        return (await file.read()).decode("utf-8-sig")
    except UnicodeDecodeError as exc:
        raise HTTPException(status_code=400, detail="CSV must be UTF-8 encoded") from exc


async def upload_class_roster(
    class_id: UUID,
    file: UploadFile = File(...),
    remove_sections: list[str] = Form([]),
    user_id: str = Depends(require_user),
):
    """Upload a UCSC CSV export to the class roster, replacing the sections it lists and those in
    ``remove_sections`` (the class instructor; checked in the controller)."""
    csv_text = await _roster_csv_text(file)
    return controller.upload_class_roster(
        class_id, csv_text, user_id, remove_sections=remove_sections
    )


async def preview_class_roster_upload(
    class_id: UUID,
    file: UploadFile = File(...),
    remove_sections: list[str] = Form([]),
    user_id: str = Depends(require_user),
):
    """What the same upload would do, changing nothing (the class instructor; checked in the
    controller). A route of its own, not a field of the upload: a server that doesn't know it
    answers 404, where one that ignored the field would replace the roster."""
    csv_text = await _roster_csv_text(file)
    return controller.upload_class_roster(
        class_id, csv_text, user_id, dry_run=True, remove_sections=remove_sections
    )


def add_manual_roster_student(
    class_id: UUID,
    data: AddManualRosterStudentRequest,
    user_id: str = Depends(require_user),
):
    """Manually add a student to the roster (the class instructor; checked in the controller)."""
    return controller.add_manual_roster_student(
        class_id,
        data.first_name,
        data.last_name,
        data.email,
        user_id,
    )


def delete_manual_roster_entry(
    class_id: UUID,
    entry_id: str,
    user_id: str = Depends(require_user),
):
    """Delete a manually-added roster row (the class instructor; checked in the controller)."""
    return controller.delete_manual_roster_entry(class_id, entry_id, user_id)


def get_class_projects(class_id: UUID, user_id: str = Depends(require_user)):
    """Get all projects for a class (visible to enrolled students and class teacher).

    Sentiment visibility is this class's instructor relationship, not the caller's account-wide
    role — the controller decides it from the access check, not from ``get_user_role``.
    """
    projects = controller.get_class_projects(class_id, user_id)
    return {"projects": projects}


def get_class_projects_overview(class_id: UUID, user_id: str = Depends(require_user)):
    """Projects + enrolled-student list for the Projects page in a single call."""
    return controller.get_class_projects_overview(class_id, user_id)


def get_class_turn_in_stats(
    class_id: UUID,
    user_id: str = Depends(require_user),
):
    """TSR turn-in stats for the class's current assignment (the class instructor; checked
    in the controller)."""
    turn_in = controller.get_class_turn_in_stats(class_id, user_id)
    return {"turn_in": turn_in}


def remove_student(
    class_id: UUID,
    student_id: str,
    user_id: str = Depends(require_user),
):
    """Remove a student from a class (the class instructor; checked in the controller)."""
    return controller.remove_student_from_class(class_id, student_id, user_id)


def bulk_invite(
    class_id: UUID,
    data: BulkInviteRequest,
    user_id: str = Depends(require_user),
):
    """Bulk-enroll students by email list (the class instructor; checked in the controller)."""
    return controller.bulk_invite_students(class_id, data.emails, user_id)


def leave_class(class_id: UUID, user_id: str = Depends(require_user)):
    """Leave a class you're enrolled in (acting student only)."""
    return controller.leave_class(class_id, user_id)


def queue_invite(
    class_id: UUID,
    data: QueueInviteRequest,
    user_id: str = Depends(require_user),
) -> QueueInviteResponse:
    """Queue an invite batch for delayed delivery (the class instructor; checked in the
    controller)."""
    return controller.queue_invite(
        class_id,
        data.emails,
        user_id,
        cc=data.cc,
        bcc=data.bcc,
        custom_subject=data.custom_subject,
        custom_body=data.custom_body,
        custom_body_html=data.custom_body_html,
    )


def cancel_invite(
    class_id: UUID,
    job_id: UUID,
    user_id: str = Depends(require_user),
) -> CancelInviteResponse:
    """Cancel a queued invite batch before it is sent (the class instructor; checked in the
    controller). ``job_id`` is a ``pending_invites`` id: anything but a UUID answers 422 here
    instead of failing in the database."""
    return controller.cancel_invite(class_id, str(job_id), user_id)
