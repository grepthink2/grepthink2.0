# TSR submission stats: exact counts on the Modules list, split into complete and partial teams

**Date:** 2026-12-16 · **Status:** agreed with the maintainer on 2026-12-16, on branch
`fix/tsr-submission-counts`

## 1. Why

The instructor's Modules list shows each TSR's submissions as "teams submitted / teams". On PROD,
the 2026F CSE115A list showed 2 teams for TSR 7 and 0 for TSRs 5, 6 and 8, when 21 of the 22
teams had submitted each of them.

`_with_instructor_stats` (`app/assignments/controller.py`) reads every TSR row of every TSR in the
class in one request, then counts teams in Python. That class has 3,341 TSR rows. Supabase's API
answers at most 1,000 rows a request and says nothing about the rest, and the first 1,000 rows held
3 rows of TSR 7 and none of TSRs 5, 6 and 8. `has_tsr_responses` comes from the same read, so those
three TSRs also lost their link to the responses page.

Two more problems sit next to it:

- **"Teams submitted" means two things.** On Modules it counts teams where anyone submitted; on the
  Dashboard (`get_class_turn_in_stats`) it counts teams where everyone did. For TSR 7 on PROD that
  is 21 against 11.
- **The responses page has the same limit.** `_tsr_rows_for_assignment` reads one TSR's rows
  without paging. PROD's TSRs hold 381 to 451 rows each, so it works today; a TSR past 1,000 rows
  (about 200 students on teams of five) would lose rows.

## 2. What

### Goals

- Each TSR on the Modules list shows its complete teams, partial teams and students submitted,
  counted exactly at any class size.
- Postgres does the counting: one request for all of a class's TSRs, answered with one row per TSR.
- The team and student totals appear once, in the list header, not on every row.
- The Dashboard's turn-in card and its recent-assignments list count the same way and use the same
  words.
- Opening a TSR reads all of its rows, past 1,000.
- A student is expected to submit a TSR only if they were on a team by its due date (D2), on the
  list, the Dashboard and the responses page alike.

### Non-goals

- Feedback and interest-form rows on the Modules list. They keep their numbers and bar.
- Stats for a TA. The Modules list shows them to the class instructor only, as now. The responses
  page, which the team's Meeting TA shares with the instructor, changes only as D6 says.
- Moving the list onto the kit's `Table`, or its row click (`<tr onClick>`) onto a link in the first
  cell.
- Membership history. A student who left a team counts for no TSR (§8).
- Leaving test teams out of the totals.
- Other reads that can pass 1,000 rows. They are for a separate audit.
- Charts or trends of submissions over the term.

## 3. Decisions

**D1. One SQL function counts the TSRs.** `tsr_submission_stats(p_assignment_ids uuid[])` answers
one row per TSR: teams counted, complete, partial, students counted, students submitted, and whether
it has any responses. One row per TSR keeps the answer far under the row cap, which applies to an
`.rpc()` answer as it does to a table read. It follows the existing functions
(`2026-10-07_analytics.sql`, `2026-10-18_final_review_slots.sql`): `LANGUAGE sql STABLE`,
`SET search_path = public`, and `EXECUTE` revoked from `PUBLIC`, `anon` and `authenticated` and
granted to `service_role`. It authorizes nothing: callers pass only the ids of TSRs in a class whose
instructor the controller has already checked.

The approaches considered, and why the maintainer picked this one:

| Approach | For | Against |
| --- | --- | --- |
| **SQL function (picked)** | One request; exact counts per student; tiny answer | A migration, applied by hand |
| PostgREST embedded count (`projects?select=id,TSRs(count)`) | No migration | Counts rows, not students, so no partial teams or students submitted; one request per TSR |
| Page the raw rows, keep counting in Python | No migration | Downloads every row (3,341 in 4 requests on PROD), growing every week |

**D2. Each TSR counts the roster as of its due date.** For one TSR:

- A team member **counts** if they joined the team (`project_members.created_at`) at or before the
  TSR's `due_at`, or if they submitted that TSR for that team.
- A team **counts** if it has at least one member who counts.
- A member **submitted** if a row of that TSR has them as `evaluator_id` and the team as
  `project_id`.
