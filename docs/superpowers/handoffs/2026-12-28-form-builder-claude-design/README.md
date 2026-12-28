# Brief for Claude Design — the form builder (template editor), a mockup round, 2026-12-28

**From:** the grepthink2.0 codebase (beta at `4f9f89e0`) · **To:** the "GrepThink Design System" Claude Design project
**Sample data:** `sample-data.json` in this folder.
**Answer with:** one clickable mockup page and a `NOTES.md` (§11).
**Status:** there is no spec yet. This round is a mockup for the maintainer to react to *before* the spec is
written, so the screens decide the spec and not the other way round. §2 separates what the maintainer asked for
(binding) from what this brief assumed (yours to challenge).

## 1. What we are asking for

GrepThink runs the UCSC CSE 115 series. Every form in it is fixed in code today:

- **The final review form.** At the end of the quarter each team has a one-hour review. The team's Review TA fills
  in a worksheet about the team (8 sections, 16 text fields, one more text field per team member), and three
  people score every student from 1.0 to 5.0: the Meeting TA (Product, Team, Scrum), the Review TA (Overall) and
  the instructor (Overall). The worksheet's sections and the score columns are constants.
- **Assignments.** An instructor creates an assignment by picking one of three types (Team Status Report, Project
  Interest Form, Post Feedback), each with fixed questions, and setting its dates.

