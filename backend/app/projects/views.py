"""
Projects views — parameter handling and responses
"""

import logging
from uuid import UUID

from fastapi import Depends, Query

from app.dependencies import require_user
from app.projects import controller
from app.projects.models import (
    AcceptJoinRequestRequest,
    AssignRoleRequest,
    CreateProjectRequest,
    DismissJoinRequestRequest,
    JoinProjectRequest,
    ManageProjectMemberRequest,
    UpdateProjectRequest,
)

logger = logging.getLogger(__name__)


def create_project(data: CreateProjectRequest, user_id: str = Depends(require_user)):
    """Create a project in a class; answers the project row."""
    return controller.create_project(
        data.class_id,
        data.name,
        data.description,
        user_id,
        data.team_size,
        data.looking_for_roles,
        data.skills,
        sponsor_name=data.sponsor_name,
        sponsor_company=data.sponsor_company,
        sponsor_email=data.sponsor_email,
        sponsor_website=data.sponsor_website,
        sponsor_description=data.sponsor_description,
    )


def get_projects(
    class_id: UUID | None = Query(None, description="Filter projects by class ID"),
    user_id: str = Depends(require_user),
):
    projects = controller.get_projects_for_user(user_id, class_id)
    return {"projects": projects}


def get_pending_team_invites(
    class_id: UUID = Query(
        ..., description="Class scope for pending invitations to the current user"
    ),
    user_id: str = Depends(require_user),
):
    """Team invites where the current user is the invitee (awaiting accept/decline)."""
    requests = controller.get_pending_team_invites_for_user(user_id, class_id)
    return {"requests": requests}


def get_my_join_requests(
    class_id: UUID = Query(
        ..., description="Class scope for the current user's pending join requests"
    ),
    user_id: str = Depends(require_user),
):
    """Student-initiated join requests submitted by the current user (awaiting team response)."""
    requests = controller.get_my_pending_join_requests_for_user(user_id, class_id)
    return {"requests": requests}


def get_incoming_join_requests(
    class_id: UUID = Query(..., description="Class whose join requests the caller reviews"),
    user_id: str = Depends(require_user),
):
    """
    Pending **student-initiated** join requests on every project in the class that
    the caller reviews (project owner / product owner / admin), in one request.

    Each row is a ``GET /{project_id}/join-requests`` row plus ``project_id``,
    ``project_name`` and ``member_count``; oldest first.
    """
    requests = controller.get_incoming_join_requests(user_id=user_id, class_id=class_id)
    return {"requests": requests}


def get_project(project_id: UUID, user_id: str = Depends(require_user)):
    """A project and the caller's role on it, for its class instructor or anyone enrolled."""
    project = controller.get_project_by_id(project_id, user_id)
    return {"project": project}


def delete_project(project_id: UUID, user_id: str = Depends(require_user)):
    """Delete a project (product owner, admin, or class instructor only)."""
    return controller.delete_project(project_id, user_id)


def update_project(
    project_id: UUID,
    data: UpdateProjectRequest,
    user_id: str = Depends(require_user),
):
    """Change a project's details; answers the project row."""
    return controller.update_project(
        project_id,
        user_id,
        name=data.name,
        team_size=data.team_size,
        description=data.description,
        image_url=data.image_url,
        looking_for_roles=data.looking_for_roles,
        sponsor_name=data.sponsor_name,
        sponsor_company=data.sponsor_company,
        sponsor_email=data.sponsor_email,
        sponsor_website=data.sponsor_website,
        sponsor_description=data.sponsor_description,
    )


def request_join(data: JoinProjectRequest, user_id: str = Depends(require_user)):
    return controller.request_to_join_project(data.project_id, user_id, data.message)


def accept_request(data: AcceptJoinRequestRequest, user_id: str = Depends(require_user)):
    return controller.accept_join_request(data.request_id, user_id)


def reject_request(data: AcceptJoinRequestRequest, user_id: str = Depends(require_user)):
    return controller.reject_join_request(data.request_id, user_id)


def dismiss_request(data: DismissJoinRequestRequest, user_id: str = Depends(require_user)):
    return controller.dismiss_my_join_request(data.request_id, user_id)


def cancel_request(data: DismissJoinRequestRequest, user_id: str = Depends(require_user)):
    return controller.cancel_my_join_request(data.request_id, user_id)


def cancel_invite(data: DismissJoinRequestRequest, user_id: str = Depends(require_user)):
    return controller.cancel_team_invite(data.request_id, user_id)


