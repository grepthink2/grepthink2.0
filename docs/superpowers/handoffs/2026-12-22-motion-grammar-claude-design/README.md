# Brief — the motion grammar in the Design System: its tokens and its rules (2026-12-22)

**For:** Claude Design, in the "GrepThink Design System" project · **From:** a session with the maintainer,
2026-12-22 · **Builds on:** the motion proposal of 2026-10-18, which is in this project at
`archived/guidelines/motion-system.html`, and two handoffs written for the codebase on 2026-12-16 ·
**Reference:** `preview-open-close.html` and `preview-followup.html`, attached: the moves as built pages, with a
Slug / Today switch, slow motion and reduced motion.

Decisions marked ⚑ are new in this brief and can be argued in `NOTES.md`. Everything else is settled: it comes
from the proposal or from the two handoffs, and the codebase will build it value for value.

## 1. Why

The Design System says two lines about motion ("0.2s ease (fast) / 0.3s ease (medium). Popovers slide 6px + fade in
0.15s") and one more for the public site. Its motion proposal sits in `archived/`, with nine tokens "declared
inside this card only until approved". Since then the grammar has been worked out in full, but only in two
documents addressed to the codebase. Nobody who designs a screen from this project can read it, and two pieces of
work now need to cite it: a redesigned landing page that reveals itself as it is scrolled, and a scrollbar for the
whole app.

This round writes the grammar down where designers and agents look: its tokens, its rules, and one page that
shows every move.

## 2. What this round can and cannot change

This project is synced from the codebase. Each sync replaces `README.md` (the brand book), `tokens.json`,
`tokens.css` and everything under `components/`. A change made to those here is lost at the next sync.

- **Do not edit** `README.md`, `tokens.json`, `tokens.css`, `components/**` or `archived/**`.
- **Put this round beside them:** `design_handoff_motion/` and `ui_kits/grepthink/motion.html`, and this brief
  under `uploads/2026-12-22-motion-grammar/`.
- **The tokens and the brand-book text reach the system through the codebase.** So two of the deliverables are
  written to be pasted there unchanged: the token sheet (§8.1) and the Motion section (§8.2).
- In the index (`design-system.json`), change `lastChange` only, in the last call, and keep `"editing": "code"`.

## 3. The ethos

The banana slug: slow but steady. People come to GrepThink from running a class in spreadsheets, where nothing
shows what just changed or where it went. Motion has one job here: show where a thing came from and where it went,
the same way every time. So a card comes to rest on a long, decelerating tail, leaves a step quicker, never travels
far, never bounces, and never makes anyone wait for it.

## 4. Tokens

Twelve, value for value. Eight are the proposal's own (the four durations but `steady`, the three curves and the
stagger). `--gt-dur-steady`, the two travel tokens and the switch come from the handoffs; `--gt-motion` is the
switch's working name.

| Token | Value | For |
| --- | --- | --- |
| `--gt-dur-instant` | `80ms` | a label leaving |
| `--gt-dur-fast` | `160ms` | every card leaving; a scrim, both ways; a label arriving; a crossfade |
| `--gt-dur-base` | `240ms` | every card arriving; a list item arriving; a glide |
| `--gt-dur-steady` | `320ms` | neighbours gliding to new slots |
| `--gt-dur-slow` | `400ms` | a chart's marks drawing in; a moved item settling |
| `--gt-ease-settle` | `cubic-bezier(.2, .8, .2, 1)` | arriving: most of the way in the first third, then the long tail |
| `--gt-ease-leave` | `cubic-bezier(.4, 0, 1, 1)` | leaving |
| `--gt-ease-glide` | `cubic-bezier(.4, 0, .2, 1)` | changing size or place while staying on screen |
| `--gt-travel` | `8px` | how far a card moves as it arrives |
| `--gt-travel-sm` | `6px` | as it leaves; a fold's content; a list item |
| `--gt-stagger-base` | `60ms` | the first gap of a stagger; each later gap is half the one before |
| `--gt-motion` | `1`, and `0` under reduced motion | the switch every distance and every size-change duration is multiplied by |

Not tokens: the slug's 45 seconds (one use), and the proposal's `--gt-dur-ambient` (1600ms), which waits for the
first work that needs it. `--gt-transition-fast` (0.2s ease) and `--gt-transition-medium` (0.3s ease) stay as they
are, for a control changing state: hover, focus, press.

## 5. The rules

### 5.1 Four moves for a card that opens and closes

