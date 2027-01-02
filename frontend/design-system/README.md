**GrepThink 2.0** is a team & project management web app built for UCSC's software-engineering
capstone sequence (CSE 115A/B/C). Students form teams around projects, submit **TSRs**
(Team Status Reports — peer evals with a contribution %, what went well and what to improve),
fill **interest/staffing forms** (ranked project preferences), message teammates, and track
assignments. Instructors run classes, rosters, staffing and grading; TAs manage team meetings
and attendance. **One app, three permission lenses** — Student, TA, and Instructor share a single
design language; only content and permissions differ. Never design three separate looks.

## Using this system

The components here are the app's own, built from its code: a design made with them maps one to
one onto components that ship.

**Load, in this order:** `tokens.css`, `components/bundle.css`, React and React DOM 18
(`components/lib/react.production.min.js`, then `components/lib/react-dom.production.min.js`), then
`components/bundle.js`. The bundle reads `window.React` and `window.ReactDOM` and puts every export
on `window.GrepThinkDesignSystem_36e7e3`:

```jsx
const { Button, Card, Badge, Icon } = window.GrepThinkDesignSystem_36e7e3;
```

**Fonts:** Poppins and Fira Code come from Google Fonts. Every preview links them; add the same
stylesheet to your page (on a canvas, in its `<helmet>`):

```html
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Fira+Code:wght@400;500&family=Poppins:wght@400;500;600;700&display=swap">
```

- **Read a component's guide before you use it.** `components/<Name>/README.md` says when to use it,
  the props that matter, what you supply and what to avoid; `components/index.d.ts` has its props
  (usually `<Name>Props`). Companions (`MenuItem`, `TabPanel`, `AvatarGroup` and the like), hooks
  (`useDialog`, `useTableSort`) and helpers (`BADGE_STATUS`, `hashColor`) are on the namespace too,
  each described in the guide of the component it belongs to.
- **Lay out your own markup with the tokens.** `tokens.css` declares the `--gt-*` custom properties
  that `tokens.json` lists with their usage; `components/bundle.css` declares the few it cannot hold
  (including the focus rings, transitions, motion's times and curves, font stacks and shadows built from
  other tokens). Use them as in
  `background: var(--gt-surface)`, `gap: var(--gt-space-md)`, `border-radius: var(--gt-radius-md)`.
  Never write a hex value or a size that a token already names.
- **Don't restyle the components.** Their classes start with `gt-` (DatePickerField's calendar uses
  `dpf`): put your own class on a wrapper and place the components from there.
- **Links:** Button and Card take `to`, and a Table row `rowTo`, for an in-app route. There is no
  router on a canvas, so each renders a plain `<a href>`.
- **Icons:** `<Icon name="Trash2" size={16} />` places any icon the app uses (Iconography, below).

## Themes

Use the Theme control in each kit preview to switch between Light and Dark. In your own canvas, set
`data-theme="light"` or `data-theme="dark"` on the document root. If your example opens a portal,
its content follows the document root as well.

Primitive colours are fixed across themes. Use semantic aliases such as `--gt-canvas`,
`--gt-surface` and `--gt-text-primary` so your layout follows the theme. Raised surfaces step
lighter in dark with `--gt-surface-raised`. Pair `--gt-primary` with `--gt-on-primary` and other
solid fills with `--gt-on-fill`. Pair `--gt-surface-inverse` with `--gt-text-inverse`.

## CONTENT FUNDAMENTALS
- **Voice:** plain, task-first, friendly-but-not-cute. Verb-led labels: "Join a Class",
  "Create Project", "Browse Projects", "Mark attendance", "See All".
- **Casing:** Title Case for page titles, nav items and buttons ("Upcoming Deadlines",
  "Edit Submission"); sentence case for helper text and descriptions. A sidebar group's
  title is Title Case too, in semibold ("Team", "Coursework").
- **Person:** second person ("your team", "Welcome Back, Josh"). The app addresses the student;
  it never says "I".
