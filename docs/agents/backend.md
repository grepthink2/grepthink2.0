# Backend: rules and gotchas

Read this before changing anything under `backend/`. The root [AGENTS.md](../../AGENTS.md) holds the rules for every change; `backend/STYLE_GUIDE.md` covers code style and the response format, `backend/README.md` the tests.

## How controllers work

- **Data access (backend).** Controllers take the client from `app.core.db.get_client()` and
  authorize with `app.core.authz`. Every `.execute()` is a network round trip, so batch:
  embed related rows over foreign keys (`projects(class_id, classes(created_by))`, with
  `!fk_name` hints where a table has several FKs to one target), use `.in_()` instead of
  per-row loops, run independent reads with `fan_out({...})`, and validate everything in
  memory before one bulk `insert` / `upsert` / `delete`. Tests pin a round-trip budget with
  `FakeSupabase.executes`. `backend/STYLE_GUIDE.md` has the details.
- **PostgREST answers at most 1,000 rows a request**, and says nothing about the rest. A read
  that can pass that pages with `app.core.db.paged` (counted, and read to the last counted row)
  or counts in SQL behind `.rpc()`. In a test, `FakeSupabase(max_rows=...)` shows the cap.
- **Errors.** Raise `HTTPException` with a fixed `detail`; a failed database request raises
  `DatabaseError` (503 unavailable, 409 conflict, 500 read or write failure, each with a `code`),
  and `app/core/errors.py` logs anything else uncaught and answers
  `{"detail": "Internal server error", "code": "internal_error"}`. Cloudflare's 52x statuses count
  as unavailable, and `app.core.db` sends a table read that never reached the database once more
  (never a write or an `.rpc()`). In the web client a failed
  call throws `ApiError` (status, detail and the backend's `code`), and a 401 signs the user out
  locally.

## Authorization and data safety

- **`service_client` bypasses RLS.** Controllers query Postgres with the service
  role, so Row-Level Security does **not** protect you (RLS is on for every table, and most
  have no policies). A missing membership/ownership check in a controller is an
  IDOR — authorization correctness is 100% in Python. Verify access on every read/write.
- **The browser gets no table access, by grant as well as by policy.** `anon` holds nothing in
  `public`; `authenticated` holds `SELECT` on the Realtime tables only, and new tables start with
  no client privileges (`2026-09-21_lock_down_direct_table_access.sql`). Never add a write policy
  or a `GRANT` for those roles to make something work: route it through the backend. A table the
  browser must read over Realtime needs a `SELECT` policy scoped by `auth.uid()` **and**
  `GRANT SELECT … TO authenticated`.
- **Identity columns are never taken from a request body.** `profiles.email`, `profiles.edu_email`
  and `profiles.role` decide whose roster row and whose privileges an account gets. The email
  comes from the verified token, `edu_email` is written only by `verify_edu_email` (or from the
  token's address when it is a school email — `.edu`, or an institution's `email_domains`;
  `app/institutions/controller.py` `is_school_email` — not just `.edu`), and the role is written
  once by `create_user`. A login email change goes through Supabase Auth (Settings → Change),
  and `GET /api/profiles/me` re-mirrors the token's email afterwards. See `AUTH.md`.
- **Match identifiers with `eq`, not `ilike`.** `%` and `_` are wildcards: an `ilike` on a join
  code once let `%` join any class. Validate the shape first, then match exactly.
- **A team admin can't unseat the Product Owner.** Removing them, taking the role away, naming someone else
  and making them scrum master are for the class instructor, the team's `owner` and the Product Owner:
  `_protect_product_owner` in `app/projects/controller.py`. An admin still names one when the team has
  none. A class TA can still replace the role, by making the Product Owner an admin (`assign_admin`).
- **Who reads TSR responses is one rule.** `_tsr_overview_scope` in `app/assignments/controller.py`
  decides it for an assignment's overview (`GET /api/assignments/{id}/tsr-overview`), one team's TSRs
  (`GET /api/projects/{id}/tsrs`) and the check of answers (`POST /api/assignments/{id}/tsr-text-checks`):
  the class instructor for every team, a class TA for the teams whose `assigned_ta_id` they are. It
  answers `None` for "every team" and a set for a TA, and an empty set refuses nobody: a route about one
  team refuses when the team is not in it. The overview and the check authorize on the same rows
  (`_read_tsr_responses`), and the overview and the team's route build a team's part of a TSR with the
  same helpers (`_due_and_missing`, `_named_by_name`, `_team_scrum_master`, `_serialize_tsr_entry`), so
  both give the same part. `_latest_tsr_rows` does not look at the assignment: group rows of several
  TSRs by `assignment_id` first.
- **A student's answer leaves the server for a model in one place only,** `app/assignments/text_checks.py`,
  and only with `TSR_TEXT_CHECKS` on, a key, and Cloudflare's address in `AI_BASE_URL`. What may leave:
  the two texts of a pair and the question, after `masked` has replaced links, emails, @handles, commit
  hashes and every name on the team (and of whoever wrote or got one of its answers). What may not: an
  id, a percentage, a team or class name, or a text that has not been through `masked`, which is why
  `ask` takes the names and masks the texts itself. Nothing is stored, and the log gets counts, timings
  and status codes. It answers for every failure with "no answer", never an error.
- **Secrets stay server-side.** `.env` lives at the repo root (see `.env.example`), and Vite
  exposes only `VITE_*` (`envPrefix`). Never widen that prefix: the same file holds
  `SUPABASE_SERVICE_ROLE_KEY` and `SUPABASE_JWT_SECRET`.

## Routes, SQL and derived data

- **Routes are defined by each feature's `url.py`** (and the OpenAPI schema it produces at
  `/openapi.json`; the `/docs` and `/redoc` pages are blank in a browser, because the API's
  `default-src 'none'` CSP in `app/middleware/security.py` blocks the scripts they load).
  The web client (`lib/api/<domain>.ts`) and the agent catalog follow it, and both are
  hand-maintained, so they can drift. Confirm a route exists before adding or calling a client
  method, and add the method to the matching domain file (`lib/api.ts` spreads them all into
  `api`; `apiFacade.test.ts` fails if two domains share a method name).
  `backend/scripts/check_api_client.py` (run by pytest and as its own CI step) fails when a
  request in `frontend/src` or an action in `grepthink-actions.json` matches no route, or when
  a route has no caller there and no reason in its `SERVER_ONLY` list.
