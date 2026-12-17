# Discord: a team's channel, its reminders and the queue

Read this before changing anything under `backend/app/discord/` or `frontend/src/features/discord/`, the
schedule's `team_items`, or the two `discord_*` tables. The design is
`docs/superpowers/specs/2026-12-10-discord-integration-design.md`; its slash commands and account
linking are not built yet.

## What it is

A team member connects the team to **one channel** of the team's own Discord server, from the team's
page. Discord's install screen makes a **channel webhook** and hands it to us; GrepThink posts the
team's reminders to it from the dispatch tick. There is no bot member in the server, so we cannot read
the channel's name (the card links to the channel) and one stored secret can post to one channel only.

| File (`backend/app/discord/`) | Holds |
| --- | --- |
| `api.py` | Discord's HTTP calls: the install address, the code exchange, a webhook's post and delete. 3 s each |
| `state.py` | the signed `state` of an install: who started it, for which team, until when (10 minutes) |
| `controller.py`, `views.py`, `url.py`, `models.py` | the six routes, `TOGGLE_COLUMNS`, `mark_broken` |
| `reminders.py` | the plan step: a team's schedule turned into `discord_posts` rows |
| `posts.py` | the deliver step: the claim, the checks before a post, the lines, what each answer does |
| `tick.py` | both steps, as the dispatch tick runs them |

Web client: `features/discord/` (`DiscordCard`, mounted by `ProjectView` for a member; `DiscordCallback`,
the route `/app/discord/callback`; `discordModel.ts`) and `lib/api/discord.ts`. Both components are lazy
chunks and `discordApi` is not spread into `api`, so the first download holds none of it.

## Settings

| Setting | Effect |
| --- | --- |
| `DISCORD_CLIENT_ID`, `DISCORD_CLIENT_SECRET` | the Discord application. Either unset: every route answers 404 `"Not Found"`, the card renders nothing, the tick does nothing |
| `DISCORD_STATE_SECRET` | signs the install's `state`; blank: a key derived from `SUPABASE_JWT_SECRET` |
| `DISCORD_REMINDERS` | off by default. On: the tick plans and posts. Off: neither, and rows still queued wait until their window passes. The test message works either way |

## Who may

Every route is for a **member of the team**: a `project_members` row, whatever its `role` (it is
nullable, so `authz.get_project_role` is not the check). A team that does not exist is 404
(`authz.PROJECT_NOT_FOUND`); anyone else is 403 (`authz.NOT_PROJECT_MEMBER`), the class instructor and
the team's TAs included. `ProjectView` mounts the card only for a member, and the card renders nothing
for a 403 or a 404.

`POST /api/discord/connections` finishes an install and names no team in its path: Discord returns the
browser to one fixed address, so the team comes from the signed `state`. The caller must be the person
the `state` names and still on that team. A wrong, expired or other person's `state` is a 400, and the
code is then never sent to Discord.

## The secret's rules

- `discord_connections.webhook_token` posts to the channel. It is stored as it is (it must be
  replayed), and the table has RLS on, no policies and no grants to the browser roles.
- No route returns it. The reads behind a route's answer select `_PUBLIC_COLUMNS`, which has neither
  the webhook's id nor its token; only a post or a delete at Discord reads `_WEBHOOK_COLUMNS`.
