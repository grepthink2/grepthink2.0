"""Request/response layer for the scrum board.

Refreshing PR states and AI drafts are limited per signed-in user (``_scrum_rate_key``): a refresh
asks GitHub or GitLab for the state of the board's stale PRs, and a draft calls the AI provider.
"""

from fastapi import Depends, Request, Response, status
from slowapi.util import get_remote_address

from app.dependencies import require_user
from app.limiter import limiter
from app.mcp.server import mcp_endpoint
from app.scrum import controller
from app.scrum.models import (
    AddDependencyRequest,
    AddScrumRepoRequest,
    AiDraftRequest,
    AiDraftResponse,
    BoardResponse,
    BoardSummaryResponse,
    CommentOut,
    CommentsListResponse,
    CreateCommentRequest,
    CreateSprintRequest,
    CreateStoryRequest,
    CreateTaskRequest,
    DependenciesResponse,
    MoveTaskRequest,
    PrRefreshResponse,
    ScrumRepoOut,
    ScrumRepoResponse,
    ScrumReposListResponse,
    SprintOut,
    StoryOrderRequest,
    StoryOrderResponse,
    StoryOut,
    SummaryCounts,
    TaskOut,
    TaskRef,
    TaskResponse,
    UpdateSettingsRequest,
    UpdateSprintRequest,
    UpdateStoryRequest,
    UpdateTaskRequest,
)


def _caller(request: Request, user_id: str = Depends(require_user)) -> str:
    """The signed-in user, also kept on the request as its rate-limit key."""
    request.state.scrum_rate_key = user_id
    return user_id


def _scrum_rate_key(request: Request) -> str:
    """A limited request's bucket: the signed-in user's own. On Vercel every request arrives from the
    proxy's address, so a limit keyed by address would be one bucket for everybody; the address is only
    a fallback (the limit is checked after ``_caller`` has run)."""
    return getattr(request.state, "scrum_rate_key", None) or get_remote_address(request)


def _task_out(row: dict) -> TaskOut:
    return TaskOut(
        **{k: row.get(k) for k in TaskOut.model_fields if k in row}
        | {"comment_count": row.get("comment_count", 0)}
    )


def _story_out(row: dict) -> StoryOut:
    return StoryOut(
        **{k: row.get(k) for k in StoryOut.model_fields if k in row}
        | {
            "comment_count": row.get("comment_count", 0),
            "tasks": [_task_out(t) for t in row.get("tasks", [])],
        }
    )


def get_board(
    project_id: str,
    sprint_id: str | None = None,
    unit: str | None = None,
    user_id: str = Depends(require_user),
) -> BoardResponse:
    board = controller.get_board(
        project_id=project_id, user_id=user_id, sprint_id=sprint_id, unit=unit
    )
    return BoardResponse(**board, connector_ready=mcp_endpoint.ready)


def get_summary(project_id: str, user_id: str = Depends(require_user)) -> BoardSummaryResponse:
    summary = controller.get_summary(project_id=project_id, user_id=user_id)
    s = summary["sprint"]
    return BoardSummaryResponse(
        sprint=SprintOut(**{k: s[k] for k in ("id", "name", "starts_at", "ends_at", "status")})
        if s
        else None,
        counts=SummaryCounts(**summary["counts"]),
        backlog_stories=summary["backlog_stories"],
        story_count=summary["story_count"],
        connector_ready=mcp_endpoint.ready,
        progress_unit=summary["progress_unit"],
        hours_done=summary["hours_done"],
        hours_total=summary["hours_total"],
    )


def update_settings(
    project_id: str, body: UpdateSettingsRequest, user_id: str = Depends(require_user)
) -> Response:
    controller.update_settings(
        project_id=project_id, user_id=user_id, estimate_scale=body.estimate_scale
    )
    return Response(status_code=status.HTTP_204_NO_CONTENT)


def create_sprint(
    project_id: str, body: CreateSprintRequest, user_id: str = Depends(require_user)
) -> SprintOut:
    row = controller.create_sprint(
        project_id=project_id,
        user_id=user_id,
        name=body.name,
        starts_at=body.starts_at,
        ends_at=body.ends_at,
    )
    return SprintOut(**{k: row[k] for k in ("id", "name", "starts_at", "ends_at", "status")})


def update_sprint(
    sprint_id: str, body: UpdateSprintRequest, user_id: str = Depends(require_user)
) -> SprintOut:
    row = controller.update_sprint(
        sprint_id=sprint_id, user_id=user_id, fields=body.model_dump(exclude_unset=True)
    )
    return SprintOut(**{k: row[k] for k in ("id", "name", "starts_at", "ends_at", "status")})


def create_story(
    project_id: str, body: CreateStoryRequest, user_id: str = Depends(require_user)
) -> StoryOut:
    """Create a story. Answers the story as saved, without tasks."""
    row = controller.create_story(
        project_id=project_id, user_id=user_id, fields=body.model_dump(exclude_unset=True)
    )
    return _story_out(row)


def update_story(
    story_id: str, body: UpdateStoryRequest, user_id: str = Depends(require_user)
) -> StoryOut:
    """Edit or move a story. Answers the story as saved, without its tasks."""
    row = controller.update_story(
        story_id=story_id, user_id=user_id, fields=body.model_dump(exclude_unset=True)
    )
    return _story_out(row)


