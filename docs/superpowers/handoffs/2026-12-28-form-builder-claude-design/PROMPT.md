# Prompt for Claude Design — the form builder (template editor), a mockup round, 2026-12-28

Attach `README.md` and `sample-data.json` from this folder, then send the text below to the "GrepThink Design
System" project.

---

Design a form builder for GrepThink: the editor where a class instructor starts from a template and adds, edits,
reorders and removes blocks (sections, short and long answers, numbers, choices, his own text) until the form says
what his class needs. It has two uses in this round: the class's final review form, which TAs fill in about a
team, and a custom assignment, which students fill in. Use the kit as it is published. The attached `README.md`
(2026-12-28) is the brief.

This is a mockup round, before any spec: the maintainer wants to see the editor and react to it. So:

- §2.1 is what the maintainer asked for and is binding. §2.2 is what the brief assumed: design to it, and tell me
  where the screens argue with it.
- §5.2 proposes that the form is the editor, edited in place. Take that as the starting point, not a ruling: §10.1
  asks whether it holds.
- §6 is the heart of the round. A generic form builder knows nothing about who fills the form in; this one knows
  the teams, the roles and every document a team has written. Make that visible in the editor: real names in
  "For each team member" blocks, the "From GrepThink" evidence block, the students' "How you'll be reviewed" page
  from the same form, and a block that says what an edit does to answers already given.
- §5.7 is the hardest layout: five "For each team member" Number blocks that are today's score table.
- §3's rules decide acceptance: the kit only, `OrderControls` for every reorder, `MarkdownText` for everything the
  instructor writes, the vocabulary, the motion grammar, both themes.

`sample-data.json` is one class (CSE 115B, Winter 2027, UC Santa Cruz; names invented) with a team to borrow, the
templates, the evidence sources with a state each, and a case per situation: today's review form as blocks, the
instructor's edited draft for 115B, a published form with answers, a sponsor check-in assignment, a draft with
errors, and a blank one. Render the screens from it.

## Deliver

1. `ui_kits/grepthink/form-builder.html`: the editor in the app shell, clickable, on the published bundle and
   tokens. Adding, editing, moving, duplicating and deleting a block work on the page's own state. A demo bar
   switches the use, the data case, who the preview is seen as, the theme and the viewport.
2. A gallery of the states in brief §7 that the clickable page does not reach.
3. `design_handoff_form_builder/NOTES.md`: your decisions, your answers to brief §10, the kit additions, what you
   would change in §2.2, and what you are unsure of.
4. Leave the code-built parts of the project as they are (`components/<Name>/`, `components/bundle.*`,
   `tokens.*`): put this round's work beside them.

No component specs with exact values yet. Those come in the round after the spec.

## Acceptance

- He can start from "Final review worksheet", add a Section and three blocks of different kinds, reword a
  question, write guidelines with bold, italics, code and a link, move a block into another Section by keyboard,
  and preview the result as a team's Review TA, all on the one page.
- A block at rest looks like what its reader will fill in. The editor is not a list of settings rows.
- "For each team member" shows the borrowed team's names in the editor.
- Reordering works by keyboard with Move up and Move down; the grip is mouse only.
- Instructor text allows bold, italics, inline code and links only. No image appears anywhere.
- An edit that affects answers already given says so on the block, before publishing.
- Built from the kit: no kit block re-declared or copied into feature CSS, no hand-built button, field, dialog,
  menu, alert or toast. Anything new is a kit addition first, named in `NOTES.md`.
- The words "field", "widget", "schema" and "rubric" appear nowhere in the interface. "Meeting TA" and "Review
  TA" are used as the brief defines them.
- Every state in brief §7 appears, the editor at rest and a block open at desktop and phone width, in light and
  dark.
- No raw hex in any CSS. WCAG 2.1 AA, touch targets of at least 44px on phones, reduced motion honoured.
