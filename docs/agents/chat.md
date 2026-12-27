# Team chat: a team's channels, its reminders and the queue

Read this before changing anything under `backend/app/chat/` or `frontend/src/features/chat/`, the
schedule's `team_items`, or the two `chat_*` tables. The designs are
`docs/superpowers/specs/2026-12-27-team-chat-slack-design.md` (the core and its providers, Slack) and
`docs/superpowers/specs/2026-12-10-discord-integration-design.md` (the reminder rules; its slash
commands and account linking are not built yet).

## What it is

A team member connects the team to **one channel** of the team's own Discord server, from the team's
page. The service's install screen makes a **channel webhook** and hands it to us; GrepThink posts the
team's reminders to it from the dispatch tick. A team can hold one connection per service, each with
its own five toggles. Discord is the only provider today; Slack is designed and comes next. We cannot
read a channel's name (the dialog links to the channel), and one stored secret posts to one channel.

**The core owns every rule and names no service. A provider owns what differs by service and holds no
rule.** The core reaches one only through `app.chat.providers` (`get`, `configured`, `sending`,
`posting`, `redact`), never by importing its module.

| File (`backend/app/chat/`) | Holds |
| --- | --- |
| `providers/base.py` | `Provider`, the whole seam; `Channel`, `PostResult`, the two exceptions; `one_line`, the cleaning every provider's escaping starts from |
| `providers/__init__.py` | the registry (`ORDER`, `_PROVIDERS`), what `CHAT_REMINDERS` means, the filter on httpx's log |
| `providers/discord.py` | Discord: the install address, the code exchange, a webhook's post and delete (3 s each), a reminder in its markup |
| `state.py` | the signed `state` of an install: which service, who started it, for which team, until when (10 minutes) |
| `controller.py`, `views.py`, `url.py`, `models.py` | the six routes, `TOGGLE_COLUMNS`, `mark_broken` |
| `reminders.py` | the plan step: a team's schedule turned into `chat_posts` rows, one per service |
| `posts.py` | the deliver step: the claim, the checks before a post, what each answer does |
| `tick.py` | both steps, as the dispatch tick runs them |

Web client: `features/chat/` (`ChatCard`, mounted by `ProjectView` for a member; `ChatSettingsModal`,
the dialog its Manage button opens; `ProviderPanel`, one service in it; `ChatCallback`, the route
`/app/discord/callback`, told its service by the route; `chatModel.ts`) and `lib/api/chat.ts`. The card
and the callback are lazy chunks and `chatApi` is not spread into `api`, so the first download holds
none of it.

The card stays a few lines on the team's page: a line per service, and Manage. Everything else is in
the dialog, whatever the connection's state: Connect; the toggles, the test message, the channel's link
and Disconnect; or the alert of a broken connection with Connect and Disconnect. Two services make a
tab each, with the mark left of the name; one makes no strip. Disconnect is asked in a row there (a
dialog never opens over a dialog).

## To add a service

1. `providers/<name>.py`: an object with `Provider`'s members. Its `render` escapes the service's
   markup and mentions, `post` maps the service's answers to `sent`, `gone`, `retry` or `failed`, and
   nothing in it logs an address, a body or a code. `redact` takes its secrets out of any text.
2. `ORDER` and `_PROVIDERS` in `providers/__init__.py`; its application's settings in `config.py`,
   `.env.example`, `tests/conftest.py` and `DEPLOY.md`; `<name>_connected` in `core/events.py`.
3. Its name in the `chat_connections_provider_valid` check, by a migration (`discord` and `slack` are
   there).
4. Its markup in `MARKUP` in `tests/test_chat_providers.py`: the hostile titles then run through its
   `render`. `tests/chat_support.py` has a stub second service for the core's own tests.
5. The web client: the name in `ChatProvider`, its entry in `PROVIDERS` (`chatModel.ts`), its mark in
   `components/icons/BrandIcons.tsx`, and its `/app/<name>/callback` route in `App.tsx`. A connection to
   a service the client does not know is left out.
6. The agent catalog's notes, which name the values `provider` takes.

No rule is copied: a change to one is made once, in the core.

## Settings

| Setting | Effect |
| --- | --- |
| `DISCORD_CLIENT_ID`, `DISCORD_CLIENT_SECRET` | the Discord application. Either unset: Discord is not configured, so it is not in the list, its routes answer 404 `"Not Found"` before the team is read, and the tick leaves it alone |
| `CHAT_STATE_SECRET` | one key, whichever the service: it signs the install's `state`, which names the service itself; blank: a key derived from `SUPABASE_JWT_SECRET` |
| `CHAT_REMINDERS` | the services that post, separated by commas (`discord`); blank: none. The tick plans and posts for a service that is named here and configured. For any other it does neither, and rows still queued wait until their window passes. A name that is no service is logged at start and ignored. The test message works either way |

## Who may

Every route is for a **member of the team**: a `project_members` row, whatever its `role` (it is
nullable, so `authz.get_project_role` is not the check). A team that does not exist is 404
(`authz.PROJECT_NOT_FOUND`); anyone else is 403 (`authz.NOT_PROJECT_MEMBER`), the class instructor and
the team's TAs included. `ProjectView` mounts the card only for a member, and the card renders nothing
for a 403, a 404 or an empty list.

