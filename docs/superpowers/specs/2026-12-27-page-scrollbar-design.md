# One scrollbar for every page, out of the way until it is needed

**Date:** 2026-12-27 · **Status:** agreed with the maintainer on 2026-12-27 · **Branch:** `feat/page-scrollbar`

## 1. Why

The landing page draws its own scrollbar, a banana slug. It is always there, and only there: every other page has
the browser's bar, and two dialogs have a style of their own. This makes the slug the one page scrollbar on every
route, hides it while nobody is scrolling, and gives every scroller inside a page one shared style.

## 2. What scrolls today

Measured on 2026-12-27 on DEV: every signed-in page in the nav as a student, an instructor and a TA, plus a team, a
person and a board, and every public page, in Chromium at 1280 × 600 with its scrollbars drawn. TSR, assignment and
document detail pages and a single conversation were read in the code, not opened.

**The window scrolls on every page but two.** The sidebar and the header are fixed and sticky over it; the shell has
no scroller of its own.

| Page | What scrolls |
| --- | --- |
| `/app/messages` (and compose, and a conversation) | Two panes, the list and the thread, each on its own. The window never does |
| `/app/my-classes` | The list, inside a box as tall as the window. The window never does |
| Every other page, public and signed in | The window |

**Inside pages there are 54 scrollers in 44 stylesheets:**

| Group | Scrollers | After this |
| --- | --- | --- |
| Kit | `.gt-modal__body`, `.gt-drawer__body`, `.gt-table-wrapper` (and its breakdown in Analytics), `.gt-md table`, `.gt-md pre` | Shared style |
| Dialogs | `.class-settings-modal`, `.create-class-modal`, `.create-assignment-modal`, `.aem__body`, `.requests-modal__body`, `.member-manager__body`, `.designate-modal__list`, `.settings-modal__section`, `.board-settings`, `.story-modal`, `.story-editor`, `.task-editor-backdrop` | Shared style |
| Invite dialog | `.invite-modal__body`, `__chips`, `__field-textarea` | Shared style; its own is removed |
| Tables | `.student-assignments__table-wrapper`, `.feedback-view__table-wrapper`, `.assignment-list__table-wrapper`, `.roster-timeline-modal__table-wrap`, `.tsr-view__table-card`, `.frd__grid-scroll` | Shared style |
| Menus and pickers | `.class-selector-dropdown`, `.if-dropdown-list`, `.project-search__dropdown`, `.project-members__panel`, `.tsrv-dd__list`, `.create-project__skill-suggestions`, `.story-picker__list`, `.sprint-picker__menu`, `.gt-mentionbox`, `.gt-palette__body`, `.gt-notifications__scroll` | Shared style |
| Lists and panels | `.ns-list__names`, `.students-panel__list`, `.dashboard__health-scroll`, `.contact-page__preview` and its `pre` | Shared style |
| Project health | `.project-health__container` | Shared style; its own is removed |
| Messages | `.messages-page__list`, `.messages-list__items`, `.messages-thread__scroll`, `.messages-composer__input`, `.new-conv-search__results` | Shared style |
| Hidden on purpose | `.sidebar-nav`, `.roster-list__projects-wrap--mobile`, `.gt-sched__filters`, `.gt-palette__scopes` | Unchanged |
| My Classes | `.my-classes-list-scroll` | Gone: the window scrolls (D1) |

Text areas scroll without a rule of ours, and take the shared style too.

Other facts the design rests on:

- **Dialogs move the page today** where bars take room: locking `body` removes the page's bar, so the page widens by
  15px in Chromium and 12px in Firefox. Long and short pages differ in width the same way.
- **A locked page still scrolls from script,** so a bar that can be reached could move the page behind a dialog.
- **Back works.** `ScrollToTop` goes to the top on every path, then the browser puts the old place back. Both arrive
  as ordinary scroll events.