- **Never depend on unapplied SQL.** Migrations in `backend/database/migrations/` are
  applied by hand, dev first and then prod; merging does not apply them. Code must work on
  the schema that is live, and an upsert needs a unique constraint that already exists.
- **`projects.progress_unit` decides how a board counts progress.** `points` is a project from before
  2026-12 and behaves as it always did. `hours` is every project created since
  (`projects.controller.create_project` writes it): its progress figures count the estimated hours of
  done tasks, its burnup opens in hours, and a task needs `estimate_hours` to be anywhere but To do.
  That rule lives in `scrum.controller.move_task` and `update_task` (409 `task_needs_hours`) and in the
  connector's `_Checker`; any new writer of `tasks.status` must keep it. The web client reads the unit
  from the board payload (`project.progress_unit`).
- **Rows from the old GrepThink say so in their id.** Its finished classes, their teams and their people
  were imported with ids in `01d01d01-…` (then `0001` for a person, `0002` for a class). Two places know
  that form: `app.core.imported.is_imported(id)` and the SQL function `is_imported(uuid)`. Ask them,
  never read an id yourself. Such a person has no account and no email, so nobody signs in as them,
  nothing is sent to them and they can't be messaged (`person.can_message`, contacts and search follow
  that); such a class is `complete`, is in no analytics, and counts towards PostgREST's 1,000 rows.