- **Numbers & dates:** "Jan 18, 2026" date format; counts as "4 members", "8" unread. IDs,
  join codes and emails render in the system monospace stack.
- **Emoji:** none in UI chrome. Emoji may appear in user-generated message content only.
- **Statuses** are short pills: "Active", "Due Soon", "Not Started", "Completed", "Submitted",
  "In Progress".
- **Domain nouns:** classes & enrollments, rosters, projects, teams, project members with roles
  (Owner, Product Owner, Scrum Master, Admin, Member), join requests & invites, assignments,
  TSRs, staffing/interest forms, direct messages, TA meetings, edu-email verification.

## VISUAL FOUNDATIONS
- **Vibe: flat and calm.** Students stare at this for hours — clarity and density over decoration.
  No gradients. No glassmorphism. Minimal illustration.
- **Color:** use `--gt-primary` and `--gt-primary-hover` for main actions, and `--gt-success`
  for solid success fills. Use `--gt-text-link` for links and `--gt-info-text` for other blue text.
  Set the page on `--gt-canvas` and its cards on `--gt-surface`. Reserve gold
  for achievements, stars, "team set" and a toast's lit bulb, and for the slug, whose own colour it is.
- **Type:** Poppins everywhere (400/500/600/700); UI labels default to Medium 500. Scale:
  caption 12 · body 14 · body-lg 16 · h3 20 · h2 24 · h1 32 · display 40; line-heights
  1.2/1.4/1.5/1.7. Fira Code (400/500) for IDs/codes/join codes (`--gt-font-mono`, system mono fallback).
- **Surfaces & cards:** use `--gt-radius-md` (10px) and `--gt-shadow-card` for the standard
  card. Divide card headers and footers with a 1px `--gt-border` rule; a card that is all header has none.
- **Borders:** use `--gt-border` for divisions and `--gt-border-control` for inputs.
- **Shadows:** use the `--gt-shadow-*` tokens. Dark cards use a subtle ring. Modals use
  `--gt-shadow-modal` over `--gt-scrim` with `backdrop-filter: blur(4px)`.
- **Hover states:** shift the background tint with the surface and action tokens. On a raised
  surface, rows use `--gt-fill-hover`.
- **Press:** slight translateY(0.5px) on a button and on a card that is one; no shrink effects.
- **Motion:** has a section of its own, below.
- **Focus:** always-visible 2px accent-blue ring (`--gt-focus-ring`), tight variant for fields.
- **Fields on phones:** their text is 16px below 768px, whatever its size on a desktop, so that iOS does not zoom in
  on focus. A field of your own writes `max(<size>, var(--gt-field-text-min))`.
- **Selected text:** accent blue, `--gt-on-selection` on `--gt-selection`: dark text on a light blue in
  light, white on a deep blue in dark. One pair on every ground, set globally; a component never sets its own.
- **Layout:** fixed sidebar 256px (64px collapsed; off-canvas drawer < 768px), its pages in
  groups that open and close: collapsed, an open group's icons share one translucent panel and a
  closed group is one icon. Then the canvas content column, floating messages tab bottom-right
  (48px clearance). Tables collapse into 2-col grid cards on mobile.
- **Imagery:** essentially none — no photography, no full-bleed images. The mascot logo is the
  only illustration. Backgrounds are flat token colors (one legacy noise texture png exists in
  the codebase but is unused in the current UI).
- **Transparency/blur:** only the modal scrim (blur 4px) and low-alpha white on the green sidebar: its hovers, its
  hairline and the panel under an open group (`--gt-sidebar-group`). A backdrop filter has one other use, the veil in
  a Scene (`grayscale(1)`), which takes the colour out of everything but the control the picture is about.
- **Corner radii:** 7 / 10 / 20 — note the deliberately odd 7px; never snap it to 8.

