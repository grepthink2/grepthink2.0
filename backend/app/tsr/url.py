"""
TSR routes
"""

from fastapi import APIRouter

from app.tsr import views

router = APIRouter(prefix="/api/tsrs", tags=["tsrs"])

router.post("")(views.submit_tsr)