- **`projects.num_members` is derived.** After any `project_members` write call
  `projects.controller.recount_num_members(client, project_ids)`; never read-modify-write it.
- **A roster upload replaces sections, not the class.** `classes/roster_sections.py` is the one place that
  works out what an upload inserts, deletes and keeps, for the upload and for its preview (`POST …/roster/preview`). Whatever
  writes `roster_entries` keeps its rule that a student active in one section has no `dropped` row in
  another: the reminders and the teams read `status = 'dropped'` alone.
- **`scrum_master_terms` has one writer.** Only the trigger `project_members_scrum_master_terms`
  on `project_members` (function `trg_project_members_scrum_master_terms`) writes it: a term opens
  when someone becomes a team's scrum master and closes when they stop or leave the team. Python
  only reads it, embedded under `projects` (`app.tsr.scrum_master.TERMS_EMBED`). A TSR's scrum master (who answers its Scrum
  Master step, and whom the staff view badges) comes from the terms through
  `app/tsr/scrum_master.py` (`tsr_scrum_master`), never from the live `project_members.role`: the
  role moves on, and the TSR keeps whoever held it when it opened. The fake client runs no
  triggers, so tests seed terms directly.

## Packages

- **Edit the `.in` files, never the `.txt` ones.** `requirements.in` and `requirements-dev.in` name what
  the app and its tools use; `requirements.txt` and `requirements-dev.txt` are compiled from them and pin
  every package an install brings. CI, the Dockerfile, Vercel and the boxes install the `.txt` files, so
  keep their names. After an edit, run the two commands at the top of `requirements.in`, in that order,
  from `backend/`. Copy them from there: the ones uv writes into the `.txt` files have lost the quotes
  around `7 days`.
- **Compile onto the committed files.** uv keeps the pins it finds in them, so only what you changed
  moves. To raise a package that only other packages bring, add `--upgrade-package <name>` to both.
- **Name what the app imports.** A package another one requires at an exact version (`postgrest` by
  `supabase`, `mcp-types` by `mcp`) goes in without a pin: with two, Dependabot, which raises one pin at a
  time, could raise neither.
- **A release waits seven days,** in Dependabot (`cooldown`) and in the commands (`--exclude-newer`). CI
  compiles again and fails on a younger pin, a security fix's included. When one cannot wait, a person
  adds `--exclude-newer-package "<name>=<date>"` to the commands in `requirements.in` and `test.yml`, and
  takes it out a week later.
- **CI also checks that every pin has a ready-made build for an Apple-silicon Mac.**

## Platform

- **`backend/api/index.py` is the Vercel entrypoint.** It only re-exports `app`; keep the
  `__all__`, which stops ruff deleting the import as unused. Keep tool settings out of a
  `backend/pyproject.toml`: Vercel reads that file as a dependency source, and deployments
  install from `requirements.txt`.
- **Sentry scrubs by name and by shape.** With `SENTRY_DSN` set, `app/core/sentry.py` filters,
  in error events and in trace spans alike, the values of env vars whose names look like
  credentials (`KEY`, `SECRET`, `TOKEN`, `PASSWORD`, ...) and anything shaped like an email, IP
  address, JWT or provider token, the token in a calendar feed's path and a chat service's webhook
  address (`app.chat.providers.redact`). Name new credentials that way, and keep names, grades and
  review text out of exception and log messages, and out of span names: nothing can recognise
  those.