- **Reduced motion cuts every transition to 0.01ms** (`index.css`, `!important`). A fade needs an exception, and the
  slug's fade under reduced motion has never been seen.

## 3. Decisions

**Agreed with the maintainer:** when the bar hides and returns, its times, curves and distance; reduced motion; one
page bar on every route; the shared style for inner scrollers; the four that stay hidden.

**Proposed here, and agreed with the plan:**

- **D1. My Classes scrolls with the window.** Its list is the page's own content, so it gets the page's bar. Its
  toolbar stays in view by sticking under the header.
- **D2. The browser's bar is hidden from the first paint, and takes no room.** Today the landing page keeps an empty
  strip as wide as that bar. Without it a page is one width whether it is long, short or behind a dialog. The bar
  overlays the page's last 14px while it shows, as it does on a Mac.
- **D3. The bar starts hidden.** It does not flash when a page opens.
- **D4. Changing page does not bring it back.** For 500ms after a change of path the bar follows the page without
  showing or stretching, so neither the jump to the top nor Back's return sets the slug off.
- **D5. "Near" is the window's last 32px.** The bar stays for as long as the pointer is there.
- **D6. Where it is used is unchanged:** from 768px, with a mouse or trackpad, outside forced colours. Phones, tablets
  and narrow windows keep the browser's.
- **D7. It lives in `src/features/scrollbar/`,** not the kit: there is one, the app mounts it, and nobody composes a
  screen with it.

## 4. Behaviour

### 4.1 The page's bar

- **Shown** by any scroll (wheel, touch, keyboard, script) but D4's, and by the pointer coming near.
- **Hidden** 1,000ms after the last scroll, or after the pointer leaves or lets go. Never while held or near.
- **Leaves** by fading and moving `--gt-travel-sm` right: `--gt-dur-fast`, `--gt-ease-leave`. **Returns** the reverse
  way: `--gt-dur-base`, `--gt-ease-settle`. Scrolling again as it leaves brings it back.
- **While hidden it takes no pointer,** so what is under it can be clicked.
- **Behind a dialog that locks the page** it does not show, and takes no pointer.
- **Reduced motion:** the same fades at the same times, and no travel. The slug's still head and the track fade too.
- **In "View class as student"** its track starts under the 44px banner, which would otherwise cover its top.
- **If its code fails to load,** the browser's bar comes back.
- Place, stretch, slug, drag and paging do not change. It has no tab stop and is hidden from assistive technology.
  Print and forced colours get the browser's.

### 4.2 Scrollers inside a page

`scrollbar-width: thin` and `scrollbar-color: var(--gt-border-control) transparent` on everything in `body`, with no
specificity, so a class that hides its bar still wins. The token is at least 3:1 in both themes. In forced colours the
browser's own style applies. Safari versions without these properties keep their own bar: the older
`::-webkit-scrollbar` rules would turn a Mac's overlay bars into ones that take room.

The Design System's bundle gives the kit the same style, so a dialog looks the same there.

### 4.3 The first download

The bar stays in its own chunk. The entry gains two rules and a small wrapper. The command palette's styles, which every
visitor downloaded for a dialog that loads on first open, move to the dialog's chunk (`features/search/palette.scss`), and
four rules nothing used go. The files `index.html` loads must total no more than before: 695,413 bytes of JS, 128,476 of
CSS and 5,189 of HTML (207,313 and 23,977 gzipped).

## 5. Checks

- Tests for each rule in §4.
- In Chromium, Firefox and WebKit, in light and dark: hiding and returning, wheel, keys, drag, paging, Back, a dialog,
  reduced motion, and the page's width before, during and after a dialog. Forced colours and print in Chromium.
- **Not possible on this box:** Safari on a Mac (its overlay bars, momentum and rubber-banding) and a real trackpad.
  The pull request asks the maintainer for a look in Safari.

## 6. Not in this

The landing page's Spotlight and Trio files; a sideways page bar; custom bars for inner scrollers; publishing the
Design System artifact.
