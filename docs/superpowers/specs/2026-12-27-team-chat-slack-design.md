# Team chat: one core, Discord and Slack as providers

Date: 2026-12-27. Status: agreed 2026-12-27.

Builds on `2026-12-10-discord-integration-design.md`, which stays the record of the reminder rules
(the windows, the claim, "a post is true when sent", what a person typed). This spec changes where
those rules live and adds Slack beside Discord.

## 1. What changes for a team

- A team can connect a channel of its Discord server, a channel of its Slack workspace, or both.
  Each has its own five reminder toggles. The reminders, their times and their checks are the same.
- The team page shows one short card, **Chat reminders**: a line per service ("Discord: connected,
  4 of 5 reminders on", "Slack: not connected") and one **Manage** button.
- **Manage** opens one dialog with a tab per service, each tab with the service's logo to the left
  of its name. A tab holds everything for that service: Connect while it is not connected; the
  toggles, the test message, the channel's link and Disconnect while it is; the "stopped accepting
  posts" alert with Connect and Disconnect while it is broken. Nothing but the summary is on the page.
- With one service set up on the server, the dialog has no tab strip and its title carries that
  service's logo. With none, there is no card.
- Slash commands are out of scope here. They come later, for both services together.

## 2. The pattern: a core and providers

Ports and adapters, with the provider chosen from a registry by its stored name.

- **The core (`backend/app/chat/`) owns every rule** and names no service: who may (a member of the
  team), the signed `state` of an install, the two tables, planning from the schedule, the queue, the
  claim and its lease, "a post is true when sent", the attempts limit, what breaks a connection, the
  tick's budget, and the routes.
- **A provider (`backend/app/chat/providers/<name>.py`) owns what differs by service** and holds no
  rule. It is one object with this shape:

  | Member | What it answers |
  | --- | --- |
  | `name`, `label` | `"discord"` / `"Discord"`: the stored value and the word people read |
  | `configured()` | whether this server has the service's application set up |
    | `callback_path` | where the service returns the browser (`/app/discord/callback`) |
  | `authorize_url(state)` | the service's install screen |
  | `exchange_code(code)` | a `Channel`: `workspace_id`, `channel_id`, `webhook_id` (or none), `webhook_secret` |
  | `channel_url(connection)` | a link that opens the channel |
  | `render(kind, payload)` | one reminder as a line in the service's own markup, or `""` |
  | `max_lines`, `max_content` | what one message may hold |
  | `post(connection, content)` | a `PostResult`: `sent`, `gone`, `retry` (with seconds) or `failed`, and a status code |
  | `forget(connection)` | best effort: remove the webhook at the service when a team disconnects or reconnects |
  | `redact(text)` | the service's secrets taken out of a log line or a Sentry event |

- One setting says which services post reminders: `CHAT_REMINDERS`, a comma-separated list of
  provider names (`discord,slack`; empty or unset, none). The core reads it (`providers.sending(name)`),
  and a name in it that is not a provider is logged once at start and ignored. It replaces
  `DISCORD_REMINDERS`, and `CHAT_STATE_SECRET` replaces `DISCORD_STATE_SECRET`; the old names are
  removed from every environment, not read as fallbacks.
- The registry's functions are the only way the core reaches one: `providers.get(name)`,
  `configured()`, `sending(name)` (named in `CHAT_REMINDERS`), `posting()` (configured and named) and
  `redact(text)` (every service's secrets taken out). Adding a third service is a new provider file, its
  settings, its name in the tables' `provider` check, a logo and a callback route. No rule is copied.
- Escaping what a person typed is the provider's, since it depends on the markup, but the core's
  tests run one shared set of hostile titles through every provider's `render` and assert that none
  can ping, link or break the line.

## 3. Data

Two generic tables replace the Discord ones, by renaming them. Same columns and constraints as today, plus the provider.

- **`chat_connections`**: primary key `(project_id, provider)`; `provider` checked against
  `('discord', 'slack')`; `workspace_id` (Discord's guild, Slack's team); `channel_id`, unique per
  `(provider, workspace_id, channel_id)`; `webhook_id` (nullable: Slack has none); `webhook_secret`
  (Discord's token, Slack's whole webhook address); `connected_by`; the five `remind_*` booleans;
  `state` and `broken_at`; `created_at`.
- **`chat_posts`**: as `discord_posts`, plus `provider`; its foreign key is `(project_id, provider)`
  to `chat_connections`, cascading; `dedupe_key` keeps today's format and is unique per
  `(provider, dedupe_key)`, so one reminder is queued once for each connected service.
- RLS on, no policies, nothing granted to the browser roles, as today.

**Moving the live tables.** Nobody depends on Discord reminders on PROD yet, so the two tables are
renamed in place, in one transaction: `discord_connections` becomes `chat_connections` and
`discord_posts` becomes `chat_posts`, with `guild_id` renamed to `workspace_id`, `webhook_token` to
`webhook_secret`, `provider` added (existing rows `'discord'`), `webhook_id` made nullable, and the
keys, constraints and indexes rebuilt and renamed to match. No copy and no second pass. Between the
SQL and the release that reads the new names, the Discord routes of the running release answer a
database error and its tick posts nothing; the two are done back to back.

## 4. Routes

The Discord routes move; the web client and the agent catalog move with them in the same pull request.

| Route | What |
| --- | --- |
| `GET /api/projects/{project_id}/chat` | `{"connections": [...]}`: one entry per configured service, in a fixed order, each as today's answer plus `provider` |
| `POST /api/projects/{project_id}/chat/{provider}/authorize` | `{url}` |
| `POST /api/chat/connections` | body `{code, state}`; the team and the provider come from the signed `state` |
| `PATCH /api/projects/{project_id}/chat/{provider}` | the toggles |
| `DELETE /api/projects/{project_id}/chat/{provider}` | disconnect |
| `POST /api/projects/{project_id}/chat/{provider}/test` | the test message |

A provider that is unknown or not configured answers the 404 FastAPI gives a path it does not know.
Authorization is unchanged: a `project_members` row, 404 for no team, 403 for anyone else.

## 5. Slack

Checked against Slack's developer documentation on 2026-12-26; the items in 5.4 still need a real
workspace.

### 5.1 Install

- OAuth v2 with the scope `incoming-webhook` only. The install screen picks the channel, and the
  answer carries the webhook's address, the channel's id and the workspace's id.
- `commands` is not asked for yet: it needs a live command endpoint. When commands arrive, a
  connected team connects once more to grant it.
- Slack also answers with a bot token. It is never stored and never logged. It is not revoked
  either, because revoking it removes the app's webhooks in that workspace.
- Disconnecting forgets the webhook here. Slack keeps listing it until someone removes it there, and
  the Disconnect question says so.
- Any workspace member can install by default; an owner can require approval. A free workspace holds
  ten apps. The Slack tab says both in one sentence.
- Settings: `SLACK_CLIENT_ID`, `SLACK_CLIENT_SECRET` (either unset: no Slack tab, its routes 404),
  `slack` in `CHAT_REMINDERS` to post. The Slack application needs public distribution switched on to
  be installable outside its own workspace, and the redirect `<FRONTEND_URL>/app/slack/callback`.

### 5.2 A post

- One message per team, a line per reminder, as on Discord. Top-level `text` in Slack's markup:
  `*bold*`, `<url|label>` links, and `<!date^unix^...|fallback>` so each reader sees their own time,
  with the school-zone time as the fallback.
- `unfurl_links` and `unfurl_media` are false, so links show no preview.
- Slack has no switch that turns pings off. What a person typed has `&`, `<` and `>` escaped, which
  is what Slack's mention and link syntax is built from, and `link_names` is never sent.

### 5.3 What Slack answers

| Answer | The row | The connection |
| --- | --- | --- |
| 200 | `sent` | |
| 404, 410, 403, or a body of `no_service`, `no_active_hooks`, `no_team`, `invalid_token` | `skipped` | `broken`, every queued row skipped, the address never used again |
| 429, a 5xx, no answer | back to `pending` after `Retry-After` (a minute at least), within the attempts limit and the window | |
| any other 4xx | `failed` with the status code | |

Log lines carry the status code and one of a fixed list of Slack's error words, never the body.

### 5.4 To settle with a test workspace (the maintainer is running this)

1. Whether "@channel" or "@here" typed into a meeting's title pings anyone in a webhook post.
2. Whether Slack accepts `http://localhost:5173/app/slack/callback` for local testing.
3. What a post answers after the app is removed from the workspace.
4. Whether two teams installing into one workspace get two independent webhooks, and whether
   removing one leaves the other working.
5. Whether a bot token comes back when only `incoming-webhook` is asked for.

A result that contradicts 5.1 to 5.3 is a dated amendment here before Slack's code is written.

## 6. Web client

- `features/chat/`: `ChatCard` (lazy, mounted by the team's page for a member), `ChatSettingsModal`
  (the dialog: the kit Modal with a Tabs strip in its `tabs` slot, each tab's `icon` the service's
  mark), `ProviderPanel` (one tab's content, the same component for every service), `ChatCallback`
  (both callback routes, told which service by the route), `chatModel.ts` (the toggles and their
  words, each service's label, mark and copy, the summary line).
- `lib/api/chat.ts` (`chatApi`), not spread into `api`, so the first download holds none of it.
- `SlackIcon` joins `DiscordIcon` in the kit's brand icons, drawn in the text colour.
- Disconnect is asked in a row inside the dialog (the kit's InlineConfirm): a dialog never opens over
  a dialog.
- `features/discord/` and `lib/api/discord.ts` are removed.

## 7. Order of work

1. **The core, with Discord on it.** The renamed tables, `app/chat` with the provider seam and
   the Discord provider, the moved routes, the card and the tabbed dialog, the docs. Discord behaves
   as before. Labelled `needs-prod-sql`.
2. **Slack.** The provider, its settings, the callback route, the tab, the deploy steps. Written
   after the answers in 5.4 are in.
3. Commands, for both services: its own spec.

## 8. Testing

- The existing Discord tests move with the code and keep their assertions: the windows, the keys, the
  claim, the checks before sending, each answer's outcome, the state's signature.
- New: the registry (unknown and unconfigured names), two services on one team (planned once each,
  posted separately, one breaking leaves the other), the shared hostile-title set through every
  `render`, the routes' 404 for a service that is off.
- The rename (existing rows kept, run twice to show it is idempotent), the new constraints and the
  claim are checked on
  DEV in a transaction that rolls back, since the test double enforces none.
- Web client: the card's summary for each mix of states, the dialog with one tab and with two, each
  tab's three states, Disconnect's row, the callback for each service.

## 9. Decisions, as the maintainer settled them (2026-12-27)

- The generic name is **chat** (`app/chat`, `chat_connections`), because `messages` already names the
  app's own inbox.
- The live tables are renamed in place; PROD edits are safe while nobody uses the feature (3).
- One setting, `CHAT_REMINDERS`, lists the services that post; old setting names are deleted (2).
- The Discord routes move to `/chat/{provider}` with no alias left behind.
- Slack asks for `incoming-webhook` only for now (5.1).
- Each tab's logo sits to the left of its name, in the strip under the dialog's title. The logos are
  inline SVG components in the kit's brand icons, drawn in the text colour.
