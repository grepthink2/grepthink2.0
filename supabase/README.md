# supabase/ — schema snapshot and setup for a fresh database

> **Read this first.** This page mixes two kinds of content. The maintainer steps from
> "Institutions and class creation" down are current. The three sections marked *scheduled for
> removal* below describe the June 2026 database and the old "re-dump and re-apply" model:
> migrations now live in `backend/database/migrations/` (DEPLOY.md, "Database migrations"), the
> browser's table access is described in `AUTH.md` ("The browser has no table access"), and
> `schema.sql` gains each migration's objects once it is applied, as `DEPLOY.md` step 4 ("Database
> migrations") describes. Trust the database and
> `list_migrations`, not the inventory here.

GrepThink uses **two separate Supabase projects**: DEV (`jfbagjjvryqcwxsyeyeg`) and PROD
(`yfezwtoeoexfksvbpxmi`); `scripts/supabase.sh dev|prod` targets each one. These files build a
fresh database from scratch; production never touches the dev DB.

| File | Purpose |
|------|---------|
| `schema.sql` | Public-schema DDL (tables/enums/functions/public triggers) as pg_dump writes it from DEV. Each migration adds only its own objects to it (`DEPLOY.md`, "Database migrations", step 4); never replace it with a whole dump. |
| `auth_glue.sql` | Cross-schema bits a public dump misses: `auth.users` trigger, access-token-hook grants, RLS safety-net, security hardening, and the dashboard checklist. |
| `storage.sql` | Storage buckets (`class`/`profile`/`project`) + their policies (the storage schema isn't in a public dump). |

## RLS posture (important)

> ⚠️ **Scheduled for removal** (proposed 2026-10-17 in the docs-cleanup PR): written before the Realtime `SELECT` policies and the 2026-09-21 lock-down; `AUTH.md`, "The browser has no table access", is the current description. Say so on that PR if anything here is still needed.

RLS is **enabled on every table, with no policies** — and for this app that is
**correct, not a gap**. All table access goes through the FastAPI backend using
the **service-role key** (which bypasses RLS); the browser only ever calls
Supabase **Auth** and **Storage**, never tables directly. RLS-on + no-policies
means the public anon key is default-denied on every table while the backend
still works. The advisor's `rls_enabled_no_policy` (INFO) notices are expected
here — **don't add table policies** unless you later let the browser query
tables directly. Keep RLS ON in prod (verify after building).

## Build order (fresh PROD)

```bash
# 1. supabase/schema.sql is the public schema, kept current per migration (DEPLOY.md,
#    "Database migrations", step 4). Don't overwrite it with a fresh dump of DEV: DEV is
#    shared and holds other branches' unmerged DDL.

# 2. in PROD SQL Editor, run in order: schema.sql → auth_glue.sql → storage.sql
# 3. PROD dashboard steps (auth_glue.sql §5): Custom Access Token hook,
#    Auth Site URL/redirects, Google provider, leaked-password protection
# 4. create a prod instructor + student account (auth is per-project)
```

## Live inventory (verified 2026-06-18 via Supabase MCP — sanity-check the dump)

> ⚠️ **Scheduled for removal** (proposed 2026-10-17 in the docs-cleanup PR): a June 2026 snapshot (22 tables, `class_tas`, `project_ta_assignments`); `schema.sql` now has 35 tables and neither of those. Trust the dump and `list_migrations`. Say so on that PR if anything here is still needed.

**22 tables:** `profiles`, `classes`, `class_enrollments`, `class_tas`,
`roster_entries`, `projects`, `project_members`, `project_join_requests`,
`project_ta_assignments`, `assignments`, `TSRs`, `feedback_submissions`,
`attendance`, `notifications`, `interest_form`, `interest_submissions`,
`interest_team_preferences`, `conversations`, `messages`, `conversation_reads`,
`conversation_deletes`, plus the `v_user_role` view.

**3 enums:** `request_status` (pending/approved/rejected), `term`
(fall/winter/spring/summer), `user_role` (student/teacher/ta/guest — legacy;
note `profiles.role` is a TEXT column CHECK'd to instructor/student instead).

**5 functions / 3 triggers:** `handle_new_user` (→ `on_auth_user_created` on
auth.users), `custom_access_token_hook` (Auth hook), `bump_conversation_last_message`
(→ messages), `profiles_role_sanitizer` (→ profiles), `handle_auth_sync`
(dead — references a non-existent `display_name` column). See `auth_glue.sql`
for the known inconsistencies before mirroring.

**Storage buckets:** `profile`, `project` (public) — recreate in prod.

> If a `db dump` is missing any table above, or you skip `auth_glue.sql`, a
> fresh prod will be subtly broken (most visibly: signups won't create profiles).

## Keeping dev → prod in sync

> ⚠️ **Scheduled for removal** (proposed 2026-10-17 in the docs-cleanup PR): superseded by DEPLOY.md, "Database migrations" (hand-applied SQL under `backend/database/migrations/`). Say so on that PR if anything here is still needed.

Fresh-build model, no auto-migrate: when the dev schema changes, re-run the
`db dump`, re-apply the changed DDL to prod, and update `auth_glue.sql` if any
trigger/function/Auth-hook/bucket changed.

## Institutions and class creation (maintainer steps)

In this order (the SQL files are in `backend/database/migrations/2026-09/`):

1. `2026-09-25_institutions.sql`, then `2026-09-25_seed_istinye.sql`, DEV then PROD, before anyone
   creates a class outside UC Santa Cruz. Until the first file runs, no class can be given a school,
   and that file's one-time backfill labels every existing class UC Santa Cruz; a non-UCSC class
   created before both files have run would be mislabeled the same way, and re-running the backfill
   afterwards is not a fix (see the migration's own header). The backend works on either schema (the
   institutions loader in `app/institutions/controller.py` falls back to "no schools" while the
   table is missing), so both may be applied before or after the per-class-roles release.
2. `2026-09-25_messages_inbox_class_roles.sql` (the inbox's `can_send` now follows shared classes,
   not the account role), DEV then PROD. It is independent of the release and may be applied on
   either side of it, but it must run before the role flip in step 4: until it does, the inbox
   disables the composer of every DM between two instructor accounts, so once Scott is flipped,
   their thread with the UCSC instructor they TA for shows sending disabled, although the backend
   would allow the send.
3. Release beta → main.
4. Only once steps 1–3 are done on PROD: the role flip, `prod/2026-09/2026-09-25_scott_class_creation.sql`
   (below).

- **Add a school:** copy `backend/database/migrations/2026-09/2026-09-25_seed_istinye.sql`, change the name,
  slug (lower-case, hyphens) and base email domains, run it on DEV then PROD. The app shows it within
  about ten minutes: the backend caches the list for five minutes, and browsers keep it for another
  five (`Cache-Control: max-age=300`). An app tab that is already open keeps the list it loaded until
  it is reloaded. Subdomains of a listed domain count automatically — never list a public suffix
  (`edu.tr`, `ac.uk`, `com`, ...) in `email_domains`, since that would make every address under it
  a school email. (The loader also drops a small denylist of two-part public suffixes and any
  domain with no dot, logging an error (so Sentry reports it) rather than failing.)
- **Letting an existing account create classes:** edit and run
  `backend/database/migrations/prod/2026-09/2026-09-25_scott_class_creation.sql` (it flips `student → instructor`
  for one email and refuses to change anything else). Run it only once steps 1–3 above are done on
  PROD. It takes effect within a minute; the user sees "Create Class" after reloading. Their classes
  as a TA or student are unaffected.
- **A school's timezone:** `institutions.timezone` (added by `2026-09-30_institution_timezones.sql`)
  is the IANA zone its dates are in (`America/Los_Angeles`, `Europe/Istanbul`). Set it in the same
  insert when adding a school; a name `zoneinfo` does not know falls back to `America/Los_Angeles`
  and logs an error.

## Email outbox and dispatch schedule (maintainer steps)

Class invites, deadline reminders and message digests are rows in `email_outbox`, one per recipient
(the last two only once their backend settings are on: DEPLOY.md, "Email delivery"; they need no SQL
of their own, only the schedule below to go out on time).
`POST /api/email/dispatch` delivers the due rows, retrying temporary failures for about 14 hours
before giving up and notifying whoever sent the invite. In this order:

1. `2026-09-30_email_outbox.sql` and `2026-09-30_email_preferences.sql`, DEV then PROD, **before**
   the release. The code works without them (it sends invites directly, as before the outbox, and
   treats every email category as on), but until they run scheduled invites keep the old
   mark-sent-then-send path — the bug this fixes. Before releasing, look for stale due jobs, which
   the first dispatch would send however old they are:
   `SELECT id, send_at FROM pending_invites WHERE NOT sent AND NOT cancelled AND send_at < now() - interval '1 hour';`
2. `2026-09-30_institution_timezones.sql`, DEV then PROD, any time.
3. Release beta → main. Until step 5 the API dispatches from inside its own process every few
   seconds (like the old invite poller, but through the outbox, so a failed send is retried).
4. PROD SQL editor: `prod/2026-09/2026-09-30_email_dispatch_cron.sql`, with a new random secret and the API
   URL filled in. It schedules a `pg_net` call to the dispatcher every minute (the secret lives in
   Vault), a nightly job that deletes sent rows older than 90 days, and one that keeps a week of
   pg_cron's own run log (`cron.job_run_details`, which pg_cron never prunes).
5. Vercel, backend project, Production: set `EMAIL_DISPATCH_SECRET` to the same secret and redeploy.
   From then on only the schedule dispatches. Check: `SELECT status_code, created FROM
   net._http_response ORDER BY created DESC LIMIT 5;` shows 200s.

- **Rolling back** to code from before the outbox leaves `pending` and leased `email_outbox` rows
  where they are; they go out once the outbox code is back (nothing reads them in between).
- **Watching the outbox:** `SELECT status, count(*) FROM email_outbox GROUP BY 1;` — rows stuck in
  `pending` with a past `next_attempt_at` mean nothing is dispatching; `failed` rows carry
  `last_error`.
- **Maileroo webhook (bounces and complaints):** in the Maileroo dashboard add a webhook for
  `https://api.grepthink.com/api/email/webhooks/maileroo` with the `failed`, `rejected`,
  `complained` and `delivered` events, then set its secret as `MAILEROO_WEBHOOK_SECRET` in Vercel.
  A bounced address (and a rejected one, when the reason names the recipient) lands in
  `email_suppressions` and is not emailed again. Before turning the webhook on, export Maileroo's
  existing suppression list and insert those addresses (`reason = 'bounced'`, lower-cased) so the
  outbox already knows them — otherwise a cc'd address that Maileroo blocks makes it reject whole
  emails without saying which recipient, and those emails are bounced without suppressing anyone.
  Maileroo retries a webhook 8 times over about 14 hours; events refused for longer are lost.
- **Allowing a suppressed address again:** `DELETE FROM email_suppressions WHERE email = '<address>';`
  (addresses are stored lower-cased).

## Assignment deadlines and events (maintainer steps)

1. `backend/database/migrations/2026-10/2026-10-06_assignment_deadlines_and_events.sql`, DEV then PROD
   (DEV: applied 2026-10-06; PROD: applied 2026-10-09), **before** the release that ships
   deadlines-as-instants (the code reads `due_at` and writes `events` without checking for them), and
   **after** `2026-09-25_institutions.sql` and `2026-09-30_institution_timezones.sql` (its backfill reads
   `institutions.timezone`; PROD had neither as of 2026-10-06). It backfills `due_at` from each class's
   school time zone, adds the TSR `updated_at` trigger and creates `events` (RLS on, no client
   privileges).
2. Release beta → main in the same sitting, then re-run the file once and confirm the Check's
   `stale_due_at` reads 0 (it repairs any assignment created or rescheduled between the two). On that
   re-run `edited_rows` is legitimately above 0 — do not run the file's repair block. Then sign in to the
   released app and submit a TSR; on PROD, `SELECT kind, actor_id FROM events ORDER BY id DESC LIMIT 5;`
   must show the `login` and `tsr_submitted` rows.
3. DEV too: re-run the file once after this change reaches beta. DEV ran the old backend against the
   applied migration from 2026-10-06 until that deploy, so assignments created or rescheduled in between
   hold a NULL or stale `due_at` until the backfill runs again.

## Analytics core (maintainer steps)

1. `backend/database/migrations/2026-10/2026-10-07_analytics.sql`, DEV then PROD (DEV: applied
   2026-10-08; PROD: applied 2026-10-09), **before** the release (until it runs, every analytics card
   reads "This card could not load") and after the deadlines migration above — and this release ships
   only once that deadlines migration is live: every board load now records an event and would log a
   warning on each request without the `events` table. It creates the `analytics_*` functions
   (service_role only), `analytics_daily` (RLS on, no client privileges) and the rollup functions; its
   Check block runs the rollup for yesterday (twice, to prove idempotence) and a snapshot-free backfill
   of the day before. Run those rollup statements once, at apply time: a later re-run overwrites
   yesterday's real nightly board snapshot with the board as it is then (the Check's other queries only
   read).
2. `backend/database/migrations/prod/2026-10/2026-10-07_analytics_cron.sql`, DEV then PROD (DEV: applied
   2026-10-08; PROD: applied 2026-10-09), after step 1. Its first statement is
   `CREATE EXTENSION IF NOT EXISTS pg_cron;`; it then schedules `analytics-rollup` (09:00 UTC:
   yesterday's rollup with the board snapshot), `events-retention` (deletes events older than 365 days)
   and `cron-run-details-retention` (keeps a week of pg_cron's own run log; the email cron file schedules
   the same job). Its Check, `SELECT jobname, schedule, active FROM cron.job ORDER BY jobname;`, lists
   those three jobs as active; on PROD `email-dispatch` and `email-outbox-retention` appear too once the
   email cron file has run.
3. Backfill activity metrics once, DEV then PROD (DEV: done 2026-10-08, 91 days, 2026-07-09 … 2026-10-07;
   PROD: done 2026-10-09, 2026-06-21 … 2026-10-08), from the first class's `start_date` to
   `current_date - 1`, a month at a time to stay under the SQL editor's statement timeout:
   `SELECT analytics_rollup_range('<month start>', '<month end>');` per month. Board snapshots cannot be
   backfilled; they start at go-live. Safe to re-run; a re-run recomputes those days from the current
   tables. The event-derived metrics (`active_users`, `board_views`) read 0 for backfilled days before
   the first event of their kind was recorded: there, 0 means "not recorded yet", not "nobody".
4. Vercel, backend project: set `ANALYTICS_ADMIN_EMAILS` if maintainers should see every institution, and
   redeploy (a changed variable reaches only the next deployment).
5. Verify after the release: `/app/analytics` as an instructor; the morning after,
   `SELECT max(day) FROM analytics_daily;` is yesterday.
6. A missed night (`max(day)` older than yesterday, or a week missing from Trends) is repaired with
   `SELECT analytics_rollup_range('<first missed day>', current_date - 1);` — activity metrics are
   rebuilt; the board snapshots of those days cannot be reconstructed and stay missing.

- **Rolling back:** reverting the release needs no database change (everything here is additive). To
  remove the database side, run the cron file's Undo first (it unschedules `analytics-rollup` and
  `events-retention`; leave `cron-run-details-retention` while the email schedule is live), then the
  migration's Undo. Without the functions the API answers 200 with every card in `failures[]`; dropping
  `analytics_daily` loses the board snapshots for good, so export it first.
