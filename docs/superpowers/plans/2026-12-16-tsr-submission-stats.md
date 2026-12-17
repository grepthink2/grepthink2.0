# TSR submission stats Implementation Plan

> **For agentic workers:** this repo's AGENTS.md overrides the skill defaults. Each stream below has
> one implementer and owns its files. The Database stream's SQL gets its own review. After the
> streams are merged, one whole-branch review runs. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Count each TSR's complete teams, partial teams and students submitted in Postgres, so the
counts are exact at any class size. Show them on the Modules list, the Dashboard and the responses
page.

**Architecture:**
- One SQL function, `tsr_submission_stats`, answers one row per TSR. Both the Modules list and the
  turn-in card call it over `.rpc()`, in place of an unpaged read of the class's TSR rows.
- The responses page pages its rows through `app.core.db.paged`. Its missing list uses the
  due-date roster rule (spec D2).
- The web client shows the totals once, in the list header, and draws a three-part bar in each TSR
  row.

**Tech Stack:**
- Postgres (Supabase), FastAPI + supabase-py, and pytest with `tests/fake_supabase.py`.
- React 19 + TypeScript 7, SCSS, and Vitest + Testing Library.

**Spec:** `docs/superpowers/specs/2026-12-16-tsr-submission-stats-design.md`, committed on
`fix/tsr-submission-counts`. Read it first: the D-numbers below refer to it.

## Streams

| Stream | Tasks | Owns (nobody else edits these) | Runs where | Model |
| --- | --- | --- | --- | --- |
| Backend | A1–A4 | `backend/app/**`, `backend/tests/**`, `docs/agents/backend.md` | thread 1, branch `fix/tsr-submission-counts-backend` | Opus |
| Frontend | B1–B3 | `frontend/**` | thread 2, branch `fix/tsr-submission-counts-frontend` | Opus |
| Database | C1 | the migration, `supabase/schema.sql`, the spec | the planning session, on `fix/tsr-submission-counts` | Opus; the SQL review is an Opus subagent |
| Integration | D1–D3 | merges, fixes from review | the planning session | the whole-branch review is an Opus subagent |

- No file belongs to two streams.
- The Backend and Frontend streams meet only at the API fields under "Interfaces between streams".
  Neither needs the other's code, or the function on a database, to pass its tests.
- Task 0 runs first and starts the threads. C1 runs at the same time as the threads. D1 waits for
  all three streams.

**Brief for thread 1 (paste as is):**

> In a checkout of `grepthink2/grepthink2.0`, run `git fetch origin`, then
> `git switch --no-track -c fix/tsr-submission-counts-backend origin/fix/tsr-submission-counts`.
> The plan is gitignored, so it isn't on that branch. Fetch it without staging it:
> `mkdir -p docs/superpowers/plans && git show origin/handoff/tsr-submission-stats:docs/superpowers/plans/2026-12-16-tsr-submission-stats.md > docs/superpowers/plans/2026-12-16-tsr-submission-stats.md`.
> Read `AGENTS.md`, `docs/agents/backend.md`, the spec
> (`docs/superpowers/specs/2026-12-16-tsr-submission-stats-design.md`) and the plan. Do the
> Backend stream, tasks A1 to A4 in order, and commit after each task. Edit only the files the plan
> gives the Backend stream. Run the backend gates and push the branch. Don't open a pull request,
> apply SQL, or touch PROD. Report the branch tip and the gate results.

**Brief for thread 2 (paste as is):**

> In a checkout of `grepthink2/grepthink2.0`, run `git fetch origin`, then
> `git switch --no-track -c fix/tsr-submission-counts-frontend origin/fix/tsr-submission-counts`.
> The plan is gitignored, so it isn't on that branch. Fetch it without staging it:
> `mkdir -p docs/superpowers/plans && git show origin/handoff/tsr-submission-stats:docs/superpowers/plans/2026-12-16-tsr-submission-stats.md > docs/superpowers/plans/2026-12-16-tsr-submission-stats.md`.
> Read `AGENTS.md`, `docs/agents/frontend.md`, the spec
> (`docs/superpowers/specs/2026-12-16-tsr-submission-stats-design.md`) and the plan. Do the
> Frontend stream, tasks B1 to B3 in order, and commit after each task. Edit only the files the
> plan gives the Frontend stream. Run the frontend gates and the design gates, and push the
> branch. Don't open a pull request or touch PROD. Report the branch tip and the gate results.

## Interfaces between streams

