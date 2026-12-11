"""Routes for a team's Discord connection (full paths under /api): a team's connection hangs off
/projects/{project_id}/discord, and an install is finished at /discord/connections, because Discord
returns the browser to one address that names no team (the signed state does)."""

from fastapi import APIRouter

from app.discord import views

router = APIRouter(prefix="/api", tags=["discord"])

router.get("/projects/{project_id}/discord")(views.get_connection)
router.post("/projects/{project_id}/discord/authorize")(views.authorize)
router.post("/discord/connections", status_code=201)(views.connect)
router.patch("/projects/{project_id}/discord")(views.update_toggles)
router.delete("/projects/{project_id}/discord", status_code=204)(views.disconnect)
router.post("/projects/{project_id}/discord/test")(views.send_test)
