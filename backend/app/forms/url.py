"""Routes for forms, full paths under /api: a class's forms and what a new one can start from hang off
/classes/{class_id}, one form off /forms/{form_id}."""

from fastapi import APIRouter

from app.forms import views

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

# custom assignments