- **`public.tsr_submission_stats(p_assignment_ids uuid[])`.** The body is in spec §4. It returns
  rows of `assignment_id`, `teams_total`, `teams_complete`, `teams_partial`, `students_total`,
  `students_submitted` and `has_responses`. Python calls it as
  `client.rpc("tsr_submission_stats", {"p_assignment_ids": ids}).execute().data`.
- **`GET /api/assignments?class_id=`, for the class instructor.** Every row with
  `assignment_type == "tsr"` carries:
  - `teams_total`, `teams_complete`, `teams_partial`, `students_total` and `students_submitted`
    (ints);
  - `has_tsr_responses` (bool).

  `teams_submitted` is gone. Feedback rows are unchanged. Students and TAs get none of these keys.
- **`GET /api/classes/{id}/turn-in-stats`.** The shape is unchanged:
  `{"turn_in": {"rate", "teamsSubmitted": {"count", "total"}, "partialSubmissions": {"count", "total"}, "currentAssignment", "closeDate"}}`.
  `teamsSubmitted.count` is the number of complete teams.

## Global Constraints

- PostgREST answers at most 1,000 rows a request and says nothing about the rest.
- The SQL function:
  - is `LANGUAGE sql STABLE SET search_path = public`;
  - has `EXECUTE` revoked from `PUBLIC`, `anon` and `authenticated` and granted to `service_role`;
  - gets no grant for a browser role;
  - authorizes nothing, because the controllers have checked the class instructor first.
- The counting rule (D2):
  - a member counts if they joined at or before the TSR's `due_at` (not `accept_until`), or if they
    submitted that TSR for that team;
  - a TSR without `due_at` counts today's roster;
  - a student listed twice on a team counts once, from their first join;
  - a membership row without a `user_id` counts for nothing.
- Join times and `due_at` are compared as instants, through `app.assignments.deadlines.parse_ts`,
  never as strings.
- No fallback to the old count (D7). Keep each controller's existing error handling.
- Change no route, client method or agent-catalog entry.
- Copy, exactly:
  - `TSRs: 22 teams · 103 students`
  - the InfoPopover:
    - title `How TSRs are counted`
    - label `About the TSR totals`
    - body `Each TSR counts the students who were on a team by its due date, and anyone who submitted it. A student who joined a team later isn't counted for earlier TSRs.`
  - `11 complete`, `10 partial`, `of 21 teams`, `88 students (85%)`, `84 of 101 students (83%)`
  - `No submissions yet`, `—`
  - the bar's label: `11 of 22 teams complete, 10 partial, 1 with no submissions; 88 of 103 students submitted`
  - the Dashboard: `teams complete`; the Modules turn-in card: `Teams Complete`

  The noun after a number agrees with it: "1 team", "1 student".
- The bar:
  - 4px tall, with rounded ends and a 2px gap between segments;
  - complete is `var(--gt-primary)`, partial is the list's `$bar-orange` (`#E6A817`), and none is
    `$background` (`#EEEEEE`);
  - the swatches are 8px squares, `aria-hidden`.
- Vocabulary: "Meeting TA" and "late window", never "extension". Comments say "counted", not
  "seat".
- Code, comments and commit messages never cite this plan or its task ids.
- Never read PROD while building. Test SQL on DEV only.

## Review Focus

1. A join time and a due date in different offsets are compared as instants. A string comparison
   gets `-08:00` wrong. Test: A4.
