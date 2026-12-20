# Scrum Board Setup Wizard and Custom Columns — Design Spec

**Date:** 2026-12-19
**Base:** `origin/beta` (`3810a3a2`). Code references are to that commit.
**Status:** Draft for the maintainer's review.
**Series:** third of three board changes, after `2026-12-19-scrum-hours-progress-design.md` and
`2026-12-19-scrum-story-list-design.md`. It builds on both.

## The ask

The maintainer, 2026-12-19: "Let there be a scrum board setup wizard for every new project moving
forward that asks for current board setting options AND a way to design the columns on the scrum
board - the new default would be 'TODO', 'in progress', 'in review', 'done'. By designing columns I
mean the students get to select the number of them and add custom labels to each. There can't be
fewer than the default 4 columns and the burnup chart should continue working as it is today."

Decided in conversation: **columns can change after setup**, in board settings.

## What exists today

- Three fixed columns. `tasks.status` is `todo`, `in_progress` or `done` (`tasks_status_valid`), and
  `task_moves.to_status` the same (`task_moves_to_status_check`). The web client's `BOARD_COLUMNS`
  (`features/scrum/config/scrumTags.ts`) mirrors them.
- A move is one insert into `task_moves`; the trigger `scrum_apply_task_move` copies `to_status` onto
  the task (`POST /api/scrum/tasks/{task_id}/move`, body `{to_status}`). The connector's
  `scrum_fill_board` SQL function inserts moves the same way.
- The three values are read by: the burnup (`done`), `_sprint_progress`, the summary's counts, the
  dependency rule (a task leaves `todo` only when its dependencies are `done`), the analytics SQL
  functions and the nightly rollup, the search index, sprint reports (`app/documents/derive.py`) and
  the connector (`app/mcp`).
- Board settings (`BoardSettingsModal`) hold the estimate scale
  (`PATCH /api/projects/{project_id}/scrum/settings`) and the linked repositories. Any team member
  can change them (`_require_writer`); class staff read the board only.
- The board has no Realtime: it refetches when the window regains focus (`useScrumBoard.ts`).
- A task card's "moved" line prints the task's current status with `moved_by_name` and `moved_at` from
  the task row; it never reads `task_moves`.
- When this was written the kit had no Stepper; it has since been added, with `OrderControls`.
- (At the time:) The kit has no Stepper. `frontend/scripts/names.mjs` lists the design's `Stepper` as not ported yet,
  and the TSR flow has its own `TsrsStepper`.

## Goals, non-goals, anti-goals

**Goals.** A new project's team chooses its board's settings and columns before using it, in a minute,
or accepts the defaults in one click. A team can rename, add, reorder and remove columns later. The
burnup, and every other reader of a task's status, gives the same answer it gives today.

**Non-goals.** Changing existing projects: they keep three columns and never see the wizard.
Work-in-progress limits. Per-column colours. A second "done" column. Columns per sprint. Letting the
connector name a custom column. Showing custom column names in analytics or search.

**Anti-goals.** A custom column that changes what the burnup counts. A board that breaks when a column
is removed while a teammate moves a task into it. A wizard that a team must sit through again.

## Approaches

| | Approach | Trade-off |
| --- | --- | --- |
| 1 | **Columns over three stages, stored on the project.** `projects.board_columns` is an ordered JSON list of `{id, label}`. The first column's stage is `todo`, the last `done`, every one between `in_progress`. `tasks.status` stays the stage; a new `tasks.column_id` says which column. | Every existing reader keeps working unread. One row to write, atomically, no extra read. No foreign key: a task can point at a column that was removed in a race, so the read needs a fallback (below). |
| 2 | The same model in a `board_columns` table with a foreign key from tasks. | The database refuses removing a column in use. Costs a new table, a SQL function to save the set atomically, and unique-position juggling on reorder. |
| 3 | Free-form statuses: drop the CHECKs, each project names its own. | No stage concept, so the burnup, analytics, search, reports, the dependency rule and the connector all need to learn what "done" is per project. |

