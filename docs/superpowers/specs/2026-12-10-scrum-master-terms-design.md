# Scrum master terms: the right person answers a TSR's Scrum Master step, and a nudge to rotate

**Date:** 2026-12-10 · **Status:** draft for the maintainer, on branch `feat/scrum-master-terms`

## 1. Why

A team's scrum master changes only by hand (Edit Project → Team, `POST
/api/projects/{id}/assign-scrum-master`). The app keeps no record of who held the role before, so
everything that asks "who is the scrum master?" reads today's role:

- **The TSR form** shows the Scrum Master step to whoever holds the role now
  (`TSRS.tsx`, `project_role === 'scrum master'`). After a rotation, the outgoing scrum master loses
  the step for the TSR they still owe, and the incoming one is asked about a week they did not run.
- **The staff TSR view** badges today's scrum master on every past TSR (`TSRView.tsx`).
- **`POST /api/tsrs`** accepts Scrum Master answers from anyone, and checks neither the submitter
  nor the person reviewed against the team: only that the submitter is enrolled in the class.
  `PATCH /api/assignments/{id}/tsrs/{tsr_id}` accepts Scrum Master answers from the TSR's
  evaluator whatever their role.
- **`GET /api/tsrs/{project_id}`** (and `/submitted`, `/received`) let today's scrum master, or a
  project admin, read every TSR on the team for every week: each teammate's contribution
  percentages and what they wrote about each other. Nothing in the app calls them.

And nothing prompts a team to rotate the role when a sprint ends.

## 2. What

### Goals

- The app records each scrum master's **term** on a team: who, from when, until when.
- **A TSR's scrum master** is decided by those terms (§3, D2). That person, and only that person,
  answers the TSR's Scrum Master step, keeps it after handing the role on, and is badged in the
  staff view.
- `POST /api/tsrs` refuses a submitter or a reviewed person who is not on the team, and Scrum
  Master answers from anyone but the TSR's scrum master. The edit route refuses those answers too.
- A student reads only the TSRs they submitted. The three unused read routes are deleted.
- When a new sprint starts and the team still has the scrum master it had before the last one
  ended, the people who can change the role get one bell notification for that sprint.

### Non-goals

- Rotating the role automatically. The rotation stays manual; the app only reminds.
- Emailing the nudge. It is a bell notification only.
- Showing the history of scrum masters anywhere in the UI.
- Changing who may assign the role (the class instructor, or a team owner, Product Owner or
  admin).
- Requiring `assignment_id` on `POST /api/tsrs`. A TSR without one is invisible to every screen
  (all reads go by assignment), so it changes no grade.
- Moving `POST /api/tsrs`'s `{"tsr": …}` answer: it carries no `message`, so the style guide's
  move-on-touch rule does not apply.

## 3. Decisions

**D1. Terms are a table that a trigger on `project_members` keeps.** The role is written from at
least six places: the assign and remove routes, the first member to join a team with no scrum
master, the instructor adding a member, and two staffing paths. A trigger records every one of
them, and any added later, with no change to Python. The table mirrors `project_members` and never
refuses a write: no unique index on open terms, and the trigger skips a row whose `user_id` or
`project_id` is null (both columns are nullable).

**D2. A TSR's scrum master is whoever held the role when the TSR opened.** "Opened" is the start
of the assignment's `open_date` in the school's zone (`deadlines.opens_at`, as the submission
window uses). In order:

1. The term that covers that moment (`started_at <= opens < ended_at`, an open term counting as
   still running). If two do, which can happen only if the role was ever held twice at once, the
   one that started last.
2. If none, the first term that starts after it opened and before it closed (`accept_until`, else
   `due_at`): a team that had no scrum master when the TSR opened and got one while it was open.
3. If the assignment has no `open_date` (none on DEV), whoever holds the role now.
4. Otherwise nobody, and nobody sees the Scrum Master step.

So after a rotation the outgoing scrum master keeps the step for the TSR that was open when they
handed it on, and the incoming one starts with the next TSR. One pure function holds this rule
(`app/tsr/scrum_master.py`, `tsr_scrum_master(terms, opens, closes)`), and every caller below uses
it.

**D3. `POST /api/tsrs` checks the team.** The submitter must be a member of the project (403, the
`authz.NOT_PROJECT_MEMBER` detail) and so must the person reviewed (400 `"That person is not on
this team"`; a self-review is still allowed). Scrum Master fields that are present (not `null`)
need the submitter to be the TSR's scrum master (403 `"Only this TSR's scrum master can answer
the Scrum Master step"`). A request without an `assignment_id` has no window to open, so it is
treated like rule 3: only the current holder may send those fields. The membership read runs side by side with the enrollment and assignment
reads, so the route keeps its number of waves.

