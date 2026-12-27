# Test suite cleanup: stale code out, five rules settled, coverage where it is missing

**Date:** 2026-12-26 · **Status:** agreed with the maintainer on 2026-12-26. Line numbers are from
`origin/beta` at `8e4b1a7d`.

## 1. Why

Codecov puts `beta` at 82.3%: the backend at 90.3%, the frontend at 75.7%. Both suites pass (4,668
backend tests, 4,202 frontend tests), but the numbers hide three problems:

- **Tests for states that can't happen any more.** About 28 backend tests cover a database without the
  email or institutions tables. Other tests keep unused code alive.
- **Tests that pin a rule nobody chose.** The audit found five, and the maintainer settled them on
  2026-12-26 (section 4).
- **Nothing at all on some risky paths:** the ES256 sign-in check, dismissing a join request, ranking
  projects for staffing, and whole screens such as Join Class and Reset Password.

## 2. Goals and non-goals

**Goals**

- Every test left in the suite describes something GrepThink does today.
- The five settled rules hold in the code, with a test for each.
- The uncovered paths that matter are tested, riskiest first, and the coverage floors rise to match.

**Non-goals**

- The style tests and the contrast tests that replace some of them. They go to a separate boxes.dev
  thread (section 7).
- A coverage number for its own sake: no tests for one-line wrappers or for generated files.
- New features, beyond the greyed-out TSR in section 4.4.
- SQL. Nothing here needs a migration.

## 3. Approaches

1. **Clean up, then settle the rules, then add coverage (recommended).** Small pull requests in that
   order. No test is written for code that is about to go, and each rule change is easy to review. The
   coverage number moves late.
2. **Coverage first.** The number rises at once, but some of the new tests would cover the fallbacks and
   routes that this spec deletes.
3. **One branch for everything.** Fewer pull requests, but an authorization change would sit in the same
   diff as thousands of deleted lines.

## 4. The five rules

### 4.1 A dropped student's join requests are always cancelled

When a roster upload drops students, `_remove_dropped_roster_students_from_teams`
(`backend/app/classes/controller.py`) returns early if none of them was on a team, so their pending
requests stay. It will cancel the pending requests and invitations of every dropped student in that
class, whether or not anyone was on a team.

`test_dropped_students_on_no_team_change_nothing` (`test_classes_roster_writes.py:226`) pins the old
behaviour and is rewritten.

### 4.2 A TSR always belongs to an assignment

`POST /api/tsrs` requires `assignment_id` and answers 422 without it. The web app always sends it.

- The path for a TSR without an assignment goes, with its two tests (`test_assignments.py:941` and
  `:1020`).
- The client type and the agent catalog entry change in the same pull request.
- Old rows without an assignment are still read. DEV has 3 of them in 3,711, the newest from
  2026-02-24.

### 4.3 A team admin can't unseat the Product Owner

The maintainer's rule: a team admin may not remove the Product Owner; the class instructor and the
team's `owner` may. An admin can get the same result today in three other ways, so the rule covers all
four:

| Action | Today | After |
| --- | --- | --- |
| Remove the Product Owner from the team | instructor, owner, Product Owner, admin | instructor, owner, the Product Owner leaving |
| Take the Product Owner role away | instructor, owner, Product Owner, admin | instructor, owner, the Product Owner |
| Name someone else while the team has a Product Owner | instructor, owner, Product Owner, admin | instructor, owner, the Product Owner handing it on |
| Make the Product Owner the scrum master, which replaces their role | instructor, owner, Product Owner, admin | instructor, owner, the Product Owner |

An admin can still name a Product Owner when the team has none, and can still remove anyone else.

One shared check in `backend/app/projects/controller.py` decides all four and answers 403 with a fixed
sentence. The screens that offer these actions stop offering them to an admin, and the catalog notes
change. This is an authorization change, so it gets its own review.

### 4.4 A student with no team sees "Join a team first" and a greyed-out TSR

Today an open TSR reads "Closed" for a student with no team. The row will say "Join a team first", and a
greyed-out TSR sits beside the list, so they can see what one asks for:

```
┌ Assignments ─────────────────────────────────────────┐  ┌ What a TSR looks like ───┐
│ Name   Due Date      Status       Actions            │  │ ░ Contributions          │
│ TSR 3  Jan 12, 2027  Not started  Join a team first  │  │ ░ Team Member 1 (you) 25%│
│ TSR 4  Jan 26, 2027  Not started  Opens Jan 20       │  │ ░ Team Member 2       25%│
│                                                      │  │ ░ Team Feedback          │
│                                                      │  │ ░ Team Member 2          │
│                                                      │  │ ░ [ Went well          ] │
│                                                      │  │ ░ [ To improve         ] │
└──────────────────────────────────────────────────────┘  └──────────────────────────┘
```

