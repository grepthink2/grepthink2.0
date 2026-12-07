# Notes — header notifications and profile pages, 2026-11-19

## 1. Answers to brief §12
1. **Popover or full-width sheet on a phone?** A sheet — the same Popover and panel, pinned under the header at the header's 768px
   breakpoint: `position: fixed`, 8px from each side, from `var(--gt-app-header-h) + 4px` to 8px above the bottom, the list scrolling
   inside. A 400px popover anchored to a 44px bell would overflow a 375px screen or need clamping that moves its edge about; a full-height
   drawer or a page would hide the header, need its own close button and a scroll lock, and change the focus model. The sheet keeps
   everything the desktop panel has (dialog semantics, roving rows, Esc, tab-out), the bell stays visible and grey as the way out, and
   one thumb reaches every 44px row. `HeaderActions` makes the three controls 44 × 44 at the same breakpoint.
2. **Grouping.** Yes, one kind only: **messages from one conversation on one local day** become one row — "3 messages from Ravi Patel
   and Ashton Liu", the latest message (with its sender) as the body, the latest time, "Mark 3 messages read". Opening it opens the
   conversation and marks every message in it read. A busy team channel otherwise fills the panel with "New message from …" rows that
   all lead to the same place. **Not grouped**: mentions (each is addressed to the reader and opens a different card), join requests
   (each needs its own decision), documents, roster and account notices (each is one thing to act on). Grouping by team within a day
   was considered and left out: it would mix things that open in different places. Grouping is presentation only
   (`NotificationsModel.groupNotifications`); the API keeps one row per message. A read group stays in All as one row.
3. **What the notifications answer must gain** — §3 below: `class`, `team`, `actor`, `conversation`, a `view` and a cursor, the 30-day
   window, and a multi-id mark read.
4. **Is the hover card worth its weight?** Yes where names are dense and the next question is "who is this?" — the roster, a team's
   member list, a message header. It is cheap: one kit component on the Popover, fed from data the row already has (no fetch), the
   members panel's hover timings. It is not worth it in running text (a "saved by" line) or on touch, so there it is a plain link. Ship
   the links first; the card can land in the same pull request or the next one without changing a link.
5. **Several shared classes: one list or a switcher?** One list, a card per class, the viewer's current class first. A person shares
   two or three classes with someone at most, the cards are short, and a switcher would hide the fact that someone is, say, a student in
   one class and a TA in another (`profile.html` → Viewer: Instructor).
6. **Left out because it would expose what a classmate should not see**: grades, TSR text and attendance (brief §9 — staff get links to
   the existing staff views, which enforce their own rules, not the data inline); the school email for classmates; the login email for
   anyone but the person; the account role (instructor/student) — only class roles show; classes the viewer does not share with the
   person; last-active or online state; the person's own join requests and their history of teams. The hover card shows nothing the row
   it opens from did not already show. The not-visible state reads the same for "no class in common" and "no such user", so the page
   never confirms that an account exists.

## 2. Decisions made in this round
- **The header family is 36px**, not 40 or 37: the search trigger (the reference) was 37, the kit's IconButton sizes are 28 / 36 / 44, and
  36 needs no new size; on phones all three are the kit's 44. The avatar (28px) sits 4px inside the 36px button. The chevron stays 16px
  (a disclosure mark beside the 18px icons) and goes on phones, where the button is the avatar alone.
- **Open looks like hover** (`--gt-canvas`) on the bell and the profile button (`aria-expanded="true"`), so the control whose panel is up
  reads as pressed. Hover and open are 1.16:1 against the white header — a hover cue, not the focus indicator (the ring is).
- **The bell's tooltip says "Notifications"** below the button; the name carries the count ("Notifications, 12 unread", the real number
  even when the badge says "9+"). The UnreadBadge's own hidden words sit inside a control named by `aria-label`, so nothing is read twice.
- **The panel is a non-modal dialog** (`role="dialog"`, labelled by its h2) inside the Popover: focus moves in, is not trapped, and Esc,
  an outside click or tabbing out closes it — the ProfileMenu's rules.
- **"Dismiss" becomes "Mark read"** (lucide `Check`): today's × removed an item for good; now nothing is deleted, so the word is what
  happens.
