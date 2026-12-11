"""
TSR business logic
"""

import logging

from fastapi import HTTPException

from app.assignments.controller import WINDOW_COLUMNS, _require_window_open
from app.core import authz, events
from app.core.db import get_client
from app.institutions.controller import institution_timezone
from app.tsr.models import CreateTSRRequest
from app.tsr.scrum_master import NOT_TSR_SCRUM_MASTER, TERMS_EMBED, tsr_bounds, tsr_scrum_master

logger = logging.getLogger(__name__)

#: 400: a TSR about someone who is not on the submitter's team.
EVALUATEE_NOT_ON_TEAM = "That person is not on this team"


def create_tsr(user_id: str, data: CreateTSRRequest) -> dict:
    """
    Submit a new TSR.

    Validates:
    - The project exists.
    - The evaluator (submitting user) is enrolled in the class the project belongs to and is a
      member of the project (403); the evaluatee is a member too (400; a self-review is fine).
    - If assignment_id is provided, it must belong to the same class, have assignment_type='tsr'
      and be published, and now must be inside its submission window (403 otherwise, see
      ``_require_window_open``).
    - Scrum Master answers (any scrum_master_* field that is not None, an empty string included)
      come only from the TSR's scrum master (``app.tsr.scrum_master``): who held the role when the
      assignment opened, or today's holder without an assignment (403 otherwise).

    Round trips: the project (its class, members and scrum master terms embedded), the
    enrollment, the assignment, the existing-row lookup, the write and the event.

    Records ``tsr_submitted`` for a first submission and ``tsr_updated`` when it replaces one.
    """
    try:
        client = get_client()

        # Resolve project → class (and the class's school, whose zone the window is in), with the
        # team's members and scrum master terms for the checks below.
        project_result = (
            client.table("projects")
            .select(
                f"id, class_id, classes(institution_id), project_members(user_id), {TERMS_EMBED}"
            )
            .eq("id", str(data.project_id))
            .execute()
        )
        if not project_result.data:
            raise HTTPException(status_code=404, detail=authz.PROJECT_NOT_FOUND)

        project = project_result.data[0]
        class_id = project.get("class_id")
        institution_id = (project.get("classes") or {}).get("institution_id")
        # A membership row's user_id is nullable: such a row is nobody.
        team = {str(m["user_id"]) for m in project.get("project_members") or [] if m.get("user_id")}

        # Evaluator must be enrolled in the class
        enrollment = (
            client.table("class_enrollments")
            .select("id")
            .eq("class_id", str(class_id))
            .eq("user_id", user_id)
            .execute()
        )
        if not enrollment.data:
            raise HTTPException(status_code=403, detail=authz.NOT_ENROLLED)

        # Both people must be on the team; a self-review names one person twice.
        if user_id not in team:
            raise HTTPException(status_code=403, detail=authz.NOT_PROJECT_MEMBER)
        if str(data.evaluatee_id) not in team:
            raise HTTPException(status_code=400, detail=EVALUATEE_NOT_ON_TEAM)

        # Validate assignment_id if provided
        assignment: dict | None = None
        if data.assignment_id:
            assignment_result = (
                client.table("assignments")
                .select(f"id, assignment_type, status, class_id, {WINDOW_COLUMNS}")
                .eq("id", str(data.assignment_id))
                .execute()
            )
            if not assignment_result.data:
                raise HTTPException(status_code=404, detail="Assignment not found")
            assignment = assignment_result.data[0]
            if assignment.get("assignment_type") != "tsr":
                raise HTTPException(
                    status_code=400, detail="Assignment is not a TSR-type assignment"
                )
            if assignment.get("class_id") != str(class_id):
                raise HTTPException(
                    status_code=400, detail="Assignment does not belong to this project's class"
                )
            # A student never sees a draft, so a submission against one is an API misuse.
            if assignment.get("status") != "publish":
                raise HTTPException(status_code=400, detail="Assignment is not published")
            _require_window_open(assignment, institution_id)

        # Scrum Master answers (an empty string is an answer) come only from the TSR's scrum
        # master: who held the role when the assignment opened, or today's without an assignment.
        answers = (data.scrum_master_tickets, data.scrum_master_assessment, data.scrum_master_notes)
        if any(answer is not None for answer in answers):
            bounds = (
                tsr_bounds(assignment, institution_timezone(institution_id))
                if assignment
                else (None, None)
            )
            if tsr_scrum_master(project.get("scrum_master_terms") or [], *bounds) != user_id:
                raise HTTPException(status_code=403, detail=NOT_TSR_SCRUM_MASTER)

        tsr_data = {
            "evaluator_id": user_id,
            "evaluatee_id": str(data.evaluatee_id),
            "project_id": str(data.project_id),
            "week": data.week,
            "percent_contribution": data.percent_contribution,
            "positive_feedback": data.positive_feedback,
            "constructive_feedback": data.constructive_feedback,
        }
        if data.scrum_master_tickets is not None:
            tsr_data["scrum_master_tickets"] = data.scrum_master_tickets
        if data.scrum_master_assessment is not None:
            tsr_data["scrum_master_assessment"] = data.scrum_master_assessment
        if data.scrum_master_notes is not None:
            tsr_data["scrum_master_notes"] = data.scrum_master_notes
        if data.assignment_id:
            tsr_data["assignment_id"] = str(data.assignment_id)
        # Recorded after the write as tsr_updated (an edit in place) or tsr_submitted (a new row).
        event = {
            "actor_id": user_id,
            "class_id": str(class_id),
            "project_id": str(data.project_id),
            "meta": {
                "assignment_id": str(data.assignment_id) if data.assignment_id else None,
                "evaluatee_id": str(data.evaluatee_id),
            },
        }

        # Upsert: one row per evaluator + evaluatee + project (+ assignment or week).
        existing_query = (
            client.table("TSRs")
            .select("id")
            .eq("evaluator_id", user_id)
            .eq("evaluatee_id", str(data.evaluatee_id))
            .eq("project_id", str(data.project_id))
        )
        if data.assignment_id:
            existing_query = existing_query.eq("assignment_id", str(data.assignment_id))
        else:
            # Assignment-linked rows store week too: without the NULL filter, a request that omits
            # assignment_id would find one and edit it in place with no window check.
            existing_query = existing_query.eq("week", data.week).is_("assignment_id", "null")

        existing_result = existing_query.limit(1).execute()
        existing_id = existing_result.data[0]["id"] if existing_result.data else None

        if existing_id:
            update_fields = {
                k: v
                for k, v in tsr_data.items()
                if k not in ("evaluator_id", "evaluatee_id", "project_id", "assignment_id")
            }
            result = client.table("TSRs").update(update_fields).eq("id", existing_id).execute()
            if not result.data:
                raise HTTPException(status_code=500, detail="Failed to update TSR")
            events.record("tsr_updated", **event)
            logger.info(
                "TSR updated | tsr_id=%s project_id=%s evaluator=%s evaluatee=%s",
                existing_id,
                data.project_id,
                user_id,
                data.evaluatee_id,
            )
            return result.data[0]

        # WARN: Table name is 'TSRs' (mixed case) here but 'tsrs' elsewhere
        # depending on the Postgres identifier quoting. See CODE_REVIEW.md #20.
        result = client.table("TSRs").insert(tsr_data).execute()
        if not result.data:
            raise HTTPException(status_code=500, detail="Failed to create TSR")
        events.record("tsr_submitted", **event)
        logger.info(
            "TSR created | tsr_id=%s project_id=%s evaluator=%s evaluatee=%s week=%s",
            result.data[0].get("id"),
            data.project_id,
            user_id,
            data.evaluatee_id,
            data.week,
        )
        return result.data[0]
    except HTTPException:
        raise
    except Exception:
        logger.exception(
            "Error creating TSR | project_id=%s evaluator=%s evaluatee=%s",
            data.project_id,
            user_id,
            data.evaluatee_id,
        )
        raise HTTPException(status_code=500, detail="Failed to create TSR")