2. A student listed twice on a team appears once in the missing list. Test: A4.
3. A TSR without `due_at` counts every current member on the responses page. Test: A4.
4. A TSR row without stats (a TA's list, or an older backend) shows `—`, and the header line is
   left out. Test: B2.
5. A TSR where every team is complete draws one solid segment, with no empty segment and no stray
   gap. Test: B2.

---

## Task 0: Hand the streams to the threads (planning session, after the maintainer's go)

- [ ] Create `handoff/tsr-submission-stats` from `fix/tsr-submission-counts`, with one commit that
  force-adds this plan (`git add -f`). The branch is never merged. Delete it on the remote once
  the pull request is open, after asking the maintainer.
- [ ] Push `fix/tsr-submission-counts` and `handoff/tsr-submission-stats` to `origin`.
- [ ] Hand the maintainer the two briefs above.

## Backend stream

### Task A1: The test double caps rows, and `paged()` moves to `app.core.db`

**Files:**
- Modify: `backend/tests/fake_supabase.py`: `FakeSupabase.__init__`, and `_Query.execute`'s
  select branch.
- Modify: `backend/app/core/db.py`: add `PAGE_ROWS` and `paged`.
- Modify: `backend/app/outbox/producing.py`: remove both, and its docstring's claim to paging.
- Modify: the imports of `backend/app/outbox/reminders.py`, `backend/app/outbox/digests.py` and
  `backend/app/discord/reminders.py`.
- Modify: `docs/agents/backend.md`, under "How controllers work", plus the `producing.paged` line
  (around line 116).
- Test: `backend/tests/test_fake_supabase.py`, `backend/tests/test_core_db.py`, and
  `backend/tests/test_outbox_producing.py`, whose paged tests move out.

**Interfaces:**
- Produces `app.core.db.PAGE_ROWS = 1000` and
  `app.core.db.paged(build: Callable[[str | None], Any]) -> list[dict]`, unchanged from
  `producing.py` (D8).
- Produces `FakeSupabase(..., max_rows: int | None = None)`. `FakeSupabase.max_rows` is a plain
  attribute that a test may set after construction.

- [ ] **Step 1: Write the failing tests** in `tests/test_fake_supabase.py`:

```python
def test_max_rows_cuts_a_select_after_its_range_and_keeps_the_full_count():
    db = FakeSupabase(things=[{"id": i} for i in range(5)], max_rows=2)
    res = db.table("things").select("id", count="exact").order("id").range(1, 4).execute()
    assert [r["id"] for r in res.data] == [1, 2]
    assert res.count == 5


def test_max_rows_leaves_embedded_rows_alone():
    db = FakeSupabase(
        parents=[{"id": "p"}],
        kids=[{"id": i, "parent_id": "p"} for i in range(3)],
        relations={("parents", "kids"): ("id", "parent_id", True)},
        max_rows=2,
    )
    assert len(db.table("parents").select("id, kids(id)").execute().data[0]["kids"]) == 3
```

- [ ] **Step 2: Run them.** Run `.venv/bin/python -m pytest tests/test_fake_supabase.py -q`.
  Expected: FAIL, because `max_rows` becomes a table.
- [ ] **Step 3: Implement `max_rows`.** It is a named parameter, so it is never a table. The select
  branch cuts the rows after `range` and `limit`, before embedding, and `total` stays the full
  match count.
- [ ] **Step 4: Move the four paged tests** from `tests/test_outbox_producing.py` into
  `tests/test_core_db.py`, with their `things` builder:
  - They import `paged` from `app.core.db` and monkeypatch `"app.core.db.PAGE_ROWS"`.
  - The short-pages test uses `FakeSupabase(max_rows=2)` in place of `CappedDb(2)`, and still
    expects `executes == 3`. Delete `CappedDb`.
  - Run `pytest tests/test_core_db.py -q`. Expected: FAIL (ImportError).
- [ ] **Step 5: Move `PAGE_ROWS` and `paged` to `app/core/db.py`,** with their comment and
  docstring. Import `paged` from there in the three producers. Drop any import in `producing.py`
  that only those two used.
- [ ] **Step 6: Check that nothing still uses the old home.** Run
  `grep -rnE "producing\.(paged|PAGE_ROWS)|producing import.*\bpaged\b" backend`. Expected: no
  output.
- [ ] **Step 7: Edit `docs/agents/backend.md`.**
  - Add this bullet to "How controllers work", after "Data access":
    "**PostgREST answers at most 1,000 rows a request**, and says nothing about the rest. A read
    that can pass that pages with `app.core.db.paged` (counted, and read to the last counted row)
    or counts in SQL behind `.rpc()`. In a test, `FakeSupabase(max_rows=...)` shows the cap."
  - In the outbox paragraph, change `producing.paged` to `app.core.db.paged`.
- [ ] **Step 8: Run the tests.** Run
  `pytest tests/test_fake_supabase.py tests/test_core_db.py tests/test_outbox_producing.py tests/test_outbox_reminders.py tests/test_outbox_digests.py tests/test_discord_reminders.py -q`.
  Expected: PASS.
- [ ] **Step 9: Commit:**
  `refactor(db): paged() moves to app.core.db, and the test double can cap rows`.

### Task A2: The Modules list counts through `tsr_submission_stats`

**Files:**
- Modify: `backend/app/assignments/controller.py`: `_apply_tsr_stats`, `_with_instructor_stats`,
  and the round-trip note in `get_assignments_for_class`.
- Test: `backend/tests/test_assignments.py`.

**Interfaces:**
- Consumes the function's row shape (Interfaces between streams).
- Produces `_apply_tsr_stats(assignments: list, stats_rows: list) -> None` and the list fields.

- [ ] **Step 1: Write the failing tests.**
  - The `db` fixture registers `rpc={"tsr_submission_stats": ...}`. For the ids it is passed, it
    answers the rows that a module dict `TSR_STATS` holds for them. `TSR_STATS` has one row:
    `{A_TSR: teams_total 2, teams_complete 1, teams_partial 0, students_total 3, students_submitted 2, has_responses True}`.
    A_DRAFT has no row.
  - Set `STAT_KEYS = ("has_tsr_responses", "teams_total", "teams_complete", "teams_partial", "students_total", "students_submitted")`.
  - Rewrite `test_instructor_list_has_stats_and_is_bounded`. It asserts:
    - A_TSR's `STAT_KEYS` equal `True, 2, 1, 0, 3, 2`.
    - A_DRAFT's are `False` and zeros, because the function skipped it.
    - Neither row has `teams_submitted`.
    - The feedback assertions are unchanged.
    - Exactly one `rpc:tsr_submission_stats` query, whose `p_assignment_ids` are, as a set,
      `{A_TSR, A_DRAFT}`.
    - No `TSRs` or `projects` query.
    - After `db.reset_counter()`, `db.executes <= 6`.
  - Add `test_a_class_without_tsrs_calls_no_stats_function`: with only the feedback and
    interest-form assignments left, there is no `rpc:tsr_submission_stats` query.
- [ ] **Step 2: Run them.** Run `pytest tests/test_assignments.py -q`. Expected: FAIL.
- [ ] **Step 3: Implement.**
  - The `tsr_stats` job replaces the `projects` and `tsrs` jobs, in the same `fan_out` as the
    feedback reads.
  - `_apply_tsr_stats` sets the six fields on each TSR row, mapping `has_responses` to
    `has_tsr_responses`. A TSR the function skipped gets zeros and `False`.
  - The docstring says at most 6 round trips in 2 waves.
- [ ] **Step 4: Run the tests.** Run `pytest tests/test_assignments.py -q`. Expected: PASS.
- [ ] **Step 5: Commit:** `fix(assignments): the Modules list counts TSR submissions in Postgres`.

### Task A3: The turn-in card counts through the same function

**Files:**
- Modify: `get_class_turn_in_stats` in `backend/app/classes/controller.py`.
- Test: `backend/tests/test_classes_timeline_turnin.py`: the `turnin_db` fixture and the turn-in
  tests.

**Interfaces:** Consumes the function's row shape. Produces the unchanged turn-in shape.

- [ ] **Step 1: Write the failing tests.**
  - `turnin_db` registers the function, answering from `TURNIN_STATS`:
    - `a-cur`: 3 teams, 1 complete, 1 partial;
    - `a-next`: 3 teams, 0 complete, 0 partial;
    - `a-past`: 3 teams, 1 complete, 0 partial.
  - Drop the fixture's `projects`, `project_members` and `TSRs` rows.
  - `test_turn_in_stats_for_the_open_tsr` asserts:
    - the answer is `_stats(33, 1, 1, 3, "TSR 2", _day(2))`;
    - one rpc query with `{"p_assignment_ids": ["a-cur"]}`;
    - no `projects` or `TSRs` query;
    - `executes <= 3`.
  - `test_turn_in_stats_pick_the_next_then_the_latest_tsr`: the expectations are unchanged.
  - `test_turn_in_stats_count_nothing_when_the_function_answers_no_row`: without `a-cur` in
    `TURNIN_STATS`, the answer is `_stats(0, 0, 0, 0, "TSR 2", _day(2))`.
  - `test_turn_in_stats_without_a_published_tsr`: the answer is unchanged, with `executes <= 2`
    and no rpc query.
  - Delete `..._skip_the_tsr_read_when_no_team_has_members` and `..._without_projects`, since
    those reads are gone.
- [ ] **Step 2: Run them.** Run `pytest tests/test_classes_timeline_turnin.py -q`. Expected:
  FAIL.
- [ ] **Step 3: Implement.**
  - Drop the projects read and the TSR read.
  - After picking `current`, make one rpc call with `[current["id"]]`.
  - `teams_complete` becomes `teamsSubmitted.count`, `teams_partial` becomes
    `partialSubmissions.count`, and `teams_total` becomes both totals. `rate` is computed as now.
  - The docstring gives 3 round trips (2 without a current TSR) and says the function checks
    each counted member.
- [ ] **Step 4: Run the tests.** Run
  `pytest tests/test_classes_timeline_turnin.py tests/test_classes_authz.py tests/test_class_scoped_roles.py -q`.
  Expected: PASS.
- [ ] **Step 5: Commit:**
  `fix(classes): the turn-in card counts complete teams the way the Modules list does`.

### Task A4: The responses page reads every row and expects only the due-date roster

**Files:**
- Modify: `backend/app/assignments/controller.py`: `_tsr_rows_for_assignment`, and
  `get_instructor_tsr_overview` (its projects embed, missing list and docstring).
- Test: `backend/tests/test_assignments.py`.

**Interfaces:** Consumes `app.core.db.paged` and `FakeSupabase.max_rows` (A1), and
`deadlines.parse_ts`. Produces `_members_due(members: list[dict], due_at: datetime | None,
submitted: set[str]) -> list[str]`.

- [ ] **Step 1: Write the failing tests.** `_join(db, project, user, at)` sets that membership's
  `created_at`. TSR 1's `due_at` is `2026-01-09T08:00:00+00:00`.

```python
def test_the_overview_reads_every_tsr_row_past_the_row_cap(db):
    db.max_rows = 1000
    db.rows("TSRs").extend(
        {"id": f"t-{i:04d}", "assignment_id": A_TSR, "project_id": P1, "evaluator_id": S1,
         "evaluatee_id": f"00000000-0000-4000-8000-1{i:011d}", "percent_contribution": 1,
         "positive_feedback": "p", "created_at": "2026-01-04T00:00:00+00:00"}
        for i in range(1200)
    )
    out = assignments.get_instructor_tsr_overview(INSTR, A_TSR)
    assert len(out["entries"]) == 1202
    assert len([q for q in db.queries if q["table"] == "TSRs" and q["op"] == "select"]) == 2


def test_the_missing_list_leaves_out_a_member_who_joined_after_the_due_date(db):
    _join(db, P2, S3, "2026-01-09T00:30:00-08:00")  # 08:30 UTC: a string comparison says before
    assert assignments.get_instructor_tsr_overview(INSTR, A_TSR)["non_submitters_by_project"] == {P1: []}


def test_the_missing_list_keeps_a_member_who_joined_by_the_due_date(db):
    _join(db, P2, S3, "2026-01-08T23:30:00-08:00")  # 07:30 UTC
    assert assignments.get_instructor_tsr_overview(INSTR, A_TSR)["non_submitters_by_project"][P2] == [{"id": S3, "name": "Sid X"}]
```

  Two more tests, each asserting P2's list is `[{"id": S3, "name": "Sid X"}]`:
  - `test_a_tsr_without_a_due_date_counts_every_member`: A_TSR's `due_at` is `None`, and S3
    joined on `2026-06-01T00:00:00+00:00`.
  - `test_a_student_listed_twice_on_a_team_is_missing_once`: a second P2 row for S3.

- [ ] **Step 2: Run them.** Run `pytest tests/test_assignments.py -q`. Expected: FAIL. The cap
  test gets 1,000 rows, and the late joiner stays on the list.
- [ ] **Step 3: Implement.**
  - `_tsr_rows_for_assignment` returns
    `_latest_tsr_rows(paged(lambda count: client.table("TSRs").select(_TSR_COLUMNS, count=count).eq("assignment_id", assignment_id).order("id")))`.
  - The overview embeds `project_members(user_id, created_at)`.
  - `_members_due` keeps one id per user from their first join, in first-seen order. A member
    counts when `due_at` is `None`, when their `created_at` is missing (the column is `NOT NULL`,
    but older fixtures lack it), when they joined at or before `due_at`, or when they submitted.
  - A team with no counted member gets no key, as a team without members gets none now.
  - The docstring gives 6 round trips in 3 waves, plus one per further 1,000 TSR rows.
- [ ] **Step 4: Run the tests.** Run `pytest tests/test_assignments.py -q`. Expected: PASS.
- [ ] **Step 5: Run the backend gates.** In `backend/`, run
  `.venv/bin/ruff format . && .venv/bin/ruff check . && .venv/bin/python -m pytest --cov`.
  Expected: all green, with coverage above `fail_under`.
- [ ] **Step 6: Commit** `fix(assignments): the responses page reads every TSR row and expects
  only members on the team by the due date`, then push the branch.

## Frontend stream

### Task B1: The API fields and the row model

**Files:**
- Create: `frontend/src/features/app/components/Modules/submissionStats.ts`.
- Test: `frontend/src/features/app/components/Modules/__tests__/submissionStats.test.ts`.
- Modify: `frontend/src/lib/api/types.ts`: `ApiAssignment` gains `teams_complete?`,
  `teams_partial?`, `students_total?` and `students_submitted?`, and loses `teams_submitted?`.
- Modify: `AssignmentList.tsx`: `Assignment` gains `tsrStats?: TsrStats`.
- Modify: `Modules.tsx` `mapApiAssignment`: `tsrStats: tsrStatsOf(a)`, and a TSR row's
  `submitted` is `a.teams_complete ?? 0`.
- Modify: `features/app/components/Dashboard/dashboardData.ts`, whose `teams_submitted` read
  breaks the typecheck once the field goes: a TSR row's `submitted` is `teams_complete ?? 0`.
  Test it in `Dashboard/__tests__/dashboardData.test.ts`.

**Interfaces:** Produces:

```ts
export interface TsrStats { teamsTotal: number; teamsComplete: number; teamsPartial: number; studentsTotal: number; studentsSubmitted: number }
export interface TsrTotals { teams: number; students: number }
export function tsrStatsOf(a: ApiAssignment): TsrStats | undefined; // undefined without teams_total
export function headerTotals(rows: ReadonlyArray<{ dueDatetime: string; tsrStats?: TsrStats }>): TsrTotals | null;
export function submissionsSummary(s: TsrStats): string; // the bar's label
export function countOf(n: number, noun: string): string; // "1 team", "22 teams"
```

`headerTotals` takes the row with the greatest `dueDatetime` among those whose `teamsTotal > 0`;
on a tie, the later row in the list. `due_at` is derived from `close_date` in the school's zone,
so `dueDatetime` (built from `close_date`) orders rows the way the spec's "by `due_at`" does.

- [ ] **Step 1: Write the failing tests.**
  - `headerTotals`:
    - Given three rows: Oct 5 with 21 teams / 101 students, Oct 12 with 22 / 103, and Dec 1 with
      0 teams. Expect `{ teams: 22, students: 103 }`.
    - Expect `null` when no row counts a team, and when no row has stats.
  - `submissionsSummary({ teamsTotal: 22, teamsComplete: 11, teamsPartial: 10, studentsTotal: 103, studentsSubmitted: 88 })`
    is the label in Global Constraints.
  - `countOf(1, 'team')` is `'1 team'`, and `countOf(2, 'student')` is `'2 students'`.
  - `tsrStatsOf` maps the five fields, and is `undefined` for a row without `teams_total`.
  - `mapDashboardAssignment` of a TSR with `teams_complete: 11, teams_total: 22` has `submitted`
    11 and `total` 22.
- [ ] **Step 2: Run them.** Run
  `npx vitest run src/features/app/components/Modules src/features/app/components/Dashboard`.
  Expected: FAIL.
- [ ] **Step 3: Implement** the module, the type changes and the two mappings.
- [ ] **Step 4: Run the tests,** then `npm run build`. Expected: PASS, with no `teams_submitted`
  left in `frontend/src`.
- [ ] **Step 5: Commit:** `feat(modules): the TSR row model carries complete, partial and student
  counts`.

### Task B2: The header totals and the segmented cell

**Files:**
- Create: `frontend/src/features/app/components/Modules/TsrSubmissions.tsx`.
- Modify: `AssignmentList.tsx`, for the header and the TSR cell, and `AssignmentList.scss`.
- Test: `frontend/src/features/app/components/Modules/__tests__/AssignmentList.test.tsx`.

**Interfaces:** Consumes B1. Produces
`TsrSubmissions({ stats, totals }: { stats: TsrStats; totals: TsrTotals | null })`.

**Markup:**
- **Header.** `AssignmentList` computes `headerTotals(assignments)`. When that isn't `null`, the
  right end of `.assignment-list__header` holds `.assignment-list__tsr-totals`: the totals text,
  then an `InfoPopover` (`@components/InfoPopover/InfoPopover`, `align="end"`) with the Global
  Constraints copy.
- **Cell root** `.tsr-submissions`, with three lines:
  - `.tsr-submissions__counts`, a wrapping flex row. Each swatch is an empty
    `<span aria-hidden="true" className="tsr-submissions__swatch tsr-submissions__swatch--complete">`
    (or `--partial`), followed by its count. Then `of N teams` when `stats.teamsTotal` differs
    from `totals.teams`, or when `totals` is `null`.
  - `.tsr-submissions__bar`, with `role="img"` and `aria-label={submissionsSummary(stats)}`. It
    holds the segments `.tsr-submissions__segment--complete`, `--partial` and `--none`, in that
    order. Each has `style={{ flexGrow: count }}`, and a count of 0 renders no segment.
  - `.tsr-submissions__students`: `88 students (85%)` when the student totals match, else
    `84 of 101 students (83%)`. The percentage is rounded.
- **No submissions** (`studentsSubmitted === 0`): `No submissions yet` in place of the counts,
  the bar with its one `--none` segment, and no students line.
- **No stats, or `teamsTotal === 0`:** `—` in `.submissions__label`, as now.
- **SCSS:**
  - The bar: `display: flex; gap: 2px; height: 4px; border-radius: 2px; overflow: hidden`.
  - Each segment: `flex-basis: 0; min-width: 0`, in its colour.
  - The 768px block needs no new grid rule: the cell is the same `td:nth-child(3)`, now three
    lines tall.
  - The feedback bar's rules are unchanged.

- [ ] **Step 1: Write the failing tests.** Each builds rows with
  `assignmentType: 'tsr', dueDatetime: '2026-10-12 23:59', tsrStats: {...}`. A tuple below gives
  `tsrStats` in field order: teams total, complete, partial, students total, students submitted.
  - `shows the latest TSR's totals once, in the header`: `TSRs: 22 teams · 103 students`, and a
    button named `About the TSR totals`.
  - `prints complete and partial teams and the students who submitted, and labels the bar with every total`:
    - TSR 5 (22, 11, 10, 103, 88) shows `11 complete`, `10 partial` and `88 students (85%)`;
    - the `img` has the full label;
    - the segments' `[modifier, style.flexGrow]` are `complete 11`, `partial 10`, `none 1`.
  - `gives a row its own totals where they differ from the header`:
    - TSR 1 (21, 11, 9, 101, 84) shows `of 21 teams` and `84 of 101 students (83%)`;
    - TSR 2 (22, 10, 11, 102, 80) has no `of 22 teams`, and shows `80 of 102 students (78%)`.
  - `draws one solid segment when every team is complete`: (22, 22, 0, 103, 103) gives one
    segment, `complete`, with `flexGrow` `'22'`.
  - `says No submissions yet over a grey bar, and — without teams or stats`:
    - (22, 0, 0, 103, 0) shows `No submissions yet`, one `none` segment and no students line;
    - (0, 0, 0, 0, 0) shows `—`;
    - no `tsrStats` shows `—`;
    - with no row counting a team, `queryByText(/^TSRs:/)` is `null`.
  - `keeps feedback rows as they were`: submitted 3 of 10 shows `3/10` and `(30%)`, and the
    `.submissions__bar-fill` width is `30%`.
  - `wraps the counts rather than overflowing a narrow card`: `cssRules('.tsr-submissions__counts')`
    (`@/test/cssRules`) has `flex-wrap: wrap`. jsdom applies no media queries, so D2 checks the
    375px layout in the browser.
- [ ] **Step 2: Run them.** Run `npx vitest run src/features/app/components/Modules`. Expected:
  FAIL.
- [ ] **Step 3: Implement** `TsrSubmissions`, the header and the styles.
- [ ] **Step 4: Run the tests.** Run `npx vitest run src/features/app/components/Modules`.
  Expected: PASS. If a style test reads stale CSS after a partial changed, run
  `npx vitest --clearCache` first.
- [ ] **Step 5: Commit:** `feat(modules): TSR rows show complete and partial teams on a
  segmented bar, totals in the header`.

### Task B3: The Dashboard and the Modules turn-in card say "complete"

**Files:**
- Modify: `Dashboard.tsx` (`teams submitted` becomes `teams complete`) and
  `Stats/AssignmentTurnInRate.tsx` (`Teams Submitted` becomes `Teams Complete`).
- Test: `pages/__tests__/Dashboard.test.tsx`.
- Create: `frontend/src/features/app/components/Stats/__tests__/AssignmentTurnInRate.test.tsx`.

- [ ] **Step 1: Write the failing tests.**
  - The Dashboard shows `teams complete` once the page loads (`findByText`).
  - `AssignmentTurnInRate` shows `Teams Complete` and `Partial Submissions`.
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Make the two edits.**
- [ ] **Step 4: Run the frontend gates.** In `frontend/`, run
  `npm run lint && npm run lint:design && npm run build && npm run test:coverage`, then
  `npm run design:build && npm run design:test && npm run design:check`. Expected: all green, with
  the thresholds met. Check that the `index-*.js` line of the build hasn't grown (Modules is a
  lazy route).
