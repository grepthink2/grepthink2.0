"""Pydantic models for the scrum board feature.

Char limits mirror the DB CHECKs; authorization and cross-row validation are
authoritative in the controller — Pydantic here is a fast pre-flight.
"""

from __future__ import annotations

from datetime import date
from typing import Annotated, Literal
from uuid import UUID

from pydantic import BaseModel, Field, StringConstraints, field_validator

BoardStatus = Literal["todo", "in_progress", "done"]
EstimateScale = Literal["linear", "exponential", "fibonacci"]
BurnupUnit = Literal["points", "hours"]
#: What a project's board counts progress in (``projects.progress_unit``).
ProgressUnit = Literal["points", "hours"]
TASK_TAGS = (
    "backend",
    "frontend",
    "ui/ux",
    "infra",
    "design",
    "research",
    "bug",
    "chore",
    "optimization",
    "docs",
)
ESTIMATE_SCALES: dict[str, list[int]] = {
    "linear": [1, 2, 3, 4, 5, 6],
    "exponential": [1, 2, 4, 8, 16, 32],
    "fibonacci": [1, 2, 3, 5, 8, 13],
}
#: The scale of a project whose row carries none, the same as the column's default
#: (projects.estimate_scale NOT NULL DEFAULT 'fibonacci'). The board's AI draft and the connector
#: both read a row's scale as ``row.get("estimate_scale") or DEFAULT_ESTIMATE_SCALE``, so they
#: never disagree.
DEFAULT_ESTIMATE_SCALE = "fibonacci"
#: A story holds at most this many acceptance criteria (the database's
#: user_stories_criteria_valid caps it too), each 1 to CRITERION_MAX characters once trimmed.
CRITERIA_MAX = 20
CRITERION_MAX = 300
#: One acceptance criterion as a request sends it: trimmed, then 1 to CRITERION_MAX characters, so
#: a blank one is refused.
Criterion = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=1, max_length=CRITERION_MAX)
]

# ----- Requests -----


class UpdateSettingsRequest(BaseModel):
    estimate_scale: EstimateScale


class CreateSprintRequest(BaseModel):
    name: str = Field(..., min_length=1, max_length=80)
    starts_at: date
    ends_at: date


class UpdateSprintRequest(BaseModel):
    """No ``status``: it follows the dates (D22 of
    docs/superpowers/specs/2026-10-22-sprint-plan-docs-design.md). Unknown fields are ignored, so
    a status an older client still sends is dropped silently."""

    name: str | None = Field(None, min_length=1, max_length=80)
    starts_at: date | None = None
    ends_at: date | None = None


class CreateStoryRequest(BaseModel):
    title: str = Field(..., min_length=1, max_length=200)
    description_md: str | None = Field(None, max_length=20000)
    points: int | None = Field(None, gt=0)
    assignee_id: str | None = None
    sprint_id: str | None = None
    acceptance_criteria: list[Criterion] | None = Field(None, max_length=CRITERIA_MAX)


class UpdateStoryRequest(BaseModel):
    title: str | None = Field(None, min_length=1, max_length=200)
    description_md: str | None = Field(None, max_length=20000)
    points: int | None = Field(None, gt=0)
    assignee_id: str | None = None
    sprint_id: str | None = None  # explicit null in JSON ⇒ move to backlog
    #: The whole list, in order: it replaces the story's, and [] clears it (explicit null is a 422).
    acceptance_criteria: list[Criterion] | None = Field(None, max_length=CRITERIA_MAX)


class StoryOrderRequest(BaseModel):
    """One list's stories in their new order: a sprint's live stories, or the backlog's when
    ``sprint_id`` is null. Every story of the list, each once (the controller checks the list)."""

    sprint_id: UUID | None  # required: null names the backlog
    story_ids: list[UUID] = Field(..., min_length=1, max_length=200)

    @field_validator("story_ids")
    @classmethod
    def _each_story_once(cls, ids: list[UUID]) -> list[UUID]:
        if len(set(ids)) != len(ids):
            raise ValueError("story_ids names a story more than once")
        return ids


