# The motion grammar, across the app

**Date:** 2026-12-28 · **Status:** agreed with the maintainer on 2026-12-28 · **Issues:** #500

## 1. Why

The brand book's "Motion" says how things move in GrepThink, and `spacing.css` has its tokens, but outside the landing
page and the scrollbar almost nothing uses them. An audit on 2026-12-27, of every feature and every route as a student,
a TA and an instructor, found:

- **Every change of page is a hard cut.** The 0.2s cross-fade in `index.css` never runs: React Router ignores
  `viewTransition` under `BrowserRouter`.
- **Most things that open have no exit.** Every Popover closes in one frame. Thirteen dialogs built by hand have no
  motion either way.
- **Reduced motion removes the fades the grammar keeps.** `index.css` cuts every animation to 0.01ms.
- **An address that does not exist shows a blank page.** `App.tsx` has no catch-all route.

This applies the grammar to about 370 places, adds the cases it did not cover, and adds a not-found page.

## 2. Decisions

**Agreed with the maintainer, 2026-12-28.** PR 1 writes them into the brand book's "Motion".

### Page arrivals

- **The page column arrives; the shell does not.** The sidebar, the header, open toasts and the chat window stay still.
- **Across** (the sidebar, search, the bell, the profile menu, a class switch): a fade, `--gt-dur-fast`, linear.
- **Deeper** (a list to one of its items, a project to its board): it settles from the right, `--gt-travel`,
  `--gt-dur-base`, `--gt-ease-settle`. **Back and up** (Back and Forward, a breadcrumb, a "Back to" link): no move;
  the page is there at once. *Changed 2026-12-28: it settled from the left.*
- The old page goes at once. The new one can be used from its first frame; focus and scroll do what they do today.
- **Once per arrival:** not on a redirect, a change of `?…` or `#…`, a refetch, or a skeleton giving way to content.
- Tabs and segmented controls do not move their panel, even where the tab has an address of its own.

### Things that arrive, leave or change

- **Live arrivals.** A message, a notification or a row that arrives by itself does so as one list item: a fade and
  `--gt-travel-sm`, `--gt-dur-base`, `--gt-ease-settle`. Its neighbours glide, `--gt-dur-steady`. A count fades in and
  out; a changed number swaps. No ring.
- **Lists.** Every list staggers once, when its data is there and it is first on screen, in a dialog or panel too.
  Charts wait for the screen in the same way.
- **Progress bars** draw from 0 the first time, `--gt-dur-slow`, `--gt-ease-glide`. When the value changes they draw
  again, from the old value to the new. Other charts still draw once. A bar may animate its width, and a line its stroke.
- **Chips** fade, in `--gt-dur-fast` and out `--gt-dur-instant`; their neighbours move at once.
- **An item joining or leaving a grid** fades, and the others glide. **A control joining a row of controls** fades.
- **A form that replaces what it edits** crossfades in place, `--gt-dur-fast`.
- **A card that arrives late** has its space held, and fades in.
- **Reorder** also covers a move made from a menu and an edit that re-sorts, when both places are on screen and no
  dialog covers them. Under a dialog the item takes its place at once.

### Dialogs, finished actions, the shell

- **A dialog that replaces a dialog** keeps the scrim: the old sheet leaves as the new one settles.
- **A dialog or popover that changes height** glides, `--gt-dur-base`, `--gt-ease-glide`. Its panel still swaps at once.
- **"Submission received"** draws its check once, right after submitting and not on later visits.
- **The preview banner** settles from the top edge.
- **The Roster's three browser confirm boxes** become the kit's ConfirmDialog, so they can settle and leave.

### Two named exceptions

- **The theme wipes** from the top of the window to the bottom, `--gt-dur-slow`, `--gt-ease-glide`, when a person picks
  one in Settings. A change by the system or another tab, and the public pages that stay light, change at once. Reduced
  motion: a crossfade, `--gt-dur-fast`. A browser without View Transitions changes at once. The page takes no clicks
  while it runs. Tried in the running app in Chromium, Firefox and WebKit.
- **The landing hero's pull request chip** keeps its scale. The AI band's pills rise like the rows beside them.

## 3. The not-found page and the slug

### Two not-found pages, one look