## MOTION
**Slow but steady,** like the banana slug. Motion has one job: show where a thing came from and where it went,
the same way every time. A card comes to rest on a long, decelerating tail, leaves a step quicker, never
travels far, never bounces, and never makes anyone wait for it.

These are the rules to design to. The kit does not make every move yet: "Today and still to come", at the end,
says which.

**Times, curves and distances are tokens.** `--gt-dur-instant`, `--gt-dur-fast`, `--gt-dur-base`,
`--gt-dur-steady` and `--gt-dur-slow`; `--gt-ease-settle` for arriving, `--gt-ease-leave` for leaving and
`--gt-ease-glide` for changing size or place on screen; `--gt-travel` and `--gt-travel-sm`; `--gt-stagger-base`.
Never write a duration of your own. `--gt-transition-fast` and `--gt-transition-medium` are for a control
changing state (hover, focus, press), which the rest of this section leaves alone, as it does loading (the
spinner, the skeleton) and the sign-up pages.

**Four moves for a card that opens and closes**
- **Settle,** for a card over the page (popover, menu, calendar, hover card, listbox, dialog, side sheet,
  palette, toast): it fades in and travels `--gt-travel` to its place in `--gt-dur-base` on `--gt-ease-settle`,
  and leaves by fading and travelling `--gt-travel-sm` back in `--gt-dur-fast` on `--gt-ease-leave`. It comes
  from what it is attached to and goes back the same way: its trigger's side, its edge, from above for the
  palette, the screen edge for a toast, and from below for a centred dialog.
