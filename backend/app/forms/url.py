"""Routes for forms, full paths under /api: a class's forms and what a new one can start from hang off
/classes/{class_id}, one form off /forms/{form_id}, a custom assignment's off /assignments/{assignment_id}."""

from fastapi import APIRouter

from app.forms import assignment_views, review_views, views

router = APIRouter(prefix="/api", tags=["forms"])

# authoring
router.get("/classes/{class_id}/forms")(views.list_forms)
router.get("/classes/{class_id}/form-starts")(views.list_starts)
router.post("/classes/{class_id}/forms", status_code=201)(views.create_form)
router.get("/forms/{form_id}")(views.get_form)
router.put("/forms/{form_id}/draft")(views.save_draft)
router.patch("/forms/{form_id}")(views.patch_form)
router.post("/forms/{form_id}/publish")(views.publish_form)
router.post("/forms/{form_id}/discard")(views.discard_changes)
router.delete("/forms/{form_id}", status_code=204)(views.delete_form)

# the review form in use
router.get("/projects/{project_id}/review-form")(review_views.get_review_form)
router.put("/projects/{project_id}/review-form/answers")(review_views.save_review_answers)
router.get("/projects/{project_id}/evidence")(review_views.get_evidence)
router.get("/classes/{class_id}/review-guide")(review_views.get_review_guide)

# custom assignments
router.get("/assignments/{assignment_id}/form")(assignment_views.get_assignment_form)
router.put("/assignments/{assignment_id}/form/submission")(assignment_views.submit_form)
router.get("/assignments/{assignment_id}/form/submissions")(assignment_views.list_submissions)

# the description template in use
router.get("/classes/{class_id}/project-template")(views.get_project_template)
