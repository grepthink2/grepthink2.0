"""
TSR views — parameter handling and HTTP responses
"""

from fastapi import Depends

from app.dependencies import require_user
from app.tsr import controller
from app.tsr.models import CreateTSRRequest


def submit_tsr(data: CreateTSRRequest, user_id: str = Depends(require_user)):
    """Submit a new TSR. project_id and assignment_id are in the request body."""
    tsr = controller.create_tsr(user_id, data)
    return {"tsr": tsr}
