# Discord for teams: channel reminders and board commands

**Date:** 2026-12-10 · **Status:** approved by the maintainer on 2026-12-10, who added Zoom links in
posts (5.3) and validation of a TA slot's link (5.9)

## 1. Why

Teams talk in Discord, each in a server of its own, and GrepThink reaches them only in the app and by
email. Email reminders are per person, cover deadlines only, and are easy to ignore; nothing reminds a
team of a meeting or a final review at all. A team should be able to connect its Discord server once and
get its reminders where it already talks, and do the two commonest board chores (move a task, add a
story) without leaving the chat.

## 2. What

### Goals

- A team member **connects the team to one channel** of the team's Discord server, from the team's page.
- GrepThink **posts reminders to that channel**: TA meetings, team meetings, the final review, assignment
  deadlines, and sprint start and end. Each kind is a toggle on the team's page.
- **Slash commands** in that server: move a task, add a story to the current sprint, show what is next.
  A command acts as the GrepThink account of the person who ran it.
- Everything runs on the backend as it is deployed today (Vercel, the one-minute dispatch tick).
- Reminders sit behind a backend setting, **off by default**. With it off, no reminder is sent; the
  only post is the test message a person asks for (5.2).

### Non-goals

- Replying to an @mention or to ordinary messages. Discord delivers those only over a connection that
  stays open, which Vercel cannot hold.
- A bot member in the server, direct messages, group chats, or a class-wide server run by staff.
- A choice of reminder times per team. The times in 5.3 are fixed.
- Reminders for late windows, office hours, or anything aimed at TAs or instructors.
- Board activity posts (task moved, pull request merged) and progress in a sprint post. Later work.
- An in-app notification when a connection breaks. The team's page says so.
- A class-level switch for instructors.

### Anti-goals

- A post never names who has or has not submitted anything, and never carries a grade, review text or
  message text. It links to GrepThink for those.
- A post never pings anyone: no `@everyone`, role or user mention can fire from text a person typed.
- A command never does what its caller could not do on the board.

## 3. Constraints found

- **The backend is paused between requests** (`DEPLOY.md`, "Known serverless caveats"). Work happens
  inside a request: a browser call, a Discord call, or the dispatch tick (`POST /api/email/dispatch`, every
  minute from `pg_cron` once `EMAIL_DISPATCH_SECRET` is set; 8 s budget, producers first).