- There is no button and nothing to open. "Join a team first" is a disabled label, as "Closed" is today.
- The preview is a picture of the form: the contributions of the four sample members of "View class as
  student" (`PREVIEW_MEMBERS` in `TSRS.tsx`), then the feedback card for one of them. Nothing in it can be
  clicked, focused or typed in.
- It shows only to a student with no team in a class that has at least one TSR, and its code loads only
  then. On a phone it goes below the list.
- "Opens Jan 20" stays for a TSR that isn't open yet, and "Closed" for one that has closed.
- A direct link to the TSR says "Join a team first to fill in this TSR", in place of "No project associated
  with this assignment".
- A TA with no team reads "Students only", with no preview.

### 4.5 "Declined your request" opens the Outgoing tab

A `join_rejected` notification opens Home's requests window on **Outgoing**, where the declined request
is. `join_request` still opens **Incoming**.

Both also select the notification's class first, as the roster and late-window notices do. Without that,
a notice about another class opens the wrong list.

## 5. What goes

### 5.1 Missing-table fallbacks

Checked on DEV on 2026-12-26, read-only: `email_outbox`, `email_preferences`, `email_suppressions`,
`pending_invites`, `institutions`, `institutions.timezone` and `claim_email_outbox` all exist, and every
institution has a time zone. The headers of the two migrations say PROD had them applied and verified on
2026-12-15. PROD itself was not queried.

These go, with their tests:

- `MISSING_TABLE_CODES` (`core/db.py`), `OUTBOX_MISSING_CODES`, `OutboxUnavailable` and `deliver_now`
  (`outbox/controller.py`), and every branch that catches them in `outbox/`, `classes/controller.py` and
  `institutions/controller.py`;
- the tolerance for `institutions` without a `timezone` column.

A missing table then fails like any other database error: a 500, reported to Sentry. "No preference row
means the email is on" stays.

### 5.2 Routes nothing calls

| Route | What it returned |
| --- | --- |
| `GET /api/assignments/{assignment_id}/tsrs/about/{evaluatee_id}` | TSR answers about one student |
| `POST /api/staffing/interest` | saved one ranked preference |
| `GET /api/staffing/{class_id}/pref-by-project` | projects with interested students |
| `GET /api/staffing/{class_id}/pref-by-student` | students with their preferences |
| `GET /api/staffing/{class_id}/project-availability` | interest and availability per project |
| `GET /api/stats/usercount` | the public count of accounts |
| `GET /api/tas/projects/{project_id}/review-tas` | a team's final reviewers (POST and DELETE stay) |
| `GET /api/tas/classes/{class_id}/my-role` | the caller's role in a class |

Each goes with its handler, its authorization-policy rows and any helper only it used. Only `my-role` has a
client method (`getMyEnrollmentRole`), and none is in the agent catalog. `UNCALLED` in `backend/scripts/check_api_client.py` ends up empty and stays, so the check still
catches the next one. Tests that call one of these handlers only to look at saved data read the rows
instead.

### 5.3 Other dead code and weak tests

- `frontend/scripts/light-diff.mjs` and its test (1,556 lines together). Nothing runs it.
- `AssistantSuggestionCard`, `StalledFlag`, `UnlinkedPRChip` and `AssistantIcon`. `ReportCheckCard`
  stays: the landing page uses it.
- `canReviewJoinRequests` and `JOIN_REVIEW_ROLES` in the frontend's `utils/joinRequests.ts`.
- Suspected duplicates: `test_messages_pagination.py:38,54` and `test_assignments.py:152`. Each goes only
  if the other test makes every assertion it makes.
- `Dashboard.test.tsx:62` says it counts complete teams, but its mock has no stats. It gets real ones.

### 5.4 Shared test helpers

Helpers copied across files move to one place on each side. Backend: `_profile` (22 files), `_trace` (7),
`refused` (6), `_as` (5), `_fresh_limits` (4), `mail` (4), `outage` (3). Frontend: `Where` (15),
`jsonResponse` (12), `deferred` (10). Copies that differ in behaviour keep their own version.

## 6. Coverage, riskiest first

Tests go through the route or the screen and check what a person or a caller would see.

1. **Sign-in and ownership (backend).** `decode_supabase_jwt` with ES256 keys, both from JWKS and a static
   key: valid, expired, wrong key, wrong algorithm. Dismissing and cancelling join requests and
   invitations, including by someone who may not.
2. **Staffing (backend, 53.7% today).** `project_rank` and its tie-breaks, `get_assignments`, and the
   checks in `submit_form`.
3. **Getting in (frontend).** Join Class, Reset Password, Complete Profile, the sign-up steps, and the
   roster's invite and add-student windows.