class CreateTaskRequest(BaseModel):
    title: str = Field(..., min_length=1, max_length=200)
    description_md: str | None = Field(None, max_length=20000)
    points: int | None = Field(None, gt=0)
    estimate_hours: int | None = Field(None, ge=1, le=15)  # whole hours
    assignee_id: str | None = None
    tags: list[str] = Field(default_factory=list)


class UpdateTaskRequest(BaseModel):
    title: str | None = Field(None, min_length=1, max_length=200)
    description_md: str | None = Field(None, max_length=20000)
    points: int | None = Field(None, gt=0)
    estimate_hours: int | None = Field(None, ge=1, le=15)  # explicit null ⇒ clear
    assignee_id: str | None = None
    tags: list[str] | None = None
    pr_url: str | None = Field(None, max_length=500)  # explicit null ⇒ unlink


class MoveTaskRequest(BaseModel):
    to_status: BoardStatus


class AddDependencyRequest(BaseModel):
    depends_on_task_id: str


class CreateCommentRequest(BaseModel):
    body_md: str = Field(..., min_length=1, max_length=4000)


class AiDraftRequest(BaseModel):
    kind: Literal["story", "tasks"]
    prompt: str = Field(..., min_length=1, max_length=2000)
    story_id: str | None = None  # context for kind='tasks'


# ----- Subobjects -----


class ScrumMember(BaseModel):
    user_id: str
    name: str
    image_url: str | None = None
    project_role: str | None = None


class SprintOut(BaseModel):
    id: str
    name: str
    starts_at: date
    ends_at: date
    status: str


class SprintProgress(BaseModel):
    """Tasks done over tasks, and the burnup's values in both units: the points of the sprint's
    done tasks over the points of all its tasks, and the same in hours. The client shows the
    burnup's unit."""

    tasks_done: int
    tasks_total: int
    points_done: int
    points_total: int
    hours_done: int
    hours_total: int


class BoardSprintOut(SprintOut):
    """A sprint as the board lists it: with its live progress."""

    progress: SprintProgress


class TaskRef(BaseModel):
    """A task named from another task, or in the board's task index."""

    id: str
    key: str
    title: str
    status: BoardStatus
    story_id: str
    story_key: str
    sprint_id: str | None = None  # the story's sprint; None = backlog


class TaskOut(BaseModel):
    id: str
    story_id: str
    key: str
    title: str
    description_md: str | None = None
    points: int | None = None
    estimate_hours: int | None = None
    status: BoardStatus
    reporter_id: str
    assignee_id: str | None = None
    tags: list[str] = Field(default_factory=list)
    pr_url: str | None = None
    pr_provider: str | None = None
    pr_state: str | None = None
    moved_by: str | None = None
    moved_by_name: str | None = None
    moved_at: str | None = None
    comment_count: int = 0
    # Board-only: the tasks this one depends on, and the tasks that depend on it. Single-task
    # responses (create, update, move) have no dependency rows in hand and send empty lists.
    depends_on: list[TaskRef] = Field(default_factory=list)
    blocks: list[TaskRef] = Field(default_factory=list)


class StoryOut(BaseModel):
    id: str
    sprint_id: str | None = None
    key: str
    title: str
    description_md: str | None = None
    points: int | None = None
    # The sum of its tasks' hours on the board (None when none has any); single-row
    # story responses carry no tasks, so None there.
    estimate_hours: int | None = None
    reporter_id: str
    assignee_id: str | None = None
    archived_at: str | None = None
    #: Its place in its sprint's list or the backlog's, 1 first; None until the team orders it (a new
    #: story, or one just moved to another list), and those come last, by key.
    rank: int | None = None
    acceptance_criteria: list[str] = Field(default_factory=list)
    comment_count: int = 0
    tasks: list[TaskOut] = Field(default_factory=list)


