# Handoff — one scrollbar for GrepThink: the slug trail, and the landing page's slug rail (2026-12-22)

**For:** Claude Code in `grepthink2/grepthink2.0` · **From:** a session with the maintainer, 2026-12-22, who picked
"slug trail + rail" from four drawn options · **Reference:** `preview.html` in this folder ·
**Shape:** a feature (AGENTS.md): a short spec agreed with the maintainer first, then the steps of §9 ·
**Checked against:** `beta` at `15c4ba32`, and in Chromium 156 on macOS (§10 says what was and was not checked).

Decisions marked ⚑ are this handoff's own and can be argued in the spec. The others are the maintainer's: one
scrollbar for the whole app, with something of UC Santa Cruz in it.

## 1. Why

GrepThink has no scrollbar of its own.

- **Forty-three stylesheets scroll something** (54 `overflow: auto` or `scroll` rules). Forty-one leave the bar to
  the browser, so a list looks different in every browser and on every system.
- **Two styled theirs by hand,** each a 4px thumb in a border colour: the three lists in `InviteModal.scss`
  (`--gt-border`) and `ProjectHealth.scss` (`--gt-border-strong`). Both set the standard properties and the
  `::-webkit-scrollbar` rules together, and Chromium 121 and later then ignores the second set: the 4px never
  applies there.
- **Four hide theirs on purpose:** the sidebar (its comment says why), and three rows of chips that scroll sideways.
- **The design system has the name and nothing under it.** `design/_ds_manifest.json` lists `Scrollbar` among its
  component families. What it points at is a Figma tracing of the Windows and macOS system scrollbars
  (`archived/components/figma-reference/Scrollbar.jsx` in the artifact), never ported.

## 2. The idea

The banana slug again, and what it leaves behind it. At rest the bar is a thin trail at the edge. It turns the
brand's green when the pointer reaches it, and the slug's gold shows at its tip only while a person is pulling it.
On the landing page the slug itself is on the rail: where it is on the line is how far down the page you are.

A scrollbar belongs to the system as much as to the app, so the trail gives way wherever the system has a better
idea: a device that draws its bars over the content keeps them, and forced colours keep theirs.

## 3. Decisions

1. **One scrollbar, set once.** Every scroller in the app, the page's own included, takes it from one place in
   `styles/`. No feature gives a scrollbar a colour or a size.
2. **The trail has four states** on a bar that takes room (§5): at rest, pointer on the bar, pointer on the thumb,
   held.
3. ⚑ **A device that draws its bars over the content keeps doing so.** On a trackpad Mac, a phone or a tablet the
   system's bar appears while scrolling and takes no room. There the trail is one colour: the thumb is the brand's
   green. Why: the pseudo-elements that draw the trail turn such a bar into one that is always there and 12px wide,
   in every list, table and dialog. §12 question 1 is the other way to go.
4. ⚑ **A probe says which kind this device draws** (§6), as an attribute on `<html>`. With no attribute, nothing
   in this handoff applies and the browser draws its own.
5. ⚑ **6px at rest, 10px on the thumb, in a 12px bar.** The option was drawn at 5px: 6 centres on whole pixels.
   The whole 12px takes the pointer, whatever shows.
6. ⚑ **Nothing here is animated.** A scrollbar's parts take no transition in any engine, and the way round it (a
   registered property animated on the scroller) is fragile in Safari. A scrollbar is also a control changing
   state, which the motion grammar leaves alone.
7. **Gold is the tip, and only while held.** ⚑ The brand book's reserve for gold ("achievements, stars and 'team
   set'") grows by two: the tip of a held scrollbar, and the slug's mark.
8. ⚑ **The tip is on the end the content runs to:** the bottom of an upright bar, the right of a level one. CSS
   cannot know which way a person is scrolling.
9. **Hidden stays hidden.** The sidebar and the three chip rows keep showing none.
10. ⚑ **Forced colours keep the system's scrollbar.** So does print.
11. **The landing page gets the slug rail as well** (§7), and keeps its own scrollbar. The rail is built with the
    landing redesign, not here.
12. **Not in this work:** making scrollable regions reachable by keyboard (a real gap, and its own work), a
    scroll-area component, scroll shadows, `scrollbar-gutter`, and the landing page's scenes.

## 4. Tokens

Colours go in `frontend/src/styles/tokens/colors.css`, in the block for aliases built from other aliases, so an
element with its own `data-theme` resolves them from its own theme. They are aliases: no new colour.