| Address | Who | What shows |
| --- | --- | --- |
| Anything unknown outside `/app` | Anyone | The public header and footer, and the page between them. Always light, as the other public pages |
| Anything unknown under `/app` | Signed in | The same, inside the shell, in the person's theme |
| Anything unknown under `/app` | Signed out | Sign-in first, as every `/app` address, then the page above |

- **Words:** "This page is not here", then "The address may be mistyped, or the page may have moved."
- **One button:** "Go to Home" when signed in, "Go to the start page" when signed out.
- It is the kit's `EmptyState` with an `h1`, loaded on demand, so the first download does not grow.
- It asks search engines not to index it. The server still answers 200, because Vercel sends every address to the app.

### Where the slug crosses

Left to right along the foot of the page, 48 by 24px, 45 seconds, linear, once per visit. Hidden from assistive
technology, takes no pointer, passes under the chat tab, and is not drawn at all under reduced motion.

| Place | Slug |
| --- | --- |
| Both not-found pages | Yes |
| "This project is not here": new, for a project that does not exist (404, or 422 for an id that is not one) | Yes |
| "This assignment is not here", "This document is not here" | Yes |
| Home with no class, and an empty week with nothing "Next up" | Yes |
| A project you may not see, a failed load, "You can't see this person", the preview's schedule, "Conversation not found" beside the inbox, a revision no longer kept | No |

A refusal and a network error on a project keep "Unable to load project"; the network error gains "Try again".

## 4. Proposed here, to agree with this spec

**Agreed with the maintainer, 2026-12-28:** D1 to D8, as written.

- **D1. The cut in `index.css` stays, as the net under everything old.** The grammar's own moves are made with shared
  mixins that outrank it, so under reduced motion they keep their fades and lose their travel. Nothing has to be
  exempted, and a stylesheet nobody has touched behaves as it does today.
- **D2. No new dependency and no router change.** Page arrivals are one hook in `AppView`. Only the theme uses the
  browser's View Transitions. The kit is also published for React 18, so its parts use neither `<ViewTransition>` nor
  `<Activity>`. React 19.3 made `<ViewTransition>` stable, but page arrivals do not use it either: a page change would
  wait up to 500 ms for images and fonts, a second change would wait for the first, and it would cut the theme's wipe.
- **D3. A card leaves until its animation ends,** as the browser reports it, not for a time written again in
  JavaScript. Where there are no animations (the unit tests), it goes at once, as today.
- **D4. A row of a real table cannot fold.** It fades out, and the rows under it glide. Every other list folds.
- **D5. Skeletons first.** A list that goes back to its skeleton after a save or a refetch keeps its rows instead,
  before it gets a stagger. Otherwise the stagger replays each time.
- **D6. A line that cannot draw by its stroke is uncovered from its start** with a clip: the burnups, whose strokes do
  not scale with the chart.
- **D7. The slug's outline in dark** is `--gt-ucsc-blue-text`: `--gt-ucsc-blue` is lost on the dark canvas.
- **D8. Two more browser boxes go,** beside the Roster's three: "Remove … as a TA" on TA Management becomes a
  ConfirmDialog, and "Please upload an image file" in Edit Project becomes a line under its field.

## 5. The shared parts

Everything a screen needs comes from these. A feature writes no keyframes, duration or curve of its own.

| Part | From | For |
| --- | --- | --- |
| `usePresence(open, ref)`, `useHeld(value)` | PR 1, `components/hooks/usePresence.ts` | A card or label that must leave before it is removed, and the content it keeps meanwhile |
| `gt-settle`, `gt-settle-leave`, `gt-fade`, `gt-fade-leave` | PR 1, `styles/_motion.scss` | What such a card or label does, arriving and leaving |
| `glideKey` on Modal and Popover, `useGlideHeight` | PR 1 | A sheet whose height changes with its tab or content |
| Popover, Modal, Drawer, Tooltip, DatePickerField, PersonLink | PR 1 | The cards themselves; nothing changes for their callers |
| `Fold`, `FoldList` | PR 2, `components/Fold/` | Content that opens in the page; a list whose items come and go |
| `open` on Alert and InlineConfirm | PR 2 | A message or a question that folds in and out |
| `SwapLabel`, `DrawnCheck` | PR 2 | "Copy" to "Copied", a badge the clock flips; a check that draws |
| `useStagger(ref, ready, options)` | PR 2, `components/hooks/useStagger.ts` | A list arriving, once |
| `useReorder(ref, options)` | PR 2, `components/hooks/useReorder.ts` | An item a person moves; neighbours that glide |
| `Slug` | PR 3, `components/Slug/` | The crossing |
| `PieChart` | PR 13, `components/PieChart/` | A pie that draws once; it replaces `recharts`, which leaves the app |