**Chosen: 1.** ⚑ My pick, not yet confirmed by the maintainer. Approach 3 works against "the burnup
should continue working as it is today". Approach 2 buys one guarantee that the fallback covers, for
noticeably more SQL.

## Design

### Stages

A column's stage follows from its place: first is `todo`, last is `done`, the rest `in_progress`.
Everything that reads `tasks.status` today reads the stage and is unchanged: the burnup counts the
last column only; a task in "In review" is in progress; the hours rule and the dependency rule of
leaving TODO mean leaving the first column; analytics, search and reports show three stages.

### Schema (one migration, expand)

`2026-12-19_board_columns.sql`, idempotent, one transaction, applied by hand, DEV then PROD, before
the code. SQL, so it is reviewed on its own. Label the pull request `needs-prod-sql`.

- `projects.board_columns jsonb` (nullable). NULL is a project with the three fixed columns: every
  project that exists today. Otherwise an array of 4 to 8 `{"id": text, "label": text}`. A CHECK
  holds the shape the database can cheaply see: `jsonb_typeof = 'array'` and length 4 to 8. The API
  validates the rest.
- `projects.board_setup_at timestamptz` (nullable): when a member finished the wizard.
- `tasks.column_id text` (nullable) and `task_moves.to_column_id text` (nullable).
- `scrum_apply_task_move` also copies the column: `UPDATE tasks SET status = NEW.to_status,
  column_id = NEW.to_column_id, …`. A move inserted without a column (the old code during rollout,
  `scrum_fill_board`, which stays as it is) clears the task's column, and the task shows in its stage's
  default column. The test double's stand-in for the trigger (`backend/tests/scrum_support.py`)
  copies the column too, or the tests pass while the SQL differs.

`tasks_status_valid` and `task_moves_to_status_check` are untouched.

### Which projects

`projects.controller.create_project` writes the default columns on every new project:
`todo` "TODO", `in_progress` "In progress", `in_review` "In review", `done` "Done". `board_setup_at`
stays NULL until the wizard is finished. A project with `board_columns` NULL is an existing one and
behaves exactly as today. This marker is independent of the first spec's `progress_unit`, though both
are set by the same insert.

### Where a task shows

The backend resolves each task's column for the board, so the client never guesses:

1. its `column_id`, when the project has that column and the column's stage equals `tasks.status`;
2. otherwise the default column of its stage: the first column for `todo`, the last for `done`, the
   second column for `in_progress`.

Rule 2 covers a task imported by the connector, a column removed in a race, and a task whose column
sits in another stage (not possible through the API; the read does not depend on that).

The backend stores a real column wherever it writes (my calls):

- `create_task` writes the first column's id.
- A move given only `to_status` stores the id of that stage's default column, not NULL.
- Only `scrum_fill_board` and old code leave NULL. So that reordering or removing the second column never
  shifts those tasks silently, the columns route first pins them: when a save changes which column is
  second, one `UPDATE tasks SET column_id = <the current second column> WHERE project_id = … AND
  column_id IS NULL AND status = 'in_progress'` runs before the project row is written.
- "Holds a task" (`column_in_use`, the count in settings) means the resolved column, so NULL-column
  tasks count toward their stage's default column.
- Every response that carries a task resolves its column: the board, and the create, update and move
  answers, which today copy the raw row. Each reads the project's `board_columns` embedded in a read
  it already makes, with no extra round trip.

### API

- **Board** (`GET …/scrum/board`): gains `columns: [{id, label, stage}]`, for every project. An
  existing project gets `todo` "TODO", `in_progress` "In Progress", `done` "Done", so the client
  renders from the payload in both cases. Each task gains `column_id` (resolved as above; on an
  existing project it equals the status). `TaskRef` (depends on, blocks, the task index) gains it too,
  so the board names a task's column everywhere it names a status today. Search, analytics and
  reports keep the three stage names.
  `project` gains `needs_setup: bool` (`board_columns` set and `board_setup_at` NULL).