| Move | For | Opens | Closes |
| --- | --- | --- | --- |
| **Settle** | a card that appears over the page: popover, menu, calendar, hover card, listbox, dialog, side sheet, palette, toast | fades in and travels `--gt-travel` to its place: `--gt-dur-base`, `--gt-ease-settle` | fades out and travels `--gt-travel-sm` back: `--gt-dur-fast`, `--gt-ease-leave` |
| **Fade** | a label: tooltip, chart tip | opacity only: `--gt-dur-fast`, linear | opacity only: `--gt-dur-instant`, linear |
| **Fold** | content that opens in the flow: a row, a section, a card's body | its row grows from 0 to its height while the content fades in and drops `--gt-travel-sm` from the crease: `--gt-dur-base`, `--gt-ease-settle` | the reverse: `--gt-dur-fast`, `--gt-ease-leave` |
| **Glide** | a panel that changes size while it stays on screen: the sidebar rail | `--gt-dur-base`, `--gt-ease-glide` | the same |

**Where a settle comes from:** from what the card is attached to, and it goes back the same way. Hung on a
trigger: from the trigger's side. On an edge: from that edge. Hung from the top (the ⌘K palette): from above. In a
corner (a toast): from the screen edge it sits on. Attached to nothing (a centred dialog): 8px from below.

**A scrim only fades,** `--gt-dur-fast` each way, and its sheet settles inside it.

**What does not move:** tabs and segmented controls switching a panel, and a card's own contents.

### 5.2 Rules that hold for every card

- **Never in the way.** Focus moves in when it does today, not after the move. Esc, the × and the scrim work from
  the first frame.
- **Leaving is not waiting.** A card that is leaving takes no pointer and no key, and the page behind can be used
  at once.
- **Reopened while it leaves,** a card arrives again. None is left half open.
- **One layer at a time.** A menu inside a dialog takes its own move, and the layer under it stays still.
- **The same by mouse and by keyboard.**
- **Hover intent is not motion.** Open and close delays stay; the move starts when the delay ends.
- **Only `opacity` and `transform` are animated,** plus two size changes: a fold's rows and the rail's width.
- **8px at most.** Nothing comes in from off screen. No spring, no overshoot, no scale.
- **No duration is written twice.**

### 5.3 Six more moves

| Move | The rule | Values |
| --- | --- | --- |
| **Stagger** (a list arriving) | Items arrive in reading order on halving gaps: 0, 60, 90, 105, 112ms and never 120. Three items and thirty are both done within 360ms. Once per arrival: never on a sort, a filter, a new page, a refetch or a live update. Every item can take focus from the first frame. | each item: a fade and `--gt-travel-sm`, `--gt-dur-base`, `--gt-ease-settle` |
| **Charts** | Marks draw in once, on first data: a line along its axis, bars from the baseline in the stagger's order, a pie from its own start. The frame (axes, gridlines, legends) is there first. Numbers never count up. Never again on a new range or a resize. | `--gt-dur-slow`, `--gt-ease-glide` |
| **Reorder** | When a person moves an item, the others glide to their new slots and the moved item settles last, ringed in the accent until it rests. One item, moved by a person, between two places on screen: a sort or a filter swaps the list at once. | neighbours `--gt-dur-steady`, `--gt-ease-glide`; the item `--gt-dur-slow`, `--gt-ease-settle`, after `--gt-stagger-base` |
| **Real time** | Nothing the clock changes jumps. A label the clock flips crossfades. A place in a list the clock changes glides. A clock that only counts changes its text with no motion. The clock never takes focus, scrolls the page or raises a toast. | the crossfade below; the neighbours' glide |
| **Confirm** | One beat for a finished action: in a success toast the check draws its stroke once; a label that changes because an action finished crossfades in place, and its button keeps its width. Then quiet. | check `--gt-dur-base`, `--gt-ease-settle`; crossfade `--gt-dur-fast` |
| **Whimsy, once** | The slug crosses the foot of a not-found page, an "is not here" state and Home's empty schedule: left to right, once per visit, never a loop. Never beside data, an error, a refusal or a deadline, and never in a dialog. It is decoration: hidden from assistive technology. | 48 by 24px, 45s, linear; `assets/slug.svg` in `--gt-gold` and `--gt-ucsc-blue` |

### 5.4 Reduced motion: one rule, three tiers

| Tier | What | Under `prefers-reduced-motion: reduce` |
| --- | --- | --- |
| Essential | a live dot, progress, the spinner | still turning or still, and said in text |
| Cards and lists | everything in §5.1 and §5.3 | no travel and no size change over time; the fades keep their durations. A list fades in together, a chart is there at once, a reorder takes its places at once with its ring, a label still crossfades |
| Ambient | pulses, floats, the slug | off |

One switch does it: `--gt-motion`.

### 5.5 What the grammar leaves alone

