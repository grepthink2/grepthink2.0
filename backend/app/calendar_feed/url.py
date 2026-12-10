"""Calendar feed routes: the signed-in user's subscription link, and the public feed.

The feed's path takes the token and ``.ics`` in one segment, so it never matches ``/feed``.
"""

from fastapi import APIRouter

from app.calendar_feed import views

router = APIRouter(prefix="/api/calendar", tags=["calendar"])

router.get("/feed")(views.get_feed)
router.post("/feed")(views.create_feed)
router.delete("/feed", status_code=204)(views.delete_feed)
router.get("/{token}.ics")(views.get_feed_ics)
