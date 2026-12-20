# Scrum Board Progress in Hours — Design Spec

**Date:** 2026-12-19
**Base:** `origin/beta` (`3810a3a2`). Code references are to that commit.
**Status:** Draft for the maintainer's review.
**Series:** first of three board changes. The story list (rows, drag to reorder) and the board setup
wizard with custom columns each get their own spec.

## The ask

The maintainer, 2026-12-19: "I want to move from a points based story progress tracker to one that
takes into account the estimated time for a task. … The instructor wants the progress bar to be more
realistic for the efforts students actually put in as opposed to the points for it."

Decided in conversation:

- **Effort means estimated hours.** Progress is the estimated hours of done tasks over the estimated
  hours of all tasks. Students do not log time spent.
- **Hours are required to start work.** A task can be created without an estimate, and cannot leave
  TODO without one.
- **New projects only.** "I don't want the backward compatibility for existing projects." A project
  that exists when this ships keeps today's board unchanged: its tasks, its progress figures and its
  sprint reports. Every project created afterwards tracks progress in hours.

## Why this shape

Points size a story relative to other stories, for planning and velocity. Task hours are what a sprint
is tracked in: the CSE 115 sprint plan template lists each task with a time estimate in ideal hours and
a total per story. A bar that fills by hours of finished tasks shows how much of the estimated work is
behind the team, so one 10-hour task no longer weighs the same as one 1-hour task.

## What exists today

- `tasks.estimate_hours`: optional whole hours, 1 to 15 (`tasks_estimate_hours_valid`). A story's hours
  are the sum of its tasks' (`storyHours` in `features/scrum/utils/rollups.ts`; `StoryOut.estimate_hours`).
- The story card's bar fills by tasks done over tasks total (`storyRollup`), and its label reads
  "1/2 tasks · 3/8 pts".
- A column header shows "n pts" (`columnPoints`).
- The sprint picker shows tasks done and "12/20 pts" or "12/20 h", in the burnup's unit
  (`SprintPicker.tsx` `progressSummary`; `_sprint_progress` already returns both units).
- The burnup draws in points when every task of the sprint has points, else hours
  (`burnup.default_unit`), with a toggle when both are available.
- The project page's sprint card fills its bar by task counts (`SprintProgressCard.tsx`,
  `GET /api/projects/{project_id}/scrum/summary`).
- Nothing requires hours on the board.
- A task's status changes only through the move endpoint (the editor's Status select calls it at once;
  `PATCH` never writes a status) and through the connector's `scrum_import` SQL function. A new task is
  always TODO: `CreateTaskRequest` has no status.
- `burnup.default_unit` has two callers: the board (`scrum/controller.py`) and sprint reports
  (`documents/derive.py`, "the unit the board would open it in").

## Goals, non-goals, anti-goals

**Goals.** In a project created after this ships, every progress figure on the board counts estimated
hours of done tasks, and a task under way always has an estimate.

**Non-goals.** Time logging or actual hours. Partial credit for a task that is under way. Removing
points. Changing the 1 to 15 whole-hour range. A database constraint tying status to hours (see
"Left to the builder").

**Non-goals, added.** Converting an existing project, or a switch to do it. A screen that shows
which rule a project follows.

**Anti-goals.** A rule that stops a team from jotting a rough backlog task. Any visible change on a
board that is in use today.

## Approaches to requiring hours

| | Approach | Trade-off |
| --- | --- | --- |
| 1 | **Required to start work.** Created freely; refused when leaving TODO without hours. | Matches practice: rough backlog first, estimates at sprint planning. |
| 2 | Required to create. | Strictest. Blocks quick backlog capture. |
| 3 | Never required, only flagged. | Least work. The figure stays as good as the team's discipline, which is the problem being fixed. |

**Chosen: 1** (maintainer, 2026-12-19).

## Design

### Which projects: `projects.progress_unit`