Hover, focus and press on a control; loading (the spinner, the skeleton's shimmer); the cross-fade between routes;
the sign-up pages.

## 6. ⚑ New in this round: scrolling

The two handoffs set the landing page aside ("its reveal, float and moment"). It is being redesigned so that
scrolling reveals it section by section, and the grammar needs a chapter for that. Proposed rules, for you to test
on the page you build and to push back on:

1. **Scroll is the clock, never the driver.** Nothing takes scrolling over: no snap, no smoothing, no hijack, and
   nothing scrolls the page by itself.
2. **A section arrives once.** When it enters, its parts arrive as a list does (§5.3, Stagger). Scrolling back
   plays nothing in reverse, and coming back plays nothing again.
3. **A stage that stays on screen changes in steps.** While three captions pass, one pinned stage changes from one
   scene to the next. Each change is one settle or one crossfade at the grammar's values. It is never scrubbed: a
   half-scrolled page never shows a half-drawn scene.
4. **What is tied to scroll position moves only while the person scrolls,** by `transform` alone, with no
   animation of its own. The one example is the landing page's rail (below).
5. **Nothing comes from off screen,** on the public site either.
6. **Reduced motion and narrow screens:** below 768px, and under reduced motion, nothing is pinned and every scene
   is its final frame.

**The question this chapter must answer.** Today the public site moves further and slower than the app: text
rises 16px, cards come 24px from their side, on an 80ms stagger, with float loops and one "moment" per band. Does
the redesigned page take the grammar's values (8px, 6px, 60ms halving), or keep its larger ones as the marketing
surface's exception? Show both on `motion.html` and recommend one in `NOTES.md`.

**The rail,** for context: a thin line down the right of the landing page with one mark per section. The slug's
place on it is how far the page has scrolled, the line behind it is green, and a mark lights when its section is
reached. It is specified elsewhere; here it only needs to obey rule 4, and to be absent under reduced motion.

**The scrollbar,** for context: the app is getting one scrollbar, thin at rest, the brand's green under the
pointer, gold at its tip while held. It is not animated: a scrollbar's parts take no transition. Mention it in the
Motion section only as "does not move".

## 7. What we expect you to find hard

Answer these in `NOTES.md`.

1. Does 8px read as movement for a full-height side sheet on a phone, and for a centred dialog on a wide screen?
2. A pinned stage's step: a settle, a crossfade, or a settle for what is new and a fade for what leaves?
3. The public site's distances and stagger (§6's question).
4. Is 160ms right for a menu closing, or should a menu go faster than a dialog?
5. The neighbours' glide at 320ms beside a moved item at 400ms: does the pair read as one move?
6. Anything in §5 that reads differently on the page than it does in the table.

## 8. Deliver

1. **`design_handoff_motion/motion.tokens.css`:** the twelve tokens as one `:root` block with a usage comment on
   each, and the one reduced-motion block that sets the switch. Written to be pasted into the codebase's token
   stylesheet as it is.
2. **`design_handoff_motion/brand-book-motion.md`:** the Motion section for the brand book, to replace its two
   lines under Visual foundations and the Motion line under the marketing surface. In the brand book's voice:
   rules a designer or an agent follows, naming tokens and never raw values, about forty lines. It covers §3, §5
   and §6 as you settled it.
3. **`ui_kits/grepthink/motion.html`:** the grammar as one page. Every move of §5 on a small stage, built from the
   published kit where a kit piece exists (Modal, Drawer, Popover, Menu, Toast, Tooltip) and on the token sheet
   from item 1, with a demo bar for slow motion, reduced motion, theme and viewport. Then the scrolling chapter:
   a short page that reveals three sections and holds one pinned stage through three steps, with the two sets of
   distances side by side. The two attached previews are the reference for §5.1 to §5.4; where they and this
   brief differ, the brief wins and `NOTES.md` says so.
4. **`design_handoff_motion/README.md`:** the handoff in the earlier ones' shape (overview, decisions, the moves
   with exact values, interactions and keyboard, states, tokens, files), and **`NOTES.md`:** the decisions you
   made, your answers to §7, and questions for the port.
5. Leave the code-built parts as they are (§2).

## 9. Acceptance

- Every value on `motion.html` comes from the token sheet. No stage holds a time, a curve or a distance of its
  own.
- Read through `getAnimations()`: an arrival is 240ms on `cubic-bezier(0.2, 0.8, 0.2, 1)` from 8px; a leave is
  160ms on `cubic-bezier(0.4, 0, 1, 1)` to 6px; a scrim is 160ms each way; a stagger's waits are 0, 60, 90, 105.
- With reduced motion on: nothing travels or changes size over time, the fades run, nothing is pinned, and there
  is no slug.
- Scrolling back up the scroll page plays nothing, and nothing on it moves while the page is still.
- Both themes. WCAG 2.1 AA. Nothing that moves is the only sign of a change of state.
- No raw hex in any CSS. `README.md`, `tokens.json`, `tokens.css`, `components/**` and `archived/**` are unchanged.