- **A request's log lines carry its id, and no log holds an address we request.** `app/__init__.py`
  sets the `httpx` and `httpx2` loggers to WARNING: at INFO they log each address, which can hold an
  email or a webhook's token. Our own calls use `httpx2`; the database stays on `httpx`, which
  supabase-py is built on, and neither library's errors are caught by the other's classes.
  `RequestLogMiddleware` (`app/middleware/request_log.py`) starts the request's id (Vercel's
  `x-vercel-id`, or a new one), answers it as `X-Request-Id`, and logs one line when the request ends;
  `app/core/request_context.py` holds the id and the user, and adds the id to Sentry and to every
  line that reaches the root logger (uvicorn's own loggers, under Docker and `run.py`, do not). Work in a thread pool of your own carries it only if you pass the context on, as `fan_out`
  does. The user is noted where `verify_supabase_token` runs, so the scrum board connector's requests
  (`/mcp`, its own tokens) have a line without a user and leave no record. The middleware is given to `TracedFastAPI`, not to `add_middleware`, because the answer to an
  unhandled error is sent outside every added one.
- **A refused or failed request by a signed-in user is a `request_failed` event,** at most 30 a minute
  for each user in each server process. Not recorded: 401, and `EXPECTED` in
  `app/middleware/request_log.py`, the refusals the web app meets with nothing wrong. A new route the
  web app calls expecting a refusal belongs in that list; give the refusal a `code` (`AppError`) when
  the route has another with the same status. Tests leave the record out unless marked
  `records_refusals`.
- **Traces are opt-in and delivered before the response completes.** `SENTRY_TRACES_SAMPLE_RATE`
  samples requests that match a FastAPI route (never `/health`, preflights, unmatched paths or the
  connector's `MCP_PATHS`). The sampler reads the routes from the app, and `TracedFastAPI` holds a
  traced response's last bytes until its spans reach Sentry, so `app` in `app/main.py` stays a
  `TracedFastAPI`.
- **Rate limiting** (slowapi) is per route: `@limiter.limit(...)` (+ a `request: Request` param)
  sits on the auth routes, contact, the issue form, `GET /api/institutions`, message sending, the
  `/api/email` dispatch, webhook and unsubscribe routes, the scrum board's PR refresh and AI drafts,
  analytics, the search index, a document's save and finalize, a form's draft, publish, discard, create and
  delete, saving a review form's answers, a custom assignment's submission, a person's profile, the
  calendar feed, the check of TSR answers, and starting or finishing a chat install and its test
  message. The scrum board's, the search index's, the documents', the forms', the profile's, the TSR check's and
  team chat's limits are per signed-in user, each with a key of its own
  (`key_func=_scrum_rate_key` in `app/scrum/views.py`, `_search_rate_key` in `app/search/views.py`,
  `_assignments_rate_key` in `app/assignments/views.py`,
  `_documents_rate_key` in `app/documents/views.py`, `_profiles_rate_key` in `app/profiles/views.py`,
  `_forms_rate_key` in `app/forms/views.py`, `_chat_rate_key` in `app/chat/views.py`), and the calendar feed's
  per link, by a hash of its token under one shared scope (`_feed_rate_key` in
  `app/calendar_feed/views.py`; slowapi's default scope is the path, which holds the token, and a
  key by the user the token names would let a forged token spend a classmate's bucket).
  `login-check`, `create-user`, message sending and analytics use the shared key,
  `person_or_address` in `app/limiter.py`: the user id that `verify_supabase_token` puts on
  `request.state.user_id`, or the address when nobody is signed in. **The rule: a signed-in route
  counts per person, a public one per address,** because a campus network can put a whole class
  behind one address. A new signed-in limit passes `key_func=person_or_address`. By address means
  the visitor's: Vercel's Python runtime starts uvicorn with proxy headers on, so
  `request.client.host` should be the visitor's address and not the proxy's (tested locally with
  the same settings, not on the live site). A refusal answers 429 with a `detail`,
  `code: "rate_limited"` and `Retry-After: 60` (`app/core/errors.py`). Add a limit to any new public
  or abuse-prone endpoint.
- **`classes.course_code` is the code that joins a class**, the instructor's "Access Code". It is
  not a label: a class is called by its `name` ("CSE 115A"). Never show `course_code` as the class's
  name, and send it only where joining is the point.
- **Email goes through the outbox.** Queue an email with `app.outbox.controller.enqueue`
  (one row per recipient, a `kind` registered in `app/outbox/kinds.py`, a `dedupe_key` when the
  producer may run twice) instead of sending from a request or a background task: Vercel pauses
  an instance between requests, so a send started inside one can be cut off and lost. Only interactive
  emails the user is waiting for (verification codes, the contact and issue forms) call
  `app.utils.email.send_email` directly. Reminder/digest kinds need a preference `category`.
- **Scheduled email comes from producers on the dispatch tick.** `outbox.controller._producers()`
  runs the invite jobs, then the deadline reminders (`app/outbox/reminders.py`) and the message
  digests (`app/outbox/digests.py`) before each tick delivers. The last two do nothing while their
  setting is off (`EMAIL_DEADLINE_REMINDERS`, `EMAIL_MESSAGE_DIGESTS`, both off by default) and run at
  most every 5 minutes per process (`producing.due_to_run`). A producer pages a read that is not
  bounded by one class or one person (`app.core.db.paged`: counted, and read to the last counted row,
  whatever PostgREST's row cap), and
  dedupes by key, so running twice queues nothing twice; it also remembers in the process what it has
  dealt with lately (`producing.memo`), so most runs are one or two reads. A kind's
  `refresh(client, row)` runs just before the send and answers the payload to render now, a
  `Skip(reason)`, or a `Wait(until, reason)` (back to `pending`, its attempt not spent): a reminder
  drops what was submitted since or is less than two hours from closing, a digest is built again,
  both hold off at night (8 AM to 9 PM only, `producing.is_daytime`), and both skip everything once
  their setting is off. A payload holds what the template shows, nothing more; `refresh` finds the
  assignment or conversation from the item's link (`producing.id_from_link`). Who gets one: a reminder
  goes only to an active class's students (never a TA or the instructor, nor a student the roster
  marks dropped, who keeps their enrollment) who have not submitted; a digest only lists
  conversations its reader still belongs to and has neither read nor hidden since their newest
  message (`last_message_at`, as the inbox counts); both re-check that when sent.
- **The dispatch tick also runs team chat's reminders.** `dispatch_tick` calls `app.chat.tick.run`
  first, before the email producers and inside its own `try`: it posts the reminders that are due to
  each team's channel (at most 10 messages), then plans the next ones from the schedule (5 minutes
  after the last run that got through every class), in at most 2 seconds in all, and its counts
  (`chat_planned`, `chat_posted`) join the tick's answer. It does nothing while no service is both
  configured and named in `CHAT_REMINDERS`, and its failure never stops email. Details:
  `docs/agents/chat.md`.
- **Every email is rendered by `app.emails`.** `render_email(name, data, recipient_email=...)` returns
  the subject, the plain text and the HTML from a Jinja2 template pair in `app/emails/templates/`
  (`<name>.txt` holds the subject, the preheader, the footer's reason line and the text; `<name>.html`
  the body, built from the macros in `_parts.html` inside `_layout.html`). Never write an email's HTML
  in Python. To add one: the template pair, an entry in `catalog.py` (its required and optional data
  keys), sample cases in `samples.json`, and `python -m app.emails.previews --write`, which commits
  its renders for the Design System's Email cards (`frontend/design-system/emails/`) and writes
  Supabase's templates (`supabase/email-templates/`, pasted into each dashboard by the maintainer).
  The rules the tests hold every sample to:
  - a colour, size or space is a token literal from `tokens.py` (`tok["gt-green-500"]`), never typed
    into a template;
  - under 20 KB, one image, no web font, no Outlook-only markup, nothing that tracks the reader;
  - a value a person typed is escaped in HTML and reaches the subject as typed, on one line;
  - a key added to a payload is optional in the template, because rows queued before a deploy are
    rendered after it;
  - the text version holds every URL of the HTML on a line of its own.
  An instructor's invite message goes through `sanitize.py` when it is rendered: a short list of tags,
  no attribute but a safe `href`, and the composer's tokens turned into the button and the access code.
- **Notifications record where and who.** Each `notify_*` in `app/notifications/controller.py` takes
  the ids of the class, the team and the person who caused it (`class_id`, `project_id`,
  `actor_id`) when its notice has them, and the list joins their names on read; a call site passes
  ids it already holds, or takes the class from the project row it already loads, rather than add a
  read. A notice's title and body name a person by their name (`profile_name`, or a roster row's
  first and last name), never by their email: one with no name is "Someone" in a title and
  "A student" in a body, and the list's actor is `""`. (An undeliverable invite's notice shows the
  address it was sent to: the address is what it is about, not a name.)
  A new message rewrites its conversation's newest unread row with the latest sender and text and
  counts on it (`message_count`), and only while that row is still unread: once it is read, even
  between the lookup and the write, the next message starts a new row at 1. Writers are
  best-effort: a failed insert is logged with ids and never raised.
