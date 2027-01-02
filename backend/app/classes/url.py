"""
Class management routes
"""

from fastapi import APIRouter

from app.classes import views

router = APIRouter(prefix="/api/classes", tags=["classes"])

router.post("")(views.create_class)
router.get("")(views.get_classes)
router.get("/attention-summary")(views.get_attention_summary)
router.patch("/{class_id}/status")(views.update_class_status)
router.patch("/{class_id}/external-tasks-url")(views.update_class_external_tasks_url)
router.patch("/{class_id}/end-date")(views.update_class_end_date)
router.patch("/{class_id}/sprints")(views.update_class_sprints)
router.post("/{class_id}/image")(views.set_class_image)
router.delete("/{class_id}/image")(views.remove_class_image)
router.post("/join")(views.join_class)
router.post("/{class_id}/invite")(views.invite_student)
router.get("/{class_id}/roster/timeline")(views.get_class_roster_timeline)
router.get("/{class_id}/roster")(views.get_class_roster)
router.post("/{class_id}/roster")(views.upload_class_roster)
router.post("/{class_id}/roster/preview")(views.preview_class_roster_upload)
router.post("/{class_id}/roster/manual")(views.add_manual_roster_student)
router.delete("/{class_id}/roster/manual/{entry_id}")(views.delete_manual_roster_entry)
router.get("/{class_id}/students")(views.get_class_students)
router.delete("/{class_id}/students/{student_id}")(views.remove_student)
router.delete("/{class_id}/leave")(views.leave_class)
router.post("/{class_id}/students/bulk-invite")(views.bulk_invite)
router.post("/{class_id}/invites/queue")(views.queue_invite)
router.delete("/{class_id}/invites/{job_id}")(views.cancel_invite)
router.get("/{class_id}/projects")(views.get_class_projects)
router.get("/{class_id}/projects-overview")(views.get_class_projects_overview)
router.get("/{class_id}/turn-in-stats")(views.get_class_turn_in_stats)