Migration `2026-12-19_project_progress_unit.sql` (expand, idempotent, one transaction, applied by hand,
DEV then PROD, before the code that reads it): `projects.progress_unit text NOT NULL DEFAULT 'points'`
with a CHECK `IN ('points', 'hours')`. The constant default marks every existing project `points`
without rewriting the table. `projects.controller.create_project`, the one place a project row is
inserted, writes `'hours'` explicitly, so a project is `hours` from the first deploy of this code; the
column default stays `points`, which keeps a project created by the old code during the rollout on
the old board. Label the pull request `needs-prod-sql`.

A project, not a class, carries it (maintainer, 2026-12-19): the board setup wizard of the third spec
is also for "every new project moving forward", so both key on the same thing. A project created in a
class that is already running tracks hours while its older classmates track points.

Everything below applies **only when the project is `hours`**. For a `points` project the backend and
the web client behave exactly as on `origin/beta` today: no rule, the bar by task count, points in
the label, header and sprint picker, the burnup's points-first default and its note, and sprint
reports as they are. The two paths share the arithmetic (`_totals` already computes both units); the
branch is on the one value.

- The board payload gains `progress_unit: 'points' | 'hours'` (a column of the project row the board already reads: no extra round trip). The summary payload gains it too. A client that
  gets no value treats the board as `points`.
- The connector's `get_board_context` reports it, so an assistant knows whether work under way needs
  hours.

### The rule: a task outside TODO has hours

- `POST /api/scrum/tasks/{task_id}/move`: a task with no `estimate_hours` moving to any status but
  `todo` is refused with 409, code `task_needs_hours` (`AppError`), detail `Add an estimate in hours
  before moving this task`. The rule looks at where the task is going, not where it is: a task
  already under way without hours needs them to reach Done too. The check runs before the dependency
  check, which only fires for a task leaving TODO. A move to `todo`, or to the status the task already
  has, always passes.
- `PATCH /api/scrum/tasks/{task_id}`: clearing `estimate_hours` on a task whose status is not `todo` is
  refused with the same 409. Changing the number is fine.
- `POST /api/scrum/stories/{story_id}/tasks`: unchanged. A new task starts in TODO, with or without
  hours.
- The Claude connector (`app/mcp`, `fill_board`): a task imported as `in_progress` or `done` without
  `estimate_hours` is an error for that item, raised in `_Checker.task_move`. A `todo` task without
  hours keeps today's warnings. The check is in Python only: `scrum_import` runs only after
  `_Checker` passes, so the SQL function and the schema stay as they are (my call). The connector's
  instructions (`app/mcp/server.py`), which say the burnup counts "points or hours", and the agent
  catalog are reworded: progress counts hours, and work under way needs them.
- No existing row is affected: an `hours` project is new, so it holds no task from before the rule, and
  on its boards a task outside TODO always has hours.

### Progress counts hours

One definition everywhere: **done hours** = the sum of `estimate_hours` over tasks whose status is
`done`; **total hours** = the same sum over all the tasks; a task without hours counts zero; percent =
done over total, rounded, and 0 when total is 0.