- **Fade,** for a label (tooltip, chart tip): opacity alone, linear, `--gt-dur-fast` in and `--gt-dur-instant` out.
- **Fold,** for content that opens in the flow (a row, a section, a card's body): the row grows to its height
  while the content fades in and drops `--gt-travel-sm` from the crease, `--gt-dur-base` on `--gt-ease-settle`;
  the reverse takes `--gt-dur-fast` on `--gt-ease-leave`.
- **Glide,** for a panel that changes size on screen (the sidebar): `--gt-dur-base` on `--gt-ease-glide`, both ways.

A scrim only fades, `--gt-dur-fast` each way, and its sheet settles inside it. A dialog that replaces a dialog
keeps the scrim: the old sheet leaves as the new one settles. A dialog or popover that changes height glides to it,
`--gt-dur-base` on `--gt-ease-glide`, and its panel still swaps at once. So does the palette, as typing, a type
filter or a page gives it more or fewer results: its foot moves, and the results are there at once.
Tabs and segmented controls switching a panel do not move it, even where the tab has an address of its own.

**A card within a card.** Two ways on from a card that is open, and each has a way back.
- **Turn,** for a card that moves on to a view of its own (Office hours to "Add office hours", the inbox to a
  conversation, a form to "We sent a confirmation link"): the card and its scrim stay, its height glides, and the new view's title
  and body settle from the right, `--gt-travel` in `--gt-dur-base` on `--gt-ease-settle`. Back settles them from the
  left. The old view goes at once; the actions at the foot, the × and a title that says the same stay where they are.
  Focus goes into the new view, and on the way back to the button that opened it.
- **A dialog over a dialog,** for a question or a short form that returns to the same place: it settles from below on a
  scrim of its own, as any dialog, and the one under it stays still.
- **A back arrow** stands left of the title of a view or a form reached from another card, and its name says where it
  goes: "Back to Settings". A question has Cancel instead, and a step that cannot be undone has neither. The arrow and
  the × are two things: the × closes the card.
- **Dialogs that lead to one another** and replace each other on one scrim keep to their sides: on the scrum board a
  task comes from the right of its story and goes back there, and the story leaves to the left and comes back from it. A
  task opened from another task's link comes from the right too, and the first one leaves to the left.

**A page arriving.** The page's column arrives; the sidebar, the header, open toasts and the chat window stay still.
- **Across** (the sidebar, search, the bell, the profile menu, a class switch): a fade, `--gt-dur-fast`, linear.
- **Deeper** (a list to one of its items, a project to its board): it settles from the right, `--gt-travel` in
  `--gt-dur-base` on `--gt-ease-settle`.
- **Back and up** (Back and Forward, a breadcrumb, a "Back to" link): no move. The page is there at once.
- The old page goes at once, and the new one can be used from its first frame. Focus and scroll are not motion's.
- Once per arrival: not on a redirect, a change of `?…` or `#…`, a refetch, or a skeleton giving way to content.

**Seven more moves**
- **Stagger,** a list arriving: each item fades in and travels `--gt-travel-sm`, `--gt-dur-base` on
  `--gt-ease-settle`, in reading order. The first gap is `--gt-stagger-base` and each later gap is half the one
  before, so thirty items take no longer than three. Every list does it once, when its data is there and it is
  first on screen, in a dialog or panel too: never on a sort, a filter, a new page, a refetch or a live update.
- **Charts:** marks draw in once, on first data, `--gt-dur-slow` on `--gt-ease-glide`: a line along its axis,
  bars from the baseline in the stagger's order, a pie from its start. Axes, gridlines and legends are there
  first. Numbers never count up, and nothing draws again on a new range or a resize. A chart further down the page
  waits until it is on screen. A progress bar draws from 0 the first time, in the same time and curve, and draws
  again when its value changes, from the old value to the new.
- **Reorder,** one item a person moves between two places on screen: its neighbours glide, `--gt-dur-steady` on
  `--gt-ease-glide`, and it settles last, `--gt-dur-slow` on `--gt-ease-settle` after `--gt-stagger-base`, ringed
  in the accent until it rests. So do a move made from a menu and an edit that re-sorts, when both places are on
  screen and no dialog covers them; under a dialog the item takes its place at once.
- **Sort,** a list put in another order by its header: each row with both places on screen glides from one to the other,
  as a neighbour does and all together, a row that comes into view fades in, `--gt-dur-fast`, and one that leaves it is
  gone at once. No row crosses the window to a place out of it, and none is ringed. A filter, a search and another page
  swap the list at once: they change which rows there are, and not their order.
- **Real time:** nothing the clock changes jumps. A label it flips crossfades in `--gt-dur-fast`, a place in a
  list glides as a neighbour does, and a count changes its text with no motion. The clock never takes focus,
  scrolls the page or raises a toast. A message, a notification or a row that arrives by itself fades in and
  travels `--gt-travel-sm`, `--gt-dur-base` on `--gt-ease-settle`, with no ring, and its neighbours glide in
  `--gt-dur-steady`. A count fades as it comes and goes.
- **Confirm,** one beat for a finished action: a success toast draws its check once, `--gt-dur-base` on
  `--gt-ease-settle`, and a label that changes crossfades in place, its button keeping its width. "Submission
  received" draws its check once, right after submitting and not on later visits.
- **Whimsy, once:** the slug crosses the foot of a not-found page, an "is not here" state or Home's empty
  schedule, once per visit. Never beside data, an error, a refusal or a deadline, never in a dialog, and hidden
  from assistive technology.

**Smaller changes**
- **Chips** fade, `--gt-dur-fast` in and `--gt-dur-instant` out; their neighbours move at once. A control joining a
  row of controls fades too.
- **An item joining or leaving a grid** fades, and the others glide.
- **A form that replaces what it edits** crossfades in place, `--gt-dur-fast`.
- **A card that arrives late** has its space held, and fades in.
- **The preview banner** settles from the top edge.

**Two named exceptions**
- **The theme wipes** from the top of the window to the bottom, `--gt-dur-slow` on `--gt-ease-glide`, when a person
  picks one in Settings. The page takes no clicks while it runs. A change by the system or another tab, the public
  pages that stay light, and a browser without View Transitions change at once. Under reduced motion it is a
  crossfade, `--gt-dur-fast`.
- **The landing hero's pull request chip** keeps its scale. The AI band's pills rise like the rows beside them.

**Rules for every move**
- **Never in the way.** Focus moves in at once. Esc, the × and the scrim work from the first frame. A card that
  is leaving takes no pointer and no key, and one reopened as it leaves arrives again.
- **One layer at a time.** A menu inside a dialog takes its own move, and the dialog stays still.
- **The same by mouse and by keyboard.** An open or close delay is hover intent, not motion: the move starts
  when it ends.
- **Only `opacity` and position (`translate`) move,** plus a fold's rows, the sidebar's width, the height of a
  dialog, a popover or the palette, a progress bar's width and a chart line's stroke. Never further than
  `--gt-travel`, never from off screen, and no spring, overshoot or scale.

**The page's scrollbar,** on every page from 768px with a mouse or trackpad: GrepThink draws its own at the right edge,
in `--gt-primary`, with round ends.
- **It is out of sight until it is needed.** About a second after the last scroll it leaves: it fades and slides
  `--gt-travel-sm` right, `--gt-dur-fast` on `--gt-ease-leave`. It comes back the same way, `--gt-dur-base` on
  `--gt-ease-settle`, when the page scrolls or the mouse nears the right edge, and stays while it is held or the mouse
  is there. A page that has just opened does not show it. It takes no room, so nothing important sits in a page's last `14px`.
- **Its place follows the scroll** with no easing, and its shape the speed: `6px` thick and the window's share of the
  page long (at least `48px`) at rest, up to `10px` thick and 1.6 times as long at 3,000px a second. The extra length
  trails behind the end that leads, and goes back on a critically damped spring in about `--gt-dur-slow`: the one spring
  in the system. It drags, and its track pages. Hidden from assistive technology, with no tab stop.
- **It is a banana slug.** Under each end is a head: a gold capsule outlined in the mark's blue, with two eye stalks (a
  blue stem with a gold edge, a gold eye with a blue dot). The one at the end that leads slides out ahead of the bar as
  it moves, fully by 150px a second, and its stalks unfold, fully by 300px a second; it goes back under at rest. The
  stalks lean back with speed and sway with the distance gone, never with time. On a turn one head goes in
  (`--gt-dur-fast`) and then the other comes out (`--gt-dur-base`). The pointer on the bar brings the head part-way
  out, and a drag all of it; a faint track shows with the pointer in the strip.