The behaviour these rest on was tried in Chromium, Firefox and WebKit on 2026-12-28, with motion on and reduced: a
leaving card reports its own end, the mixins outrank the cut, a grid row folds, and a table row can glide.

## 6. Pull requests

Each has an issue that holds its plan. No two share a source file, except 15, which follows 14 on the scrum board, and one
comment each in `App.tsx` for 13 and 18. 1 comes first, then 2 and 3; from there the rest can run side by side. Only 1 and
2 edit the brand book. The release note is written once, when the last one is in.

| PR | What | After |
| --- | --- | --- |
| 1 | Kit: the motion hooks and mixins; Popover, Modal, Drawer, Tooltip, calendar, hover card; the brand book | |
| 2 | Kit: Fold, SwapLabel, DrawnCheck, stagger, reorder; Toast, Alert, field errors, InlineConfirm, UnreadBadge, ProgressBar | 1 |
| 3 | The two not-found pages and the kit's Slug | 1 |
| 4 | Shell: page arrivals, sidebar, phone menu, class menu, preview banner | 1, 2 |
| 5 | Home, schedule, search, bell, office hours, What's new | 1, 2, 3 |
| 6 | Classes and Settings, with the theme wipe | 1, 2 |
| 7 | Projects, team meetings, chat reminders, connector; "This project is not here" | 1, 2, 3 |
| 8 | Assign, Staffing, Create Project | 1, 2 |
| 9 | My assignments, Modules, the interest and feedback forms | 1, 2, 3 |
| 10 | The TSR form and viewer | 1, 2 |
| 11 | Roster, with its ConfirmDialogs | 1, 2 |
| 12 | TA pages, final reviews, a person's page | 1, 2 |
| 13 | Charts: the Dashboard, the pies (the kit's own, in place of `recharts`), Analytics | 1, 2 |
| 14 | Scrum board: the board stays on screen, dialogs, charts | 1, 2 |
| 15 | Scrum board: dragging, ordering, lists inside the dialogs | 14 |
| 16 | Documents | 1, 2, 3 |
| 17 | Messages | 1, 2 |
| 18 | Sign-in pages (their background in CSS, in place of `react-gradient-animation`), contact, showcase, landing | 1, 2 |

## 7. Checks

- **Every pull request:** the gates, and each change watched in the browser at 1280 and 390, with motion on and reduced.
- **Leaving cards** take no pointer and no key; one reopened as it leaves arrives again.
- **Focus** goes where it goes today from the first frame, on opening, closing and changing page.
- **PR 1 and 4** also in Firefox and WebKit.
- **The not-found pages:** signed in and out, an unknown address under and outside `/app`, both themes, and that every
  address the app has still opens.

## 8. Not in this

- A title that travels from a list into the page it opens.
- A fade on tab panels.
- The sign-up pages and the landing page's scrolling.
- A real 404 status from the server.

## 9. Amendment, 2026-12-29: cards within cards, and a sort

**Status:** the maintainer asked for all three parts on 2026-12-29: motion for a card within a card, a back button
wherever one is reached from another, and motion for a change of sort. The details below are settled by the pull request.

### What the app did

| What happens | Where | Before |
| --- | --- | --- |
| A card moves on to a view of its own | Office hours: the list to Add, Edit or Cancel dates, and back | One frame: 369px to 571px, nothing moved, and focus fell to the page. No arrow back |
| | The chat window: the inbox to a conversation, and back | One frame, and focus fell to the page. It has an arrow |
| | Change email: the form to "We sent a confirmation link" | The height glided; the words cut |
| | Add New Class: the form to what its roster needs | The height glided; the words cut |
| A dialog opens over a dialog | Settings: Change email, Verify school email | Settled from below on a scrim of its own. No arrow back |
| | Class Settings: Hide. Edit Project: Delete. Office hours: Delete or Remove | The same. A question, with Cancel |
| A dialog replaces a dialog | Scrum board: a story, its tasks, a new task | On one scrim, all of them from below. The task has an arrow |
| A form replaces what it edits | A story's Edit | Crossfaded already |
| A list is sorted | Roster (students, TAs), a student's Assignments, Projects, Staffing, the Analytics breakdown | One frame |

### The rules, for the brand book's "Motion"

- **Turn,** for a card that moves on to a view of its own and back: the card and its scrim stay, the height glides, and
  the new view's title and body settle from the right, `--gt-travel`, `--gt-dur-base`, `--gt-ease-settle`. Going back
  they settle from the left. The old view goes at once, the actions at the foot and the × change in place, and a title
  that stays the same does not move. It is the move a Help Center guide makes on Next and Back.
- **Focus turns with it:** into the new view, and back to the button that opened it. The new view starts at its top, and
  the way back brings that button into view. A key still held down from the turn does nothing in the new view: held, the
  Enter that opened a conversation would send the draft in its message box.
- **A dialog over a dialog** settles as any dialog does, and the one under it stays still. It is for a question or a
  short form that returns to the same place; a longer way on is a turn.
- **A back arrow** stands left of the title of a view or a form reached from another card, and its name says where it
  goes. Office hours' three views have it, and Settings' two forms. A question has Cancel instead, and what Add New Class
  says of its roster has neither: the class is made. The × still closes the card. The school email's form has the arrow
  in Settings only, and not on sign-up, where it opens from a page; it goes back with the address as it was typed.
- **The scrum board's story and task** keep to their sides: the task comes from the right and goes back there, and the
  story leaves to the left and comes back from it. A task opened from another task's link comes from the right as well,
  and the first one leaves to the left; its arrow goes to its own story, as before.
- **Sort:** a row with both places on screen glides between them, `--gt-dur-steady`, `--gt-ease-glide`, all together. A
  row that comes into view fades in, `--gt-dur-fast`; one that leaves it is gone at once, so that none crosses the window
  to a place out of it. No ring, and no stagger. Under reduced motion the rows take their places at once. A filter, a
  search and another page still swap the list at once. *Changed: a sort did too.*
- **Tabs** still do not move their panel, nor does a skeleton giving way to content.

**D9. Back in a card moves, though Back on a page does not.** A page's Back is the browser's and has to be there at
once. A card's Back is a button in the card, and a card goes back the way it came.

**D10. A sort glides, and a filter does not.** A sort keeps the rows and changes their order, so there is a way from the
old place to the new one to show. A filter or a page changes which rows there are, and has none.

### The shared parts

- `useTurn(cardRef, { view, turn, open, parts, focus })` in `components/hooks/`. A new `view` with a `turn` (`'next'` or
  `'back'`) settles the `parts`, then `focus` gives focus its place, unless it was moved out of the card on purpose.
- `useModalTurn({ view, turn, open })` in `components/Modal/`: the same for a Modal, by its ref. It is apart from Modal,
  which the landing page loads, so that only the dialogs that turn load it.
- Modal: `onBack` and `backLabel`.
- `useReorder`: `sorted`, for a list whose `order` names its sort. Table uses it for every table that sorts.

**One pull request:** the kit, the places above, the brand book, the guides of Modal and Table, and
`docs/agents/frontend.md`.

**Not in this:** Esc in a view of Office hours still closes the whole dialog, as Esc does in every dialog. Rows shown as
cards on a phone have no headers to sort by.

## 10. Amendment, 2026-12-31: the search palette's height

**Status:** the maintainer asked for it on 2026-12-31.

The palette (⌘K) grew and shrank in one frame as its results changed. It now glides, as a dialog does when its content
changes: `--gt-dur-base`, `--gt-ease-glide`, from the height on screen, so a key typed during a glide carries on from
there. That covers typing, the type filters, "See all", another page, and results that finish loading. Its top edge stays.
The results still swap at once (D10), nothing waits for the glide, and under reduced motion the height changes at once.

**Not in this:** filters on the app's pages, which still swap their list at once.