- **Move** (`POST /api/scrum/tasks/{task_id}/move`): the body takes `to_column_id` or `to_status`,
  one of them. `to_column_id` must be one of the project's (422); the stage is derived from it.
  `to_status` alone, as an old client sends it, means the stage's default column. On an existing
  project the three ids `todo`, `in_progress`, `done` are its column ids: the client sends
  `to_column_id` for every board, and such a move stores no column.
  A move within a stage (In progress → In review) writes a `task_moves` row with the same
  `to_status` and the new column; "same place" is the same resolved column, not the same status.
  The hours rule and the dependency rule look at the stages. No burnup snapshot is filed for a move
  inside one stage: the totals do not change. The early return for a task already in place compares
  resolved columns. Such moves add rows to `task_moves`, so the analytics dashboard's move count
  rises with them; accepted.
- **Columns** (`PUT /api/projects/{project_id}/scrum/columns`, team members): the whole list,
  `[{id?, label}]`, in order. Rules (422 unless noted): 4 to 8 columns; a label is 1 to 24 characters
  after trimming, unique in the list ignoring case; an `id` given must be one of the project's, each
  once; an entry without an id is a new column and the server gives it one; the current first and
  last columns stay first and last (they can be renamed, not moved or removed); a removed column
  must hold no task of the project, in any sprint, the backlog or an archived story (409
  `column_in_use`, `Move its tasks to another column first`); a project with `board_columns` NULL
  answers 409 `board_columns_fixed`. One update of the project row. Records the event
  `board_columns_changed` with the count.
- **Setup** (`POST /api/projects/{project_id}/scrum/setup`, team members): `{estimate_scale,
  columns}`, validated as above, written with `board_setup_at = now()` in one update that also
  filters `board_setup_at IS NULL`. A project already set up answers 409 `board_already_set_up`;
  the client reloads the board. Records `board_set_up`.
- **Task card**: the "moved" line names the task's current column, from the resolved `column_id`.
- `POST /api/projects` answers the raw inserted row, so `board_columns` appears in that response.
- **Connector**: `get_board_context` lists the columns and says tasks are imported by stage;
  `fill_board` is unchanged, so imported in-progress work lands in the second column. The agent
  catalog gains the two routes and the move's new field.
- Old response shapes on the touched endpoints move to the current shape, per the style guide.

### The wizard

Opens in place of the board, for a team member, when `needs_setup` is true. Class staff see an empty
state instead: "The team hasn't set up its board yet." The sprint plan, summary card and connector
work before setup: the default columns already exist.