| Place | Today | After |
| --- | --- | --- |
| Story card: bar | tasks done / tasks | done hours / total hours |
| Story card: label | `1/2 tasks · 3/8 pts` | `1/2 tasks · 6/14h` |
| Story card: chips | hours chip and points chip | unchanged (points stay as the story's size) |
| Column header | `8 pts` | `14h` (hours of the column's tasks) |
| Sprint picker row | tasks, then the burnup's unit | tasks, then hours, always |
| Burnup default unit | points when available | hours, always; points stays the toggle when available |
| Burnup note | "Burnup in hours · Add points to tasks…" | removed: hours is the default, not a fallback |
| Project page sprint card: bar | task counts | done hours / total hours, beside the three counts |
| Sprint report burnup | the board's default: points when available | hours, as the board. Only reports of `hours` projects, which are all new |

- A story with no estimated task (total 0): the bar is empty and the label reads `0/2 tasks · no
  estimates yet`. With no tasks at all: `No tasks yet`. The project page's sprint card does the same:
  an empty bar and "No estimates yet" under the counts, never a fall back to task counts.
- A task without hours shows a dashed `– h` chip (`EstimateChip` gains the `missing` variant
  `PointsChip` has), and no dashed points chip. It can only be in TODO, so there is no story-level
  warning.
- Bars use the kit's `ProgressBar` where the markup allows; the story card's own bar keeps its class
  if the card's button structure rules the kit component out.

### Points

Points stay, optional, on stories and tasks: the estimate scale, the task's ceiling under its story's
points, the points chip, the analytics dashboard's point figures and the burnup's points view are
unchanged. The task editor's points hint "Used by the burnup" becomes "Optional: the task's size for
planning", and the hours field gains "Required to start the task · counts toward progress". (My call:
the maintainer asked to move progress off points, not to remove them.)

### Moving a task without hours in the web client

- **Drag** out of TODO, or the editor's **Status** select: the client checks before calling the API.
  It opens the task editor on that task with the hours field focused and marked invalid, under an
  `info` Alert, "Estimate this task before it starts" (the design round's wording), and the status the user chose pre-selected. For such a task the Status
  select stops applying at once: Save sends the `PATCH` with the hours, then the move. If the move is
  refused (a dependency reopened meanwhile), the hours stay saved, the task stays where it was and the
  error shows. Cancelling changes nothing. (My call: two calls from the client, no status on `PATCH`.)
- The optimistic move in `useScrumBoard` is not applied for such a task, so nothing snaps back.
- A task that is both blocked and unestimated is told it is blocked: the client checks the
  dependencies first, so it never asks for an estimate and then refuses the move. The API checks the
  hours first. Either answer is correct, and the task stays in TODO.
- A 409 `task_needs_hours` from the API (another tab, the connector) rolls the card back and shows the
  detail as an error toast.

### API changes

- `BoardResponse.burnup.unit` defaults to `hours`; `?unit=points` still selects points when available.
  `tasks_without_points` stays in the payload (the toggle's reason for being absent) and the client
  stops rendering a note from it.
- `BoardSummaryResponse` gains `hours_done: int` and `hours_total: int` for the selected sprint.
  `get_summary` counts by hand from a `story_id, status` select: the select gains `estimate_hours`,
  with no extra read.
- `default_unit` takes the project's `progress_unit`: `hours` projects open in hours; `points`
  projects keep points-when-available. Both callers (the board and `documents/derive.py`) pass it.
- An old web client is unaffected in practice: an `hours` project cannot exist before this deploy.
- One migration, above. Nothing else in the schema changes.

### Tests

- Backend: `move_task` refuses and allows per the rule (each status pair, with and without hours);
  `update_task` refuses clearing hours outside TODO; the connector's check; `default_unit`; the
  summary's hours; the round-trip budget of `move_task` unchanged (`FakeSupabase.executes`).
- Both: a `points` project behaves as before, pinned by the existing tests left unchanged, plus one test
  per changed surface that a `points` board still gets today's output; `create_project` writes `hours`.
- The migration is checked on DEV inside a transaction that rolls back (the test double enforces no
  constraints).
- Frontend: `storyRollup` in hours (mixed, none estimated, no tasks); the
  card's label and the dashed chip; the column header; the sprint picker; the drag and Status paths opening the
  editor; the 409 rollback.

## Left to the builder

- Whether `update_task` and `move_task` share one helper for the rule.
- A database CHECK tying status to hours is not added: the rule is per project, which a CHECK on
  `tasks` cannot see, and the custom-columns spec will change what a status is.
- Removing the `points` path. It can go once the projects that exist today have ended; that is a later
  cleanup, with the column.
- Exact class names. The story card becomes a row in the next
  spec, so keep the rollup in `rollups.ts` and the markup thin.
- The agent catalog wording. (No release note here: the release commit writes those.)