class BurnupSeries(BaseModel):
    labels: list[str]
    scope: list[int]
    completed: list[int]
    subtitle: str | None = None
    #: The chart was rebuilt by an import through the connector (the board shows a note).
    imported: bool = False


class CommentOut(BaseModel):
    id: str
    author_id: str
    author_name: str
    body_md: str
    created_at: str


class AiDraftTask(BaseModel):
    title: str
    tags: list[str] = Field(default_factory=list)
    points: int | None = None
    time_estimate: str | None = None


class AiDraft(BaseModel):
    title: str | None = None
    description_md: str | None = None
    points: int | None = None
    time_estimate: str | None = None
    tasks: list[AiDraftTask] = Field(default_factory=list)


# ----- Responses -----


class BoardProject(BaseModel):
    id: str
    name: str
    estimate_scale: EstimateScale
    #: The class's sprint count when it has a sprint schedule: the team may hold no more sprints.
    sprint_limit: int | None = None
    #: ``hours``: progress counts the estimated hours of done tasks, and a task leaves To do only
    #: with an estimate. ``points``: the board as it was before that rule.
    progress_unit: ProgressUnit = "points"


class BurnupOut(BaseModel):
    """The burnup in ``unit`` (D21 of
    docs/superpowers/specs/2026-10-22-sprint-plan-docs-design.md). ``units_available`` are the
    units the selected sprint can draw: points only when every task in it has points, hours
    always. ``tasks_without_points`` counts the sprint's tasks that keep it from points."""

    unit: BurnupUnit
    units_available: list[BurnupUnit]
    tasks_without_points: int
    sprint: BurnupSeries | None = None
    cumulative: BurnupSeries


class BoardResponse(BaseModel):
    project: BoardProject
    ai_enabled: bool
    sprints: list[BoardSprintOut]
    sprint_id: str | None = None
    stories: list[StoryOut]
    backlog: list[StoryOut]
    burnup: BurnupOut
    members: list[ScrumMember]
    access: Literal["member", "staff"]
    # Every task of the project, in key order, for the dependency picker.
    task_index: list[TaskRef] = Field(default_factory=list)
    # What the board's move-in notice reads: an assistant can reach the connector, the team can
    # still bring its board in, and it hasn't started to.
    connector_ready: bool = False
    import_window_open: bool = False
    has_imported_stories: bool = False


class SummaryCounts(BaseModel):
    todo: int = 0
    in_progress: int = 0
    done: int = 0


class BoardSummaryResponse(BaseModel):
    sprint: SprintOut | None = None
    counts: SummaryCounts
    backlog_stories: int
    # What the student Home's move-in invitation reads: the stories not archived, imported ones
    # included, and whether an assistant can reach the connector.
    story_count: int
    connector_ready: bool = False
    #: The project's ``progress_unit``, and the sprint's estimated hours: of its done tasks and of
    #: all its tasks (a task without hours counts zero).
    progress_unit: ProgressUnit = "points"
    hours_done: int = 0
    hours_total: int = 0


class StoryOrderResponse(BaseModel):
    """The list's story ids in their saved order: ranks 1 to n."""

    story_ids: list[str]


class TaskResponse(BaseModel):
    message: str
    task: TaskOut


class DependenciesResponse(BaseModel):
    message: str
    depends_on: list[TaskRef]


class CommentsListResponse(BaseModel):
    comments: list[CommentOut]


class PrRefreshResponse(BaseModel):
    updated: dict[str, str]  # task_id -> new pr_state


class AiDraftResponse(BaseModel):
    draft: AiDraft


class ScrumRepoOut(BaseModel):
    id: str
    repo_url: str
    provider: Literal["github", "gitlab"]
    has_token: bool = False  # tokens are write-only; never echoed back


class AddScrumRepoRequest(BaseModel):
    repo_url: str = Field(..., min_length=1, max_length=500)
    access_token: str | None = Field(None, max_length=200)


class ScrumReposListResponse(BaseModel):
    repos: list[ScrumRepoOut]


class ScrumRepoResponse(BaseModel):
    message: str
    repo: ScrumRepoOut
