"""Routes for a team's chat connections (full paths under /api): a team's connections hang off
/projects/{project_id}/chat, one per service, and an install is finished at /chat/connections,
because a service returns the browser to one address that names no team (the signed state does)."""

from fastapi import APIRouter

from app.chat import views

router = APIRouter(prefix="/api", tags=["chat"])

router.get("/projects/{project_id}/chat")(views.list_connections)
router.post("/projects/{project_id}/chat/{provider}/authorize")(views.authorize)
router.post("/chat/connections", status_code=201)(views.connect)
router.patch("/projects/{project_id}/chat/{provider}")(views.update_toggles)
router.delete("/projects/{project_id}/chat/{provider}", status_code=204)(views.disconnect)
router.post("/projects/{project_id}/chat/{provider}/test")(views.send_test)