Winter 2027 brings **CSE 115B**, where projects are sponsored by companies. The instructor needs to change the
review form for it (a sponsor's view of the product, different criteria) and to give kinds of assignment the three
fixed types do not cover (a sponsor check-in, a proposal, a retrospective).

We want a **form builder**: the instructor starts from a template, and adds, edits, reorders and removes **blocks**
until the form says what the class needs. One editor, two uses in this round:

1. the class's **final review form** (filled in by staff, about a team);
2. a **custom assignment** (filled in by students).

Design the editor: what the instructor sees and does. The screens where people fill a form in are only shown as
the editor's preview.

The maintainer's question to you, in their words: *"How should the builder look like to the Prof? I'm thinking a
set of basic building blocks that he can add onto the running form, move each around and edit that block. How can
we make this truly novel compared to other such builders out there?"* §6 is our answer to the second half; push
on it.

## 2. What is settled, and what is assumed

### 2.1 Asked for by the maintainer (binding)

1. **Start from a template.** The instructor never starts from an empty page unless they choose to.
2. **Building blocks on a running form.** Blocks are added to the form, moved (reordered) and edited one at a
   time.
3. **Block kinds include form fields and numeric inputs.**
4. **Every field's question (its label) is editable.**
5. **Guidelines sit below a question**, written by the instructor for the people who fill the form in.
6. **A little Markdown in the instructor's text:** bold, italics, inline code and links. **No images.**
7. **The author is the class instructor.** TAs and students never edit a form.
8. **It should not feel like every other form builder.** See §6.

### 2.2 Assumed by this brief (challenge any of it in NOTES.md)

9. **Block kinds for this round:** Section, Short answer, Long answer, Number, Choice (one or several), Text (the
   instructor's own words, no answer) and From GrepThink (§6.2).
10. **A form is one flat, ordered list of blocks.** A Section block owns every block after it, up to the next
    Section. Moving a Section moves its blocks.
11. **"Asked":** a question block is asked **Once** or **For each team member**. The second expands to one input
    per student on the team (today's member contributions and score columns are this).
12. **"Answered by"** (review form only): Meeting TA, Review TA, Instructor, one or several. When several are
    picked, each gives their own answer (today's two Overall scores are this).
13. **"Filled in by"** (assignment only, set once for the whole form): each student, or one per team.
14. **Two readers** (review form only): a block has guidelines for the person filling it in, and an optional note
    **For the team** that students can read before the review (§6.3).
15. **Draft and published.** A form is a draft until the instructor publishes it. A published form can still be
    edited; the changes are a new draft on top, published again when ready. Answers already given are never lost
    and never re-labelled by an edit (§5.9).
16. **Today's scores become Number blocks** in the mockup (For each team member, answered by a named role, 1.0 to
    5.0 in steps of 0.1), so we can see whether the builder can carry them. Whether they really move into the
    builder is undecided; say in NOTES.md what the editor makes awkward about it.
17. **Limits, provisional:** 60 blocks a form; a question up to 200 characters; guidelines and notes up to 2,000;
    2 to 12 options on a Choice, each up to 80 characters.
18. **The three fixed assignment types stay as they are.** "Custom form" is a fourth choice when creating an
    assignment. The Team Status Report is not rebuilt on this.

### 2.3 Out of scope

Grading (weights, totals, a gradebook), conditional questions, file uploads, images, sharing templates between
instructors, the pages where forms are filled in (beyond the preview), and reading the answers afterwards.

## 3. Rules for the round

- **The kit only.** Button, IconButton, Input, Textarea, FieldShell, Select, SegmentedControl, RadioGroup,
  Checkbox, Toggle, Menu, Popover, Modal, ConfirmDialog, Drawer, Alert, Toast, Tooltip, InfoPopover, EmptyState,
  Badge, Tag, Tabs, Avatar, Skeleton, Fold, Stepper and the rest come from the kit as it is published. No kit
  block re-declared in feature CSS, no hand-built button, field or dialog. Anything new is a kit addition first
  (§9).
- **Reordering uses `OrderControls`:** Move up and Move down buttons at the row's start, then a drag grip. The
  buttons are the keyboard path and stay focusable at a list's ends; the grip is mouse only and out of the tab
  order. Under 768px the buttons are 44px and the grip is hidden.
- **Instructor-written Markdown renders through `MarkdownText`** (the kit's one safe renderer; an image becomes a
  link, raw HTML shows as typed). There is no Markdown editor in the kit: §5.5 asks for one small field.
- **Vocabulary.** "Form", "block", "template", "question", "guidelines". "Meeting TA" (runs the team's weekly
  meeting) and "Review TA" (the team's second final reviewer); never "home TA", never "slot" for a TA's place.
  "Product Owner" in prose. "Late window", never "extension". The interface never says "field", "widget",
  "schema" or "rubric".
- **Motion** stays inside the product's motion grammar: its tokens only, `transform` and `opacity` only, nothing
  moving while the user is still, none under reduced motion. A block that moves should be seen to move.
- **State is never colour alone.** WCAG 2.1 AA, every action by keyboard, touch targets of at least 44px on phones.
- **Light and dark.** Tokens only (`var(--gt-*)`), no raw hex. Both themes for every state.
- Flat and calm. This is a working tool for one professor and a handful of forms a quarter. No illustration, no
  onboarding tour, no celebration.

## 4. Who sees what

| Viewer | The editor | A published form |
| --- | --- | --- |
| Instructor of the class | everything in this brief | fills in the blocks "Answered by: Instructor"; reads every answer |
| Meeting TA, Review TA | nothing: no entry point | fills in the blocks answered by their role, on the team's review page |
| Student | nothing | a custom assignment: fills it in. A review form: reads "How you'll be reviewed" (§6.3), if it is on |

The editor is a full page in the app shell, under the page header, reached from the Final Reviews page ("Edit
review form") and from creating an assignment ("Custom form"). It is not a dialog.

## 5. Screens

### 5.1 Choosing a starting point

Shown when a form does not exist yet. A short list, not a gallery:

- **GrepThink's own templates.** For the review form, "Final review worksheet": today's form exactly (the five
  scores, then Scope, Demo, Code, Team, Scrum Process, Release Documents, Discussion, Comments). For an
  assignment: "Sponsor check-in", "Sprint retrospective", "Project proposal".
- **His own earlier forms**, by class and quarter ("CSE 115A · Fall 2026 · Final review form").
- **Blank.**
- *(Explore, optional)* **Paste an outline.** He has the worksheet as a document. He pastes its text; headings
  become Sections, lines become Long answer questions, and he fixes the rest in the editor. No AI: a plain,
  predictable reading of the text. Show the moment after the paste.

Each entry says what it contains ("9 sections, 22 questions") before he commits. Picking one opens the editor on a
draft copy; the template itself never changes.

### 5.2 The editor at rest

Our starting proposal: **the form is the editor.** One column, the form as it will be filled in, each block
drawn the way its reader will see it (inert), with the editing controls arriving on the block he is working on.
No separate "properties" panel that describes a form drawn somewhere else.

```
Final review form · CSE 115B Winter 2027        Draft · saved 2 min ago     [ Preview ]  [ Publish ]
Started from "Final review worksheet"

  Outline              │  § Code                                                      ▲▼ ⠿  ⋯
  ─────────            │  ┌──────────────────────────────────────────────────────────────────┐
  Scores               │  │ Testing & CI/CD                 Long answer · Once · Review TA   │
  Scope                │  │ Look for **one test per story**; the suite is in `tests/`.       │
  Demo                 │  │ ┌──────────────────────────────────────────────────────────────┐ │
  Code            ●    │  │ │                                                              │ │
  Team                 │  │ └──────────────────────────────────────────────────────────────┘ │
  Sponsor         new  │  └──────────────────────────────────────────────────────────────────┘
  Scrum Process        │                         ＋ Add a block
  …                    │  ┌──────────────────────────────────────────────────────────────────┐
                       │  │ Code contribution     Number 1–5 · For each team member · Review TA │
                       │  │   Rhea Castellanos [   ]   Jonah Whitfield [   ]   Mei Okafor [   ] │
                       │  └──────────────────────────────────────────────────────────────────┘
```

- **Page head:** the form's title (editable), the class, where it started from, its status (§5.9), when it was
  last saved, Preview (§5.8) and Publish. The draft saves by itself; there is no Save button. Say how a failed
  save shows.
- **Each block at rest** shows its question, its guidelines rendered, its input as the reader will meet it, and one
  quiet line saying what it is ("Long answer · Once · Review TA").
- **An outline** of the Sections for a long form (today's has nine): jump to one, see which one is in view, and
  perhaps reorder Sections there. Whether it is a rail, a popover or nothing is yours (§10).
- **"For each team member" blocks show real people.** The editor borrows one team from the class (the one chosen
  in Preview, §5.8) so he sees four named inputs, not the word "repeats".
- **An empty form** (Blank): one line and the Add control. No illustration.

### 5.3 A block being edited

Selecting a block (click, or Enter on it) opens it in place. Only one block is open at a time. What every
question block offers:

- **Question:** the label, a single line that grows. Required to have text.
- **Guidelines:** the Markdown field of §5.5, shown below the question, as the reader will see it.
- **For the team** (review form only): a second Markdown field, clearly a different audience (§6.3).
- **Kind:** change it (Short answer to Long answer, and so on) without losing the question or guidelines. Say what
  happens to settings the new kind does not have.
- **Asked:** Once, or For each team member.
- **Answered by** (review form only): Meeting TA, Review TA, Instructor; at least one.
- **Required**, off by default.
- **Placeholder** for the text kinds (today's fields have one: "What was shown, what worked, gaps vs. real-world
  usage…").
- **Block actions:** Move up, Move down, the grip, Duplicate, Delete.

Per kind:

| Kind | Its own settings | At rest |
| --- | --- | --- |
| Section | title; an optional introduction (Markdown field) | a heading that visibly owns the blocks under it |
| Short answer | — | a one-line input |
| Long answer | — | a text area |
| Number | lowest, highest, step (1, 0.5, 0.1), an optional unit ("h", "%") | an input showing its range ("1.0 to 5.0") |
| Choice | the options (add, rename, reorder, remove); one answer or several | radios, or checkboxes |
| Text | the body (Markdown field) | the rendered text, no input |
| From GrepThink | which source (§6.2) | the live card |

Closing the block (Escape, clicking away, opening another) keeps what was typed. A block with an error cannot
hide it: it stays marked at rest (§7).

### 5.4 Adding a block

- An **Add** control between any two blocks (appearing on hover and on focus, always reachable by keyboard) and one
  standing control at the end of the form and of each Section.
- It opens the kit's Menu with the seven kinds, each with an icon and a line of what it is for. The new block
  opens at once with focus in its question.
- *(Explore)* typing: Enter at the end of a question adds a block of the same kind below; typing `/` in an empty
  question opens the kinds. Tell us whether this is worth having, for a professor who edits a form twice a year.

### 5.5 The Markdown field (a kit addition)

Used for guidelines, the note for the team, a Section's introduction and a Text block. It allows exactly four
things: **bold**, *italics*, `code` and [links](https://example.com), plus paragraphs. No headings, lists, tables
or images.

- A Textarea with four small buttons (and their shortcuts) that wrap the selection in Markdown. The text stays
  Markdown as typed; this is not a rich-text editor.
- Link: a small popover asking for the address, which must be `http` or `https`.
- The rendered result is visible while he types (beside, below, or on leaving the field: your call) and is what the
  block shows at rest.
- A character count near the limit. Pasting an image or anything else pastes its text only.

### 5.6 Moving things

- `OrderControls` on every block and every Section. A block moved past a Section heading joins the neighbouring
  Section. A Section moves with everything under it, and can be collapsed while he rearranges.
- After a move, focus stays on the button used and the new position is announced ("Testing & CI/CD, 3 of 5 in
  Code").
- Dragging: show the block lifted, the place it will land, and a drag across a Section boundary.
- Duplicate puts the copy directly below and opens it.
- Delete removes at once with an Undo toast, unless answers exist (§5.9).

### 5.7 Numbers for each team member, side by side

Today's scores are a table: students down the side, Product, Team, Scrum, Overall and Overall across the top,
grouped by who scores them, with a "Set all" row and a team average. In the builder these are five Number blocks
in a row, each "For each team member".

Show how **adjacent "For each team member" blocks sit together** in the editor: as one table whose columns are the
blocks (each column still selectable, movable and editable as a block), or as stacked blocks, or something
better. This is the hardest layout in the brief. Sample case `review_form_default` starts with exactly these five.

### 5.8 Preview

A switch from editing to the form as its readers get it, without leaving the page:

- **As whom:** a team from the class (real names) and a role: Review TA, Meeting TA, Instructor, or a student on
  the team. Each role sees only its blocks active; the others' are read-only or absent, as §4 says.
- A student's preview of a review form is the "How you'll be reviewed" page (§6.3).
- The preview takes input so he can try it, and saves nothing; say so on the page.
- The same team stays borrowed by the editor when he goes back (§5.2).

### 5.9 Publishing, and editing after answers exist

Statuses, each with a Badge and one line: **Draft** (never published; nobody else can see it), **Published**
(staff or students are using it), **Published, with changes not yet published**.

- **Publish** shows what will happen in a ConfirmDialog: who will see the form and from when. Publishing again
  after edits lists the changes in plain words ("2 questions added, 1 reworded, 1 removed").
- **Once answers exist** (sample case `review_form_published_with_answers`: 5 of 12 teams reviewed):
  - rewording a question or its guidelines is free;
  - **removing** a question that has answers asks first, saying how many teams answered, and that the answers are
    kept and shown as "from an earlier version" where they are read;
  - **changing a Number's range**, a Choice's options, a block's kind, Asked or Answered by is flagged the same
    way on the block before publishing;
  - "Discard changes" returns to the published form.
- Nothing here is hidden in a history page: the block that will affect existing answers says so itself.

### 5.10 The same editor on a custom assignment

Sample case `assignment_sponsor_checkin`. What differs from the review form:

- "Filled in by": each student, or one per team, set once in the page head.
- No "Answered by", no "For the team": the people who fill it in are the students, and the guidelines are theirs.
- "For each team member" means a student answers about each teammate.
- Dates, the late window and draft or published belong to the assignment and are set where assignments are set
  today. Show where the editor hands over to them (a link, a step, a summary line), not those controls again.

### 5.11 Phone

He will mostly build at a desk, and sometimes fix a typo from a phone. Show the editor at rest, a block open,
adding a block and moving one at 390px. The outline folds away; Preview is still reachable.

## 6. What should make this unlike other form builders

A generic builder knows nothing about who will fill the form in. This one sits inside the class: it knows the
teams, the roles, the sprints and every document a team has written. Design the editor so that shows.

1. **Blocks know the team.** "For each team member" renders the real roster while he edits. He never configures a
   repeating group or imagines the result.
2. **Evidence beside the question: "From GrepThink".** A block that asks nothing and shows what the app already
   holds about the team being reviewed, next to the questions it helps answer: the sprint report and whether it is
   finalized, the test plan and report, the release summary, the burnup, attendance at TA meetings, the team's
   repositories. Under "Sprint Report — retro quality, burnup charts, actions…" the Review TA sees the report
   itself, one click away, instead of opening six tabs during a one-hour review. In the editor the block shows the
   borrowed team's real state; `sample-data.json` lists the sources and a state for each.
3. **One form, two readers.** The review form is also the students' preparation guide. Each block's "For the
   team" note, with the Section titles and questions he chooses to show, makes a "How you'll be reviewed" page for
   students, generated from the same form and never out of date with it. Show how he sees, in the editor, which
   parts students can read and which they cannot (scores and TA guidelines never are).
4. **He edits the real thing, as a real team.** The form at rest *is* the form; Preview shows it as Tidepool's
   Review TA gets it, with names.
5. **Edits after answers are honest.** The block tells him what an edit does to answers already given, at the
   moment he makes it (§5.9).

If you see a stronger idea in the same direction, draw it and say why in NOTES.md.

## 7. States to show

- **Start:** the template list for a review form and for an assignment; the pasted outline (if explored).
- **Editor:** at rest with nine Sections; an empty form; a block open, for each of the seven kinds; the Add menu;
  a block lifted mid-drag across a Section boundary; a Section collapsed; saving, saved, a failed save.
- **Markdown field:** empty, with all four marks, the link popover, a bad link, near the character limit.
- **Numbers side by side:** the five score columns of the default template, and with one more added.
- **From GrepThink:** each source with data, one with nothing yet ("No sprint report yet"), one loading.
- **Errors:** a question with no text; a Number whose lowest is not below its highest; a Choice with one option or
  two the same; a form with no question at all at Publish; the 61st block refused.
- **Preview:** Review TA, Meeting TA, Instructor, and the student's "How you'll be reviewed".
- **Publishing:** Draft; the first Publish dialog; Published; Published with changes; the list of changes; removing
  a question that has answers; Discard changes.
- **Assignment:** the sponsor check-in at rest and with a block open.
- **Phone**, and **light and dark**, for the editor at rest and a block open at least.

## 8. Actions and errors

| Action | Result |
| --- | --- |
| Pick a starting point | a draft copy opens in the editor |
| Add, edit, move, duplicate, delete a block | saved to the draft by itself; delete offers Undo |
| Preview | the form as a chosen team and role get it; nothing is saved |
| Publish | the draft becomes what staff or students use |
| Discard changes | back to the published form |

| Error | Message |
| --- | --- |
| A question with no text | "Write the question" on the block |
| Number range | "The lowest value must be below the highest" |
| Choice options | "Add at least two options" · "Two options are the same" |
| A link that is not http or https | "Links start with http:// or https://" |
| Publish with errors | Publish goes to the first block with one and says how many there are |
| Publish with no question | "Add at least one question before publishing" |
| Too many blocks | Add is off at 60, with the reason |
| A failed save | the kit's Alert with the server's message and a retry; nothing typed is lost |

## 9. Kit additions we expect

- **A Markdown field** (§5.5): Textarea, four marks, the rendered result through `MarkdownText`.
- Perhaps **a block frame**: the at-rest and open forms of one block, with its `OrderControls` and actions. Tell
  us whether it is a kit component or stays a feature pattern.
- Not available, do not draw them: Combobox, FileUpload, a rich-text editor, a Wizard (the Stepper exists).

## 10. Questions we leave to you (answer in NOTES.md)

1. **The editor's shape.** We propose editing in place (§5.2). Is that right for a 20-question form with settings
   as rich as §5.3, or does an open block need a side panel? Show the alternative you rejected in one frame.
2. **The outline:** a rail, a popover, or none; and whether Sections reorder there.
3. **Numbers for each team member, side by side** (§5.7): the layout, and how a column is still a block.
4. **Where "Asked" and "Answered by" live:** on every block, or set on a Section and inherited.
5. **The Markdown field's preview:** live beside, below, or on blur.
6. **Showing what students can read** (§6.3) in the editor without a second copy of the form.
7. **"From GrepThink":** a block like any other, or something attached to a question.
8. **Keyboard entry and "Paste an outline"** (§5.1, §5.4): worth building, or noise.
9. **Anything in §2.2 the screens make awkward.** Those are assumptions; we want to hear it.
10. **What else would make it novel** that fits §6's direction and a professor's patience.

## 11. Deliverables

A mockup, not a port-ready handoff. No component specs with exact values in this round.

1. `ui_kits/grepthink/form-builder.html`: the editor in the app shell, clickable, built on the published bundle
   (`components/bundle.js`, `components/bundle.css`, the tokens) and rendered from `sample-data.json`. Adding,
   editing, moving, duplicating and deleting blocks really work on the page's own state. A demo bar switches the
   use (review form, assignment), the data case, the viewer of the preview, the theme and the viewport.
2. A gallery of the states in §7 that the clickable page does not reach by itself.
3. `design_handoff_form_builder/NOTES.md`: the decisions you made, your answers to §10, the kit additions, what
   you would change in §2.2, and what you are unsure of.
4. Leave the code-built parts of the project untouched: `components/<Name>/`, `components/bundle.*`, `tokens.*`.
   Put this round's work beside them, as the earlier `design_handoff_*` folders are.

## 12. Data contract (provisional)

Nothing is built, so these shapes are a proposal the mockup may bend. `sample-data.json` uses them.

- **Form:** `{ id, use, title, class, started_from, status, version, has_unpublished_changes, filled_in_by?,
  answers, blocks }`. `use` is `final_review` or `assignment`; `status` is `draft` or `published`;
  `filled_in_by` (assignment only) is `each_student` or `team`; `answers` is `{ teams_answered, teams_total }`.
- **Block:** `{ id, kind, ... }`. `id` is stable for the block's life: answers are stored by it, so a reworded or
  moved question keeps its answers.
  - `section`: `title`, `intro_md`.
  - `short_answer`, `long_answer`: `question`, `guidelines_md`, `team_note_md`, `placeholder`, `required`,
    `asked`, `answered_by`.
  - `number`: the same, plus `min`, `max`, `step`, `unit`.
  - `choice`: the same, plus `options: [{ id, label }]`, `multiple`.
  - `text`: `body_md`.
  - `evidence`: `source`, one of the keys of `evidence_sources`.
- `asked` is `once` or `each_member`. `answered_by` (review form only) holds one or more of `meeting_ta`,
  `review_ta`, `instructor`.
- `answers_by_block` (on a case with answers): `{ <block id>: <teams that answered it> }`.
- `changes` (on the same case): what the unpublished draft does to the published form, one entry per block:
  `added`, `reworded`, `removed`, `range` or `options`, with `was` and, where answers exist, `teams_answered`.
- In the file only: `blocks_from` names the case whose blocks a form shares, `open_block` the block a case shows
  open, `team_page_on` whether students can read "How you'll be reviewed", and `errors` what Publish found.