Accepted cost: a student moved to another team cannot submit for the old one. The class instructor
can still edit their rows.

**D4. The edit route checks Scrum Master answers too.** In `update_tsr_entry`, an evaluator who
sends any Scrum Master field must be the TSR's scrum master (the same 403). The class instructor
is exempt, as for the window. The terms come embedded in the TSR read it already makes, so the
route keeps its three round trips.

**D5. The form learns the TSR's scrum master from the assignment.** `GET
/api/assignments/{id}` already lists, for a TSR, the caller's teams (`{id, name, submitted}`); each
team gains `scrum_master_id` (D2's answer, or `null`). The terms come embedded in the teams read it
makes today, so it gains no round trip. `AssignmentDetail` passes it to `TSRS`, which shows the
Scrum Master step, and sends its fields, when `scrum_master_id` is the signed-in user, instead of
reading the live role.

**D6. The staff view badges the TSR's scrum master.** `GET /api/assignments/{id}/tsr-overview`
already lists the visible projects as `{id, name}`; each gains `scrum_master_id`, from terms
embedded in its projects read. `TSRView` badges that person and stops reading roles from the
members list (which it still loads for names).

**D7. Students read only their own TSRs.** A scrum master's step is their own judgment of each
teammate, which needs nothing anyone else wrote, and TSRs hold candid feedback about teammates,
the scrum master included. So no role grants a student another's TSRs. The three routes that did
are unused and are deleted:

- `GET /api/tsrs/{project_id}`, `/{project_id}/submitted`, `/{project_id}/received`: their url
  lines, views, and the controller functions `view_tsrs`, `get_tsrs_submitted_by` and
  `get_tsrs_received_by`, with any helper left unused (`_enrich_tsrs`, `_get_project_role`,
  `TSR_FIELDS`);
- the client method `getProjectTsrs` (no callers) and its line in `apiFacade.test.ts`;
- their two `SERVER_ONLY` entries in `backend/scripts/check_api_client.py`, and the README's
  "Submit and list TSRs by project", which becomes "Submit a TSR".

The instructor and TAs keep their views (`tsr-overview`, `tsrs/about/{evaluatee_id}`), and a
student keeps `GET /api/assignments/{id}/tsrs`, which returns only their own rows.

**D8. The rotation nudge is a bell notification made when notifications are read.** It follows
the roster reminder's pattern: `list_notifications` runs
`ensure_scrum_master_rotation_notifications(user_id)` on the first page, after the two reminders it
runs today. That needs no scheduler, and a nudge clears itself once the role changes.

- **Recipients.** The team's owner, Product Owner and admins, who can change the role. For a team
  with none of them, the class instructor.
- **When it is due**, for a team, in the school's zone:
  - one of the team's sprints is active today (`sprint_status`), call it A, and it is not the
    team's first: some sprint ended before A started, the latest of them is P;
  - the team has at least two members and a scrum master;
  - the current scrum master's term started before the start of P's last day: a hand-over on
    the sprint's last day, at its review, counts as a rotation.

  Any sprint of the team counts, made by the class schedule or by hand. A team with no active
  sprint, and a schedule's first sprint, get nothing, so neither does the time after the last
  sprint.
- **Once per sprint.** A user gets one nudge per team and sprint: none is written if they already
  have a `scrum_master_rotation` notification for that team created on or after A's first day, read
  or not. Reading it dismisses it for that sprint.
- **It clears itself.** When a team's nudge is no longer due (the role changed, the sprint ended,
  the user no longer manages the team), the user's unread nudges for that team are marked read.
  When nothing changed, nothing is written, so the realtime refetch loop the roster reminder
  guards against cannot start.
- **What it says.** Type `scrum_master_rotation`, `entity_type` `project`, `entity_id` the
  project, with `class_id` and `project_id` set. Title: "Rotate your scrum master?". Body: "{P's
  name} of {team} has ended and the team still has the same scrum master. If you rotate the role,
  pick the next one in Edit Project → Team." No person's name, so it needs no profile read. The
  web client labels the type "Scrum master" and opens the project, like other project
  notifications.
- **Cost.** An account that manages no team and owns no class pays one wave of two reads: its
  managing memberships, and its classes (the second read is the roster reminder's; the plan
  decides whether to share it). Sprints, terms and member counts come embedded. Tests pin the
  budget.

## 4. Database

One migration, `backend/database/migrations/2026-12/2026-12-10_scrum_master_terms.sql`:

```sql
create table if not exists public.scrum_master_terms (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on update cascade on delete cascade,
  user_id uuid not null references public.profiles(id) on update cascade on delete cascade,
  started_at timestamptz not null default now(),
  ended_at timestamptz,
  constraint scrum_master_terms_order check (ended_at is null or ended_at >= started_at)
);
create index if not exists scrum_master_terms_project_idx
  on public.scrum_master_terms (project_id, started_at);