- [ ] **Step 5: Commit** `fix(dashboard): turn-in cards say teams complete`, then push the branch.

## Database stream

### Task C1: The function, reviewed and applied on DEV (planning session)

**Files:**
- Create: `backend/database/migrations/2026-12/2026-12-16_tsr_submission_stats.sql`.
- Modify: `supabase/schema.sql`, and the spec (a dated amendment).

- [ ] **Step 1: Write the file.**
  - The header comment gives the date, what the function answers, and D2 in a few lines.
  - The applied line reads `Applied: DEV 2026-12-16 (apply_migration)   PROD — pending`.
  - Then spec §4's SQL, verbatim.
- [ ] **Step 2: Review the SQL on its own** with an Opus subagent. Brief it with the spec (D1, D2
  and §4) and the file. Its focus: D2's edge cases (nulls, duplicate members, submitters who
  joined late, a missing `due_at`), the grants, `search_path`, and the plan on the three indexes.
  Fix what it finds, and rerun §4's checks on DEV only if the body changes.
- [ ] **Step 3: Apply and check on DEV.**
  - Apply with the Supabase connector's `apply_migration` (name `tsr_submission_stats`).
  - With `execute_sql`, run
    `select * from tsr_submission_stats(array(select id from assignments where class_id = 'a9ef8544-c5cd-4b25-a9e7-a8e3e359f382' and assignment_type = 'tsr'))`.
    Expected: the DEV table in spec §4.
  - Check `has_function_privilege` for `public.tsr_submission_stats(uuid[])` with `EXECUTE`.
    Expected: false for `anon` and `authenticated`, true for `service_role`.