`POST /api/chat/connections` finishes an install and names neither the team nor the service: a service
returns the browser to one fixed address, so both come from the signed `state`, and a code only ever
goes to the service the install was started with. The caller must be the person the `state` names and
still on that team. A wrong, expired or other person's `state` is a 400, and the code is then never sent
anywhere.

## The secret's rules

- `chat_connections.webhook_secret` posts to the channel (Discord's webhook token). It is stored as it
  is (it must be replayed), and the table has RLS on, no policies and no grants to the browser roles.
- No route returns it. The reads behind a route's answer select `_PUBLIC_COLUMNS`, which has neither
  the webhook's id nor its secret; only a post or a delete at the service reads `_WEBHOOK_COLUMNS`.
- Nothing logs it. A webhook's address holds the token, so a provider never logs an address, a
  response body or an exception's text: ids, status codes and exception types only. httpx logs each
  request's address itself, and a filter on its logger takes the token out
  (`app.chat.providers.redact`, which Sentry's event and span scrubbing applies too).
- The same goes for an install's `code`, a `state`, a person's name, a meeting's title and a room: none
  is in a log line, an exception message or an error's `detail`. `ConnectRequest` has no shape on its
  two fields on purpose: a validation error would echo them.
- `providers.base.Channel`'s `repr` leaves the secret out.

## One channel, one team

`(provider, workspace_id, channel_id)` is unique, and so is `(project_id, provider)`, the primary key.
Connecting a channel another team holds answers 409 and removes the webhook just made; a lost race on
the unique key answers the same. Connecting a team that is already connected to that service replaces
its channel, keeps its toggles, sets it `active` again and removes the old webhook. Disconnecting
deletes the row (its queued posts cascade) and then the webhook at the service, best effort. None of it
touches the team's other service.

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

The settings dialog repeats the Due column, in short, under each toggle: `TOGGLES` in
`frontend/src/features/chat/chatModel.ts`. A change to a time here, or to `REMIND_AT` or
`MIN_NOTICE` behind `remind_from`, changes that copy too (and its test,
`__tests__/ChatCard.test.tsx`).

- A deadline is every published assignment of the class that has opened and has a `due_at`, whatever
  its type, for every connected team, **whoever has submitted**: the job reads no submissions, so no
  post can say who has not. Late windows get no reminder.
- Only classes whose `status` is `active`, checked when planning and again when posting.
- The items come from the schedule's builder (`app.schedule.controller.team_items`), so a reminder
  never disagrees with Home or the calendar feed. A change to what `class_reads` or `build_items`
  returns reaches the reminders: keep `item_reminders` and `posts._source_stands` in step.
- `dedupe_key` is `kind:project:ref:instant:which` and unique for each provider, so planning twice
  queues once for each service, and a moved meeting, review or deadline has a new key and gets a new
  reminder. Nothing is queued from the pages that write meetings, slots or bookings.
- **A skipped row comes back when it is valid again.** After its insert, a planning run puts back to
  `pending` (`last_error` and `locked_until` cleared) every row whose key it produced in that run and
  whose status is `skipped`. What the planner produces is valid at that moment (connection active,
  toggle on, class active, window open), so a team that reconnects inside a window, or switches a
  toggle back on, still gets that window's reminder. A `sent`, `sending` or `failed` row is never put
  back, and a row skipped after its window is never produced again.

## The tick

`outbox.controller.dispatch_tick` calls `chat.tick.run` first, before the email producers and
inside its own `try`, and adds `chat_planned` (rows inserted or put back) and `chat_posted`
(messages) to its answer. Nothing an email producer does stops chat's steps, and their failure
never stops email. The steps take at most 2 seconds of the run (`TICK_SECONDS`), never past the
run's own deadline, and are independent of each other: whatever stops one is logged and the other
still runs.

1. **Deliver** (`posts.deliver_due`), every tick, first: at most 10 messages (`TICK_POSTS`) in at most
   half of the 2 seconds. With nothing due it is one read; with no time left it reads nothing.
2. **Plan** (`reminders.plan_due`), until the 2 seconds are up, when the last run that **got through
   every class** was 5 minutes ago or more (`tick._planned`, a `producing.memo`, so
   `producing.forget_runs` clears it in tests). It pages the active connections of the services that
   post, reads their classes, and per active class the schedule's five reads plus the connected teams'
   sprints; then one insert for everything, duplicates ignored, and an update per hundred keys that
   puts skipped rows back.
   - The classes are taken by id, **starting one further along each minute**
     (`int(now.timestamp() // 60) % len(classes)`), whichever instance runs the tick.
   - A run that runs out of time still queues what it found and answers that it did not finish. It
     is not stamped, and neither is a run that fails, so the next tick plans again and begins with
     another class: no class waits behind the others.

What one tick plans, the next ticks post: a reminder is queued ten minutes before its window opens.

## The claim

Several ticks can run at once. A row is claimed before it is posted: one conditional `UPDATE` moves it
from `pending` to `sending` with a 60-second lease (`locked_until`), and only the tick whose update
returns the row posts it. It is one statement, not a SQL function. A skip is written the same
conditional way, so a row another tick took meanwhile is left to that tick.

- **A connection's rows are claimed just before its post and written right after it.** Delivery reads
  the due rows of the services that post, checks them, and then goes connection by connection (a team
  at one service): claim the lines that fit one message, post, write their outcome. So a row is never
  claimed without being posted (the eleventh line, a connection past the post cap or the time, are
  simply not claimed), and a failure later in the run, which stops the run, leaves the ones already
  posted as they are.
- **A lost lease counts as an attempt.** A row left `sending` past its lease is claimed again by the
  same kind of update, with `attempts + 1`; once that reaches `MAX_ATTEMPTS` (5) the row is `failed`
  with `lease_expired` instead. With the retries below, no row is posted more than 5 times.
- A post whose answer never came back is tried again, so a reminder can, rarely, appear twice; that
  is better than one that never appears.

The test double enforces no constraint: the unique keys, the cascades and the claim are checked
against DEV, inside a transaction that rolls back, never against PROD.

## A post is true when sent

Before a post each claimed row is checked again (`posts._checked`, one wave of reads): its service
posts, its window is open, the connection is `active` and the kind's toggle on, the class is `active`,
and the row its `payload.source` names still holds the planned fields (a slot's day and time, a
meeting's `scheduled_at`, the team's `final_review_at`, a published assignment's `due_at`, a sprint's
day). Anything else is `skipped`, with the reason in `last_error` (`expired`, `not_connected`,
`toggle_off`, `class_closed`, `changed`, `reminders_off`; `connection_broken` when a 404 skipped the
queue).

A connection's rows are one message, a line each, within the provider's `max_lines` and `max_content`
(Discord: 10 lines, 2000 characters); the rest stay `pending`, unclaimed, for a later tick.

## What breaks a connection

The provider reads the answer (`PostResult`) and the core acts on it: `gone` breaks that one connection,
`retry` waits, `failed` fails the row. For Discord:

| Discord answers | Then |
| --- | --- |
| 2xx | the rows are `sent` |
| 404 | the connection is `broken` (`mark_broken`), every row still queued for it is `skipped`, and the webhook is never used again. The card says "Needs reconnecting" and the dialog offers "Connect Discord" |
| 429 | `pending` again after the `Retry-After`, a minute at least |
| 5xx, a timeout, no connection | `pending` again after a minute, up to 5 attempts and only while the window is open; then `failed` |
| any other 4xx | `failed`, `last_error` its status code (`http_400`), never Discord's words |

Removing the integration in the server's settings is what makes a 404. The test message breaks the
connection the same way, and is refused without a request once it is `broken`. Connecting again makes
it `active`, and the next planning run puts back the skipped rows whose window is still open.

## What a person typed

A meeting's title, a room, a sprint's or an assignment's name reaches a channel through the provider's
`render`. Every provider starts from `providers.base.one_line` (one line, invisible characters
dropped, cut to 100 characters) and then escapes its own markup; `tests/test_chat_providers.py` runs
one set of hostile titles through all of them. Discord's `escape` makes Markdown and mention markup
literal. Every message to Discord is sent with `allowed_mentions: {"parse": []}`, so nothing pings,
and `flags: 4`, so links show no preview. A link is the label's target, never printed: "Join on Zoom"
appears only when the stored link passes `app.utils.links.is_http_link` (the check a link gets when it
is saved), holds none of `<>()` or a space, and is at most 500 characters (`MAX_LINK_LENGTH`: a longer
one would take the line past Discord's limit, so the line goes out without it). No line names a
person, and a payload holds what its line shows and its `source`, nothing more.

## Known limits

- Nothing prunes `chat_posts`: sent, skipped and failed rows stay.
- Disconnecting and connecting again inside a window posts that window's reminders again: the queue
  goes with the connection, so nothing remembers they were sent.
- A bare web address typed into a title is auto-linked by Discord. It shows no preview, and nothing
  in a post can ping.
- A service taken out of `CHAT_REMINDERS` leaves its queued rows waiting; they post only if it is named
  again inside their window.
- A post's room, title and link are as they were when it was planned, at most about ten minutes
  before its window opened. Only the fields in `source` are read again.

## Settled against a real Discord server

Checked on 2026-12-10 with a Discord application and a test server, against DEV:

1. `webhook.incoming` and `applications.commands` share one install screen: it asks to create
   commands and to add a webhook, and picks the server and the channel. Connecting is one screen.
2. The person connecting needs the Manage Server permission in that Discord server. The dialog says so.
3. `flags: 4` hides link previews on a webhook's post: a reminder with a meeting link and the
   GrepThink link showed both as links, with no preview card.
4. Connecting a team again replaces its webhook: the old one is deleted at Discord (204).

Not checked yet, and needed before the commands: `identify` on the same screen, the timing of the
interactions route on a deployment, and registering commands without a bot token.
