"""
Assignment routes
"""

from fastapi import APIRouter

from app.assignments import views

router = APIRouter(prefix="/api/assignments", tags=["assignments"])
#: One team's TSRs, under its project. No path here equals one the projects router registers.
team_router = APIRouter(prefix="/api/projects", tags=["assignments"])

router.post("")(views.create_assignment)
# Static paths before the /{assignment_id} routes.
router.get("/my-submissions")(views.get_my_submissions)
router.get("/{assignment_id}")(views.get_assignment)
router.patch("/{assignment_id}")(views.update_assignment)
router.delete("/{assignment_id}")(views.delete_assignment)
# The late window alone: the class instructor, or a TA with the class's late-window permission.
router.put("/{assignment_id}/late-window")(views.set_late_window)
router.get("/{assignment_id}/tsr-overview")(views.get_tsr_overview)
router.post("/{assignment_id}/tsr-text-checks")(views.check_tsr_texts)
router.get("/{assignment_id}/tsrs")(views.get_my_tsrs)
router.get("/{assignment_id}/tsrs/about/{evaluatee_id}")(views.get_tsrs_about_user)
router.patch("/{assignment_id}/tsrs/{tsr_id}")(views.update_tsr_entry)
router.get("")(views.get_assignments)
router.post("/{assignment_id}/feedback")(views.submit_feedback)
router.get("/{assignment_id}/feedback/me")(views.get_my_feedback)
router.get("/{assignment_id}/feedback/overview")(views.get_feedback_overview)

team_router.get("/{project_id}/tsrs")(views.get_team_tsrs)
