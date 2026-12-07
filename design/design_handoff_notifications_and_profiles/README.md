# Handoff — header notifications and profile pages, 2026-11-19

## Overview
Two things that meet in the header. **Notifications**: the bell, the search trigger and the profile button become one
family (one height, radius, surface and icon size, on desktop and on a phone); the bell is the lucide `Bell` on the kit's
`IconButton`, its count the kit's `UnreadBadge` capped at "9+", and its panel the kit's `Popover` holding a list with
**Unread · All** (the last 30 days), so a read notification is never lost. Every item says its kind, where it is from and
when; a day of messages from one conversation is one row. **Profiles**: a person has a read-only page at
`/app/people/:userId` that shows only what the viewer may already see, and a name across the app becomes a link to it, with
a small hover card where names are dense. The kit grew three pieces (§5) and two feature families (§3, §4).

Read with: the brief (`uploads/2026-11-19-notifications-and-profiles/README.md`), `NOTES.md` here (decisions, the §12 answers,
the kit additions, what the APIs must gain, where the brief and the checkout disagree, port questions), each component's
`.d.ts` (props) and guide (usage and ARIA pattern), the galleries (`components/navigation/header.card.html`,
`components/notifications/notifications.card.html`, `components/people/people.card.html`, `components/primitives/primitives.card.html`)
and the screens `ui_kits/grepthink/notifications.html` and `ui_kits/grepthink/profile.html` (demo bars: role, unread count,
data, width; viewer, person, data, width).

## Decisions (brief §2) and how they landed
1. **One family** — `HeaderActions` lays out `NotificationsBell`, `SearchTrigger`, `ProfileMenu`: **36px** tall (was 40 · 37 · 40),
   radius `--gt-radius-sm`, white with `--gt-shadow-card` and a transparent 1px border, `--gt-canvas` on hover and while open,
   18px lucide outlines at 2px; **44 × 44** each at the header's 768px breakpoint. ⚑ The search trigger's look is the reference;
   the bell is the kit's `IconButton` in a new `raised` variant (§5).
2. **The bell is lucide `Bell`**, outline, `currentColor`, 18px. `mingcute_notification-fill.svg` goes.
3. **The count is `UnreadBadge max={9}`**: 18px red pill, "9+" past nine; the button's name carries the real number.
4. **Popover + list, ⚑ Unread · All** — `SegmentedControl` (size sm, full width) in the panel; All is the last 30 days.
5. **Kind, title, body, where, when** — `NotificationItem`: the kind as a 32px tile *and* as words to a screen reader; one or two
   lines of body; "CSE 115A · Trailhead · 3 h ago". ⚑ Messages from one conversation on one day are grouped (NOTES §1.2).