def delete_story(story_id: str, user_id: str = Depends(require_user)) -> Response:
    controller.delete_story(story_id=story_id, user_id=user_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


def set_story_order(
    project_id: str, body: StoryOrderRequest, user_id: str = Depends(require_user)
) -> StoryOrderResponse:
    """Order a sprint's stories, or the backlog's. Answers the ids in their saved order."""
    ids = controller.set_story_order(
        project_id=project_id,
        user_id=user_id,
        sprint_id=str(body.sprint_id) if body.sprint_id else None,
        story_ids=[str(i) for i in body.story_ids],
    )
    return StoryOrderResponse(story_ids=ids)


def create_task(
    story_id: str, body: CreateTaskRequest, user_id: str = Depends(require_user)
) -> TaskResponse:
    row = controller.create_task(
        story_id=story_id, user_id=user_id, fields=body.model_dump(exclude_unset=True)
    )
    return TaskResponse(message="Task created successfully", task=_task_out(row))


def update_task(
    task_id: str, body: UpdateTaskRequest, user_id: str = Depends(require_user)
) -> TaskOut:
    """Edit a task. Answers the task as saved."""
    row = controller.update_task(
        task_id=task_id, user_id=user_id, fields=body.model_dump(exclude_unset=True)
    )
    return _task_out(row)


def delete_task(task_id: str, user_id: str = Depends(require_user)) -> Response:
    controller.delete_task(task_id=task_id, user_id=user_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


def move_task(task_id: str, body: MoveTaskRequest, user_id: str = Depends(require_user)) -> TaskOut:
    out = controller.move_task(task_id=task_id, user_id=user_id, to_status=body.to_status)
    return _task_out(out["task"])


def add_dependency(
    task_id: str, body: AddDependencyRequest, user_id: str = Depends(require_user)
) -> DependenciesResponse:
    refs = controller.add_dependency(
        task_id=task_id, user_id=user_id, depends_on_task_id=body.depends_on_task_id
    )
    return DependenciesResponse(message="Dependency added", depends_on=[TaskRef(**r) for r in refs])


def remove_dependency(
    task_id: str, depends_on_task_id: str, user_id: str = Depends(require_user)
) -> Response:
    controller.remove_dependency(
        task_id=task_id, user_id=user_id, depends_on_task_id=depends_on_task_id
    )
    return Response(status_code=status.HTTP_204_NO_CONTENT)


def list_story_comments(
    story_id: str, user_id: str = Depends(require_user)
) -> CommentsListResponse:
    rows = controller.list_comments(parent_kind="story", parent_id=story_id, user_id=user_id)
    return CommentsListResponse(comments=[CommentOut(**r) for r in rows])


def create_story_comment(
    story_id: str, body: CreateCommentRequest, user_id: str = Depends(require_user)
) -> CommentOut:
    row = controller.create_comment(
        parent_kind="story", parent_id=story_id, user_id=user_id, body_md=body.body_md
    )
    return CommentOut(**row)


def list_task_comments(task_id: str, user_id: str = Depends(require_user)) -> CommentsListResponse:
    rows = controller.list_comments(parent_kind="task", parent_id=task_id, user_id=user_id)
    return CommentsListResponse(comments=[CommentOut(**r) for r in rows])


def create_task_comment(
    task_id: str, body: CreateCommentRequest, user_id: str = Depends(require_user)
) -> CommentOut:
    row = controller.create_comment(
        parent_kind="task", parent_id=task_id, user_id=user_id, body_md=body.body_md
    )
    return CommentOut(**row)


@limiter.limit("10/minute", key_func=_scrum_rate_key)
def refresh_pr_states(
    request: Request, project_id: str, user_id: str = Depends(_caller)
) -> PrRefreshResponse:
    return PrRefreshResponse(**controller.refresh_pr_states(project_id=project_id, user_id=user_id))


@limiter.limit("5/minute", key_func=_scrum_rate_key)
def ai_draft(
    request: Request, project_id: str, body: AiDraftRequest, user_id: str = Depends(_caller)
) -> AiDraftResponse:
    out = controller.ai_draft(
        project_id=project_id,
        user_id=user_id,
        kind=body.kind,
        prompt=body.prompt,
        story_id=body.story_id,
    )
    return AiDraftResponse(**out)


def list_repos(project_id: str, user_id: str = Depends(require_user)) -> ScrumReposListResponse:
    rows = controller.list_repos(project_id=project_id, user_id=user_id)
    return ScrumReposListResponse(repos=[ScrumRepoOut(**r) for r in rows])


def add_repo(
    project_id: str, body: AddScrumRepoRequest, user_id: str = Depends(require_user)
) -> ScrumRepoResponse:
    row = controller.add_repo(
        project_id=project_id,
        user_id=user_id,
        repo_url=body.repo_url,
        access_token=body.access_token,
    )
    return ScrumRepoResponse(message="Repo saved successfully", repo=ScrumRepoOut(**row))


def delete_repo(repo_id: str, user_id: str = Depends(require_user)) -> Response:
    controller.delete_repo(repo_id=repo_id, user_id=user_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