- **Under reduced motion** it fades without sliding and keeps its resting shape, and only a still head fades in, under
  the pointer or a drag. On phones and tablets, in forced colours and in print the browser draws its own.
- **Scrollers inside a page** (dialogs, tables, message threads, menus) keep the browser's bar, thin, in
  `--gt-border-control` on no track.

**Reduced motion,** in three tiers. What is essential (a live dot, progress, the spinner) stays, and is said in
text too. Cards and lists lose their travel and their size changes over time but keep their fades: a list fades
in together, a chart is there at once, a reorder takes its places at once with its ring. Ambient motion (a pulse,
the slug) is off. `--gt-motion` is the one switch, `1`, or `0` under `prefers-reduced-motion: reduce`: multiply
every distance and every size-change duration by it.

**Today and still to come.**
- **Today:** the kit's cards settle and leave at the values above: Popover (with Menu, Dropdown and InfoPopover),
  PersonHoverCard, the DatePickerField calendar, Modal, ConfirmDialog, Drawer and Toast. A dialog that replaces a
  dialog keeps the scrim, and Modal and Popover glide to a new height when their `glideKey` changes. Modal turns with
  `useModalTurn` and draws the back arrow with `onBack`. Table glides its rows on a sort. Tooltip and
  IconButton's label fade. Fold and FoldList fold, and so do Alert and InlineConfirm with `open`, and a field's
  error line, which crossfades with its help line. SwapLabel crossfades a label, and DrawnCheck draws the check of a
  success Toast. A Scene settles from the side the reader turned to, then its veil fades in and its Spotlight's ring
  settles (under reduced motion those two are simply there). UnreadBadge fades from and to none and swaps its number. ProgressBar draws. A Toast's
  bulb glows out over the time it has left, under reduced motion too. `useStagger` plays a
  list's arrival, and `useReorder` a reorder; the ToastStack glides with it. All of them keep their fades under
  reduced motion and lose their travel. Controls change state on the two transitions. Skeleton shimmers and Spinner
  turns, more slowly under reduced motion.