- **Day labels** (Today · Yesterday · Earlier) in both views: All spans 30 days, and the labels make a long list scannable without
  repeating dates.
- **Kinds have tints as well as icons**: messages blue, team green, things to act on amber, documents purple, the account grey. Every type
  has its own icon and its own spoken label, so the tint is never the only cue.
- **The row's title stays the backend's** ("Document finalized", "New join request") — the design adds the kind tile, the where-line and the
  actor fields rather than rewriting copy. Port question 5 suggests a few better titles.
- **A "Message" button on someone else's profile** (outline sm, lucide `MessageCircleMore`): the members panel already offers it; a profile
  without it would be a dead end. Hidden when the host passes no `onMessage`.
- **Profile links are quiet** (the text colour, a `--gt-border-strong` underline), not the accent blue: a page of blue links would shout;
  the underline keeps them recognisable as links (WCAG 1.4.1).
- **Not visible is one state** for "no class in common" and "no such user" (see §1.6).
- **The staff block sits beside Teams from 860px of page width** — a container query, because the sidebar and the window both narrow the
  page; under it on narrower pages.

## 3. What the notifications answer must gain (`GET /api/notifications`)
Today: up to 50 newest rows, `{ id, type, title, body, entity_type, entity_id, read_at, created_at }` + `unread_count`; the client filters
to unread. The design needs:
- On each row: **`class: { id, name } | null`** and **`team: { id, name } | null`** (the where-line; `team.id` is also what a mention needs to
  open its card on the board), **`actor: { id, name, image_url } | null`** (who sent, mentioned, requested, finalized; groups name their
  senders from it), and for messages **`conversation: { id, name, kind: 'team' | 'direct' | 'class' }`** ("Direct message", "#general").
  All of these are already known where each notice is created (`notify_*` in `app/notifications/controller.py` has the names in hand);
  storing ids and joining names on read keeps renamed teams current.
- **The window and the views**: `GET /api/notifications?view=unread|all&before=<created_at>&limit=30` → `{ notifications, unread_count,
  next_before }`. `all` is the last 30 days, read and unread; `unread` is every unread row in the window. The client pages with
  `next_before` as the list scrolls.
- **Mark read for several ids**: `POST /api/notifications/read` with `{ ids: [...] }` (a group of messages, in one round trip; today one
  call per id). `read-all` stays.
- Ids and enums in `meta` as today; no names in logs.

## 4. What the profile answer must gain (`GET /api/profiles/{user_id}`)
The design assumes brief §7's shape plus two fields on each shared class — **`term`** ("Fall 2026") and **`viewer_role`** (the viewer's own
role in that class, which decides the staff links):

```
{ person: { id, name, image_url, school, github, linkedin, school_email? },
  shared: [{ class_id, class_name, term, role, viewer_role,
             team: { project_id, name, project_role, members: [{ id, name, image_url }] } | null }],
  is_self, staff_links }
```

Authorization (in Python, as every read): the viewer and the person must share at least one class (`class_enrollments` or
`classes.created_by` on both sides), else **404 with the same body as an unknown id** (the page shows one not-visible state for both).
Per field:

| Field | A classmate | A TA or instructor of a shared class | The person themself |
| --- | --- | --- | --- |
| name, image_url, school, github, linkedin | yes | yes | yes |
| shared classes, role, team, project role, teammates | shared classes only | shared classes only | all of their classes |
| school_email | no | yes | yes |
| staff_links | false | true where they are staff and the person is a student | false |
| login email, account role | no | no | no (Settings has them) |

## 5. Kit additions, status keys, tokens
- **`IconButton variant="raised"`** (`primitives/`): `.gt-icon-button--raised` — `--gt-surface`, `--gt-shadow-card`; hover and
  `[aria-expanded="true"]` `--gt-canvas`; focus `--gt-focus-ring, --gt-shadow-card`. Gallery: `primitives.card.html`.
- **`PersonLink`** + **`PersonHoverCard`** + `projectRoleLabel` (`display/PersonLink.jsx`, styles at the end of `display.css`).
  Gallery: `people.card.html` (ways in, the card, plain and inline × rest, hover, focus).
