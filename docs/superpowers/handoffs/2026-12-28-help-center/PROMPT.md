# Prompt for Claude Design — the Help Center: guides, and the pieces that draw them, 2026-12-28

Attach `README.md` and `sample-data.json` from this folder, then send the text below to the "GrepThink Design System"
project.

---

Design GrepThink's Help Center: a page in the app where a student, a TA or an instructor learns how to do the
things their role does, from short guides. A guide is two to four steps, and each step is one sentence and one
picture. The picture is not a screenshot: it is a **scene**, a small inert piece of the real interface built from
the kit with invented data, with the one control the step is about marked. The kit has no such thing, so this round
designs it: the Scene, the Spotlight that marks the control, the guide card, the Start here row and the player that
shows one step at a time. Use the kit as it is published. The attached `README.md` (2026-12-28) is the brief:

- §2's decisions are binding. Everything marked ⚑ elsewhere is the codebase's proposal: keep it, or replace it and
  say why in `NOTES.md`.
- §2.6 is the reader, and the test for every choice: someone in a hurry and half paying attention, who looks at the
  picture first and will not read a paragraph. Very modern and very simple, inside the brand book: flat and calm, no
  gradients, no illustration beyond the slug.
- §3's rules decide acceptance: the kit only, scenes made of the kit, invented data, the wording rules, both themes.
- §4 says who sees what. A reader sees only their own role's guides, with no way to see another role's.
- §5 describes the pieces, §6 the states, §7 the actions, §8 the kit additions we expect and §9 the data.
- §10 lists the questions to answer in `NOTES.md`, and §11 what to deliver.

`sample-data.json` holds the three sets of guides. Nine guides are written out, three for each role, with a scene
described for every step (30 scenes); the other fifteen are cards only. Render the page, the cards and the player
from it. Nothing is built yet and there is no spec yet: your answer shapes it.

## Deliver

1. `ui_kits/grepthink/help-center.html` with its screen component: the page in the app shell, with a demo bar for the
   reader (student, TA, instructor, no class, preview), the open guide and its step, the theme, the viewport and
   reduced motion.
2. The Scene, the Spotlight, the guide card, the Start here row and the player, each as `.jsx` + `.d.ts` +
   `.prompt.md`, with one CSS file of BEM `.gt-*` classes and `var(--gt-*)` tokens only, and a gallery of every state
   in brief §6.
3. The 30 scenes, each a small component built from the bundle's exports, and `SCENES.md`: the rules for drawing a
   new scene, written so the codebase can draw the other fifteen guides' scenes without you.
4. `design_handoff_help_center/README.md` and `NOTES.md`:
   - The README follows the earlier handoffs' shape: overview, decisions, the page, component specs with exact
     values, interactions and keyboard, states, tokens, motion, files, and the class names the port should keep.
   - `NOTES.md` holds the decisions you made, your answers to brief §10, the kit additions, and questions for the
     port.
5. Leave the code-built parts of the project as they are (`README.md`, `tokens.*`, `components/**`): put this
   round's work beside them, and this brief under `uploads/2026-12-28-help-center/`.

## Acceptance

- A reader sees one role's guides. No tab, switch, filter or sentence points at another role's.
- Every step is one sentence of at most 14 words and one scene, and a guide has at most four steps.
- A scene reads as a picture at a glance: nothing in it takes focus or the pointer, and it cannot be mistaken for a
  live part of the page, in either theme.
- A scene is made of the kit's own components. No screenshot, no image file, no drawing of a button.
- Text inside a scene is legible at desktop and at 320px wide, and every scene in a guide has the same outer size.
- One spotlight per scene. It is not colour alone, and it cannot be mistaken for the focus ring, an error, a
  selected row, the unread badge or the "new" dot.
- Next and "Take me there" cannot be confused, on a desktop or on a phone.
- The player works by keyboard, gives focus back to its card when it closes, and announces each step with its
  position.
- The Contact link is on the page and opens `/contact` in a new tab.
- Built from the kit: no kit block re-declared or copied into feature CSS, no hand-built button, card, drawer or
  dialog. Anything new is named in `NOTES.md` as a kit addition or a feature component.
- No gradient, glass, emoji, stock illustration, new font or new library. No raw hex in any CSS.
- Every state in brief §6 appears in the screen file, at desktop and phone width, in light and dark.
- WCAG 2.1 AA, touch targets of at least 44px on phones, motion from the Motion section's tokens, reduced motion
  honoured, and nothing that loops.
