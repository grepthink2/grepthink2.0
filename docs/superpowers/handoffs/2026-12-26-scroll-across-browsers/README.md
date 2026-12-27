# Handoff: the landing page's scrolling, in every browser (2026-12-26)

**For:** an agent thread on boxes.dev (or any machine that can install Playwright's three engines) ·
**From:** the GrepThink maintainer · **Prompt to paste:** `PROMPT.md` in this folder

## Why

The landing page at `/` now moves with the reader's scrolling in six ways, and all of it was built and checked in
headless Chromium only. None of it has been run in Safari or Firefox. One fix for Safari (its own scrollbar still
showing beside ours) was written from reading how WebKit works, not from running it. This handoff asks for the
review that was not possible on the machine it was built on.

## What is being reviewed

All of it is on the branch `feat/landing-polish` (pull request 475 into `beta`), under
`frontend/src/features/landing/`. The rules each part is meant to keep are in `frontend/design-system/README.md`,
"Marketing surface", and in the two amendments at the end of
`docs/superpowers/specs/2026-12-23-landing-redesign-design.md`.

| Part | Where | What must be true |
| --- | --- | --- |
| The page's own scrollbar | `components/ScrollBar.tsx`, `ScrollBar.scss`, `scroll/barShape.ts` | From 768px with a mouse or trackpad: one green bar at the right edge, the browser's own bar invisible, nothing shifting sideways when ours arrives. Its place follows the scroll exactly. It stretches with speed and springs back. It drags, and a press on its strip pages |
| The slug on that bar | `ScrollBar.scss`, "The slug" | A gold head with two eye stalks comes out at the end that leads and goes back at rest. On a turn one goes in, then the other comes out. Nothing gold at rest |
| The browser's bar, hidden | `ScrollBar.tsx` `hideBrowserBar`, the end of `ScrollBar.scss` | Chromium and Safari by `::-webkit-scrollbar`, Firefox by `scrollbar-color`. Other scrollers (a dialog's) keep their own bars |
| The hero's dots and the header's pill | `components/DotField.tsx`, `scroll/dotField.ts`, `DotField.scss` | Over the first 45% of a window the dots gather into the pill as the reader scrolls, and go back on the way up. The bar's ground clears, the pill fills as dots land, the grey ground goes white |
| The hero's hold | `scroll/useHold.ts`, `components/HeroStack.tsx` | From 1080px wide and 640px tall the hero stays for one more screen and its two cards swap at the half, either way |
| The pinned stage | `components/spotlights/Trio.tsx`, `Trio.scss` | Three texts scroll past one stage that stays under the header and shows the scene of the text being read |
| The sheet of dots | `components/_sheet.scss` | A live stage's dots and the dark band's stay where they are on screen while their box moves. Under the pinned stage they drift down slowly instead |

## What we most want to know

1. **Safari: is the browser's own scrollbar gone?** With macOS set to show scrollbars "when scrolling" and to
   "always". Before this branch's last change Safari showed its own bar beside ours.
2. **Safari and Firefox: does the sheet of dots work?** It is a `position: fixed` pseudo-element cut down to its
   box by `clip-path` or `mask-image` on the holder. If either engine does not cut it, dots will cover the page.
3. **Firefox: the slug's turn and its peek under the pointer** are transitions on registered custom properties
   (`@property`), and the stalks' sway is `sin()` in a transform.
4. **The sheet's drift** is a scroll-driven animation (`animation-timeline: scroll()`). Where an engine lacks it
   the dots should simply hold still while the stage is pinned.
5. **A real wheel and a real trackpad.** Everything so far was scripted wheel events. Momentum scrolling,
   rubber-banding past the page's ends in Safari, and a notched mouse wheel are untested.
6. **Jank.** Whether the "still" dots wobble against the screen while scrolling, in any engine.

## What the review cannot settle from a Linux box

Playwright's WebKit is not Safari: it has no overlay scrollbars as macOS draws them, no rubber-banding and no
momentum. A box without macOS can answer 2, 3 and 4 for WebKit and Firefox, and part of 6. Items 1 and 5 need
Safari on a Mac, or a cloud browser service the maintainer has an account with. Say which items were answered
with which browser, and leave the rest marked as not run.

## What to hand back

A report, not a fix: see `PROMPT.md` for its shape. Findings come back to the maintainer, who decides what to
change on the branch.