- **`HeaderActions`** (`navigation/`, styles at the end of `navigation.css`). Gallery: `header.card.html`.
- Changed: `SearchTrigger` (36px; a phone rule at 768px, 44px), `ProfileMenu` (36px button, 18px user icon, the open grey; the header's
  phone square), `gallery.css` (the header family's forced hover and focus looks), `styles.css` (imports `notifications.css` and
  `people.css`).
- **Status keys**: none. **Tokens**: none new — the kinds' tints are the existing soft/text pairs; the sheet reads the layout's
  `--gt-app-header-h` (published by `Header.tsx`, 64px when absent).
- Nothing in §9 was turned down; there is no `ProfileHeader` in the kit — it is a feature component (`features/people/`), as only the page
  uses it.

## 6. Contrast (WCAG 2.1 AA)
Title unread `--gt-gray-800` 13.2:1 · title read and body `--gt-gray-700` 10.1:1 · meta, read body, day labels, the Unread count
`--gt-gray-600` 6.2:1 (5.9:1 on the row hover) · kind icons on their tints: message 7.7:1, team 6.3:1, attention and deadline 5.7:1,
document 5.9:1, neutral 8.7:1 · Mark all read, Open team page, View profile `--gt-green-500` 4.9:1 · UnreadBadge white on `--gt-error`
4.8:1 · NewDot and the focus ring `--gt-blue-500` 4.3:1 (graphical, ≥ 3:1).

## 7. Where the brief and the checkout disagree
The checkout read was `beta` at `0026a987` (2026-11-23), four days newer than the brief.
- **Twelve types, not ten.** `NOTIFICATION_TYPES` adds **`mention`** (its own type, entity `scrum_story` / `scrum_task`, title "Ashton Liu
  mentioned you on GT-42") and **`late_window_opened`** ("Late submissions open for TSR 3", entity the class). Both are designed: an `AtSign`
  tile that opens the card on the board, and a `CalendarClock` tile that opens the class's Assignments page (as `Header.tsx` does).
- **Mentions open nothing today**: `notificationPath` has no case for `scrum_*` entities. The design opens the card on its team's board,
  which needs `team.id` (§3).
- **"Member left your project" is filed as `join_request`** (`notify_member_departure`), so it opens Home's join requests and would get the
  join-request icon. It should be `member_removed` (opens the team's page), like "Team member removed".
- **The list is the newest 50 rows**, not a window: All needs `view=all` and a cursor (§3).
- The header today: the bell is a 40 × 40 `.app-header__icon-button` with the Mingcute glyph as an `<img>` (darkened by a filter) and a
  24 × 24 badge with its own shadow; the search trigger is 250 × 37; the profile button is `6px 12px` around a 28px avatar (40px). As
  the brief says.
- **Breakpoints**: the header switches to the hamburger at `max-width: 768px`, the kit's 44px targets at `767px`. `HeaderActions` uses 768,
  so the three controls change size together with the hamburger.

## 8. Questions for the port
1. **Settings on a tab.** "Notification settings" should open Settings on its Email tab and "Edit profile" on its Profile tab. Settings is a
   lazy modal and `/app/settings` redirects to Home: does `onOpenSettings` take a tab (`openSettings('email')`), or should Settings get a
   URL (`/app/settings/email`)?
2. **Prefetch.** `NotificationsBell`'s `onOpenChange(true)` is the hook to refetch on open (realtime may have been down); the search trigger
   warms its index the same way.
3. **Optimistic mark read.** The panel moves focus as soon as the row changes; `useNotifications.markRead` updates after the request today.
   Flip it to update first and roll back on failure (a Toast "Couldn't mark it read" and the row comes back).
4. **The hover card's data.** Each list that renders `PersonLink card` must already hold the role and team; the roster and the members panel
   do. If a list does not, render the plain link rather than fetch on hover.
5. **Better titles** (backend copy, optional): "Document finalized" → "Night Owls handed in its Sprint 2 report" (the body says the same
   today, so the title can carry it); "New join request" → "Sam Okafor asked to join Trailhead"; "Team member removed" → "Diego Ramos left
   Trailhead". The design shows today's copy.
6. **`--gt-app-header-h`** is set on `.app-view` by `Header.tsx`'s ResizeObserver; the sheet reads it, so a class page's taller header
   (with breadcrumbs) still clears. Keep publishing it.