- **Still to come:** charts and the slug's crossing in the kit; in the app, page arrivals, the smaller changes, the
  theme's wipe, and the lists, messages and boards that take the parts above. The landing page moves at these values
  already (Marketing surface, below).

## MARKETING SURFACE (grepthink.com) — deliberate exceptions
The public landing, showcase and contact pages stay light, including their dialogs. Everything below is
the `--gt-mkt-*` tokens and **never crosses into the signed-in app**.
- **Where:** `/`, `/projects` and `/contact`. On `/`: header, hero, the Observe, Account and Build bands, the
  Soon band, the dark course band, the projects section, footer.
- **Color:** the accent gradient `#018156 → #02a06b` is for heading words only (clip-text), never fills.
  Hero: radial green wash + masked halftone dots. Bands alternate white / `#f8faf9`. Live stages are
  `#f5f8f7`/`#eef5f2` with a green tint + 22px dot grid, and are drawn as cut out of the page (a hairline and a
  slight shade inside the edge); coming-soon stages are `#fbfbfc` with the same tint and dots, a
  1.5px `#d3d8dd` outline and a dashed PREVIEW tag. Dark chrome `#0c1f18` (header, footer);
  the dark band `#0f2a20`, with a green radial and white dots, carries the course section and its call to
  action on `/`, and is the closing band on `/projects`. On `/` it has no line at either end: over its first and
  last 80 to 160px the ground beside it thins out into its green, by way of the band's glow and not of grey.
- **Eyebrows & badges:** eyebrow text `#016547` on the green tint (6.3:1 — the old `#018156` was ~4.3:1);
  NEW = white on `#018156`; SOON = white on `#8A5200` (never `#B26A00`); amber eyebrow `#8A5200` on `#FEF3C7`.
- **Floating card shell:** white, 20px radius (hero cards keep 22px), shadow `0 2px 6px rgba(33,43,54,.04),
  0 24px 48px -12px rgba(33,43,54,.18)`, tilt −3…+3° via `rotate`.
- **Band layout:** 1100px max, `1fr 1.08fr` (stage wider), 48px gap, `clamp(72px, 9vw, 112px)` vertical,
  `scroll-margin-top` 88px under the fixed header; stages alternate sides, except beside the pinned one, where
  every text is on the left; heading `clamp(2rem, 4vw, 2.5rem)` 700 −0.02em; lead 16.5px `#637381`; bullets
  14.5px with 34px green-50 tiles; band link `#016547`; stage-card meta `#8A8A8A`.
- **Motion:** the page keeps its own looks and moves at the grammar's values (Motion, above). A section arrives once,
  the first time it comes into view: its text as a list does, each part fading in and rising `--gt-travel-sm` on the
  halving stagger, then its stage's cards, rising `--gt-travel` (the pinned stage, below, fades in where it is while its scenes rise, their
  cards in place); each takes `--gt-dur-base` on `--gt-ease-settle`. Reduced motion renders every section and scene as its
  final frame from the first render, which is stricter than the grammar: no text on a public page waits to be shown.