- **Product events** go through `app.core.events.record(kind, ...)` (one insert; a database failure
  is logged at WARNING and never raised, an unregistered kind raises `ValueError`; kinds live in
  `KINDS`; `meta` holds ids and short enums only — never names, emails, grades or text). Ids and
  timestamps may be passed as they are: the client from `get_client()` sends a `UUID` as text and a
  date or datetime in ISO form (`_jsonable` in `app/core/db.py`). A `meta` value JSON cannot hold
  even then (a set, an object) raises `TypeError` before anything is written, because the fake
  client does not serialize and the real insert would lose the event to a warning.
- **Analytics counts in Postgres, authorizes in Python.** `app/analytics` fans out `analytics_*` SQL
  functions over `.rpc()` and composes one payload; who may see an institution is decided by
  `scope_for_user` (maintainers from `ANALYTICS_ADMIN_EMAILS`, instructors through the classes they
  created). A missing or failing function is a card in `failures[]`, never a 500. The nightly
  `analytics_daily` rollup runs under pg_cron (`prod/2026-10/2026-10-07_analytics_cron.sql`); its
  `class_id` has no foreign key on purpose, so deleted classes keep their history.

## Finding one person's problem

For "it does not work for me", or for somebody who has not told us at all. Steps 1 and 2 are read-only
SQL in Supabase's editor (PROD is the maintainer's).