alter table public.scrum_master_terms enable row level security;
-- No policies and no grants: the backend reads it with the service role.

create or replace function public.trg_project_members_scrum_master_terms()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  -- A term ends when its holder stops being the scrum master or leaves the team.
  if tg_op in ('UPDATE', 'DELETE') and old.role = 'scrum master'
     and old.project_id is not null and old.user_id is not null
     and (tg_op = 'DELETE'
          or new.role is distinct from 'scrum master'
          or new.project_id is distinct from old.project_id
          or new.user_id is distinct from old.user_id) then
    update scrum_master_terms set ended_at = now()
     where project_id = old.project_id and user_id = old.user_id and ended_at is null;
  end if;
  -- A term starts when someone becomes the scrum master.
  if tg_op in ('INSERT', 'UPDATE') and new.role = 'scrum master'
     and new.project_id is not null and new.user_id is not null
     and (tg_op = 'INSERT'
          or old.role is distinct from 'scrum master'
          or new.project_id is distinct from old.project_id
          or new.user_id is distinct from old.user_id) then
    insert into scrum_master_terms (project_id, user_id) values (new.project_id, new.user_id);
  end if;
  return null;
end $$;

drop trigger if exists project_members_scrum_master_terms on public.project_members;
create trigger project_members_scrum_master_terms
  after insert or update of role, project_id, user_id or delete on public.project_members
  for each row execute function public.trg_project_members_scrum_master_terms();

-- Today's scrum masters, from when they joined the team (when they took the role is not known).
insert into public.scrum_master_terms (project_id, user_id, started_at)
select m.project_id, m.user_id, m.created_at
  from public.project_members m
 where m.role = 'scrum master' and m.project_id is not null and m.user_id is not null
   and not exists (select 1 from public.scrum_master_terms t
                    where t.project_id = m.project_id and t.user_id = m.user_id
                      and t.ended_at is null);