- **Loops and floats,** on `/` only, and never under reduced motion. A loop plays while its card is on screen and in
  front, and stops otherwise:
  - **The hero's board** plays a sprint in twelve seconds, at every width: a task goes to In review, a check fails on
    another's pull request and sends it back to In progress, the first is merged and goes to Done, and the board
    crossfades to its start. A move is the grammar's Reorder at twice `--gt-dur-slow`, so its lift and lean can be
    seen; neighbours glide on `--gt-dur-steady` and counts crossfade.
  - **The burnup** draws its Completed line, fills under it, holds and starts over, every seven seconds. The
    Building with AI band's three cards each have one small moment on the same cycle, a beat apart.
  - **The hero's two cards float** 8px and 10px, over seven and nine seconds. **The header's pill floats** 3px.
  - **A stage's cards float** once their section has been seen: up 7px and back with a turn of 0.6°, over six and
    a half to nine seconds, each in its own time. On the pinned stage only the scene shown floats.
- **The hero's dots** are one field as large as the window, fixed behind the hero. From 768px with motion allowed,
  they leave their places, pack into the pill's shape and become it as the reader scrolls the first 45% of a
  window, at most as fast as their own 720ms; scrolling back returns them. The bar's dark ground clears as it
  takes the pill's shape, so the pill starts empty and the dots fill it: its own surface comes in as they land,
  and a landed dot is as dark as that surface. The logo and the links are as strong as the ground under them. The grey ground under them goes white
  in step. Elsewhere the grid and the grey fade and the header morphs in CSS, past the header's threshold.
- **The sheet of dots,** on `/` from 768px with motion allowed: the dots of a stage and of the dark band are
  on a sheet under the page, fixed to the reader's window, and each of those boxes is a window onto it. The box
  moves with the page and its dots stay where they are on screen. Under the pinned stage and the
  coming-soon stage the sheet itself moves, down as the page goes up at about a quarter of its speed (a
  scroll-driven animation; without scroll timelines the sheet holds still). Nothing a sheet is in may be moved by
  a transform. Elsewhere the dots are on their boxes; on a phone the coming-soon stage's move down its box, at the
  same rate.
- **Scrolling,** on `/`:
  - **The reader's scrolling is the clock, never the driver.** No snap, no smoothing, no hijack, and the page
    never scrolls by itself: a link to a section goes there at once. When a change of layout moves the section
    being read, the page goes with it, so the words stay where they were. The one exception is a window growing
    from a phone's width: below `768px` no layout follows the reader, so there is no place to keep.
  - **A section arrives once.** Scrolling back plays nothing in reverse, and coming back plays nothing again.
  - **A stage that stays on screen changes in whole steps.** From 1080px wide and 640px tall, Observe, Account and
    Build are three texts, each at least 70% of the window tall, beside one stage pinned under the header. It
    shows the scene of the text being read, and changes by opacity alone, `--gt-dur-fast`, linear, both ways. A
    fast scroll ends on the right scene and shows none it skipped. Only the scene shown plays its loop. Three small
    names under the stage (Progress, Reviews, Connector) mark the scene; they are decoration, as the stage is.
  - **The hero holds for one more screen,** in the same windows: its board is in front for the first half and a
    team's TSR graph for the second, and crossing the half swaps the two cards in one move of 800ms, either way:
    the card that leaves slides aside and fades, and goes under the other while nothing of it shows. Elsewhere nothing is held, and a button under the cards swaps them.
  - **Only the scrollbar, the hero's dots and the sheet of the pinned and coming-soon stages are tied to the
    scroll position,** frame by frame: the bar and the sheet by `transform` alone, the dots on their canvas.
  - **Nothing comes from off screen.**
  - **In a narrower or shorter window, and under reduced motion, nothing is pinned:** the three are ordinary bands,
    each with its own scene.
- **The scrollbar** is the app's own (Motion): the same bar, and one green on every ground here (3.1:1 on the dark
  band, 3.5:1 on the header and the footer).
- **Hover:** lift −1px (header/contact buttons) or −2px (hero CTA), the only transform a control makes.
- **Mobile (<768px):** text first, then the band's scene on a fixed 380px canvas, zoomed in steps. The hero's
  cards sit under its buttons. The browser's own scrollbar, no pinned stage, no hold, and every dot on its own box.