| Token | Value | Light | Dark | Here |
| --- | --- | --- | --- | --- |
| `--gt-scrollbar-thumb` | `var(--gt-border-control)` | `#858585` | `#79837E` | the thumb at rest |
| `--gt-scrollbar-thumb-hover` | `var(--gt-primary)` | `#018156` | `#1F9E77` | pointer on the thumb; the thumb of a bar drawn over the content |
| `--gt-scrollbar-thumb-active` | `var(--gt-primary-hover)` | `#016547` | `#54B999` | held or dragged |
| `--gt-scrollbar-track` | `var(--gt-border-subtle)` | `#E0E0E0` | `#2F3834` | the track, only while the pointer is on the bar |
| `--gt-scrollbar-tip` | `var(--gt-gold)` | `#FDC700` | `#FDC700` | the tip of a held thumb |

⚑ The sizes are written once, in the scrollbar's own partial, and become tokens only if a second file needs them:

| Size | Value | What |
| --- | --- | --- |
| the bar | `12px` | its box across, and the thumb's whole hit area |
| clear edge at rest | `3px` each side | 6px of thumb shows |
| clear edge on the thumb | `1px` each side | 10px shows, hovered or held |
| shortest thumb | `40px` | room for the tip and a grip |
| the tip | `8px` | along the bar |

