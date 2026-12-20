# Prompt for Claude Design — a wizard for the kit, and scrum board setup on it, 2026-12-19

Attach `README.md` and `sample-data.json` from this folder, then send the text below to the "GrepThink Design System"
project.

---

Design a Wizard for GrepThink's kit: a general pattern for multi-step flows (named steps, a draft kept as the user
moves between steps, one way to validate, go back and finish) that board setup, create project, create assignment
and others can all use. Then design its first real use, the scrum board setup wizard, with its column editor and
the board with custom columns. Use the kit as it is published. The attached `README.md` (2026-12-19) is the brief:

- §5.0 is the Wizard pattern and is the heart of the round: design it first, generically, before any board screen.
- §5.8 puts create project and create assignment on it as proof that it is general. They are layouts, not rebuilds.

- §2's decisions are binding: they come from three specs the maintainer approved.
- §3's rules decide acceptance: the kit only, the Stepper from the TSR round, the story list's order controls, the
  vocabulary, both themes.
- §4 says who sees what, §5 describes the screens, §6 lists the states, §7 the actions and their errors, and §9 the
  data contract.
- §8 lists the kit additions we expect, §10 the questions to answer in `NOTES.md`, and §11 what to deliver.

`sample-data.json` is one team in the API's own shapes, with a case for each state of the wizard, a six-column
board and an existing three-column project. Render the screens from it. Nothing is built yet, so the screens can
still change; the rules in §2 cannot. Where the kit you can read lacks something the brief names (the Stepper),
follow the brief and note it in `NOTES.md`.

## Deliver

0. The Wizard as a kit component (`.jsx` + `.d.ts` + `.prompt.md`, its guide, a gallery of every state in brief §6)
   and `ui_kits/grepthink/wizard.html`: the pattern as a page and as a dialog, with create project and create
   assignment on it, and a demo bar for the flow, the step, the error state, the theme and the viewport.
1. `ui_kits/grepthink/board-setup.html` with its screen component: the wizard's three steps in the app shell, Board
   settings with the Columns section, and the board at 4, 6 and 8 columns. A demo bar switches the viewer (member,
   staff, preview), the step, the column count, the data case, the theme and the viewport.
2. The feature's components (the wizard, the column editor, the column header), each as `.jsx` + `.d.ts` +
   `.prompt.md`, with one CSS file of BEM `.gt-*` classes and `var(--gt-*)` tokens only, and a gallery of every state
   in brief §6.
3. `design_handoff_board_setup/README.md` and `NOTES.md`:
   - The README follows the earlier handoffs' shape: overview, decisions, screens, component specs with exact
     values, interactions and keyboard, states, tokens, files, and the class names the port should keep.
   - `NOTES.md` holds the decisions you made, your answers to brief §10, the kit additions, and questions for the
     port.
4. Leave the code-built parts of the project as they are (`components/<Name>/`, `components/bundle.*`, `tokens.*`):
   put this round's work beside them.

## Acceptance

- The Wizard knows nothing about boards: the same component, unchanged, carries all three flows.
- Nothing typed is lost by moving between steps, in any order, or by switching to another browser tab and back;
  visited steps are reachable from the Stepper. The draft is not stored past the page.
- Errors show only after an attempt to advance, never on blur, and then follow the field live.
- A step with errors is marked in the Stepper, never by colour alone, and the last step's action lands on the first
  step that has one.
- Built from the kit: no kit block re-declared or copied into feature CSS, no hand-built button, field, dialog,
  alert or toast. Anything new is a kit addition first, named in `NOTES.md`.
- The first and last columns are anchored: renamed only, never moved or removed, and they do not look disabled.
- The column editor never allows fewer than four or more than eight columns, an empty label or a repeated one, and
  says why a control is off.
- Reordering works by keyboard with Move up and Move down; the grip is mouse only.
- The word "stage" appears nowhere in the interface.
- Every state in brief §6 appears in the screen file, at desktop and phone width, in light and dark.
- No raw hex in any CSS. WCAG 2.1 AA, touch targets of at least 44px on phones, reduced motion honoured.