def get_project_pending_invites(project_id: UUID, user_id: str = Depends(require_user)):
    """Pending team invites sent FROM this project (invited_by set), for the project owner's view."""
    invites = controller.get_project_pending_invites(project_id, user_id)
    return {"invites": invites}


def get_project_members(project_id: UUID, user_id: str = Depends(require_user)):
    """
    Members of a project, for the class instructor and anyone enrolled in its class.

    Each member has the login ``email``; ``edu_email`` is included only for the class instructor,
    the class's TAs and the member's own row.
    """
    members = controller.get_project_members(project_id, user_id)
    return {"members": members}


def get_join_requests(project_id: UUID, user_id: str = Depends(require_user)):
    """
    List pending **student-initiated** join requests for a project.

    Allowed callers: **class instructor** for the project’s class, or a project
    member with role **owner**, **product owner**, or **admin**.
    """
    requests = controller.get_pending_join_requests(project_id, user_id)
    return {"requests": requests}


def add_project_member(
    project_id: UUID,
    data: ManageProjectMemberRequest,
    user_id: str = Depends(require_user),
):
    """
    Add someone to a project, or invite them.

    - **Class instructor**: adds the user with ``role`` **immediately**, or changes the role of
      someone already on the team.
    - **Owner / product owner / admin** (not the class instructor): invites a newcomer as a
      **member** (a **pending team invite**; the invitee accepts via
      ``POST /api/projects/accept-request``). Any other role is 403 and someone already on the
      team is 400: roles change through the assign and remove role endpoints.

    The user must be enrolled in the project's class (400 otherwise, the same answer as for an
    id with no account), and ``role`` must be one of the five project roles.
    """
    result = controller.instructor_add_member(
        project_id=project_id,
        requester_id=user_id,
        target_user_id=str(data.user_id),
        role=data.role,
    )
    return result


def remove_project_member(
    project_id: UUID,
    user_id: UUID,
    requester_id: str = Depends(require_user),
):
    """Remove a user from a project: the class instructor, the team's owner, Product Owner or admin
    (an admin may not remove the Product Owner), or the member leaving."""
    return controller.instructor_remove_member(
        project_id=project_id,
        requester_id=requester_id,
        target_user_id=str(user_id),
    )


def assign_product_owner(
    project_id: UUID,
    data: AssignRoleRequest,
    user_id: str = Depends(require_user),
):
    """Assign the product owner role to a project member (owner, product owner, admin, or class
    instructor only). An admin may name one only while the team has none."""
    return controller.assign_product_owner(
        project_id=project_id,
        requester_id=user_id,
        target_user_id=str(data.user_id),
    )


def assign_scrum_master(
    project_id: UUID,
    data: AssignRoleRequest,
    user_id: str = Depends(require_user),
):
    """Assign the scrum master role to a project member (owner, product owner, admin, or class
    instructor only). An admin may not give it to the Product Owner, who would lose that role."""
    return controller.assign_scrum_master(
        project_id=project_id,
        requester_id=user_id,
        target_user_id=str(data.user_id),
    )


def assign_admin(
    project_id: UUID,
    data: AssignRoleRequest,
    user_id: str = Depends(require_user),
):
    """Assign the admin role to a project member (class instructor or TA only)."""
    return controller.assign_admin(
        project_id=project_id,
        requester_id=user_id,
        target_user_id=str(data.user_id),
    )


def remove_product_owner(
    project_id: UUID,
    data: AssignRoleRequest,
    user_id: str = Depends(require_user),
):
    """Demote the product owner back to member (owner, product owner, or class instructor only)."""
    return controller.remove_product_owner(
        project_id=project_id,
        requester_id=user_id,
        target_user_id=str(data.user_id),
    )


def remove_scrum_master(
    project_id: UUID,
    data: AssignRoleRequest,
    user_id: str = Depends(require_user),
):
    """Demote the scrum master back to member (product owner, admin, or class instructor only)."""
    return controller.remove_scrum_master(
        project_id=project_id,
        requester_id=user_id,
        target_user_id=str(data.user_id),
    )


def remove_admin(
    project_id: UUID,
    data: AssignRoleRequest,
    user_id: str = Depends(require_user),
):
    """Demote an admin back to member (class instructor or TA only)."""
    return controller.remove_admin(
        project_id=project_id,
        requester_id=user_id,
        target_user_id=str(data.user_id),
    )