- **Assistant surfaces:** the Project assistant is told apart from people without a new hue — spark mark
  in a green-50 tile, "Project assistant" label in green-700, dashed green hairline in-app.

## EMAIL
Every email GrepThink sends is one family, drawn as a plain white page: the mark and the name, the
message, one button, and a footer in fine print. Nothing frames the message: no band, card, canvas,
border or shadow. The cards in the Email group show each email as it is sent, rendered from the
backend's own templates (`backend/app/emails/templates/`) with sample data.
- **Built for mail clients.** Tables for layout and inline styles, because Gmail and Outlook ignore
  most else. One `<style>` block holds only the dark rules Apple Mail applies and one phone rule.
  No Outlook-only markup: classic Outlook shows square corners and its own font, and that is fine.
- **Tokens as literals.** An email cannot read a CSS variable, so each colour, size and space is a
  token's literal value (`backend/app/emails/tokens.py`), and a test compares every one with the token.
- **Light.** Under 20 KB of HTML an email, one image (the mark), no web font. Poppins is named and
  never loaded, since fetching it would tell a third party each time an email is opened: most readers
  see Arial or Roboto, and the design is drawn for them.
- **The mark** is the mascot in white on a `gt-green-500` tile with the 7px radius, 32px, beside
  "GrepThink" as text. The tile is opaque, so it reads on whatever a client's dark mode puts behind it,
  and with images blocked the name is still there.
- **Type:** the heading 24px/600, body 16px, fine print 14px, the footer 12px; weights 400 and 600.
  Links `gt-text-link`, underlined.
- **One button** an email, 48px tall (the kit's large Button), `gt-primary`, with its URL as a link
  under it. Any other action is a text link. The verification code has no button: the code is the action.
- **Parts:** facts (label and value rows), a verification code, an access code, item rows (a
  conversation leads with its initials, in the Avatar's colours), a note (a left rule; a warning has a
  label too, so colour is never the only sign), a divider. `EmailParts` shows them all.
- **Nothing tracks the reader and no link acts.** No pixels, no redirect links, no tracking
  parameters. Opening a link changes nothing: a change happens on a page with a button.
- **Plain text always.** Every email is sent with a text version of the same content in the same
  order, each URL on a line of its own.
- **Words:** the app's vocabulary, second person, calm. No exclamation marks or emoji. A subject leads
  with the thing ("TSR 3 closes tonight") and needn't say GrepThink. A deadline is written in the
  school's time zone, with the zone named. The footer says why the email came.
- **Adding an email:** a template pair and a catalog entry in `backend/app/emails/`, sample cases in
  `samples.json`, then `python -m app.emails.previews --write` there; its card follows from the build.

## ICONOGRAPHY
- **Icon system: lucide** (lucide-react in the app): 18px default in nav, 16px inline, stroke-width 2.
  Place one with the bundle's `Icon` by its lucide name, `<Icon name="Trash2" size={16} aria-hidden="true" />`
  (its guide: `components/Icon/README.md`). The names it takes, the icons the app imports:
  <!-- icons -->
- On the green sidebar, icons render white via `filter: brightness(0) invert(1)` (codebase idiom).
- No icon font. No emoji-as-icons. Unicode chars only for ‹ › calendar nav and ★ in gold badges.
- **Logo:** `assets/grepthink-logo.svg` — mascot + GREPTHINK wordmark, monochrome. Green on
  light surfaces; white via invert filter on the green sidebar. The source SVG shipped without
  fill definitions; fills were set to brand green (artwork untouched).

## Fonts
Poppins (400–700) for everything and Fira Code (400/500) for IDs, codes and join codes, both from
Google Fonts, as the app loads them (the stylesheet link is under "Using this system").
`--gt-font-sans` and `--gt-font-mono` name the stacks; the mono stack falls back to
`ui-monospace, 'SF Mono', Menlo, Consolas, monospace`. No font files ship with the system.