- **The schedule already knows a team's items.** `app.schedule.controller.class_reads` reads one class
  (at most six requests, independent of the caller) and `build_items` turns them into items by a
  caller's lens. Home and the calendar feed use it; `docs/agents/meetings-and-time.md` asks that anything
  built on it stays in step. It does not read sprints (`build_items` reads them in a second wave, for
  one student's teams) and its class columns hold no status.
- **A failing email producer ends the tick.** `dispatch_tick` stops when a producer raises
  `OutboxUnavailable`, and several processes may run a tick at once, which is why email rows are leased.
- **Deadline reminder timing exists.** `app.outbox.reminders` works out 9:00 AM school time on a
  window's last day (the day before when it closes before 11:00 AM).
- **Any team member writes to the board.** `scrum.controller._require_writer` answers 403 unless the
  caller is on the team. `move_task(task_id, user_id, to_status)` and `create_story(project_id, user_id,
  fields)` take the acting user. Statuses are `todo`, `in_progress`, `done`; task keys are `GT-<n>` and
  story keys `US-<n>`, numbered per team.
- **Discord, from its documentation** (read 2026-12-10):
  - An install with the `webhook.incoming` scope asks the person to pick a channel on Discord's own
    screen, and the token response carries a `webhook` object (`id`, `token`, `channel_id`, `guild_id`).
    Each authorization makes a new webhook.
  - Slash commands need only the `applications.commands` scope: "Application commands do not depend on
    a bot user in the guild."
  - A command arrives as a signed POST (headers `X-Signature-Ed25519`, `X-Signature-Timestamp`; Ed25519
    over timestamp plus body). A bad signature must get 401, and Discord sends bad ones on purpose to
    test. A PING gets a PONG. The first answer is due in **3 seconds**; the interaction's token then
    works for 15 minutes.
  - A webhook that answers 404 must not be used again.
  - A reply with flag 64 is shown only to the person who ran the command.
  - The documentation does **not** say whether `webhook.incoming` and `applications.commands` can share
    one install screen, nor which permission the installing person needs.
- **Ed25519 needs no new dependency:** `PyJWT[crypto]` already installs `cryptography`.
- **A webhook gives us no channel name.** Without a bot in the server we cannot read it, so the team's
  page links to the channel (`https://discord.com/channels/<guild>/<channel>`) and does not name it.

## 4. Approaches

### 4.1 How posts reach the channel

1. **A channel webhook from Discord's install screen (picked by the maintainer).** No bot member, no
   channel picker to build, and each stored secret can post to one channel only. Changing channel means
   connecting again; deleting the integration in Discord breaks the connection until then.
2. A bot member posting with one bot token. Rejected: a channel picker, permission failures to support,
   and one token that reaches every team's server. It would be the base for @mentions, a non-goal.
3. An app each student installs for themselves. Rejected: it cannot post reminders.

### 4.2 How board actions are asked for

1. **Slash commands over HTTP (picked by the maintainer).** They run on the deployed backend and need no
   language model.
2. @mentions in ordinary messages. Rejected: needs an always-on service and a model to read free text.

### 4.3 Where posts are queued

1. **A table of their own, `discord_posts` (picked).** One row per post with a unique dedupe key.
2. The email outbox. Rejected: its rows need an address, and its statuses, suppression and provider
   webhooks are about mail.

### 4.4 How a Discord user is tied to a GrepThink account

1. **Discord sign-in (`identify`) started from GrepThink while signed in (picked).** The person proves
   who they are on both sides, and the Discord id comes from Discord, never from a request body.
2. A signed link the command hands out. Rejected: a link passed to a teammate would tie that teammate's
   account to the sender's Discord user.

## 5. The design

Two pull requests: **A** (connect and reminders, 5.1 to 5.5, and a TA slot's link, 5.9) and **B**
(accounts and commands, 5.6 to 5.8). This spec goes in with A.

### 5.1 Settings

| Setting | Effect |
| --- | --- |
| `DISCORD_CLIENT_ID`, `DISCORD_CLIENT_SECRET` | The Discord application. Unset: the feature is off, the card is not shown, the routes answer 404. |
| `DISCORD_REMINDERS` | Off by default. On: the reminder job runs. Off also skips rows still queued. |
| `DISCORD_PUBLIC_KEY` (B) | Verifies commands. Unset: the interactions route answers 404. |

The maintainer creates the Discord application by hand (redirect address, and in B the interactions
address); `DEPLOY.md` gains the steps.

### 5.2 Connecting a team

Module `backend/app/discord/`. Routes, all for a **team member** (404 for no such team, 403 otherwise;
staff who are not on the team get 403 too):

| Route | Does |
| --- | --- |
| `GET /api/projects/{project_id}/discord` | The connection (or none), its toggles, its state, and `sending` (whether `DISCORD_REMINDERS` is on). Never the webhook's token. |
| `POST /api/projects/{project_id}/discord/authorize` | Answers Discord's install address, with a signed `state`. |
| `POST /api/projects/{project_id}/discord` | Body `{code, state}`: finishes the install. |
| `PATCH /api/projects/{project_id}/discord` | Sets toggles. |
| `DELETE /api/projects/{project_id}/discord` | Disconnects: deletes the row, and the webhook at Discord (best effort). |
| `POST /api/projects/{project_id}/discord/test` | Posts "GrepThink is connected to this channel." Rate limited per user. Works whether or not `DISCORD_REMINDERS` is on: it is the person's own click. |

- **The flow.** "Connect Discord" asks for the install address and sends the browser there. Discord
  returns it to the web client at `/app/discord/callback` (a lazy route), which posts `code` and `state`
  back with the person's sign-in, then returns to the team's page. Finishing therefore needs the same
  signed-in person who started.
- **`state`** is signed (HMAC, the calendar feed's key pattern) over the user id, the team id and an
  expiry ten minutes out. A wrong, expired or other person's `state` is a 400.
- **Scopes:** `webhook.incoming applications.commands`, from pull request A on, so teams connected
  before B get the commands without connecting again. See 7 for the fallback.
- **One channel, one team.** A channel already connected to another team is refused (409), and the
  webhook just made is deleted. Connecting a team that is already connected replaces its channel and
  deletes the old webhook.
- **Table `discord_connections`:** `project_id` (primary key, cascades with the team), `guild_id`,
  `channel_id` (unique), `webhook_id`, `webhook_token`, `connected_by`, a boolean per reminder kind
  (default on), `state` (`active` or `broken`), `broken_at`, `created_at`. Row-Level Security on, no
  policies, no grants to browser roles.
- **The webhook's token** is stored as it is, because it must be replayed. No route returns it and
  nothing logs it. *(My call: no encryption at rest; the table is reachable only with the service key,
  which already reads everything.)*

### 5.3 What is posted, and when

"School time" is the class's school's zone (`institution_timezone()`).

| Toggle | Item | Posted |
| --- | --- | --- |
| TA meetings | each weekly occurrence | 1 hour before it starts |
| Team meetings | each one-off meeting | 1 hour before it starts |
| Final review | the team's booked time | 9:00 AM school time the day before, and 1 hour before |
| Deadlines | every published assignment of the class that has opened and has a deadline, whatever its type | 9:00 AM school time on the deadline's last day, by the email reminder's arithmetic (section 3) |
| Sprint start and end | each of the team's sprints | 9:00 AM school time on its first day and on its last |

- **Each reminder has a window.** An hour-before reminder may post from an hour before until the start.
  A 9:00 AM reminder may post from then until 9:00 PM school time, or until two hours before a deadline
  closes if that is sooner. The first run inside the window posts it; after the window it is dropped.
  A meeting made or moved inside its last hour, and a team that connects inside a window, are picked up
  by the next plan run (5.4), within about five minutes. Nothing is queued from the pages that write
  meetings, slots or bookings.
- **A deadline line goes out whoever has submitted.** The job reads no submissions, so a team that has
  all submitted still sees it. *(My call: it keeps the job cheap, and a line that appeared only while
  someone was missing would say so.)*
- **A post is true when sent.** Before sending, the row is checked again: the item still stands at that
  time, the toggle is on, the connection is active, the setting is on. A moved meeting has a new key and
  gets a new reminder.
- **Once each.** The dedupe key names the team, the item, the instant it is about and which reminder
  (day-before or hour-before).
- **One message per team per run:** reminders that go together are lines of one post.
- **Only classes open to students,** by the rule `reminders._open_to_students` applies. The job reads
  the class's status itself.

A post is plain text with Markdown links, sent with `allowed_mentions: {"parse": []}`, and titles a
person typed have their Markdown escaped. Times use Discord's timestamp markup (`<t:…:t>`, `<t:…:R>`),
so each reader sees their own zone:

```
TA meeting in 1 hour · 2:00 PM · E2-506 · Join on Zoom · Open in GrepThink
TSR 3 closes tonight at 11:59 PM · Open in GrepThink
```

A meeting line carries its title, time and room. No line names a person.

**Zoom links (asked for by the maintainer).** A TA meeting, a team meeting and a final review each get
"Join on Zoom" when the item has a link: the slot's `zoom_url`, the meeting's `zoom_url`, and the
class's `review_zoom_url`, which the schedule's items already carry.

- A team meeting's link is validated when it is saved (`team_meetings.models._zoom_url`: a full
  `http(s)://` address with a host, no spaces or control characters), and from pull request A a TA
  slot's is too (5.9). Slot links saved before that, and the class's review link, are stored as typed.
  So the post applies that same check to every link when it is sent, and a link that fails it is left
  off the line; "Open in GrepThink" is still there.
- The link is the label's target, never printed as text, and it gets no preview card in the channel.
- Anyone who can read the channel can open the link. The card says so beside the meeting toggles:
  "Posts include the meeting's Zoom link."

### 5.4 The reminder job

Two steps on the dispatch tick. They run whatever the email producers do: an email outage must not
stop them, and a failure here must not stop email.

1. **Plan** (at most every 5 minutes per process, `producing.due_to_run`): page the active connections
   and group them by class. For each class read its status, `class_reads`, and the connected teams'
   sprints (which `class_reads` leaves out). Build each team's items with the schedule's builder, and
   insert a `discord_posts` row for every reminder whose window is open or opens in the next 10 minutes
   (insert, ignoring duplicate keys). The builder gains a way to ask for one team's items, with no
   attendance or profile reads; how is the builder's choice, as long as Home, the feed and this agree.
2. **Deliver** (every tick): claim the pending rows that are due, soonest window end first, group them
   per team, check them (5.3), post, and mark them. Capped per tick in posts and in seconds so email
   delivery keeps its budget. With nothing due this is one read.

**Claiming.** Several ticks can run at once, so a row is claimed before it is posted: one conditional
update moves it from `pending` to `sending` with a short lease, and only the tick whose update returns
the row posts it. A row left `sending` past its lease is `pending` again. This is one statement, not a
SQL function. *(My call: a post whose answer never came back is tried again, so a reminder can, rarely,
appear twice. That is better than one that never appears.)*

**Table `discord_posts`:** `id`, `project_id` (cascades), `kind`, `dedupe_key` (unique), `payload`
(what the line shows, nothing more), `due_at`, `expires_at`, `status` (`pending`, `sending`, `sent`,
`skipped`, `failed`), `locked_until`, `attempts`, `last_error`, `sent_at`, `created_at`. Same access
rules as 5.2.

**When Discord says no:**

| Answer | Then |
| --- | --- |
| 404 | The connection becomes `broken`; its pending rows are skipped; nothing posts until the team connects again. |
| 429 | Wait the `Retry-After`, try on a later tick. |
| 5xx or a timeout | Try on a later tick, up to 5 attempts, while the window is open. |
| Other 4xx | The row is `failed` with the status code as `last_error` (no body text). |

### 5.5 The team's page

A Discord card on the team's page (`ProjectView`), shown to team members when the feature is on. Built
from the shared kit.

```
Discord                                   Connected · Open channel · Disconnect
[x] TA meetings              1 hour before
[x] Team meetings            1 hour before
[x] Final review             the day before, and 1 hour before
[x] Deadlines                9 AM on the last day
[x] Sprint start and end     9 AM that day
Send a test message
```

- Not connected: a line on what it does and "Connect Discord".
- `broken`: "Discord stopped accepting posts for this channel. Connect again."
- `sending` false: "Reminders are not being sent yet."

### 5.6 Linking a Discord account (B)

| Route | Does |
| --- | --- |
| `GET /api/discord/account` | The caller's linked Discord user, or none. |
| `POST /api/discord/account/authorize` | Discord's sign-in address (scope `identify`), with a signed `state`. |
| `POST /api/discord/account` | Body `{code, state}`: reads the Discord user from Discord and stores the link. |
| `DELETE /api/discord/account` | Unlinks. |

- **Table `discord_accounts`:** `user_id` (primary key, cascades with the profile), `discord_user_id`
  (unique), `created_at`. A Discord user already linked to another account is a 409.
- Settings → Connected apps shows the link with "Disconnect", and `/app/settings/apps` is where an
  unlinked person is sent.
- If the install screen can also ask for `identify` (section 7), the person who connects a team is linked
  in the same step.

### 5.7 Commands (B)

`POST /api/discord/interactions`: public, reads the raw body, verifies the signature (401 otherwise),
answers a PING. Rate limited; listed as server-only for the client check.

| Command | Does | Who sees the answer |
| --- | --- | --- |
| `/grepthink move task:<key> to:<To do, In progress, Done>` | `scrum.controller.move_task` | The channel: "<@user> moved GT-12 Login form to Done" |
| `/grepthink story title:<text>` | `scrum.controller.create_story`, in the sprint that is active today, else the backlog | The channel: "<@user> added US-7 … to Sprint 3" |
| `/grepthink next` | The team's next three schedule items | The caller |
| `/grepthink link` | Where to link an account | The caller |

- **Which team:** the one connected to the channel the command ran in; else, when exactly one team is
  connected in that server, that team; else a private "Run this in your team's connected channel."
- **Which task:** `move_task` takes a task's id, so the key is looked up inside that team first (keys
  are unique per team). An unknown key is a private "No task GT-99 on this board."
- **Which sprint:** the one whose dates contain today at the school (`scrum.schedule.sprint_status` is
  `active`), else the backlog, and the answer says which. The board's `_select_sprint` falls back to
  other sprints and is not this rule.
- **Who:** the caller's Discord id through `discord_accounts`. Not linked: a private answer with the link
  to Settings. The board's own check then decides, and its refusal's `detail` is the private answer.
- **Refusals and mistakes** (unknown key, not on the team) are private. Channel answers ping no one.
- **Inside 3 seconds:** the work happens in the request, in as few round trips as the controllers allow.
- **Registering the commands** is a script the maintainer runs once per environment.
- Product events `discord_connected` and `discord_command` (`meta`: the command's name only).

### 5.8 Task key suggestions (B, if the spike allows)

Discord can suggest keys as a person types, one request per keystroke under the same deadline. Built
only if section 7's timing shows it is reliable; typed keys always work.

### 5.9 A TA slot's link is validated when saved (A)

Asked for by the maintainer. Today `PATCH /api/projects/{project_id}/meeting`
(`attendance.models.UpdateProjectMeetingRequest.zoom_url`) takes any text up to 500 characters.

- **The rule** is the team meeting's: a full `http(s)://` address with a host, no spaces or control
  characters. A blank still clears the link, and an omitted field still leaves it alone. A link that
  fails is a 422 whose message the modal shows ("Enter the full link, like https://ucsc.zoom.us/j/…").
- **One check, shared.** The slot's model and the Discord post (5.3) call one function. The identical
  copies in `team_meetings/models.py` and `office_hours/models.py` move to it; the class's external
  tasks link, which trims first, stays as it is.
- **The web client** (`TAManagement/AddZoomModal.tsx`) shows the refusal beside the field and makes the
  same check before sending.
- **The endpoint's answer moves to the current shape,** as `backend/STYLE_GUIDE.md` asks of an endpoint
  that is changed: it answers the meeting itself, not `{"message", "meeting"}`, with its client method
  (`updateProjectMeetingSlot`), its callers and its tests.
- **Links already saved are not rewritten** and no SQL is added: a slot whose stored link would fail
  keeps it until someone edits it, and the post's own check covers it meanwhile.
- **Not in this change:** the class's final review link (`tas.controller.set_review_zoom`) is still
  stored as typed.

## 6. Rollout

- Each pull request has one migration (A: `discord_connections`, `discord_posts`; B:
  `discord_accounts`), applied by hand on DEV, then PROD, and labelled `needs-prod-sql`. Until the tables
  exist the routes answer a database error and the reminder job does nothing.
- A: the maintainer creates the Discord application for DEV and PROD and sets the client id and secret.
  `DISCORD_REMINDERS` stays off until the maintainer turns it on.
- B: the public key, the interactions address in Discord's portal, and the registration script.
- Docs in the same pull requests: `docs/agents/discord.md` and its row in `AGENTS.md`, `DEPLOY.md`,
  `.env.example`, the agent catalog, release notes.

## 7. To settle with a spike before A's code

Needs a Discord application and a test server from the maintainer.

1. **One install screen or two.** If `webhook.incoming` and `applications.commands` (and `identify`)
   cannot be asked for together, connecting takes two screens in a row, and the installer is linked from
   Settings instead.
2. **What the installing student needs** in their own server, so the card can say it.
3. **Timing of the interactions route** on a DEV deployment, cold and warm. If a cold start misses 3
   seconds: a small Cloudflare Worker verifies the signature, answers "working on it", and forwards the
   command to the API, which fills in the answer during the forwarded request. That is a new deployable
   and would be an amendment here.
4. **How commands are registered** without a bot token (a client-credentials token is documented for
   this; not checked).

## 8. Testing

- Backend unit tests with the clock pinned (`app.assignments.deadlines.now_utc`) and fixed-offset zones:
  windows, keys, the checks before sending, each Discord answer in 5.4, `state` signing, signature
  verification with a generated key, each command's team and caller resolution, round-trip budgets.
  Discord is a mocked HTTP transport.
- The unique constraints, the cascades and the claim (two claims of one row: one gets it) are checked on
  DEV inside a transaction that rolls back, since the test double enforces none.
- A TA slot's link: the accepted and refused shapes, blank and omitted, and the endpoint's new answer.
- Frontend tests for the card's states, the callback route, and the slot modal's refusal.
- By hand on DEV with a test server: connect, test message, one reminder of each kind, delete the
  integration in Discord and see `broken`, each command linked and unlinked.

## 9. Amendments

**2026-12-10, found while planning:**

- **The install is finished at `POST /api/discord/connections`,** body `{code, state}`, not at
  `POST /api/projects/{project_id}/discord` (5.2). Discord returns the browser to one fixed address
  that does not name the team, so the team comes from the signed `state`, and the answer names it
  (`project_id`) for the page to return to. The caller must be the person the `state` names and still
  on that team.
- **A queued post carries the fields it was planned from** (a meeting's time, a slot's day and time, a
  team's review time, an assignment's deadline and status, a sprint's day). "The item still stands"
  (5.3) means delivery reads those rows again and skips a post whose source changed or is gone.
- **The spike (7) gates the merge of A, not its code.** A is built against a mocked Discord with the
  one-screen install; a spike result that needs two screens changes the connect flow only.
- **`discord_connected` is recorded from A** (5.7 lists it with B's `discord_command`).

**2026-12-10, from the whole-branch review of A:**

- **With `DISCORD_REMINDERS` off, queued rows wait; they are not skipped** (5.1 said skipped). Nothing
  is planned or posted while it is off, and a row posts only if the setting is back on inside its
  window.
- **A skipped reminder comes back when it is valid again.** A team that reconnects after a broken
  connection, or switches a toggle back on, inside a window gets that window's reminder: each planning
  run puts back the skipped rows it would queue now.
- **Delivery runs before planning in a tick, and planning takes turns.** A planning run that could not
  reach every class starts with a different class on the next tick, so no class waits forever.
- **A row is posted at most five times,** a lost lease counting as an attempt.
- **Known limits, accepted:** nothing prunes `discord_posts`; disconnecting and connecting again inside
  a window posts that window's reminders again; a bare web address typed into a title is linked by
  Discord (no preview, no ping); a post shows the room, title and link as they were when it was planned,
  at most about ten minutes earlier.
- **The migration's constraints were checked on DEV** on 2026-12-10, in a block that rolled back: one
  channel per team, the `state` and `kind` lists, one row per `dedupe_key`, a post needing a
  connection, a reconnect keeping a toggle, the claim giving a row to one taker, a disconnect clearing
  the queue, RLS on and no grants to browser roles. Nothing was applied.

**2026-12-11, the spike's answers for A (7), from a test server against DEV:**

- **One install screen** asks for `webhook.incoming` and `applications.commands` together and picks the
  server and the channel, so the connect flow stands as built.
- **The person connecting needs the Manage Server permission** in that Discord server. The card says so.
- **`flags: 4` hides link previews** on a webhook's post.
- Still open, for B: `identify` on the same screen, the timing of the interactions route (7.3), and
  registering commands without a bot token (7.4).

**2026-12-27, the tables, the module and the routes moved** when team chat was given a core and
providers (`2026-12-27-team-chat-slack-design.md`). `discord_connections` and `discord_posts` are
`chat_connections` and `chat_posts`, `app/discord` is `app/chat`, the routes are under
`/api/projects/{project_id}/chat` and `/api/chat`, `CHAT_REMINDERS` and `CHAT_STATE_SECRET` replace
`DISCORD_REMINDERS` and `DISCORD_STATE_SECRET`, and the card's settings are in a dialog. The reminder
rules here stand as they are.

## 10. Left to the builder

File layout inside `app/discord`, the exact key and payload shapes, column types, per-tick caps and
timeouts, rate limit numbers, the wording of private answers, and the card's components from the kit.
