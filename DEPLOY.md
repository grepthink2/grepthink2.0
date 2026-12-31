# GrepThink 2.0 — Deployment

Production runs on **Vercel** as two projects backed by the **PROD Supabase project**
(`yfezwtoeoexfksvbpxmi`, us-west-1). The earlier VM2 / systemd / nginx runbook was
retired on 2026-06-30 and its scripts removed from the repo; the Docker files
(`docker-compose.yml`, `frontend/Dockerfile` + `nginx.conf`, `backend/Dockerfile`)
remain as an optional self-host fallback.

| Half | Vercel project | Config | Entry point |
|---|---|---|---|
| Frontend | SPA | `frontend/vercel.json` (rewrite everything to `index.html`) | `npm run build` → `dist/` |
| Backend | Python serverless | `backend/vercel.json` (`@vercel/python`) | `backend/api/index.py` → `app.main:app` |

Merging to `main` deploys both projects. Nothing in this repo applies database
changes — see **Database migrations** below.

## Domains and DNS

Cloudflare is the registrar and DNS host for `grepthink.com` and `grepthink2.com`. Vercel does
not hold their DNS, so add records in Cloudflare and not on Vercel's side. Each Vercel project gets
a DNS-only (grey cloud) record that its **Settings → Domains** page names.

`grepthink.com` serves the product:

| Name | Record | Serves |
|---|---|---|
| `grepthink.com` | CNAME to the frontend project's target (Cloudflare flattens it at the apex) | redirects to www |
| `www` | CNAME to the frontend project's `….vercel-dns-017.com` | the web app (canonical) |
| `api` | CNAME to the backend project's `….vercel-dns-017.com` | the API |
| `grepthink.com` | MX to `route1`–`route3.mx.cloudflare.net` | Cloudflare Email Routing (inbound mail, forwarded) |
| `grepthink.com`, `cf2024-1._domainkey`, `_dmarc` | TXT: SPF, DKIM, DMARC (`p=reject`) | Email Routing, and the policy for mail that claims this domain |

`grepthink2.com` is the address the product had until December 2026. Keep the zone and these
records:

| Name | Record | Serves |
|---|---|---|
| `grepthink2.com`, `www` | CNAME to the frontend project's target | redirect to `www.grepthink.com` (set on the frontend project's Domains page) |
| `api` | CNAME to the backend project's `….vercel-dns-017.com` | the API, still: unsubscribe links in emails already sent, calendar subscription links handed out before the move, and a connector or `pg_cron` dispatch job set up with this address all call this host. Never redirect or remove it |
| `_vercel` | TXT `vc-domain-verify=<name>,…`, one per name | Vercel's proof that our team may use it |
| `grepthink2.com`, `maileroo._domainkey`, `mta._domainkey`, `_dmarc` | TXT: SPF, DKIM, DMARC (`p=reject`) | Maileroo email delivery: the app's emails are sent from this domain |
| `tasks` | CNAME, with a `_railway-verify.tasks` TXT | a separate app hosted on Railway |

A domain has one SPF record. If the app's sender moves to `@grepthink.com`, add Maileroo's DKIM
records to that zone and merge its `include:` into the SPF record already there.

To change records from a terminal, use `scripts/cloudflare.sh` (`token` once, then
`<grepthink|grepthink2> verify`, `dns ls`, `dns add`, `dns rm`: the zone comes first, `grepthink` for
`grepthink.com`, which Cloudflare also holds). It needs an account API token with Zone → DNS → Edit and
Zone → Zone → Read on both zones. It won't touch a zone's apex, www or api records, or its email records. A project in
another Vercel account can get its own subdomain from a CNAME plus a `_vercel` TXT for that
name. Never add a TXT verifying the apex, www or api for another account: Vercel can treat
that as a claim on the domain.

## Environment variables

Set these in each Vercel project (Settings → Environment Variables). The full list
with comments is in `.env.example` at the repo root; the same file is what local
development reads (only the repo-root `.env` is read — see `README.md`).

**Backend project**