- A team is **complete** when every member who counts submitted, **partial** when some did, and
  **none** when nobody did.
- **Students** are the members who count, one per team membership (a student is on one team in a
  class). **Students submitted** are the ones who submitted.
- `project_members` has no unique key on team and user, and its `user_id` may be null. A student
  listed twice on one team counts once, from their first join, and a row without a user counts for
  nothing.

The deadline is `due_at`, not `accept_until`: a student who joins in the late window is not expected
to submit, but counts if they do. A TSR without a `due_at` counts today's roster.
`project_members.created_at` is when the student joined that team: moving a student inserts a row
on the new team and deletes the old one (`assign_user`), auto-assign only inserts, and the updates
change `role` only.

Counting today's roster for every TSR, as the code does now, marks a student who joined later as
missing on earlier TSRs, and turns the team they joined partial. In 2026F, one team was created and
3 students joined teams after TSR 1 was due, 1 of them after TSR 2 was due:

| TSR | Today's roster | Roster at its due date |
| --- | --- | --- |
| 1 | 22 teams: 10 complete, 10 partial; 84/103 students | 21 teams: 11 complete, 9 partial; 84/101 students |
| 2 | 22 teams: 9 complete, 12 partial; 80/103 students | 22 teams: 10 complete, 11 partial; 80/102 students |

From TSR 3 on, the two rules give the same numbers.

**D3. The totals sit in the list header, and a row shows its own only when they differ.** The
header shows the totals of the latest TSR (by `due_at`, or `close_date` without it) that counts any
team, at the right end of the row that holds the title and its count badge:

```
Assignment Count [8]                                  TSRs: 22 teams · 103 students (i)
```

`(i)` is an `InfoPopover`: "Each TSR counts the students who were on a team by its due date, and
anyone who submitted it. A student who joined a team later isn't counted for earlier TSRs." When no
TSR counts a team, the line is left out.

A row whose team total differs from the header's ends its first line with its own; a row whose
student total differs writes its own. In 2026F that is TSR 1 (both) and TSR 2 (students only):

```
TSR 1                                      TSR 2
■ 11 complete  ■ 9 partial  of 21 teams    ■ 10 complete  ■ 11 partial
[bar]                                      [bar]
84 of 101 students (83%)                   80 of 102 students (78%)
```

**D4. The submissions cell is a segmented bar.** For a TSR row whose totals match the header (TSR 5
in 2026F):

```
■ 11 complete  ■ 10 partial
[██████████████████████▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒░]
88 students (85%)
```

- The bar is 4px tall, the height of the kit's inline `ProgressBar`, with rounded ends. Its segments
  are complete (`--gt-primary`), partial (the list's `$bar-orange`, `#E6A817`) and none (the
  current track's grey, `$background`, `#EEEEEE`), each as wide as its share of the row's counted
  teams, with a 2px gap of the row's background between them.
- An 8px square swatch in the segment's colour comes before "complete" and "partial". The text
  stays in the list's text colours.
- The bar is `role="img"`, labelled with the row's full totals whatever the header shows: "11 of 22
  teams complete, 10 partial, 1 with no submissions; 88 of 103 students submitted". The swatches
  are `aria-hidden`.
- The percentage is students submitted over students counted, rounded.
- A TSR with no submissions shows "No submissions yet" over an all-grey bar, without the students
  line. A TSR that counts no team shows "—".
- The narrow layout (768px and below) uses the same cell.
- The colours pass the dataviz validator for colour-blind separation (ΔE 19.7 protan). The amber is
  2.1:1 against white, which is why the counts are always printed. The darker `--gt-warning`
  (`#B26A00`) would read better as text but sits close to the green in lightness, which is what
  keeps the two apart for colour-blind readers.
- No kit component fits. `ProgressBar` takes one value. The design's `SplitBar` takes exactly two
  categorical parts with a percentage legend, and `StackedBars` is a chart of rows with its own
  legend and value column; both live in the analytics feature, not in `src/components/`. The cell
  is built with the Modules feature's own classes (`docs/agents/frontend.md`, shared UI
  components).