- Nothing logs it. A webhook's address holds the token, so `api.py` never logs an address, a response
  body or an exception's text: ids, status codes and exception types only. httpx logs each request's
  address itself, and a filter on its logger takes the token out
  (`app.core.sentry.redact_webhook_token`, which Sentry's event and span scrubbing applies too).
- The same goes for a Discord `code`, a `state`, a person's name, a meeting's title and a room: none
  is in a log line, an exception message or an error's `detail`. `ConnectRequest` has no shape on its
  two fields on purpose: a validation error would echo them.
- `api.Webhook`'s `repr` leaves the token out.

## One channel, one team

`channel_id` is unique. Connecting a channel another team holds answers 409 and deletes the webhook
Discord just made; a lost race on the unique key answers the same. Connecting a team that is already
connected replaces its channel, keeps its toggles, sets it `active` again and deletes the old webhook.
Disconnecting deletes the row (its queued posts cascade) and then the webhook at Discord, best effort.

## The windows

A reminder is queued ten minutes before its window opens (`PLAN_AHEAD`); the first tick inside the
window posts it; after the window it is dropped. "School time" is the class's school's zone
(`institution_timezone()`).

| Toggle | Kind | Due | Expires |
| --- | --- | --- | --- |
| TA meetings | `ta_meeting`, each weekly occurrence | 1 hour before the start | the start |
| Team meetings | `meeting` | 1 hour before the start | the start |
| Final review | `final_review`, `hour` | 1 hour before the start | the start |
| Final review | `final_review`, `day` | 9:00 AM school time, the local day before | 9:00 PM that day |
| Deadlines | `deadline` | `outbox.reminders.remind_from`: 9:00 AM on the last day, or the day before when it closes before 11:00 AM | 9:00 PM that day, or two hours before it closes if sooner |
| Sprint start and end | `sprint` | 9:00 AM on the sprint's first, and last, day | 9:00 PM that day |

The team page's card repeats the Due column, in short, under each toggle: `TOGGLES` in
`frontend/src/features/discord/discordModel.ts`. A change to a time here, or to `REMIND_AT` or
`MIN_NOTICE` behind `remind_from`, changes that copy too (and its two tests,
`__tests__/discordModel.test.ts` and `__tests__/DiscordCard.test.tsx`).

- A deadline is every published assignment of the class that has opened and has a `due_at`, whatever
  its type, for every connected team, **whoever has submitted**: the job reads no submissions, so no
  post can say who has not. Late windows get no reminder.
- Only classes whose `status` is `active`, checked when planning and again when posting.
- The items come from the schedule's builder (`app.schedule.controller.team_items`), so a reminder
  never disagrees with Home or the calendar feed. A change to what `class_reads` or `build_items`
  returns reaches the reminders: keep `item_reminders` and `posts._source_stands` in step.
- `dedupe_key` is `kind:project:ref:instant:which` and unique, so planning twice queues once, and a
  moved meeting, review or deadline has a new key and gets a new reminder. Nothing is queued from the
  pages that write meetings, slots or bookings.
- **A skipped row comes back when it is valid again.** After its insert, a planning run puts back to
  `pending` (`last_error` and `locked_until` cleared) every row whose key it produced in that run and
  whose status is `skipped`. What the planner produces is valid at that moment (connection active,
  toggle on, class active, window open), so a team that reconnects inside a window, or switches a
  toggle back on, still gets that window's reminder. A `sent`, `sending` or `failed` row is never put
  back, and a row skipped after its window is never produced again.

## The tick

`outbox.controller.dispatch_tick` calls `discord.tick.run` first, before the email producers and
inside its own `try`, and adds `discord_planned` (rows inserted or put back) and `discord_posted`
(messages) to its answer. An email producer that stops the run (`OutboxUnavailable`) does not stop
Discord's steps, and their failure never stops email. The steps take at most 2 seconds of the run
(`TICK_SECONDS`), never past the run's own deadline, and are independent of each other: whatever
stops one is logged and the other still runs.

1. **Deliver** (`posts.deliver_due`), every tick, first: at most 10 messages (`TICK_POSTS`) in at most
   half of the 2 seconds. With nothing due it is one read; with no time left it reads nothing.
2. **Plan** (`reminders.plan_due`), until the 2 seconds are up, when the last run that **got through
   every class** was 5 minutes ago or more (`tick._planned`, a `producing.memo`, so
   `producing.forget_runs` clears it in tests). It pages the active connections, reads their classes,
   and per active class the schedule's five reads plus the connected teams' sprints; then one insert
   for everything, duplicates ignored, and an update per hundred keys that puts skipped rows back.
   - The classes are taken by id, **starting one further along each minute**
     (`int(now.timestamp() // 60) % len(classes)`), whichever instance runs the tick.
   - A run that runs out of time still queues what it found and answers that it did not finish. It
     is not stamped, and neither is a run that fails, so the next tick plans again and begins with
     another class: no class waits behind the others.

What one tick plans, the next ticks post: a reminder is queued ten minutes before its window opens.
Before the tables exist the steps do nothing, quietly (`MISSING_TABLE_CODES`).

## The claim

Several ticks can run at once. A row is claimed before it is posted: one conditional `UPDATE` moves it
from `pending` to `sending` with a 60-second lease (`locked_until`), and only the tick whose update
returns the row posts it. It is one statement, not a SQL function. A skip is written the same
conditional way, so a row another tick took meanwhile is left to that tick.

- **A team's rows are claimed just before its post and written right after it.** Delivery reads the
  due rows, checks them, and then goes team by team: claim the lines that fit one message, post, write
  their outcome. So a row is never claimed without being posted (the eleventh line, a team past the
  post cap or the time, are simply not claimed), and a failure later in the run, which stops the run,
  leaves the teams already posted as they are.
- **A lost lease counts as an attempt.** A row left `sending` past its lease is claimed again by the
  same kind of update, with `attempts + 1`; once that reaches `MAX_ATTEMPTS` (5) the row is `failed`
  with `lease_expired` instead. With the retries below, no row is posted more than 5 times.
- A post whose answer never came back is tried again, so a reminder can, rarely, appear twice; that
  is better than one that never appears.

The test double enforces no constraint: the unique keys, the cascades and the claim are checked
against DEV, inside a transaction that rolls back, never against PROD.

## A post is true when sent

Before a post each claimed row is checked again (`posts._checked`, one wave of reads): the setting is
on, its window is open, the connection is `active` and the kind's toggle on, the class is `active`, and
the row its `payload.source` names still holds the planned fields (a slot's day and time, a meeting's
`scheduled_at`, the team's `final_review_at`, a published assignment's `due_at`, a sprint's day).
Anything else is `skipped`, with the reason in `last_error` (`expired`, `not_connected`, `toggle_off`,
`class_closed`, `changed`, `reminders_off`; `connection_broken` when a 404 skipped the queue).

A team's rows are one message, a line each, at most 10 lines and 2000 characters; the rest stay
`pending`, unclaimed, for a later tick.

## What breaks a connection

| Discord answers | Then |
| --- | --- |
| 2xx | the rows are `sent` |
| 404 | the connection is `broken` (`mark_broken`), every row still queued for the team is `skipped`, and the webhook is never used again. The card says so and offers "Connect Discord" |
| 429 | `pending` again after the `Retry-After`, a minute at least |
| 5xx, a timeout, no connection | `pending` again after a minute, up to 5 attempts and only while the window is open; then `failed` |
| any other 4xx | `failed`, `last_error` its status code (`http_400`), never Discord's words |

Removing the integration in the server's settings is what makes a 404. The test message breaks the
connection the same way, and is refused without a request once it is `broken`. Connecting again makes
it `active`, and the next planning run puts back the skipped rows whose window is still open.

## What a person typed

A meeting's title, a room, a sprint's or an assignment's name reaches a channel through
`posts.escape`: Markdown and mention markup made literal, one line, invisible characters dropped, cut
to 100 characters. Every message is sent with `allowed_mentions: {"parse": []}`, so nothing pings, and
`flags: 4`, so links show no preview. A link is the label's target, never printed: "Join on Zoom"
appears only when the stored link passes `app.utils.links.is_http_link` (the check a link gets when it
is saved), holds none of `<>()` or a space, and is at most 500 characters (`MAX_LINK_LENGTH`: a longer
one would take the line past Discord's limit, so the line goes out without it). No line names a person, and a payload holds what its
line shows and its `source`, nothing more.

## Known limits

- Nothing prunes `discord_posts`: sent, skipped and failed rows stay.
- Disconnecting and connecting again inside a window posts that window's reminders again: the queue
  goes with the connection, so nothing remembers they were sent.
- A bare web address typed into a title is auto-linked by Discord. It shows no preview, and nothing
  in a post can ping.
- With `DISCORD_REMINDERS` off, queued rows wait; they post only if it is back on inside their window.
- A post's room, title and link are as they were when it was planned, at most about ten minutes
  before its window opened. Only the fields in `source` are read again.

## Settled against a real Discord server

Checked on 2026-12-10 with a Discord application and a test server, against DEV:

1. `webhook.incoming` and `applications.commands` share one install screen: it asks to create
   commands and to add a webhook, and picks the server and the channel. Connecting is one screen.
2. The person connecting needs the Manage Server permission in that Discord server. The card says so.
3. `flags: 4` hides link previews on a webhook's post: a reminder with a meeting link and the
   GrepThink link showed both as links, with no preview card.
4. Connecting a team again replaces its webhook: the old one is deleted at Discord (204).

Not checked yet, and needed before the commands: `identify` on the same screen, the timing of the
interactions route on a deployment, and registering commands without a bot token.