6. **Mark all read stays; a row is marked read without opening it** ("Mark read", lucide `Check`). Nothing is deleted.
7. **No settings in the panel** — a "Notification settings" link at its foot opens Settings → Email.
8. **`/app/people/:userId`** ⚑ (the brief's path kept) — `ProfilePage`; names link to it through `PersonLink`.
9. **No new exposure** — the page renders only what the profile answer carries; the server applies brief §4 (NOTES §4).
10. **Your own page** has "Edit profile" (opens Settings); the page itself is read-only.
11. **Light, flat, the kit and tokens only** — no new tokens, no raw hex, no marketing tokens.

## Rules applied
- **The kit only.** Bell: IconButton + UnreadBadge + Popover. Panel: Button, SegmentedControl, EmptyState, Skeleton, IconButton,
  NewDot. Profile: Card, Avatar, AvatarGroup, Tag, Badge (`projectRole`), Button, EmptyState, Skeleton. `notifications.css` and
  `people.css` re-declare no kit block; they adjust the kit only from their own classes (`.gt-notifications-bell .gt-notifications-bell__count`,
  `.gt-notifications__state .gt-empty--card`, `.gt-profile-staff .gt-card__header`). The only hand-built controls are the row
  button (`.gt-notif__main`, a list row, as Menu's rows are) and plain links.
- **Status pills**: none in this round. Roles in a class are neutral `Tag`s ("CSE 115A · Student"); project roles are the Badge's
  `projectRole`. No new status keys.
- **Times** in the viewer's zone (`NotificationsModel.formatWhen`): "Just now", "12 min ago", "3 h ago" under a day, a date after.
- **WCAG 2.1 AA** (contrast figures in NOTES §6); every action by keyboard with its kit pattern (§6); 44px targets on phones;
  reduced motion honoured (the Popover's own fallback; the rows and links drop their transitions); the count announced politely.

## 1. The header — `components/navigation/HeaderActions` (+ the three controls)
`.gt-header-actions`: `display: flex; align-items: center; gap: 12px`; at `max-width: 768px` the gap is `--gt-space-sm` and the three
controls are `44 × 44` together (the search trigger hides its label and keycaps, the profile button its chevron and centres the
avatar). The header itself (`.app-header`, 64px, white) is unchanged.

| Control | Box | Content | States |
| --- | --- | --- | --- |
| Bell — `IconButton variant="raised" size="md"` | 36 × 36, radius 7, 1px transparent border, white, `--gt-shadow-card` | lucide `Bell` 18px in `--gt-text-secondary`; `UnreadBadge` at `top/right: -6px` (−4 on phones), 2px `--gt-surface` ring | hover and `aria-expanded="true"`: `--gt-canvas`; focus: `--gt-focus-ring, --gt-shadow-card` |
| Search — `SearchTrigger` | 250 × 36 (was 37), the same surface | lucide `Search` 18px, "Search" 14/500, the ⌘K keycaps | as the bell (it opens a dialog: no expanded state) |
| Profile — `ProfileMenu` button | 36px tall (was 40), `padding: 0 8px 0 3px`, the same surface | 28px Avatar inset 4px (or lucide `User` 18px in a 28px canvas disc), 6px gap, chevron 16px | as the bell; on phones a 44px square, the avatar alone |

Bell semantics: `aria-label` "Notifications" or "Notifications, 12 unread"; tooltip "Notifications" below; `aria-haspopup="dialog"`,
`aria-expanded`, `aria-controls` (while open). Its live region (`role="status"`, visually hidden) says "1 new notification" /
"3 new notifications" when the count rises between two reads — not on the first read, not on a refetch that changes nothing, not
when it falls.

## 2. The panel — `components/notifications/NotificationsPanel` in `NotificationsBell`
`Popover align="end" padded={false}` (`.gt-notifications-bell__popover`: 400px, `max-width: calc(100vw - 16px)`, 2px extra top
margin like the profile menu's), holding `<div role="dialog" aria-labelledby>` → `NotificationsPanel`:
- **Head** (`min-height 48px; padding 8px 8px 2px 16px`): "Notifications" h2 16/600; **Mark all read** (`Button ghost sm`, `CheckCheck`)
  while anything in the window is unread.
- **Views** (`padding 6px 16px 12px`, a `--gt-border-subtle` rule under it): `SegmentedControl size="sm" fullWidth ariaLabel="Show"`,
  **Unread** with its count (`count`), **All**.
- **List** (`.gt-notifications__scroll`: `max-height: min(600px, 100vh − 96px)` for the panel, `overscroll-behavior: contain`): sticky
  day labels **Today · Yesterday · Earlier** (11/600 caps, `--gt-tracking-wide`, `--gt-text-tertiary`, white behind), then rows.
- **Foot** (`padding 6px 8px`, a rule above): **Notification settings** (`Button ghost sm`, lucide `Settings`); in All, "Last 30 days".

**Rows — `NotificationItem`** (`.gt-notif`, radius 7, hover `--gt-surface-muted`):
- the row button `.gt-notif__main`: `padding 10px 6px 10px 20px; gap 12px`; focus `inset --gt-focus-ring-tight`.
- unread: `NewDot` at `left 7px; top 17px`; title 14/600 `--gt-text-primary`; Mark read (`IconButton sm` ghost, `Check` 16, tooltip
  left) at the end, `padding 8px 4px 0 0`. Read: no dot, title 14/500 `--gt-text-secondary`, body `--gt-text-tertiary`, no button.
- kind tile `.gt-notif-kind`: 32 × 32, radius 7, a 16px icon; tones in §5 of the guide (`NotificationIcon`) and NOTES §3.
- title and body: two lines each at most (`-webkit-line-clamp: 2`, `overflow-wrap: anywhere`); body 13px / 1.45.
- meta: 12px `--gt-text-tertiary`, "where" ellipsed first (`min-width: 0`), " · ", `<time dateTime title="Thu, Nov 19, 2:12 PM">`.
- a group: "3 messages from Ravi Patel and Ashton Liu", the latest message with its sender as the body, the latest time; its
  button says "Mark 3 messages read"; opening it marks every message in it read.

Where a row opens (`NotificationsModel.routeFor`, from `Header.tsx`'s `notificationPath` / `classNoticePath`, plus mentions):

| type | opens |
| --- | --- |
| `message` | `/app/messages/{conversation_id}` |
| `mention` | the card on its team's board: `/app/projects/{team.id}/board` with the card open (needs `team`) |
| `join_request`, `join_rejected` | `/app/home` with `{ openRequests: true }` |
| `join_request_unreviewed`, `project_created`, `member_removed` | `/app/projects/{project_id}` |
| `document_finalized` | `/app/documents/{document_id}` |
| `upload_roster`, `email_undeliverable` | `/app/roster` in that class (the class is selected first, as today) |
| `late_window_opened` | `/app/assignments` in that class |
| `complete_profile` | Settings (Profile) |

## 3. Interactions and keyboard (brief §6)
- **Open**: click, Enter or Space on the bell → focus moves to the first row (the view switch when the list is empty, loading or failed).
- **Rows** are one roving tab stop: ↑ ↓ move, Home End jump, Enter or Space opens. **Tab** goes from the active row to its Mark read,
  then to Notification settings; Shift+Tab from a row reaches the view switch (← → switch views), then Mark all read.
- **Open a row**: the host marks it read (optimistically) and navigates; the panel closes; the bell takes focus back until the router
  moves it.
- **Mark read**: the panel stays open; focus moves to the next row (in Unread the row that took its place, in All the one below; on the
  last row the one above; on an empty list the view switch). **Mark all read**: focus to the view switch.
- **Switching views** keeps each view's scroll position and active row.
- **Close**: Esc (focus to the bell), a click outside (focus stays where it went), tabbing out of the panel, opening a row, Notification
  settings.
- **Phones**: the same panel as a sheet pinned under the header — `position: fixed; top: calc(var(--gt-app-header-h, 64px) + 4px);
  left/right: 8px; max-height: calc(100dvh − header − 16px)`; rows `min-height: 44px` (`padding 12px`), Mark read and the switch 44px.

## 4. The profile page — `components/people/ProfilePage` (`/app/people/:userId`)
Read-only, `.gt-profile` (`max-width 1040px`, gap 24, a size container). The app header's h1 says "Profile".
- **Header card** — `ProfileHeader` (card body padding 24; 16 on phones): Avatar `xl` 64; name h2 24/600 (`--gt-text-h2`,
  `--gt-tracking-tight`; 20px on phones); school with lucide `School` 16; a neutral `Tag` per shared class ("CSE 115A · Student");
  links 13/500 `--gt-text-secondary`, underlined in `--gt-border-strong` (3px offset): GitHub, LinkedIn (the codebase's `BrandIcons`
  outlines, the handle as text) and, only when the answer carries it, the school email in Fira Code 12.5 (`mailto:`). The one action
  (`Button outline sm`): **Edit profile** (own page, lucide `UserPen`) or **Message** (lucide `MessageCircleMore`).
- **Teams** — `ProfileTeams`: "Teams" 16/600, a grid of bordered Cards (`repeat(auto-fill, minmax(260px, 1fr))`, gap 16): the class (h4),
  "Fall 2026 · Student"; the team (15/600, a link to its page), `Badge projectRole`, `AvatarGroup` (max 5, sm) + "4 teammates",
  "Open team page →" (13/500 `--gt-primary`). No team: "Not on a team in this class yet."; a TA or instructor: "Teaching assistant in
  this class." / "Teaches this class."
- **For staff** — `ProfileStaffLinks` (only for a TA or instructor of a shared class where the person is a student on a team): a Card,
  "Only TAs and instructors of CSE 115A see this."; 44px rows with a 32px sunken icon tile, a label (14/500), a detail (12px tertiary)
  and a chevron: Team board, Documents, TSRs, Attendance. Beside Teams (300px) once the page is 860px wide, under it below.
- **Own page**: a nudge when nothing is filled in ("Add a photo, your school, GitHub and LinkedIn so teammates know who they are working
  with. Edit profile"), and "People who share a class with you see this page, without your school email." (12px tertiary, lucide `Eye`).
- **States**: loading (Skeleton header + a card, `aria-busy`, hidden "Loading profile") · **hidden** — no class in common *or* no such
  user, the same page for both: EmptyState page, lucide `LockKeyhole`, "You can't see this person", "A profile is visible to people
  who share a class with its owner.", **Go to Home** · failed (EmptyState error, Try again).

## 5. Ways in, and the kit additions
- **`PersonLink`** (`display/`, kit) — a name as the link to `/app/people/:userId`: the text's own colour; `plain` underlines on hover
  (cells, rows, headings), `inline` keeps a quiet underline at rest (inside a sentence). Focus `--gt-focus-ring-tight`.
  - roster: the name in the first cell is the row's link (the kit's first-cell rule; Avatar `sm` beside it);
  - a team's member list (the project page, `ProjectMembersPopover`): the name;
  - a message header (a direct message): the person's name as the heading's link;
  - a document's "saved by" line: "Saved Nov 18 at 9:42 PM by Maya Chen" with `variant="inline"`.
- **`PersonHoverCard`** (`display/`, kit, ⚑) — on pointer hover of a `PersonLink` given `card`: Popover `sm` (radius 7, 280px), Avatar
  `lg` 48, the name 15/600, "Student · CSE 115A", "Trailhead · Product Owner" (12px secondary), "View profile →" (13/500 green).
  150ms intent, 300ms grace (the members panel's timings), Esc closes; never on touch or keyboard focus. Fed from data the row has.
- **`IconButton variant="raised"`** (`primitives/`, kit) — white, `--gt-shadow-card`; `--gt-canvas` on hover and `aria-expanded`;
  focus ring over the shadow. Gallery: `primitives.card.html`.
- **`HeaderActions`** (`navigation/`) — the group's layout and its phone sizes (§1). Layout code in the codebase, like SidebarNavItem.
- Changed, not added: `SearchTrigger` 36px (44 on phones); `ProfileMenu`'s button 36px, the 18px user icon, the open grey, the phone
  square.

## 6. Data contract
`NotificationsBell` / `NotificationsPanel` take `notifications: AppNotification[]` (`NotificationsModel.d.ts`): today's row plus the
optional `actor`, `class`, `team`, `conversation` the design asks for; `unreadCount` (the answer's); `status`; `now` and `timeZone`.
`ProfilePage` takes `profile: PersonProfile` (`PeopleModel.d.ts`): brief §7's shape plus `shared[].term` and `shared[].viewer_role`.
What each endpoint must gain is in NOTES §3–§4.

## 7. Files (codebase)
- `frontend/src/components/`: `IconButton` (`raised` + its test, guide and preview), `PersonLink/` (new: `PersonLink.tsx`,
  `PersonHoverCard.tsx`, guide, preview, tests).
- `frontend/src/features/app/components/Layout/`: `Header.tsx` (the bell, its dropdown and its click-outside go; renders
  `NotificationsBell` in `.app-header__right`), `Header.scss` (`.app-header__right` → the `.gt-header-actions` rules; the bell and badge
  blocks go), `ProfileMenu.tsx` / `ProfileMenu.scss` (36px, the 18px icon, the open grey, the phone square).
- `frontend/src/features/search/components/SearchTrigger.tsx` + `search.scss` (36px; 44px under 768px).
- `frontend/src/features/notifications/`: `components/NotificationsBell.tsx`, `NotificationsPanel.tsx`, `NotificationItem.tsx`
  (+ `NotificationIcon`), `notifications.scss` (1:1 from `notifications.css`), `notificationsModel.ts`; `hooks/useNotifications.tsx`
  (the 30-day list, the views, paging, optimistic and multi-id mark read).
- `frontend/src/features/people/`: `pages/PersonPage.tsx` (a `lazy()` route `people/:userId` in `App.tsx`), `components/ProfileHeader.tsx`,
  `ProfileTeams.tsx`, `ProfileStaffLinks.tsx`, `people.scss` (1:1 from `people.css`), `peopleModel.ts`; `lib/api/profiles.ts`.
- Names → `PersonLink`: `features/app/pages/Roster.tsx`, `features/app/components/Project/ProjectMembersPopover.tsx`, the Messages
  conversation header, `features/documents/components/DocumentShell.tsx` / `RevisionsDrawer.tsx` / `DocumentsTab.tsx`.
- Backend: `app/notifications` (the list's view, window and cursor; the context fields), `app/profiles` (`GET /api/profiles/{user_id}`'s
  new answer and its authorization), the agent catalog. `frontend/src/assets/mingcute_notification-fill.svg` is deleted.

## 8. Class names to keep
`.gt-header-actions` · `.gt-icon-button--raised` · `.gt-notifications-bell` (`__button`, `__count`, `__popover`) · `.gt-notifications`
(`__head`, `__title`, `__views`, `__scroll`, `__day`, `__list`, `__section`, `__state`, `__loading`, `__ghost`, `__ghost-lines`, `__foot`,
`__window`) · `.gt-notif` (`--unread`, `--read`, `--group`, `__dot`, `__main`, `__text`, `__title`, `__body`, `__meta`, `__where`, `__sep`,
`__time`, `__actions`) · `.gt-notif-kind` (`--sm`, `--message`, `--team`, `--attention`, `--deadline`, `--document`, `--neutral`) ·
`.gt-person-link` (`--plain`, `--inline`, `-wrap`, `__popover`) · `.gt-person-card` (`__top`, `__text`, `__name`, `__line`, `__view`) ·
`.gt-profile` (`__head`, `__body`, `__body--staff`, `__aside`, `__nudge`, `__nudge-link`, `__visibility`, `__ghost-head`, `__ghost-lines`,
`__ghost-card`) · `.gt-profile-section__title` · `.gt-profile-header` (`__avatar`, `__main`, `__name`, `__school`, `__roles`, `__links`,
`__link`, `__link--mono`, `__nolinks`, `__actions`) · `.gt-profile-teams` (`__grid`, `__none`) · `.gt-profile-team` (`__body`, `__row`,
`__name`, `__mates`, `__count`, `__open`, `__empty`) · `.gt-profile-staff` (`__group`, `__class`, `__links`, `__link`, `__icon`, `__text`,
`__label`, `__detail`).

## 9. What the design files are
Design references in HTML/JSX — intended look and behaviour, not production code to copy. Recreate in grepthink2.0 (React 19 + TS +
SCSS + Vite + Supabase) with its patterns: BEM SCSS, `--gt-*` custom properties, lucide-react icons by the names in the guides,
react-router `Link` / `useNavigate`. `components/notifications/*.jsx` and `components/people/*.jsx` are close to production shape
(typed props in each `.d.ts`); the two Models are pure and port as `notificationsModel.ts` / `peopleModel.ts`. Throwaway:
`notificationsData.js`, `peopleData.js` (sample answers, the clock pinned to Thu Nov 19, 2026, 2:30 PM PT),
`notificationsRound.js` (the round compiled for pages whose bundle predates it — rebuilt from the sources, never edited), the screens'
demo bars. **Fidelity: high** for layout, states, copy, keyboard and the phone sheet.