1. **Their id, from their email.** `auth.users` also has the person whose profile was never made:

   ```sql
   SELECT id, created_at, email_confirmed_at, last_sign_in_at
     FROM auth.users WHERE email = lower('<their email>');
   -- Signed up with another address: look their school email up instead.
   SELECT id FROM public.profiles WHERE edu_email = lower('<their school email>');
   ```

2. **What they were refused**, newest first. Kept for 365 days on PROD:

   ```sql
   SELECT occurred_at, meta->>'status' AS status, meta->>'code' AS code, meta->>'method' AS method,
          meta->>'route' AS route, meta->>'request_id' AS request_id
     FROM public.events
    WHERE kind = 'request_failed'
      AND (actor_id = '<id>' OR meta->>'user_id' = '<id>')
    ORDER BY occurred_at DESC LIMIT 100;
   ```

   `meta.user_id` is set only when they had no `profiles` row at the time.
3. **Sentry**, for a 5xx: search `user.id:<id>`, or `request_id:"<request id>"` for one request.
4. **Vercel's logs**, while they last (an hour on Hobby, a day on Pro): search for the request id. Every
   line our code wrote for that request ends with it, and the line that starts with `request |` says
   how it ended. Searching for the user id finds that line for each request they made in the web app,
   refused or not. The scrum board connector's requests name no user.

**Trouble signing up or in** (a wrong password, a confirmation email or link, Google) never reaches the
backend: look in Supabase's own Auth logs. Nothing here shows an error inside the browser, a request
that never arrived, or one refused before the token was read (a 401, or an address with no route).