Contrast (WCAG 1.4.11, 3:1 for a control's parts), computed from the values above:

| Pair | Light | Dark |
| --- | --- | --- |
| thumb at rest on the canvas / a card / a raised surface | 3.2 / 3.7 / 3.7 | 4.7 / 4.3 / 3.7 |
| thumb under the pointer on the canvas / a card | 4.2 / 4.9 | 5.4 / 5.0 |
| thumb under the pointer on its track | 3.7 | 3.6 |
| held thumb on its track | 5.4 | 5.1 |
| gold tip on the held thumb | 4.5 | 1.5 |

The tip is decoration: the held colour already says the bar is held, so its low contrast in dark breaks nothing.

## 5. The trail

`preview.html` shows it live and drawn, in both themes, with a switch for what the device draws. Section 2 of its
stylesheet is the reference, selector for selector.

**On a bar that takes room** (Windows, Linux, a Mac with a mouse or "always show"), in Chromium and Safari:

| State | Thumb | Track |
| --- | --- | --- |
| At rest | 6px, `--gt-scrollbar-thumb`, fully rounded | none |
| Pointer anywhere on the bar | the same | `--gt-scrollbar-track`, fully rounded |
| Pointer on the thumb | 10px, `--gt-scrollbar-thumb-hover` | shown |
| Held or dragged | 10px, `--gt-scrollbar-thumb-active`, with 8px of `--gt-scrollbar-tip` at its far end | shown |

The thumb is drawn with a clear border and `background-clip: padding-box`, so its box, and what takes the pointer,
is always the bar's full 12px. The corner where two bars meet is clear. There are no arrow buttons.

**On a bar that takes room, in Firefox:** `scrollbar-width: thin`, and `scrollbar-color` with
`--gt-scrollbar-thumb` on a clear track. Firefox offers no more, and darkens the thumb under the pointer itself.

**On a bar drawn over the content** (every engine): `scrollbar-color` with `--gt-scrollbar-thumb-hover` on a clear
track, and nothing else. The system decides when it shows and how wide it is.

**Three paths, never two at once on one element.** In Chromium 121 and later, an element whose `scrollbar-color`
or `scrollbar-width` is not `auto` ignores every `::-webkit-scrollbar` rule. So the standard properties are set
only where the pseudo-elements are not used: on a bar drawn over the content, and inside
`@supports not selector(::-webkit-scrollbar)`.

## 6. The probe

A device says nothing in CSS about which kind of bar it draws, so a script measures: an element 100px wide with
`overflow: scroll`, off screen, and its `offsetWidth` less its `clientWidth`. Above zero is `classic`, zero is
`overlay`. The answer goes on `<html>` as `data-gt-scrollbars`.

- **Before first paint.** A bar that changes width after the page is drawn moves everything beside it. The
  measure belongs in `frontend/index.html`'s inline script, beside the theme.
- **Again when it may have changed.** A Mac set to "automatic" switches kind when a mouse is plugged in. ⚑ Measure
  again when the window regains focus.
- **Measure the device, not the trail.** The probe must not take the styled bar itself, or `classic` can never
  turn back into `overlay`. The preview drops the attribute for the length of the measure.
- **Any element can carry the attribute,** not only `<html>`: a Design System preview sets it on its own root to
  show the trail there. The selectors in the reference allow for both.

## 7. The slug rail (landing page only)

Built with the landing redesign, which has its own spec. The design is here so there is one place for it.

- **What it is:** a line down the right of the page, one mark on it for each section, and the slug. The line
  behind the slug is green: its trail. A mark turns green when its section is reached.
- **Where:** fixed, `24px` wide, `28px` in from the right edge so it clears the page's own scrollbar, centred, as
  tall as 64% of the viewport and at most `420px`. ⚑ From `1280px` wide: below that it would sit over the page's
  content (`specs/2026-12-23-landing-redesign-design.md` §6.3, which also adds its marks' places, its crossing of
  dark bands and its place in the document). Below `1280px` there is no rail.
- **The line:** `2px`, `--gt-border-strong`. **The trail:** the same line in `--gt-primary`, scaled from the top by
  how far the page has scrolled. **A mark:** `12px` by `2px`, `--gt-border-control`, then `--gt-primary`.
- ⚑ **A mark is a link** to its section, with a 24px target, the accent focus ring, its section's name beside it on
  hover and focus, and `aria-current` on the one the reader is in. The rail is a `nav` named "On this page". So it
  is of use to someone who never sees the slug.
- **The slug:** the mark in `design/assets/slug.svg` at its own size, 48 by 24, turned head down, its head on the
  end of the trail. `--gt-gold`, with its lines in `--gt-ucsc-blue-text`. Decoration: hidden from assistive
  technology, takes no pointer.
- **Motion:** none of its own. Scrolling moves it, frame by frame, by `transform` alone: one passive scroll
  listener, one frame per event, two custom properties written on the rail. It never scrolls the page and never
  plays when the page is still.
- ⚑ **Reduced motion:** no slug, and the trail steps from mark to mark instead of growing.
- **It replaces nothing.** The page's own scrollbar stays, with the trail on it.
- ⚑ **A new place for the slug.** The motion handoff lets the slug cross once per visit, in three kinds of place,
  on a clock. This one is tied to scrolling, on one page, and never moves by itself. §12 question 5.

The landing page is the marketing surface: the rail lives in `frontend/src/features/landing/`, not in the kit.

## 8. Which scroller takes what

| Scroller | Today | After |
| --- | --- | --- |
| The page, and 41 stylesheets' scrollers that say nothing | the browser's own | the trail |
| `InviteModal.scss`, three lists | 4px, `--gt-border`, by hand | the trail: their rules go |
| `ProjectHealth.scss` | 4px, `--gt-border-strong`, by hand | the trail: its rules go |
| Sidebar; the roster's, the schedule's and the palette's chip rows | hidden | hidden, unchanged |
| A dark dialog on a light page (`.gt-modal--dark`) | the browser's dark bar, by `color-scheme` | the trail in the page's theme: 4.2:1 at rest on that surface |
| Text areas and list boxes | the browser's own | the trail |
| The Design System's page | the browser's own | the trail where a preview sets the attribute |

## 9. Order of work

One pull request each into `beta`, the spec in the first.

1. **The trail.**
   - The five colour tokens (§4).
   - One partial in `frontend/src/styles/` holding the three paths (§5), loaded once for the app. `preview.html`
     section 2 is the reference.
   - The probe (§6): the measure in `index.html`, and a small module that measures again on focus.
   - `InviteModal.scss` and `ProjectHealth.scss` lose their scrollbar rules.
   - `frontend/design-system/README.md`: a Scrollbars line under Visual foundations, and gold's reserve (§3.7).
     `colors.css`: the comment on `--gt-gold`.
   - ⚑ A `Scrollbar` card for the Design System, built from code the way the Email cards are: the four states
     drawn, and one live list. Then the maintainer publishes (`docs/agents/frontend.md`, "Publishing to the
     artifact").
2. ⚑ **The gate.** `lint:design` fails on `scrollbar-color`, on `scrollbar-width` other than `none`, and on a
   `::-webkit-scrollbar` rule that does more than `display: none`, outside `styles/`.
3. **The rail,** in the landing redesign's own work.

## 10. What was checked, what the code gives, and traps

**Checked** with `preview.html` in Chromium 156 on macOS, a device that draws its bars over the content:

- The probe answers `overlay`, 0px. With `scrollbar-color` set, the system's thumb is drawn in the brand's green
  while scrolling and takes no room.
- With the attribute forced to `classic`: the bar is 12px both ways and on the page; the thumb is 6px at rest;
  the track shows with the pointer anywhere on the bar; the thumb turns green and 10px under the pointer, upright
  and level. The held look renders as drawn when its rules are forced on.
- The rail follows its frame's scrolling, lights its marks and names the current one.

**Not checked:** Firefox, Safari, Windows and Linux; a thumb held by a real press; a real switch of kind (a mouse
plugged in). The spec's author checks these.

**Traps.**

- **Do not wrap the attribute in `:where()`.** It looks like the way to keep the rules light. In Chromium 156 a
  part then stops repainting when the pointer reaches it: the rest styles apply and the hover never shows. Plain
  attribute selectors work. Nothing in the reference sets `display`, so the four that hide their scrollbar still
  do.
- **One stray `scrollbar-width: thin` switches a scroller to the standard path** in Chromium, and the trail is
  gone there with no error. That is what the gate is for.
- **Setting a width on `::-webkit-scrollbar` turns a bar drawn over the content into one that takes room.** That
  is why the pseudo-elements sit behind the attribute and never apply to `overlay`.
- **Safari can miss a hover on a scrollbar part** (WebKit bug 267575). Chrome's own guide gives the way round it:
  a dummy custom property set on the scroller's `:hover`.
- **A second flat fill needs an image.** The tip is a `linear-gradient()` of one colour, sized and placed. It is
  not a gradient to the eye, and the brand book's "no gradients" is not about it. Say so in a comment.
- **Safari takes `scrollbar-color` from 26.2 only.** Before that, a bar drawn over the content there stays the
  system's own.
- **jsdom has no layout.** The measure is 0 under Vitest, so the probe answers `overlay` there: test it with the
  measure passed in.
- **The design build** (`scripts/design-system/tokens.mjs`) decides where a token goes. Read its summary after
  `npm run design:build` for the five new ones, and check that the partial's rules reach `bundle.css`.
- **A tight layout may have been tuned to the browser's bar** (`documents.scss` has a comment about one). The
  trail is 12px where Windows draws 17 and a Mac 15: look at tables and side-by-side panels at 1280 and 390 wide.
- **The landing page and the other public pages are always light.** The trail takes the light values there.

## 11. Acceptance

- No stylesheet outside `styles/` sets a scrollbar's colour or size. The four that hide theirs still show none.
- On a device whose bars take room, in Chromium and in Safari: a scroller's `offsetWidth` less its `clientWidth`
  is 12px; the thumb at rest is 6px of `--gt-scrollbar-thumb`; under the pointer 10px of
  `--gt-scrollbar-thumb-hover`; held, `--gt-scrollbar-thumb-active` with 8px of gold at its far end. In both
  themes, upright and level.
- In Firefox on such a device: a thin bar, `--gt-scrollbar-thumb` on a clear track.
- On a device whose bars are drawn over the content: no scroller's width changes from today, and the thumb is
  green while scrolling (Chromium, Firefox, Safari 26.2 and later).
- With forced colours on, the system's scrollbar is back.
- Plugging a mouse into a Mac set to "automatic", then returning to the window, gives the trail without a reload.
- The contrast figures of §4 hold in the built app, read from computed styles.
- The frontend gates and the design gates pass (`AGENTS.md`, "Before you commit").
- After the sync, the brand book names the scrollbar and the Scrollbar card shows its four states.

## 12. Questions for the maintainer, before the spec is final

1. A device that draws its bars over the content keeps them, tinted green (default). Or is the trail always drawn,
   so that every Mac gets a 12px bar in every scroller?
2. On such a device the thumb is the brand's green (default), or the neutral of the resting trail?
3. 6px at rest (default), or the 5px that was drawn, which sits half a pixel off centre?
4. Gold's reserve grows to the tip of a held scrollbar and the slug's mark (default), or the tip takes a lighter
   green and gold stays where it is?
5. The slug on the rail: a new place for it, tied to scrolling (default), or the rail without a slug?
6. The rail's marks are links to their sections (default), or decoration?
7. The Scrollbar card (step 1) and the gate (step 2): in, later, or out?

## Appendix A — what scrolls and what styles a scrollbar, as found on `beta` at `15c4ba32`

Paths are under `frontend/src/`. Run Appendix B again before starting: the code moves.

**Styled by hand, to remove:** `features/app/components/Roster/InviteModal.scss` (three blocks: a 4px bar, a
`--gt-border` thumb with a 2px radius, `scrollbar-width: thin`), `features/app/components/Stats/ProjectHealth.scss`
(a 4px bar, a `--gt-border-strong` thumb with a 4px radius, a clear track, `scrollbar-width: thin`).

**Hidden on purpose, to keep:** `features/app/components/Layout/Sidebar.scss` (a bar would narrow the items against
the class tile above them), `features/app/components/Roster/RosterList.scss`,
`features/schedule/components/scheduleAgenda.scss` (`.gt-sched__filters`), `features/search/search.scss`
(`.gt-palette__scopes`).

**Says something about scrollbars without styling one:** `components/Modal/Modal.scss` (`.gt-modal--dark` sets
`color-scheme: dark`), `index.css` (a comment: `color-scheme` paints the browser's bars),
`features/documents/documents.scss` (a comment about a width that gave a table a scrollbar).

**Everything else that scrolls** takes the trail with no change of its own: 43 stylesheets hold the 54 rules, the
most in `features/messages/pages/Messages.scss` (5).

## Appendix B — the inventory again

```sh
git grep -n -i 'scrollbar' -- 'frontend/src/*.scss' 'frontend/src/*.css'
git grep -n -E 'overflow(-[xy])?:[[:space:]]*(auto|scroll|overlay)' -- 'frontend/src/*.scss' 'frontend/src/*.css'
git grep -n -E 'gt-gold|slug' -- 'frontend/src' 'frontend/design-system/README.md'
```