```

The migration is safe to run twice. `supabase/schema.sql` is updated once it is applied on DEV.

To check on DEV, inside a transaction that rolls back: adding a scrum master opens a term;
`assign-scrum-master`'s demote-then-promote closes one and opens another; removing the member
closes theirs; deleting a project (which cascades to both tables) succeeds. The fake client runs
no triggers, so backend tests seed `scrum_master_terms` rows directly.

## 5. Changes by file

**Backend**

- `app/tsr/scrum_master.py` (new): `tsr_scrum_master(terms, opens, closes)` (D2), and the embed
  string the callers use to read terms (`scrum_master_terms(user_id, started_at, ended_at)`).
- `app/tsr/controller.py`: `create_tsr` gains the D3 checks; the three read functions and their
  helpers go (D7).
- `app/tsr/url.py`, `app/tsr/views.py`: only the POST route stays.
- `app/assignments/controller.py`: `update_tsr_entry` (D4), `get_assignment` (D5),
  `get_instructor_tsr_overview` (D6).
- `app/notifications/controller.py`: the `scrum_master_rotation` type, the ensure helper and its
  dismissal (D8), called from `list_notifications`.
- `scripts/check_api_client.py`, `README.md` (D7).

**Frontend**

- `lib/api/types.ts`: `scrum_master_id` on the assignment's teams and the overview's projects; the
  notification type.
- `lib/api/projects.ts`, `lib/__tests__/apiFacade.test.ts`: `getProjectTsrs` goes.
- `features/app/pages/AssignmentDetail.tsx`, `TSRS/TSRS.tsx`, `TSRS/tsrsTypes.ts`: the form's
  Scrum Master step follows `scrum_master_id` (D5).
- `TSRS/TSRView.tsx`: the badge follows the overview (D6).
- `features/notifications/notificationsModel.ts`: the new type's label, icon and route.

**Agent catalog**: `submit_tsr`'s note names the new 400 and 403s; `get_assignment`'s note says
each team carries `scrum_master_id`; `view_tsr_overview` says each project does. No route is added.

## 6. Tests

- **The rule**: the holder at opening; a term ending exactly at opening does not count; no holder
  at opening, then a term starting while open; one starting after close does not count; no
  `open_date` gives the current holder; overlapping terms pick the latest start; no terms give
  `null`.
- **`POST /api/tsrs`**: a submitter off the team (403), a reviewed person off the team (400), a
  self-review (accepted), Scrum Master answers from a non-holder (403), from the outgoing scrum
  master after a rotation (accepted), from the incoming one on the older TSR (403), none from
  a non-holder (accepted), and the round-trip budget.
- **The edit route**: an evaluator's Scrum Master answers follow the rule; the instructor's are
  accepted whatever the terms; still three round trips.
- **Reads**: `get_assignment`'s teams and the overview's projects carry the rule's answer, with no
  extra round trip. The three deleted routes answer 404 or 405.
- **The nudge**: due and written once; not rewritten when unchanged; not written again once read;
  cleared when the role changes, when the sprint ends, and when the user stops managing the team;
  nothing for a schedule's first sprint, a one-member team or a team with no scrum master; the
  instructor only for a team with no owner, Product Owner or admin; the round-trip budget for a
  student who manages nothing.
- **Frontend**: the form shows the Scrum Master step only to the TSR's scrum master, including the
  outgoing one after a rotation; the staff view badges the overview's `scrum_master_id`; the
  notification opens the project.

## 7. Rollout

1. Apply the migration on DEV and run the §4 checks there.
2. Update `supabase/schema.sql`; open the pull request into `beta` with the label
   `needs-prod-sql`.
3. Apply the migration on PROD before `beta` is released to `main` (the code reads the new table),
   then remove the label.

## 8. Accepted limits

- **History before the migration is unknown.** Backfilled terms start when each scrum master
  joined the team, so a TSR from before a rotation that happened before the migration still names
  today's scrum master, as it does now.
- **A rotation before a TSR opens moves its step.** If the role changes on the morning a TSR opens,
  the new holder answers it, even if the old one ran the week it covers. The instructor can edit.
- **The nudge appears when the bell is read.** A user who opens no page while the sprint is active
  never sees it. It is not emailed.

## 9. Amendments

**2026-12-10, while planning the implementation.**

- **D3, the membership read.** `POST /api/tsrs` reads the project, the enrollment and the
  assignment one after another, so there were no side-by-side reads to join. The team's members
  and scrum master terms come embedded in the project read instead, and the route keeps its six
  requests.
- **D7, the check script.** The deleted routes' entries in `backend/scripts/check_api_client.py`
  are in `UNCALLED`, not `SERVER_ONLY`. `GET /api/tsrs/{project_id}` is in neither list, because
  `getProjectTsrs` called it.
- **D8, the cost.** The nudge also reads the user's own rotation nudges, to send one per sprint and
  to clear them. So its wave holds three reads:
  - the classes the user created, which is the roster reminder's read, shared and as light as
    today;
  - the teams they manage;
  - their nudges.

  A student's first page costs seven requests instead of five, in the same number of waves. The
  teams of the classes a user created are read after that wave, and only when there are some.
  Nothing the nudge reads can fail the list, the new table included.

**2026-12-10, after the branch review.**

- **D8, when it is due.** A hand-over counts as a rotation from the start of P's middle day (its
  first day plus half its length, rounded down), not from the start of its last day. Class sprints
  run Monday to Sunday and reviews fall on weekdays, so the last-day rule nudged teams that had
  rotated at their review. A hand-over in P's first half still gets the nudge: that holder ran P.
- **D8, once per sprint.** Two tabs that reconnect together can each write the same nudge. When a
  team has more than one nudge from its current sprint, the next check deletes all but one (a read
  one if there is one, else the oldest), as the profile reminder does with its duplicates.
- **D8, the cost.** The classes read gains `end_date`. The teams of a class the user created are
  read only until the class's last sprint week is over (`latest_sprint_end` of its `end_date`, in
  the school's zone), so an instructor's first page stops growing with every past term. A class with
  no end date is always read.
- **D8, recipients: unchanged, and an accepted limit.** In a class whose teams the instructor
  staffs, no team has an owner, Product Owner or admin, so the instructor gets one nudge per team at
  each sprint boundary, and the bell does not fold them. They stay one per team: only the
  instructor can change those teams' scrum masters, and each row opens its team.
- **The form, against an older backend.** When the backend does not say who a TSR's scrum master is
  (one deployed before this change), the form falls back to today's role, as it did before; `null`
  still means the team had none.
