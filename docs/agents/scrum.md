# Scrum board and its connector

Read this before changing `backend/app/scrum`, `backend/app/mcp`, `frontend/src/features/scrum` or `features/connector`.

- **Sprints come from the class.** `classes.sprint_count` (1–20), `sprint_frequency` (`weekly`,
  `biweekly`, `monthly`) and `sprints_start_on` are the class's sprint schedule, all three or none,
  and `scrum.controller.ensure_project_sprints` makes each team's "Sprint 1" to "Sprint N" from it,
  numbered by `sprints.sequence`: when the team is created, and for every team on
  `PATCH /api/classes/{class_id}/sprints`. Team members can still add a sprint of their own (the
  board's "New sprint", `POST /api/projects/{project_id}/scrum/sprints`); it has `sequence NULL`,
  and the schedule never touches it. A sprint's dates must fit the class, and a class with a
  schedule caps a team at its `sprint_count` sprints (`create_sprint` answers 409 past it).
- **Sprint status is derived from dates.** `scrum.schedule.sprint_status` makes a sprint `planned`,
  `active` (from `starts_at` through `ends_at`) or `completed` by the day at the project's school
  (`_today`, as the burnup day is), and the board opens on today's sprint, else the latest one
  that has started, else the first (`_select_sprint`).
  Nothing writes or reads the stored `sprints.status` column: `update_sprint` drops a `status`.
- **Sprint dates drive the bell's rotation nudge.** When one of a team's sprints is active and the
  team still has the scrum master it had before the previous sprint's middle day, its owner, Product
  Owner and admins (or, with none of them, the class instructor) get one `scrum_master_rotation`
  notification for that sprint (`app/notifications/controller.py`,
  `ensure_scrum_master_rotation_notifications`, run on the bell's first page). It reads every
  sprint of the team, from the class schedule or made by hand, in the school's zone, so a change to
  how sprints are dated changes when it fires.
- **Stories have a priority order and acceptance criteria.** A sprint's stories, and the backlog, sort
  by `user_stories.rank` (NULLs last), then by key: `scrum.controller._story_order`, mirrored by the web
  client's `utils/storyOrder.ts`. `scrum_set_story_order` (behind `PUT /api/projects/{project_id}/scrum/stories/order`)
  is the only writer of ranks: it locks the list and refuses (the route's 409) unless the ids are
  exactly that list's live stories. A new story has none, and `update_story` sets it back to NULL
  whenever the story moves to another sprint or the backlog. In the web client a story edit never
  writes a rank. `acceptance_criteria` is a list on the story (at most 20, each 1–300 characters
  trimmed); the connector reads it, and `fill_board` does not take it yet.
- **What moves on the board glides to its place.** The columns share one `useReorder` root, keyed by task id,
  since a card is a new element in another column; the strip and the backlog have their own, by story id. All
  go through `useBoardOrder`. `useScrumBoard`'s `moved` is what this person moved, so it is ringed: set it in
  the same update as the new order, a rollback's too. A board load clears it, so a teammate's change glides
  without a ring. Under a dialog (`covered`, from `ScrumBoardPage`: add a new dialog to it) places are taken at
  once, and a moved task stays ringed until the dialog has left. `StoryStrip` is keyed by the sprint.
  `CriteriaEditor` gives its rows ids of its own; its forms and the API hold plain text.
- **The burnup counts tasks in hours or points.** Scope is the sum of the sprint's task estimates
  (`tasks.points` or `tasks.estimate_hours`) and completed the same sum over its done tasks; story
  points count nowhere, and points are drawn only when every task in the sprint has them
  (`scrum.burnup.units_available`), else hours. The unit a board opens in is
  `scrum.burnup.default_unit`: hours on a project whose `progress_unit` is hours, even when points can
  be drawn, so the web client names points there (`setBurnupUnit`) and falls back to the default when
  the server answers 422 because the sprint can no longer draw them. Every write that moves
  either line takes a `sprint_burnup_days` snapshot in both units (`_snapshot_burnup_safe`), a task
  estimate edit or delete included; a story points edit takes none.
- **A task's points are capped at what its story has left.** When the story has points, the task
  editor (`TaskEditorModal`) disables every value above the story's points minus its other tasks'
  points; a task being edited keeps its own points in that budget. Only the web client enforces it:
  the board's task routes take any positive points, and `fill_board` only warns when a story's
  tasks' points do not add up to its points.
- **A team's move-in goes through `fill_board`.** While a board holds 3 stories or fewer with
  `user_stories.imported_at` NULL, the connector also takes done and in-progress tasks and stories in
  finished sprints, and marks every story it writes. `scrum_fill_board` dates the tasks' `task_moves` rows and
  replaces the saved `sprint_burnup_days` rows of each started sprint it adds to (`p_burnup`), all in one
  transaction, and that chart then says "Includes imported work". This is the only writer that backdates a
  move or rewrites past burnup rows; the board's own writes only snapshot today.
  `scrum.controller.import_window_open` is the window's one rule. The board's dismissible notice
  (`ImportNudge`) invites a team in only while the board response says `connector_ready` and
  `import_window_open`, and not yet `has_imported_stories`. On the student Home, `MoveInInvite` opens a
  modal with the same invitation once a visit (a browser tab's session) while the summary response
  says `connector_ready` and its `story_count`, imported stories included, is under 3. The board's
  "Connect an AI assistant" ⓘ is tinted green while the connector is ready, on every board load until it is
  clicked, and its popover offers the move-in prompt. `MOVE_IN_NUDGE_ON`
  (`features/connector/config/moveInNudge.ts`) turns the notice, the tint and the Home modal off together.
- **The page keeps its board while another loads.** On a sprint or unit change `useScrumBoard` keeps the old
  board, and the page dims its panel and makes it `inert`; the skeleton is for the first load only. The last
  pick wins, and a load that fails with a board on screen puts the picker back and says so in a toast. The
  dialogs stay mounted through `useOpening`, which keeps the last story or task for the leave and gives
  each opening a new key, so a form starts empty. The task editor has its own shell on `useDialog`, not the
  kit's `Modal`: its scrim scrolls, so the label menu is not clipped.
- **Connected apps get GrepThink tokens, never Supabase tokens.** The scrum board MCP connector (`app/mcp`) is
  its own OAuth server: the MCP SDK serves `/register`, `/authorize`, `/token` and `/revoke` on
  `app/mcp/oauth.py`, the student answers on the site's consent page (`/api/mcp/authorizations`), and the
  app gets opaque tokens (hashed in `mcp_tokens`) that only `/mcp` accepts. A Supabase token in an app's
  hands could change the student's password through Supabase Auth, which nothing on our side can fence.
  Students end a grant in Settings → Connected apps. ⚠️ `/register` accepts any redirect URI for now: a
  known safety issue to revisit. The SDK's OAuth endpoints are routed straight to the MCP app
  (`MCP_PATHS` in `app/mcp/server.py`), with no slowapi limit on any of them. To keep the tables
  small, `/register` deletes apps never used within a day, and both `/register` and `/authorize`
  delete authorization requests past their `REQUEST_TTL` (`_drop_expired_requests`). Supabase's own OAuth server stays off on every project: a token it
  issued would carry the student's whole account, and nothing on our side can fence Supabase Auth.
- **The connector's answers go to an outside app, so they carry neither access codes nor emails.**
  `list_my_projects` gives a class by its name, term and year, never `classes.course_code` (the code
  that joins it), and `get_board_context` names a teammate by `profile_name` or "A teammate"
  (`mcp.controller.NAMELESS_MEMBER`), never by email. The app's own screens still show classmates'
  emails; only what the connector sends changes. A project with no `estimate_scale` reads as
  `scrum.models.DEFAULT_ESTIMATE_SCALE`, the column's default, in the board's AI draft and in the
  connector alike.
  The connector imports the board's rules by their public names at the end of `scrum/controller.py`
  (the block it shares with `app/documents`), never an underscore name; its tests share
  `tests/mcp_support.py`.