**D5. The Dashboard uses the same function and the same words.** `get_class_turn_in_stats` calls
`tsr_submission_stats` for the current TSR and drops its own projects and TSR reads. `teamsSubmitted`
is complete teams and `partialSubmissions` partial ones, as now, and `rate` stays the rounded
percentage of counted teams that are complete. One count changes: today a team is complete when it
has as many evaluators as member rows, so a former member's rows can stand in for a current member
who hasn't submitted; the function checks each member. The card's label "teams submitted" becomes
"teams complete". The recent-assignments list shows complete teams over counted teams for a TSR.

*Amendment, 2026-12-16:* the Modules page's own turn-in card (`AssignmentTurnInRate`) shows the
same `teamsSubmitted`, so its label "Teams Submitted" becomes "Teams Complete" too.

**D6. The responses page pages its rows and lists missing students by D2.**
`_tsr_rows_for_assignment` reads through `paged()`, ordered by `id`, so the responses page
(`get_instructor_tsr_overview`, for the instructor and the team's Meeting TA) and
`_fetch_tsr_entries` get every row. Keeping the newest row per evaluator, evaluatee and team does
not depend on the order. The overview's missing list leaves out a member who joined after the TSR's
`due_at` and has not submitted it, so the page and the list agree. Join times and `due_at` are
compared as instants, not as strings.

**D7. A failed call fails the list, as any read does.** There is no fallback to the old count. §7
applies the function to each database before code that calls it reaches that environment, so a
missing function is a database failure like any other (`DatabaseError`). This differs from
analytics, where a failing function is one card in `failures[]`: here the list's numbers are the
point of the page.

**D8. `paged()` moves to `app/core/db.py`, with `PAGE_ROWS`.** The outbox imports both from there.
`paged()` stays as it is: `build(count)` makes the query afresh, the first page counts with
`count="exact"`, and a read that fits in one page is one request.

**D9. The test double can cap rows.** `FakeSupabase(max_rows=N)` cuts a top-level select's answer
to N rows after its range, as PostgREST does, still reports the full count, and leaves embedded rows
alone. Without it, a test cannot show that a paged read gets past the cap. The default is no cap,
so existing tests are unchanged.

## 4. Database

`backend/database/migrations/2026-12/2026-12-16_tsr_submission_stats.sql`. Run as a plain query on
both databases, with the class's TSR ids in place of the parameter, this body gave the numbers in
D2 and in the checks below:

```sql
CREATE OR REPLACE FUNCTION public.tsr_submission_stats(p_assignment_ids uuid[])
RETURNS TABLE (
  assignment_id      uuid,
  teams_total        integer,
  teams_complete     integer,
  teams_partial      integer,
  students_total     integer,
  students_submitted integer,
  has_responses      boolean
)
LANGUAGE sql STABLE SET search_path = public AS $$
  WITH a AS (
    SELECT id, class_id, coalesce(due_at, now()) AS due_at
    FROM assignments
    WHERE id = ANY (p_assignment_ids) AND assignment_type = 'tsr'
  ),
  members AS (
    -- One row per student per team, from their first join.
    SELECT p.class_id, pm.project_id, pm.user_id, min(pm.created_at) AS joined_at
    FROM projects p
    JOIN project_members pm ON pm.project_id = p.id
    WHERE p.class_id IN (SELECT class_id FROM a) AND pm.user_id IS NOT NULL
    GROUP BY p.class_id, pm.project_id, pm.user_id
  ),
  submitted AS (
    SELECT DISTINCT t.assignment_id, t.project_id, t.evaluator_id
    FROM "TSRs" t
    WHERE t.assignment_id IN (SELECT id FROM a) AND t.evaluator_id IS NOT NULL
  ),
  counted AS (
    -- The members a TSR counts: on the team by its due date, or submitted it.
    SELECT a.id AS aid, m.project_id, (s.evaluator_id IS NOT NULL) AS done
    FROM a
    JOIN members m ON m.class_id = a.class_id
    LEFT JOIN submitted s
      ON s.assignment_id = a.id AND s.project_id = m.project_id AND s.evaluator_id = m.user_id
    WHERE m.joined_at <= a.due_at OR s.evaluator_id IS NOT NULL
  ),
  teams AS (
    SELECT aid, project_id, count(*) AS team_size, count(*) FILTER (WHERE done) AS done
    FROM counted
    GROUP BY aid, project_id
  )
  SELECT a.id,
         count(t.project_id)::int,
         (count(t.project_id) FILTER (WHERE t.done = t.team_size))::int,
         (count(t.project_id) FILTER (WHERE t.done > 0 AND t.done < t.team_size))::int,
         coalesce(sum(t.team_size), 0)::int,
         coalesce(sum(t.done), 0)::int,
         EXISTS (
           SELECT 1 FROM "TSRs" x JOIN projects p ON p.id = x.project_id
           WHERE x.assignment_id = a.id AND p.class_id = a.class_id
         )
  FROM a
  LEFT JOIN teams t ON t.aid = a.id
  GROUP BY a.id, a.class_id;
$$;

REVOKE ALL ON FUNCTION public.tsr_submission_stats(uuid[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.tsr_submission_stats(uuid[]) TO service_role;
```

It reads through indexes that exist on both databases: `idx_tsrs_assignment_id`,
`projects_class_id_idx` and `idx_project_members_project_id`. It changes no table and adds no
index.

**Checks.**

- **DEV, after applying.** The DEV replica class ("CSE 115A — Fall replica") has 2 teams of 5, all
  of whom joined on Nov 12, and sample responses whose text starts with `[sample]`. Expected answers:

  | TSR | Teams | Complete | Partial | Students |
  | --- | --- | --- | --- | --- |
  | 1–4 | 2 | 2 | 0 | 10/10 |
  | 5 | 2 | 2 | 0 | 8/8 (the 2 who didn't submit joined after it was due) |
  | 6, 7 | 2 | 0 | 2 | 8/10 |
  | 8 | 2 | 0 | 1 | 4/10 |

- **PROD, read-only.** Run on 2026-12-16 as a plain `SELECT` (no `CREATE`) for the 2026F CSE115A
  class, this body gave the "roster at its due date" column of D2 for TSRs 1 and 2, and for TSRs
  3–8: 8/13 and 76; 13/8 and 91; 11/10 and 88; 9/12 and 83; 11/10 and 84; 13/8 and 90
  (complete/partial teams of 22, then students submitted of 103). If the body changes, run it again,
  with the maintainer's OK.

## 5. Changes by file

**Backend**

- `database/migrations/2026-12/2026-12-16_tsr_submission_stats.sql` (new): §4.
- `supabase/schema.sql`: the function, once it is applied on DEV.
- `app/core/db.py`: `paged()` and `PAGE_ROWS` (D8). `app/outbox/producing.py` imports them.
- `app/assignments/controller.py`:
  - `_with_instructor_stats` calls `tsr_submission_stats` with the class's TSR ids, alongside the
    feedback reads, in place of its projects and TSRs reads.
  - `_apply_tsr_stats` maps each row onto its assignment as `teams_total`, `teams_complete`,
    `teams_partial`, `students_total`, `students_submitted` and `has_tsr_responses`. A TSR the
    function did not answer for gets zeros and `false`. `teams_submitted` goes.
  - `_tsr_rows_for_assignment` reads through `paged()` (D6).
  - `get_instructor_tsr_overview` embeds `project_members(user_id, created_at)` and applies D2 to
    its missing list (D6).
- `app/classes/controller.py`: `get_class_turn_in_stats` (D5). Its answer keeps its shape.
- `tests/fake_supabase.py`: `max_rows` (D9).
- `docs/agents/backend.md`: "How controllers work" gains the rule this bug teaches: PostgREST
  answers at most 1,000 rows a request and says nothing about the rest, so a read that can pass
  that pages with `app.core.db.paged` or counts in SQL. The outbox's line about `producing.paged`
  points at the new home.

`GET /api/assignments?class_id=` keeps its `{"assignments": [...]}` shape; only the TSR fields
change. None of the touched endpoints answers the old `{"message": …}` shape, so no response moves.
No route is added or changed, so the client methods and the agent catalog stay as they are.

**Frontend**

- `lib/api/types.ts`: `teams_complete`, `teams_partial`, `students_total` and
  `students_submitted` join `teams_total` and `has_tsr_responses` (all optional, instructor only);
  `teams_submitted` goes.
- `features/app/pages/Modules.tsx`: maps them onto each TSR row.
- `features/app/components/Modules/AssignmentList.tsx` and `.scss`: the header totals (D3) and the
  cell (D4). Feedback and interest-form rows render as now.
- `features/app/components/Dashboard/dashboardData.ts`: a TSR row's `submitted` is
  `teams_complete` (D5).
- `features/app/pages/Dashboard.tsx`: "teams submitted" becomes "teams complete" (D5).
- `features/app/components/Stats/AssignmentTurnInRate.tsx`: "Teams Submitted" becomes "Teams
  Complete" (D5, amendment of 2026-12-16).

## 6. Tests

**Backend**

- `_with_instructor_stats` makes one `tsr_submission_stats` call with the class's TSR ids and no
  `TSRs` read, maps every field, gives zeros for a TSR the function skipped, and makes no call for a
  class without TSRs. Pin the round trips with `fake.executes`.
- `get_class_turn_in_stats` takes its counts and rate from the function, and keeps its answer's
  shape and its empty answer.
- The overview, under `FakeSupabase(max_rows=1000)` with 1,200 rows on one TSR, returns every entry
  and reads the TSR rows in two requests.
- The overview's missing list leaves out a member who joined after `due_at` and hasn't submitted,
  and keeps one who joined before it.
- `FakeSupabase(max_rows=...)` cuts a top-level select, reports the full count, and pages with
  `.range()`; embedded rows are not cut.
- The outbox's existing tests pass with `paged()` in its new home.

**Frontend**

- `AssignmentList`:
  - the cell's text, and the bar's segment widths and label;
  - the header totals come from the latest TSR that counts a team;
  - a row whose totals differ shows its own;
  - "No submissions yet", and "—" with no teams;
  - feedback rows unchanged;
  - the narrow layout.
- `dashboardData`: a TSR's `submitted` is `teams_complete`.
- `Dashboard`: the turn-in card reads "teams complete".
- `AssignmentTurnInRate`: the card reads "Teams Complete" (amendment of 2026-12-16).

## 7. Rollout

1. Apply the migration on DEV and run the DEV check (§4).
2. Update `supabase/schema.sql`, and open the pull request into `beta` with the label
   `needs-prod-sql`.
3. With the maintainer's OK, apply the migration on PROD before `beta` is released to `main`: the
   list and the Dashboard call the function. Then remove the label.
4. After the release, check that the 2026F list on PROD matches D2's numbers, and that TSRs 5, 6
   and 8 link to their responses.
5. Delete the `[sample]` rows from the DEV replica class.

## 8. Accepted limits

- **A student who left a team counts for no TSR**, even ones they submitted, because a membership
  leaves no trace once it is deleted. The responses page still shows what they wrote.
- **Teams entered after the fact count only submitters for earlier TSRs.** A class whose teams were
  formed after a TSR was due, like the DEV replica, shows that TSR as complete for every team that
  submitted it, and leaves the rest out of the totals.
- **A TSR row without `assignment_id`** (a legacy week-only row) is not counted, as today.
- **The Dashboard picks its current TSR by the server's date**, as today.

## 9. For the maintainer

- **D2 was the one open decision.** The maintainer chose the roster at each TSR's due date on
  2026-12-16, over today's roster for every TSR (simpler, but it marks late joiners missing). It
  changes TSR 1 and 2 on PROD and the responses page's missing list.
- The calls made here, which you may want to check:
  - the header shows the latest TSR's totals (D3);
  - the student total moves to the header with the team total: you asked about the teams, and the
    students repeat the same way (D3);
  - the bar drops from 5px to the kit's 4px, and keeps the lighter amber (D4);
  - "teams submitted" becomes "teams complete" on the Dashboard (D5);
  - there's no fallback while the function is missing (D7);
  - the test double gains `max_rows` (D9).

## 10. Left to the builder

- The frontend row model for the stats, and the cell's markup and class names.
- Where the header totals are worked out (`Modules.tsx` or `AssignmentList`).
- Test fixtures and file layout.
- The round-trip notes in the touched docstrings.