- [ ] **Step 4: Regenerate the snapshot** with
  `scripts/supabase.sh dev db dump --linked --schema public -f supabase/schema.sql` (Docker
  running). If the diff holds more than the function and its grants, keep only those hunks, and
  say so in the pull request.
- [ ] **Step 5: Add a dated amendment to the spec.** "**Amendment, 2026-12-16.** The Modules
  page's own turn-in card (`AssignmentTurnInRate`) says "Teams Complete" for D5's reason: it shows
  `teamsSubmitted`, which counts complete teams."
- [ ] **Step 6: Commit** `feat(db): tsr_submission_stats counts each TSR's complete and partial
  teams` and `docs(spec): the Modules turn-in card says teams complete`.

## Integration (planning session)

### Task D1: Merge the streams and run every gate

- [ ] Ask the maintainer. Then fetch, and merge
  `refs/remotes/origin/fix/tsr-submission-counts-backend` and
  `refs/remotes/origin/fix/tsr-submission-counts-frontend` into `fix/tsr-submission-counts` with
  `--no-ff`. No file overlaps, so a conflict means a stream edited outside its files: stop and
  look.
- [ ] Run the backend gates, then the frontend and design gates. Expected: all green.

### Task D2: See it work against DEV

- [ ] Start `tsr-counts-backend` and `tsr-counts-frontend` from `.claude/launch.json`. The
  maintainer signs in.
- [ ] On the DEV replica class's Modules list:
  - the header reads `TSRs: 2 teams · 10 students`;
  - the rows match spec §4's DEV table;
  - TSR 5 says `8 of 8 students (100%)`;
  - TSRs 1 to 8 all link to their responses.
- [ ] Check the list at desktop width and at 375px.
- [ ] On the Dashboard, the card reads `teams complete`.
- [ ] TSR 5's responses page leaves out the two who joined after its due date.
- [ ] Take screenshots for the pull request.

### Task D3: Whole-branch review, then the pull request

- [ ] An Opus subagent reviews `git diff origin/beta...HEAD` against the spec. Fix what it finds,
  and rerun the gates of each side touched.
- [ ] Scan the diff for Unicode Cf and Cc characters.
- [ ] Open a pull request into `beta`, filling in `.github/PULL_REQUEST_TEMPLATE.md`:
  - the calls made (spec §9, plus the amendment);
  - the DEV check;
  - the screenshots;
  - the label `needs-prod-sql`.
- [ ] The rest of the rollout (spec §7: PROD apply, the PROD check, deleting DEV's `[sample]`
  rows) waits for the maintainer's OK.
