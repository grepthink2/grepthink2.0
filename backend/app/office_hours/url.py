"""
Office hours routes — a class's weekly office hours, and each slot by its id.

``/api/classes/{class_id}/office-hours`` lists and posts; ``/api/office-hours/{id}`` changes,
removes and cancels single weeks. No path here equals one the classes router registers.
"""

from fastapi import APIRouter

from app.office_hours import views

router = APIRouter(prefix="/api", tags=["office-hours"])

router.get("/classes/{class_id}/office-hours")(views.list_office_hours)
router.post("/classes/{class_id}/office-hours", status_code=201)(views.create_office_hours)
router.patch("/office-hours/{office_hour_id}")(views.update_office_hours)
router.delete("/office-hours/{office_hour_id}", status_code=204)(views.delete_office_hours)
router.put("/office-hours/{office_hour_id}/cancellations")(views.set_cancellations)