| Variable | Purpose |
|---|---|
| `SUPABASE_URL` | PROD project URL |
| `SUPABASE_KEY` | anon key (used for the JWKS `apikey` header and as the RLS-bound fallback client) |
| `SUPABASE_SERVICE_ROLE_KEY` | service-role key — the client every table read and write goes through; it bypasses RLS, so all authorization is enforced in the FastAPI controllers |
| `SUPABASE_JWT_SECRET` and/or `SUPABASE_JWK_JSON` | access-token verification (HS256 secret, or the project's JWK for ES256/RS256) |
| `CORS_ORIGINS` | comma-separated frontend origins; `*` is rejected. Unset, the API allows only the localhost dev origins and still starts, so every browser call to it fails CORS (`AUTH.md`, "CORS allowlist") |
| `ENVIRONMENT` | optional; logged at startup, and the environment Sentry tags events with (unset: Vercel's `VERCEL_ENV`) |
| `FRONTEND_URL` | absolute URL used in transactional emails |
| `SMTP_HOST` `SMTP_PORT` `SMTP_USER` `SMTP_PASSWORD` `SMTP_FROM` | email over SMTP (invites, verification codes, contact form); used while `MAILEROO_API_KEY` is unset |
| `MAILEROO_API_KEY` | optional; a Maileroo sending key. Set, every email goes through Maileroo's HTTP API instead of SMTP |
| `EMAIL_FROM` | optional; sender for the HTTP API (`GrepThink <noreply@…>`); falls back to `SMTP_FROM` |
| `EMAIL_DISPATCH_SECRET` | bearer token the `pg_cron` schedule sends to `POST /api/email/dispatch`. Set it only after the schedule exists (see **Email delivery**); while it is unset the API dispatches from inside its own process |
| `EMAIL_DISPATCH_IN_PROCESS` | optional; whether the API may dispatch from inside its own process while `EMAIL_DISPATCH_SECRET` is unset. Default: on only when `VERCEL_ENV=production`, so a local backend or a Preview pointed at a shared database never dispatches it; set `1` locally to test queued invites |
| `EMAIL_DISPATCH_POLL_SECONDS` | optional; that in-process interval (default 5; the old `PENDING_INVITES_POLL_SECONDS` is still read) |
| `EMAIL_DISPATCH_BUDGET_SECONDS` `EMAIL_INLINE_BUDGET_SECONDS` | optional; how long one dispatch run, or one invite request, keeps *starting* sends (default 8 each). A run can last the budget plus one send (up to ~25 s over HTTP, ~90 s over SMTP), so keep that under the backend function's max duration: a run killed mid-send re-sends that email after its 5-minute lease |
| `MAILEROO_API_URL` | optional; the Maileroo API base (default `https://smtp.maileroo.com/api/v2`) |
| `MAILEROO_WEBHOOK_SECRET` | optional; the Maileroo webhook's shared secret (bounces, complaints). Unset, the webhook answers 503 and Maileroo retries |
| `EMAIL_UNSUBSCRIBE_SECRET` | signs unsubscribe links (default: a key derived from `SUPABASE_JWT_SECRET`). Set it on PROD before the first reminder or digest email goes out: changing the key later — or rotating the JWT secret while relying on the default — breaks every link already sent |
| `CALENDAR_FEED_SECRET` | optional; signs calendar subscription links (Settings → Calendar; default: a key derived from `SUPABASE_JWT_SECRET`). Changing it — or rotating the JWT secret while relying on the default — stops every calendar link already handed out, and each person has to create theirs again |
| `EMAIL_DEADLINE_REMINDERS` | optional, default off; `1` turns on the deadline reminders: the dispatch tick emails each student who has not submitted a TSR, feedback form or interest form at 9 AM school time on the day it closes, and before a late window closes. Off again, it queues none and skips any still queued. See **Email delivery** before turning it on |
| `DISCORD_CLIENT_ID` `DISCORD_CLIENT_SECRET` | optional; the Discord application's client id and secret (see **Discord**). With either unset there is no Discord: no line for it on a team's page, and its routes answer 404 |
| `CHAT_STATE_SECRET` | optional; one key for every chat service: signs the `state` of an install (which names its service), which lives ten minutes (default: a key derived from `SUPABASE_JWT_SECRET`). Changing it only fails the installs in progress |
| `CHAT_REMINDERS` | optional, default none; the chat services whose reminders are posted to connected channels, separated by commas (`discord`). For one taken out again, the dispatch tick plans and posts none, and what is still queued is dropped as its window passes. See **Discord** before turning it on |
| `EMAIL_MESSAGE_DIGESTS` | optional, default off; `1` turns on the unread message digests: at most one a day to someone whose unread messages have waited over an hour, between 8 AM and 9 PM their time. Off again, as above |
| `PUBLIC_API_URL` | this API's public URL (`https://api.grepthink.com`), for the one-click `List-Unsubscribe` header and the scrum board MCP connector's address (`<url>/mcp`). **Required for the connector:** without it `/mcp` answers 503 on Vercel. Must be the same host as the frontend's `VITE_API_URL`, which the board's "Connect an AI assistant" note shows. The connector issues its own tokens: keep Supabase's OAuth server (Authentication → OAuth server) **off** on DEV and PROD; a token it issued could change a student's password through Supabase Auth |
| `SENTRY_DSN` | optional; turns on error reporting to Sentry (see **Error tracking**). Unset means off |
| `SENTRY_TRACES_SAMPLE_RATE` | optional, default off; a number from 0 to 1: the share of API requests whose traces (the request's duration, and one span per Supabase call) go to Sentry, for the Orpheus dashboard. Unset, blank or anything else: off. Needs `SENTRY_DSN`. Suggested `0.2` on Production; see **Error tracking** |
| `ANALYTICS_ADMIN_EMAILS` | optional; comma-separated emails that may view every institution's analytics (`/app/analytics`), matched case-insensitively against the login email in the user's token (not a verified school email). Instructors see the institutions of the classes they created regardless. Blank by default. The allowlist relies on Supabase email confirmation staying ON ("Email confirmation" below): with it off, a signup or an email change can claim a listed address that has no account yet (see `AUTH.md`). List only addresses that already have accounts |
| `GITHUB_TOKEN` | optional; a fine-grained token from the `grepthink2` account, limited to `grepthink2.0`, with Issues read and write, Pull requests read and Metadata read. The issue form (`POST /api/issues`) files reports with it, and the scrum board reads pull-request state with it (such a token also reads every public repository). Unset: issue reports arrive by email only, and PR reads are anonymous (60 an hour, shared across Vercel's egress). The backend reads it at start, so a new value needs a redeploy |
| `GITHUB_ISSUES_REPO` | optional; the `owner/name` the issue form files into (default `grepthink2/grepthink2.0`). Reports carry the labels `from-web` and `needs-triage`, which must exist there |
| `GITLAB_UCSC_TOKEN` | optional; a `git.ucsc.edu` token with `read_api`. The scrum board reads a linked merge request's state with it when the team has not added a token of its own. Unset: those reads are anonymous, so a merge request in a private project shows no state |
| `AI_BASE_URL` `AI_API_KEY` | optional; an OpenAI-compatible endpoint (e.g. Cloudflare Workers AI's `…/accounts/<id>/ai/v1`) and its key. With both set, the scrum board can draft stories and tasks (`ai_enabled` in the board's payload). With either unset, drafting is off and its route answers 503 |
| `AI_MODEL` | optional; the model drafting asks for (default `@cf/meta/llama-3.1-8b-instruct`) |
| `TSR_TEXT_CHECKS` | optional, default off; `1` lets Clef 2 on Cloudflare Workers AI read close calls between two TSR answers about the same person, for the staff's TSR pages. It also needs `AI_API_KEY`, and `AI_BASE_URL` must be Cloudflare's `https://api.cloudflare.com/client/v4/accounts/<id>/ai/v1`: with another provider, or without a key, it stays off. **It sends student feedback to Cloudflare:** the two texts and which question they answer, with the team's names, links, emails, handles and commit hashes replaced, and no id, percentage, team or class name. A nickname, or someone outside the team, is sent as written. Nothing is stored or logged but counts, timings and status codes. It shares the account's daily free allowance with the scrum board's drafts. **Leave it off until its 70% cut-off is confirmed on new pairs** ([the design](docs/superpowers/specs/2026-12-22-tsr-view-design.md), section 13) |

**Frontend project**

| Variable | Purpose |
|---|---|
| `VITE_SUPABASE_URL` | same PROD project as the backend |
| `VITE_SUPABASE_ANON_KEY` | anon key (public — it ships in the bundle) |
| `VITE_API_URL` | backend project origin (`https://api.grepthink.com`); must also appear in the backend's `CORS_ORIGINS` |

Only `VITE_`-prefixed variables reach the browser bundle. Never add
`SUPABASE_SERVICE_ROLE_KEY` or `SUPABASE_JWT_SECRET` to the **frontend** project.

To check what a project has, without values, or to act on a deployment, use the project's
Vercel CLI profile (`docs/agents/release-and-ops.md` explains it):

```bash
scripts/vercel.sh backend env ls production      # variable names per environment
scripts/vercel.sh backend logs <deployment-url>  # a deployment's runtime logs
scripts/vercel.sh backend rollback               # instant rollback; `frontend` likewise
```

## Supabase dashboard (once per project)

`supabase/auth_glue.sql` §5 lists the dashboard steps a schema dump cannot capture:
the custom access-token hook, Auth **Site URL / redirect URLs** pointing at the Vercel
frontend domain, the Google provider, leaked-password protection, and the storage
buckets from `supabase/storage.sql`. A new public table needs no extra step: the
`rls_auto_enable` event trigger (`2026-09/2026-09-20_rls_auto_enable_guard.sql`, on DEV and PROD)
turns RLS on for each table as it is created. To confirm it for one table, run
`SELECT relrowsecurity FROM pg_class WHERE oid = 'public.<table>'::regclass;` read-only, as
**Checking a file, read-only** (below) describes. Do not re-run `supabase/auth_glue.sql` for
this: §4 alters `public.handle_auth_sync()`, which `2026-09-20_schema_cleanup.sql`
dropped, so the file now fails partway.

### Email confirmation

Supabase Auth's **Confirm email** setting (Authentication → Sign In / Providers → Email) is on,
on DEV and on PROD, and stays on: a password sign-up proves the person owns the address before
it becomes their login email, their `profiles.email` and, for a school address, their
`edu_email` (`AUTH.md`, "Password sign-up and email confirmation"). With it on, `signUp` returns
no session: SignUp shows "Check your email", and the link finishes the account on any device.

**Templates.** Each project's "Confirm signup" template is
`supabase/email-templates/confirm-signup.html`, whose link is
`{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=email` (`AuthConfirm.tsx`, any
browser). Supabase's default, `{{ .ConfirmationURL }}`, still finishes the account but only in
the browser that signed up (a PKCE link, back through `/auth/callback?source=signup`). "Reset
Password" and "Change Email Address" take the other files of that folder; its `README.md` gives
each subject.

**Switching it on** (the first time, or after it was turned off), DEV first:

1. On DEV: paste `confirm-signup.html` into "Confirm signup", set the auth email limit
   (Authentication → Rate Limits; it counts every auth email together), then turn **Confirm
   email** on. Sign up with a fresh address, open the link in a different browser, and finish on
   `/complete-profile`; repeat with a school address and check the school email is filled in.
2. On PROD, only once the release that carries the "Check your email" panel is live there: check
   that no account has an unconfirmed email (`auth.users.email_confirmed_at` is set for every
   row), paste the template, set the limit, turn **Confirm email** on, and do one real sign-up.

Set each project's auth email limit before the start of term: DEV's is 30 an hour, and a class
signing up at once needs more, within what the SMTP provider allows.

**Before a class signs up together.** Campus Wi-Fi can put 70 to 100 students behind one network
address, and Supabase counts most of its limits by address. On PROD, raise these first
(Authentication → Rate Limits):

| Setting | Default | For the class |
| --- | --- | --- |
| Rate limit for sending emails (whole project, per hour) | 30 | 300 |
| Rate limit for sign-ups … (per address, 5 minutes) | 30 | 900 |
| Rate limit for token verifications (per address, 5 minutes) | 30 | 900 |
| Rate limit for sign-ins … and token refreshes (per address, 5 minutes) | 150 | 900 |

- Each per-address limit also lets at most 30 through at the same instant, whatever the setting.
  With 900, 100 people arriving within 30 seconds all get in.
- Maileroo has an hourly limit of its own, shown in its dashboard. It has to be at least as high as
  the emails setting.
- Ask students to use **Sign Up with Google** with their school account. It needs no confirmation
  email, so only the last row applies.
- Put the per-address numbers back afterwards: they also slow down password guessing.

**Password length.** Supabase's minimum password length is 6 on both projects; SignUp asks for 8
(`SignUp.tsx`). The two differ on purpose for now: the server's 6 is the only rule Supabase
enforces, wherever a password is set.

## Database migrations

`backend/database/migrations/<YYYY-MM>/*.sql` (and the PROD-only `prod/<YYYY-MM>/*.sql`) are **staged scripts, not auto-applied
migrations**. Merging a migration changes nothing in the database. Before deploying
code that depends on a schema change:

1. Apply the file to the DEV project (`jfbagjjvryqcwxsyeyeg`) and run the app
   against it (`npm --prefix frontend run dev` + `backend/run.py`).
2. Apply the same file to PROD **before** the merge that deploys the code
   (expand/contract: additive changes first, drops only after the old code is gone).
3. Verify with a `SELECT` (or the Supabase advisors for index/RLS changes) and
   record the date in the migration's header comment.
4. Add this migration's objects to `supabase/schema.sql`, and nothing else. DEV is shared, so
   a full dump also carries other branches' DDL that has not merged. Dump DEV's public schema to
   a file outside the repo, from the repo root:
   `scripts/supabase.sh dev db dump --linked --schema public -f <absolute path outside the repo>`.
   From it, copy into `schema.sql` only the statements for what this migration adds or changes
   (its tables, columns, constraints, indexes, functions, triggers, row security and grants),
   exactly as pg_dump writes them and where pg_dump puts them, and leave the dump's other
   differences out. Always run the CLI through `scripts/supabase.sh` and never `supabase login`;
   `docs/agents/release-and-ops.md` explains why.

**Through the Supabase connector.** An agent with the Supabase MCP connector can do steps 1–3
on DEV, and on PROD only when the maintainer asks for that call. `apply_migration` also records
the file in the project's migration history, which the SQL editor does not, and `execute_sql`
runs the verification. A file that wraps several steps in its own `BEGIN … COMMIT` is safest
pasted whole into the SQL editor.

**The headers are the record.** Where a file has run is written on the `Applied:` line of its own header
(`Applied: DEV <date> (…)   PROD <date> (…)`) and nowhere else: whoever applies a file, or finds it already
applied, updates that line. What may still be due on PROD:

```bash
grep -rlE 'PROD (— pending|____-)' backend/database/migrations
```

Write a file that has not run on PROD as `PROD — pending`, never as a bare `PROD —` or with no `Applied:` line:
the grep finds only those two spellings. Every hit was checked against PROD on 2026-12-24 and its header
corrected. One item is open, on DEV and PROD: dropping the old four-argument `scrum_fill_board`, which no code
calls (the statement is in `2026-11/2026-11-05_scrum_import.sql`'s header). DEV also still has the two
`time_estimate` columns that `2026-10/2026-10-16_task_estimate_hours_contract.sql` drops.

**Checking a file, read-only.** Never run a migration to see whether it is there, and never write to check one.
Write one `SELECT` for what the file adds and run it on that environment, through
`scripts/supabase.sh dev|prod db query --linked -f <absolute path>` or the SQL editor: a column in
`information_schema.columns`, a table with `to_regclass('public.<table>')`, a function with
`to_regproc('public.<name>')` (NULL as well when the name is overloaded; `to_regprocedure` takes the argument
types), an index in `pg_indexes`, a scheduled job in `cron.job`, and for a data fix the rows it wrote. Such a check
shows what exists, not that a function's body matches the file. A PROD read needs the maintainer's go-ahead.
Record what it found on the `Applied:` line, for example `PROD — applied, verified 2026-11-19 (catalog check)`.

Also for PROD, outside SQL:
- **`PUBLIC_API_URL`** on the backend project must be the API's host with no path (`https://api.grepthink.com`),
  the same host as the frontend's `VITE_API_URL`. It is the MCP connector's OAuth issuer, and without it `/mcp`
  answers 503.
- **Supabase's own OAuth server** stays off (Authentication → OAuth Server). The connector issues its own tokens;
  a Supabase-issued one would carry the student's whole account. Turn it off on DEV too: it was switched on there
  during the connector's work.

After each file: verify with the `SELECT` in its header (or the advisors), record the date in its header,
add its objects to `supabase/schema.sql` (step 4 above), and remove the `needs-prod-sql` label from the PR that added it once all of its
files are applied.

PROD is on Supabase's free plan: there are **no backups** and an idle project pauses. Take a
dump before any PROD schema change. It needs Docker (Colima works), and the folder must stay
outside the repo because the dump holds student data:

```bash
D=~/grepthink-backups/prod-$(date +%F); mkdir -p "$D" && chmod 700 "$D"
scripts/supabase.sh prod db dump --linked --role-only -f "$D/roles.sql"
scripts/supabase.sh prod db dump --linked -f "$D/schema.sql"
scripts/supabase.sh prod db dump --linked --data-only --use-copy -f "$D/data.sql"
```

The data dump covers `public`, `auth` (users, identities) and `storage` metadata, not the stored
files. To restore, load roles, then schema, then data, as in Supabase's "Backup and restore
using the CLI" guide. [#192](https://github.com/grepthink2/grepthink2.0/issues/192) covers the
free plan and the rest of the deployment gaps (no staging; CI on `main` and the branch rulesets
landed in October 2026).

## Email delivery

Invites, deadline reminders and message digests go through an outbox (`app/outbox/`): the request
that decides to send an email (or, for a scheduled invite, a reminder or a digest, a producer the
dispatcher runs first) writes one `email_outbox` row per recipient, and
`POST /api/email/dispatch` delivers the due rows — rendering them, sending through Maileroo
(HTTP API when `MAILEROO_API_KEY` is set, SMTP otherwise), and retrying temporary failures with
backoff for about 14 hours. When it gives up, the row is `failed`, the error is logged (a Sentry
issue), and the instructor who sent the invite gets an in-app notification. An invite request
also tries to send its own rows before it answers, so most invites still go out at once.
Verification codes and the contact form send directly: the user is waiting for them.

The dispatcher runs on a schedule, not inside the API process (Vercel pauses instances between
requests). Setting it up, in order — the SQL steps are in `supabase/README.md`, "Email outbox and
dispatch schedule":

1. Apply `2026-09-30_email_outbox.sql` and `2026-09-30_email_preferences.sql` (DEV, then PROD).
2. Deploy. With `EMAIL_DISPATCH_SECRET` unset, each API instance dispatches every few seconds
   from inside its process, as the old invite poller did (now with retries).
3. Run `backend/database/migrations/prod/2026-09/2026-09-30_email_dispatch_cron.sql` on PROD: `pg_cron`
   calls the dispatcher every minute through `pg_net`, with the secret kept in Vault.
4. Set `EMAIL_DISPATCH_SECRET` (the same value) in the backend project and redeploy. The
   in-process loop stops; the schedule is the only dispatcher. Before this step, check the backend
   function's max duration (Vercel project settings; `backend/vercel.json` does not pin it) is at
   least the dispatch budget plus one send — see the budget row above.

**After any change to the email provider settings** (`MAILEROO_API_KEY`, `EMAIL_FROM`,
`SMTP_*`): make sure the sender's domain is verified in Maileroo, then send one real email and
check it arrives — e.g. the contact form addressed to yourself. The outbox pauses (without losing
anything) when the provider refuses the credentials or the sender, but Maileroo's HTTP API may
answer an unverified sender with a plain 400, which the outbox cannot tell from a bad address:
every queued email would fail permanently and each instructor would be notified.

Optional, any time: `MAILEROO_API_KEY` (+ `EMAIL_FROM`), the Maileroo webhook
(`/api/email/webhooks/maileroo` + `MAILEROO_WEBHOOK_SECRET`) so bounced and complained addresses
stop being emailed, and `PUBLIC_API_URL` for one-click unsubscribe headers. Users turn reminder
and digest emails on or off in Settings → Email; invites cannot be turned off.

**Deadline reminders and message digests** (`app/outbox/reminders.py`, `app/outbox/digests.py`) are
off until `EMAIL_DEADLINE_REMINDERS` or `EMAIL_MESSAGE_DIGESTS` is set to `1` on the backend project
(and a redeploy); they need no SQL. Settings → Email stops saying "coming soon" for a category once its
setting is on. Before turning either on in PROD:

1. The `pg_cron` schedule runs (step 3 above) and `EMAIL_DISPATCH_SECRET` is set: the producers run on
   the dispatch tick, and the in-process loop runs only while a request keeps an instance awake, so
   without the schedule a 9 AM reminder goes whenever the next request comes.
2. `EMAIL_UNSUBSCRIBE_SECRET` and `PUBLIC_API_URL` are set: every one of these emails carries an
   unsubscribe link and a one-click `List-Unsubscribe` header.
3. The frontend that serves `/email/mark@2x.png`, `/app/settings/email` and `/app/assignments/<id>`
   (with its `GET /api/assignments/{id}`) is live.
4. The mail provider's plan covers the volume. Everyone is opted in until they switch a category off:
   a reminder is one email per student per open item per day it closes (a weekly TSR is about one a
   week per student), and a digest at most one a day per person with unread messages. The first digest
   run after turning it on emails everyone with messages unread in the last 7 days.
5. A 9 AM burst can wait in the queue. The claim is first in, first out, and each reminder that sends
   makes 10 database requests in 4 round trips besides the send (each other row of its batch 3), so a
   200-student class's reminders take about 10 to 20 one-minute ticks to go out, and scheduled invites
   and retries queued behind them wait as long. Invites a request sends itself are not held.

Neither goes out between 9 PM and 8 AM in the school's zone. Each reminder or digest re-checks itself
when it is sent (submitted since, read since, the deadline moved or less than two hours away, the
student dropped or the class marked complete), so a backlog never sends something stale; a reminder held
into the night waits for 8 AM. To stop them at once, turn the setting off: what is still queued is
skipped ("turned off"). Watch them with `SELECT kind, status, last_error, count(*) FROM email_outbox
WHERE kind IN ('deadline_reminder', 'message_digest') GROUP BY 1, 2, 3;` — a student's several reminders
of one run go out as one email, so the others read `skipped` with `sent with <row id>`, and rows read
`pending` with `waiting for <row id>` or `quiet hours` while they wait.

## Discord

A team connects one channel of its own Discord server from the team's page and gets its reminders there
(`app/chat/`, `docs/agents/chat.md`). Each environment needs a Discord application of its own,
created by hand:

1. Apply `backend/database/migrations/2026-12/2026-12-27_chat_connections.sql` (DEV, then PROD). It
   renames the tables of `2026-12-10_discord_connections.sql` and keeps their rows, or creates the new
   ones where there are none. The release before it reads the old names, so apply it and release back to
   back: in between, the Discord routes answer a database error and the tick posts nothing. In the same
   step set the renamed settings and delete the old ones, which nothing reads any more:
   `DISCORD_REMINDERS=1` becomes `CHAT_REMINDERS=discord`, and `DISCORD_STATE_SECRET` becomes
   `CHAT_STATE_SECRET`.
2. In Discord's developer portal, create an application. Under **OAuth2**, add the redirect address
   `<FRONTEND_URL>/app/discord/callback`, exactly as the backend's `FRONTEND_URL` spells it (on PROD
   the canonical `www` host, since the apex redirects there; `http://localhost:5173/app/discord/callback`
   for a local backend). It needs no bot, and no privileged intent. The install asks for the scopes
   `webhook.incoming applications.commands`.
3. Set `DISCORD_CLIENT_ID` and `DISCORD_CLIENT_SECRET` on the backend project and redeploy. `FRONTEND_URL`
   must be the address of step 2: the backend builds the redirect address from it (from the first
   `CORS_ORIGINS` entry when it is unset), and Discord refuses one that differs by a character. The
   card now shows on a team's page for its members, who can connect a channel and send the test message.
4. Turn the reminders on with `CHAT_REMINDERS=discord` only once the `pg_cron` dispatch schedule runs and
   `EMAIL_DISPATCH_SECRET` is set (**Email delivery**, steps 3 and 4). The reminders are planned and
   posted on the dispatch tick: an hour-before reminder has an hour to go out, and without the schedule
   the in-process loop runs only while a request keeps an instance awake, so a reminder would go
   whenever the next request came, or not at all. The card says "Reminders are not being sent yet."
   until the setting names Discord.

To stop the posts at once, take `discord` out of `CHAT_REMINDERS`. Watch them with `SELECT provider,
kind, status, last_error, count(*) FROM chat_posts GROUP BY 1, 2, 3, 4;` (`skipped` rows say why: `toggle_off`,
`changed`, `expired`, `class_closed`, `not_connected`, `connection_broken`), and broken connections with
`SELECT project_id, provider, broken_at FROM chat_connections WHERE state = 'broken';`. Never select
`webhook_secret` into a log, a ticket or a chat: whoever holds it can post to that team's channel.

## Error tracking (Sentry)

Optional: with `SENTRY_DSN` unset nothing is initialised, so local development, the
tests and any deployment without it behave as before. With it set, `app/core/sentry.py`:

- sends **error events**, and traces only when `SENTRY_TRACES_SAMPLE_RATE` is set
  (**Traces**, below). Profiling and release-health sessions stay off. Unhandled
  exceptions, 5xx responses (including database failures) and anything logged at `ERROR`
  become events.
- tags every event with an `environment` (`ENVIRONMENT`, else Vercel's `VERCEL_ENV`, so
  `production` or `preview`) and a `release`, the deployed commit (`VERCEL_GIT_COMMIT_SHA`;
  keep "Automatically expose System Environment Variables" on in the Vercel project).
- never collects request bodies or local variables, and scrubs each event before it
  leaves the function: cookies, query strings and every request header except a few
  harmless ones (`Authorization`, `Cookie`, `apikey`, `X-Forwarded-For`, and Vercel's
  IP-location and OIDC-token headers are all filtered); the values of credential-like
  environment variables (any name containing `KEY`, `SECRET`, `TOKEN`, `PASSWORD`, `DSN`,
  ...); and anything shaped like an email address, IPv4 address, JWT or provider token.
- delivers events before the response goes out. Vercel can freeze the function as soon
  as a response is done (its legacy Lambda handler returns once it has read the body),
  which would strand events the SDK's background thread has not sent yet, so the
  catch-all 500 handler and `SentryFlushMiddleware` hold the response until delivery:
  at most 2 s, and only on requests that captured something.

Sentry's own alert rules do the paging: email on a new issue and on an error spike.

**Traces.** With `SENTRY_TRACES_SAMPLE_RATE` set to a number above 0, that share of the
requests is traced, for the Orpheus dashboard's request counts and durations:

- Only requests that match an API route. `/health` (the uptime probe), CORS preflights,
  unmatched paths, wrong methods and the scrum board connector's paths (`/mcp` and its OAuth
  endpoints) are never traced.
- Each traced request is one root span named by its route template
  (`/api/projects/{project_id}`), with the method in `http.request.method`, plus one child
  span per Supabase call.
- Spans are scrubbed like events: the same header allowlist (`X-Forwarded-For`, `Referer`,
  `baggage` and the rest show `[Filtered]`), no query strings or fragments, no client
  address, no user details but the id.
- An incoming `sentry-trace` / `baggage` header continues a trace only when its baggage
  carries this Sentry organization's id; any other header neither starts nor samples a
  trace. The web client sends none.
- A traced response's last bytes wait until its spans are delivered, at most 2 s.
  **Added delay on Vercel: not measured yet** (see **Measuring the added delay**).
  Untraced requests are not delayed.
- Quota: spans count against the Sentry organization's monthly span quota (5M on the
  free plan, shared with its other projects), about one span per request plus one per
  Supabase call. Check usage during the first week, and lower the rate if it nears the
  quota.

**Checking delivery on a preview deployment.** Preview deployments get no environment
variables today, so the app cannot even start there. For the check:

1. Scope `SENTRY_DSN` to Preview as well as Production, and give Preview the **dev**
   project's `SUPABASE_URL` and `SUPABASE_KEY`. To check traces as well, scope
   `SENTRY_TRACES_SAMPLE_RATE=1` to Preview.
2. On a throwaway branch, add a temporary route that refuses to fail in production:

   ```python
   @app.get("/__sentry-check")
   def sentry_check():
       if os.environ.get("VERCEL_ENV") == "production":
           raise HTTPException(status_code=404)
       raise RuntimeError("Sentry delivery check")
   ```

3. Push the branch, and open `<preview URL>/__sentry-check?email=someone%40example.com`
   while signed in to Vercel. Expect the fixed 500 body.
4. In Sentry, the issue `RuntimeError: Sentry delivery check` appears within seconds with
   environment `preview`, handled `no`, and the preview's commit SHA as its release. The
   event's request has no query string, and `Cookie` (Vercel's sign-in cookie) and
   `X-Forwarded-For` show `[Filtered]`.
5. For traces, open `<preview URL>/api/institutions?email=someone%40example.com` while
   signed in to Vercel.
6. In Sentry, Explore → Traces, environment `preview`: a root span `/api/institutions`
   with `http.request.method` `GET` and child spans for its calls to the dev Supabase
   project. Its `url.full` has no query string, `X-Forwarded-For` shows `[Filtered]`, and
   neither `someone` nor `example.com` appears anywhere.
7. Delete the branch, and remove the Preview-scoped variables if you do not want them.

**Measuring the added delay.** With `SENTRY_TRACES_SAMPLE_RATE=1` on a deployment, time
20 requests to one traced route (the browser's network panel while signed in, or
`curl -s -o /dev/null -w '%{time_total}\n' <url>`). Set the rate to 0, redeploy, and
repeat. The difference of the two medians is the delay traces add; write it into
**Traces** above.

## Known serverless caveats

- **Rate limiting** (`slowapi`) keeps counters in process memory, so on Vercel each instance
  counts separately; a shared store (e.g. Upstash) is the fix. A signed-in route counts per person
  and a public one per address, because a campus network can be one address. The address should be
  the visitor's, not the proxy's: Vercel's Python runtime starts uvicorn with proxy headers on
  (tested locally with the same settings, not on the live site).
- **Background work** does not survive on Vercel: an instance is paused between requests,
  so anything left running after a response can stall mid-way. Email is therefore
  delivered by a scheduled request (see **Email delivery**), not by a task in the process.

## Docker fallback (self-host)

```bash
cp .env.example .env   # fill in values
docker compose up --build
# frontend on :3000 (nginx proxies /api to the backend), backend on :5001
```

The backend container reads the whole `.env`. The frontend image gets only `VITE_SUPABASE_URL` and
`VITE_SUPABASE_ANON_KEY` from it, as build args that `docker-compose.yml` passes (its build context is
`frontend/`, and `frontend/.dockerignore` keeps any `.env` out), so rebuild it after changing either. It builds on Node 24, like CI.
Nothing in CI builds these files: check a change to them with a local `docker compose build`.

## Smoke test after a deploy

```bash
curl -s https://<backend-domain>/health            # {"status":"healthy","service":"backend"}
curl -s -o /dev/null -w '%{http_code}\n' https://<frontend-domain>/   # 200
```

Then sign in on the frontend and open a class: the request to
`/api/classes` must return 200 with the class list (a 401 means the frontend and
backend point at different Supabase projects).

Email: send yourself a message through the contact form and check it arrives (this also
proves the SMTP certificate check and the provider credentials work). Once the dispatch
schedule is on, `SELECT status_code, created FROM net._http_response ORDER BY created DESC
LIMIT 3;` on PROD shows 200s, and `SELECT status, count(*) FROM email_outbox GROUP BY 1;`
has no growing `pending` backlog.