4. **TSRs and messages (frontend).** The contributions and scrum master steps, submitting and editing,
   `useConversations` and the message thread.
5. **The remaining 0% screens (frontend).** The interest form, `FinalReviewDetail`, Projects, My Project,
   Browse Projects.
6. **Smaller backend gaps.** `get_my_feedback`, `refresh_pr_states`, `fetch_pr_state`,
   `dismiss_message_notifications`.

Estimate, by Codecov's count: the frontend reaches about 84%, and the backend passes 91% from the deletions
alone.

**Floors.** Each coverage pull request raises the floor on its side to two points under what its own CI
run reports. The backend's can go from 82 to 90 in the first one (the suite measures 91.9% today).

## 7. The style tests and the contrast tests

A separate boxes.dev thread trims the tests that repeat a stylesheet, the exact colour values among them. In
their place it adds a test that measures contrast from the token files, in both themes: 4.5:1 for text, 3:1
for control borders, focus rings, status icons and chart marks.

Five checks fall short today. The test records each at its current ratio, so it can't get worse, and the
colours stay as they are:

| Pair | Ratio | Needs | Theme |
| --- | --- | --- | --- |
| Green text on the page background | 4.23 | 4.5 | light |
| Green text on the soft green fill | 4.34 | 4.5 | light |
| White text on the blue fill (the solid blue badge, a TA meeting's Join button) | 4.29 | 4.5 | both |
| The grey comparison line in charts (the burnup's scope line, the sparkline) | 1.88 | 3 | light |

The thread owns the kit's test files, a few feature test files, `theme-tokens.test.mjs` and the new contrast
test. To avoid conflicts, the frontend helpers in 5.4 wait until its pull request has merged.

## 8. Pull requests, in order

| # | What | Review |
| --- | --- | --- |
| 1 | This spec, dead code (5.3), backend test helpers (5.4) | whole branch |
| 2 | Missing-table fallbacks (5.1) | whole branch |
| 3 | Unused routes (5.2) | whole branch |
| 4 | Dropped students, TSR assignment, Product Owner (4.1 to 4.3) | 4.3 on its own, then the branch |
| 5 | No-team TSR, Outgoing tab (4.4, 4.5) | whole branch |
| 6 | Backend coverage (6.1, 6.2, 6.6), floor raised | whole branch |
| 7 | Frontend helpers, then coverage (6.3 to 6.5), floors raised; two pull requests if it grows | whole branch |

A bug that a new test finds is fixed in the same pull request when the fix is small, and reported to the
maintainer otherwise.

## 9. Not decided

Each is left as it is unless the maintainer says otherwise.

- **Routes that have a client method but no screen.** Staffing auto-assign, the scrum AI draft, the five
  final-review slot routes, and those behind `inviteStudent`, `bulkInviteStudents`, `getDocumentMarkdown`,
  `getMyInterests`, `markNotificationRead` and `updateSprint`. "Delete unused routes" is read here as the
  eight in 5.2.
- **Two more leftovers in sign-up** (`backend/app/auth/views.py`): the fallback for a server with no
  service key (`:141-152`), and the 60-second student-to-instructor correction (`:216-260`), whose own
  comment says to remove it once a migration that is now marked as applied on PROD is there.
- **The five contrast shortfalls in section 7.** Fixing them changes colours people see.
- **What else an admin may do.** An admin can still remove the team's `owner` and delete the whole
  project.

## Amendments

**2026-12-26, section 5.4.** A closer count: `_as` is in 4 files and `_fresh_limits` in 3. `_as` and
`_trace` need no new helper, because `header_for(sub=...)` and `FakeSupabase.trace()` already do the
same. `_profile` has 18 different versions in 22 files, so only the group of four identical ones
merges. The outbox `mail` fixture stays in its files: a test file would have to import it, and ruff
then flags every test that takes it as a redefinition (F811).

**2026-12-26, weak tests (adds to section 5.3).** Tests that repeat a constant, a class name or another
test go, and so do tests that a removed feature is still gone. A test stays when it is the only one to
notice a real mistake, a changed default included. The maintainer accepted two exceptions: wording and
numbers that only ever change on purpose (badge labels, refusal sentences, how long a pause lasts), and
pure looks (a colour, an icon's size). Five tests that check that two sides match now read both files
instead of a typed copy.

**2026-12-26, an older backend (adds to section 5.1).** The web app stops tolerating a backend older
than itself: a field that today's backend always sends is required, and its fallback goes with its test.
A field that can be missing or null for another reason keeps its handling. The cost, which the maintainer
accepted: a page can break if the backend is rolled back to before one of those fields.

**2026-12-26, the landing page (adds to section 7).** Its animation tests wait for pull request 475, then
follow the same rule as the other style tests.