**Amended 2026-12-19 (maintainer):** the wizard is not a one-off. It is the first use of a general
`Wizard` kit component (named steps, a draft kept between steps, one footer, per-step validation, a
page form and a dialog form) that create project, create assignment and other flows will move onto
later. The design handoff (`docs/superpowers/handoffs/2026-12-19-board-setup-wizard/`) asks Claude
Design for that pattern first; this feature builds the `Wizard` and uses it, and rebuilds no other
flow. The draft lives in the page: it survives moving between steps and switching to another browser
tab and back (the board's refetch on window focus must not reset it), and is not stored past the
page. Errors show only after an attempt to advance.

**Decided after the design round (maintainer, 2026-12-20):** the dark theme reaches `main` before this
feature ships, so the port uses its tokens directly (`--gt-on-primary`, `--gt-on-fill`,
`--gt-focus-ring-color`); the minimum stays four columns; any member's "Use defaults" may set the
board for the team; and the "A teammate already set up the board" toast carries an action, "Open
Board settings". The design's answer is `design_handoff_board_setup/` in the GrepThink Design System
(copied to `docs/superpowers/handoffs/2026-12-19-board-setup-wizard/design-answer/`): where it and
this spec differ on a screen, it wins; on a rule, this spec wins.

**Decided 2026-12-20 (maintainer): existing boards take the new board look.** The redrawn board is
one layout for every project: the design's column header, the dot that fills by the column's place,
the count and hours in the header, the sideways scroll, and one column at a time on phones. An
existing project still has exactly its three fixed columns, no wizard and no Columns section in
Board settings: what it gains is the look, not the feature. This replaces "existing projects are
unchanged" wherever this spec says it about the board's appearance; the rules and the data of an
existing project do not change. (On a `points` project the header keeps points where an `hours`
project shows hours, as the first spec has it.)

Three steps, with the kit's new `Stepper` at the top:

1. **Estimates.** A line on how progress is counted ("in hours: every task gets an estimate before it
   starts"), for information only: the unit is fixed by the first spec. Then the points scale (`ScalePicker`), default Fibonacci.
2. **Columns.** The four defaults as an editable list: a label field per row; "Add column" inserts a
   row before the last (up to 8); the rows between the first and last can be reordered (the story
   list's buttons and grip) and removed (down to 4); the first and last rows are marked "Tasks start
   here" and "Counts as done". A live preview strip shows the column headers.
3. **Repositories** (optional). The repository form of board settings, which saves as it goes.

"Use defaults" on step 1 finishes at once with the defaults. "Finish" on the last step calls the setup
route. Back and Next keep what was typed. Closing the page loses nothing saved and the wizard opens
again next time, for whichever member opens the board first. On 409 `board_already_set_up` (a
teammate finished first) the board loads with a toast, "A teammate already set up the board".

`Stepper` is ported into the kit first, as `docs/agents/frontend.md` requires:
`src/components/Stepper/Stepper.tsx` from the design's `<nav class="gt-stepper">` (props `steps`,
`current`, `onStepClick`, `ariaLabel`; done steps are buttons; under 768px it collapses to "Step 2 of
3" over a meter), a `README.md` guide, `Stepper.preview.tsx`, and its removal from the not-ported list
in `frontend/scripts/names.mjs`, whose reason text is reworded. The TSR flow's own stepper is left
alone.

### Board settings

`BoardSettingsModal` gains a **Columns** section with the same editor as step 2, for a project with
custom columns, and a Save button for that section. A column that holds tasks shows its count and its
remove control is off, with the reason. For an existing project the section is not shown.

### The board

- `ScrumBoard`, `TaskEditorModal`'s Status select, `statusLabel` and the header totals read the
  payload's `columns`; `BOARD_COLUMNS` goes away. A column's dot colour follows its stage.
- The columns share the width down to a minimum, then the board scrolls sideways.
- Dragging a card to a column sends `to_column_id`. The optimistic move sets both the column and the
  stage.
- The board keeps refetching on window focus; a teammate's column change shows then.
- `SprintProgressCard`'s three counts stay three stages.

### Tests

- Backend: column resolution (each fallback), in the board and in the create, update and move answers;
  the pin before a save that changes the second column; the move by column, by status, within a stage, to an
  unknown column, and both rules by stage; the columns route's every refusal, and `column_in_use`
  across sprints, backlog and archive; setup once and twice; `create_project` writes the defaults; an
  existing project's board payload is what it is today plus `columns`; round-trip budgets.
- The migration and the trigger are checked on DEV inside a transaction that rolls back: a move with
  and without a column, and the CHECK.
- Frontend: the wizard's steps, defaults, limits and the 409; the editor's rules; the board with 3,
  4 and 8 columns; the Status select; `Stepper`'s own tests.

## Left to the builder

- How new column ids are made (short, unique in the project, never reused after removal).
- Whether the columns editor is one component shared by the wizard and settings (expected).
- The exact copy, the Stepper's props (from the design's `.d.ts`). (No release note here: the release commit writes those.)
- Whether `PATCH …/scrum/settings` and the setup route share validation.
