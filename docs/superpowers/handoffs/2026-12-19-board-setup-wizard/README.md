# Brief for Claude Design — a wizard for the kit, and its first use: scrum board setup, 2026-12-19

**From:** the grepthink2.0 codebase (beta at `3810a3a2`) · **To:** the "GrepThink Design System" Claude Design project
**Companion specs** (approved 2026-12-19, in `docs/superpowers/specs/`):
`2026-12-19-scrum-board-setup-and-columns-design.md` (this feature: data, rules, routes),
`2026-12-19-scrum-hours-progress-design.md` (progress in hours) and `2026-12-19-scrum-story-list-design.md`
(the story row whose order controls the column editor reuses).
**Sample data:** `sample-data.json` in this folder.
**Answer with:** `design_handoff_board_setup/README.md` and `NOTES.md`. The codebase builds the screens from that
handoff. Nothing is built yet: the backend and the screens ship together, so the design can still move the screens,
not the rules.

## 1. What we are asking for

A team's scrum board has had three fixed columns (TODO, In Progress, Done) and two settings (the points scale and
the linked repositories) that most teams never open. From now on every **new** project starts with a short **setup
wizard**, shown the first time a team member opens the board, where the team confirms its settings and **designs its
columns**: how many, in what order, and what each is called. The default is four: TODO, In progress, In review, Done.
The same column editor then lives in Board settings, so a team can change its columns later.

The wizard itself must not be a one-off. GrepThink has several multi-part flows that each grew their own shape:
creating a project (a long page: name, description, skills, team), creating an assignment (a modal: template,
details, dates, status), creating a class (a modal), and the TSR form (its own stepper). We want **one wizard
pattern in the kit** that any of them can use: named steps, a draft that is kept as the user moves between steps,
and one way to validate, go back, and finish. Board setup is its first real use; create project and create
assignment are drawn on it in this round to prove it is general, and are rebuilt on it later.

This round designs:

- **The Wizard, as a kit pattern** (§5.0): the frame, the steps, the footer, the draft, validation, the page and
  dialog forms, the phone layout.
- **Board setup on it** (§5.1 to §5.4): three steps, in place of the board.
- **Two more flows on it, as proof** (§5.8): create project and create assignment, laid out as wizard steps.
- **The column editor** (§5.3): one component, used by the wizard's second step and by Board settings.
- **Board settings with a Columns section** (§5.5).
- **The board with four to eight columns** (§5.6): headers, widths, sideways scroll, the Status select.
- **What staff see before setup** (§5.7).

Not in scope: the story list and its rows (designed in code from the second spec; show them as they are specified
there), the burnup chart, the task and story editors beyond the Status select, the Claude connector, and existing
projects, which keep three columns and never see any of this.

## 2. Decisions already made (binding)

1. **New projects only.** A project created after this ships has the four default columns from its first moment and
   shows the wizard until a member finishes it. An existing project is unchanged.
2. **Stages.** A column's place decides what it means. The **first** column is where tasks start (stage "to do"). The
   **last** column is the only one that counts as done. Every column **between** them counts as in progress. The
   burnup, the progress bars and the dependency rule read the stage, never the label.
3. **Four to eight columns.** A label is 1 to 24 characters, and unique on the board ignoring case.
4. **The first and last columns stay first and last.** They can be renamed, never moved or removed. The columns
   between them can be renamed, reordered and removed, and new columns are added between them.
5. **A column that holds tasks cannot be removed.** The team moves its tasks out first. This counts tasks in every
   sprint, the backlog and archived stories.
6. **Any team member** can run the wizard and edit columns later. Class staff (instructor, TAs) read the board and
   change nothing.
7. **The board is not usable until setup is finished**, for members. Setup can be finished with the defaults in one
   click ("Use defaults").
8. **Setup happens once per project.** If two members have the wizard open, the first to finish wins; the other sees
   the board with a toast, "A teammate already set up the board", and their draft is discarded.
9. **Progress counts hours on these projects.** Every task needs an estimate in hours (whole hours, 1 to 15) before it
   leaves the first column. Points stay, optional, as a size for planning: the team still picks a points scale
   (linear, exponential or Fibonacci; Fibonacci by default). The wizard explains the hours rule; it is not a choice.
10. **Repositories save as they are added**, as in Board settings today. The repositories step is optional.
11. **Column changes do not arrive live.** A teammate's board shows them when its window next takes focus.

## 3. Rules for the round

- **The kit only.** Button, IconButton, Input, FieldShell, Modal, Alert, Toast, Tooltip, InlineConfirm, EmptyState,
  SegmentedControl, ProgressBar, Skeleton and the rest come from the kit as it is published. No kit block re-declared
  in feature CSS, no hand-built button, field or dialog. Anything new is a kit addition first (§8).
- **The Stepper is the kit addition this round depends on.** The TSR round specified it (`<nav>` around an `<ol>`,
  28px markers, done steps are buttons back, "Step 2 of 3" over a meter under 768px). The codebase ports it for this
  feature. Use that spec; if the wizard needs something it lacks, say so in `NOTES.md` rather than drawing a variant.
- **Order controls match the story list.** Reordering a column uses the same pair the story rows use: Move up and
  Move down buttons at the row's start, then a drag grip. The buttons are the keyboard path; the grip is mouse only
  and out of the tab order.
- **Vocabulary.** "Column" for what the team designs. "Stage" never appears in the interface: say "Tasks start
  here", "In progress" and "Counts as done". "Product Owner" in prose. "Board settings", "Set up your board".
- **State is never colour alone.** WCAG 2.1 AA, every action by keyboard, touch targets of at least 44px on phones,
  reduced motion honoured.
- **Light and dark.** Tokens only (`var(--gt-*)`), no raw hex. Both themes for every state.
- Flat and calm: this is a form a team fills in once. No illustration, no celebration screen.

## 4. Who sees what

| Viewer | Before setup | After setup |
| --- | --- | --- |
| Team member | the wizard, in place of the board | the board; Board settings with an editable Columns section |
| Instructor or TA of the class | an empty state: "The team hasn't set up its board yet." | the board, read only; Board settings without edit controls |
| Preview ("View class as student") | the wizard, with every saving control disabled | the board, read only |

The project page's sprint card, the sprint plan and the Claude connector work before setup (the default columns
exist), so nothing else in the app waits for the wizard.

## 5. Screens

### 5.0 The Wizard (kit pattern)

A frame that any flow fills with its own steps. It knows nothing about boards. What it must provide:

**Anatomy**
- **Head:** a title, an optional one-line description, and the Stepper.
- **Body:** one step at a time. A step is the flow's own content: fields, a list editor, a picker, a review.
- **Foot:** Back; the primary action, which is Next on every step but the last and the flow's own verb on the last
  ("Finish", "Create project", "Create assignment"); an optional secondary action the flow names ("Use defaults",
  "Skip"); and Cancel where the wizard can be left.

**Steps**
- Each step has a label, an optional "Optional" mark, and a state: not started, current, done, has errors. Steps
  are numbered, and the current one is marked for assistive technology (`aria-current="step"`), never by colour
  alone.
- The steps a user has visited are reachable from the Stepper in any order, like tabs. A step never visited is not:
  it is reached with Next. (The Stepper from the TSR round does this: done and error steps are buttons.)
- Three to six steps. Tell us what happens at seven, and whether a step can be hidden by an earlier answer.

**The draft is kept between steps** (binding)
- The answers live in the Wizard, above the steps, not in each step. Everything typed on a step stays when the
  user moves to another step and comes back, in either direction, by Next, Back or the Stepper. Nothing is lost by
  navigating inside the wizard, and a Review step reads every answer from the same place.
- The draft also stays while the user is away in another browser tab or window and comes back. Several screens
  refetch their data when the window takes focus again (the scrum board does): that refetch must never reset the
  wizard or the step it is on.
- The draft is not stored. Closing the GrepThink tab, reloading, or leaving the wizard for another page of the app
  ends it. Nothing is saved to the server until the last step, unless a step says it saves at once (board setup's
  repositories do, and the step must say so).

**Validation**
- Errors appear only after an attempt to advance, never while typing and never on blur. Once a field has shown
  an error, the error follows the field live and clears as soon as it is fixed.
- A refused step is marked "has errors" in the Stepper and focus goes to the first field with one. Back never
  validates.
- The last step's primary action validates every step and takes the user to the first one with an error.
- A failed save keeps the draft, shows the kit's Alert with the server's message, and offers retry.
- While the save is in flight the primary action is busy and the rest of the foot is inert.

**Review step** (optional, recommended for a flow that creates something)
- The last step can be a Review: each answer shown as it will be saved, grouped by step, with a link back to the
  step that owns it. An optional answer left blank shows "—" rather than disappearing, so the user sees what they
  left out.

**Changing step**
- The wizard's top is pinned under the page header before the step changes, so a long step scrolled past the fold
  never leaves the user in the middle of a short one, and nothing jumps as the content swaps.
- One short transition between steps, from the motion system; none under reduced motion.

**Optional slots**
- An **aside** beside the body on wide screens, for context that helps on every step ("What happens next", a live
  preview). It stacks under the body on phones. Board setup's column preview is one.
- A **standing note** under the foot for one line the user should see on every step (what is saved and when).

**Two containers, one pattern**
- **Page:** the wizard is the page's content, under the app's page header (board setup, create project).
- **Dialog:** the wizard is the body of the kit's Modal (create assignment, create class). Esc and the scrim ask
  before discarding a draft that has changes.
- Phones: the Stepper collapses to "Step 2 of 3 · Columns" over a meter; the foot sticks to the bottom; the primary
  action is full width.

**Leaving**
- Cancel, the browser's back and an in-app link away all behave the same: with no changes, leave; with changes,
  ask once before discarding them (the kit's ConfirmDialog, or the browser's own prompt on reload and close).

**Accessibility**
- Moving to a step puts focus on the step's heading and announces "Step 2 of 3, Columns". The Stepper is a `<nav>`,
  not a tablist. Errors are announced when a step is refused.

Deliver it as a kit component with its guide: what a flow supplies (steps, labels, per-step validity, the final
verb, the secondary action), and what the Wizard owns (navigation, the draft's lifecycle, focus, the foot).

### 5.1 Board setup: the frame

The Wizard in its page form, replacing the board's content under the page header ("Scrum Board", the project name,
the back link). The header's board actions (new story, settings, sprint picker) are absent until setup is done.
Title "Set up your board"; description "Three quick steps. You can change all of it later in Board settings.";
steps Estimates, Columns, Repositories (optional); primary verb "Finish"; secondary action "Use defaults". There is
no Cancel: a member cannot use the board without finishing. Leaving the page drops what was not saved, after the
Wizard's one confirmation, and the wizard opens again next time.

Questions for you (§10): a centred card or the full panel width; whether "Use defaults" belongs on every step.

### 5.2 Step 1 — Estimates

- A short explanation, not a control: progress is counted in hours; every task gets an estimate in hours before it
  starts; a story's progress is the hours of its finished tasks. Show a small example of the progress label
  (`6/14h`) so the team knows what it will look at.
- **Points scale**: the existing ScalePicker (three options with their values), Fibonacci selected. One line: points
  are optional and size a story for planning.

### 5.3 Step 2 — Columns (the column editor)

An ordered list, one row per column, top to bottom as the board reads left to right:

```
      TODO            [ TODO              ]   Tasks start here
▲▼ ⠿  2               [ In progress       ]                        ✕
▲▼ ⠿  3               [ In review         ]                        ✕
      Done            [ Done              ]   Counts as done
                      + Add column                       4 of 8
```

- Each row: its position, a label field (24 characters, with the kit's counter near the limit), and for the middle
  rows the order controls and a remove control.
- The first and last rows carry their meaning as text ("Tasks start here", "Counts as done"), have no order or
  remove controls, and should read as anchored. An InfoPopover or one line of helper text explains that columns
  between them count as in progress.
- **Add column** inserts a row above the last one, focused, with an empty label. Off at eight, with the reason.
- **Remove** is off at four, with the reason. In Board settings it is also off for a column that holds tasks, showing
  the count ("3 tasks") and "Move its tasks to another column first".
- **Errors**, inline on the row: empty label; a label already used on this board. Next and Finish wait for a valid
  list.
- **A live preview** of the board's column headers under the list, in order, each with its dot (§5.6), so the team
  sees the board they are making. At eight columns it shows how the board will scroll.

### 5.4 Step 3 — Repositories (optional)

The repository form from Board settings: a URL field, an optional access token (write-only: shown once as "Token
set", never displayed again), "Add repository", and the list of linked repositories with remove. A line says this
step can be skipped. The footer's primary action is **Finish**.

Finishing shows the board at once, empty, with its usual first-run empty state.

### 5.5 Board settings

Today's modal has two sections, Estimate scale and Repositories. Add **Columns** between them: the column editor,
with its own Save and Cancel that appear once something changed (the rest of the modal saves as it goes; say in
`NOTES.md` if you would rather unify that). For staff the section lists the columns as text. For an existing
project (three fixed columns) the section is absent.

### 5.6 The board with custom columns

- Four to eight columns share the width down to a minimum column width, then the board scrolls sideways. Show 4, 6
  and 8 at desktop width, and the phone layout.
- A column header: dot, label, task count, hours ("14h"). The dot's colour follows the stage: the first column's
  neutral, the middle columns' accent, the last column's success, as the three columns have today. Two middle
  columns therefore share a dot colour; tell us if they need telling apart and how, without per-column colours.
- A long label (24 characters) in a narrow column: truncate with a tooltip, or wrap. Your call.
- The task editor's **Status** select lists the board's columns in order.
- Dragging a task without an hours estimate out of the first column opens the task editor on the hours field with
  the chosen column pre-selected (first spec). Show that moment.

### 5.7 Staff before setup

An EmptyState in place of the board: "The team hasn't set up its board yet." with one line saying a team member
does it the first time they open the board. No action.

### 5.8 Two more flows on the Wizard (proof, not a rebuild)

Lay these out on the pattern so we can see it holds. Fields are today's; do not redesign what each field is.

- **Create project** (page form). Today one long page: name, description (with a template), skills and roles
  wanted, team size and members. As steps: Basics (name, team size), Description, Skills and roles, Team, then a
  short Review. Primary verb "Create project". Cancel leaves, keeping the draft.
- **Create assignment** (dialog form). Today one modal: template, details (name), open and due date and time,
  status. As steps: Template, Details, Schedule, then Review and publish (draft or published). Primary verb "Create
  assignment".

For each: the steps at rest, one step with errors, the review step, the leave confirmation, and the phone
layout. Say in `NOTES.md` where the pattern strained (a step too thin to deserve a step, a field that two steps
both need) and whether a short flow should stay a plain form.

## 6. States to show

The Wizard itself: each container (page, dialog); a step not started, current, done, with errors, optional; a
Review step with a blank optional answer; the aside and the standing note; the leave confirmation; a failed save;
saving; three and six steps; phone.


Wizard: each step at rest; step 2 with five columns and one being dragged; step 2 at eight (Add off) and at four
(Remove off); both label errors; step 3 with no repository, with one, and saving; Finish in flight; the "already set
up" toast over the board; the preview mode; a failed save (kit Alert, with retry). Board settings: Columns
unchanged, changed (Save shown), a column in use, saving, the 409 "Move its tasks to another column first", staff
view. Board: 4, 6 and 8 columns, a long label, phone width, light and dark.

## 7. Actions and errors

| Action | Who | Result |
| --- | --- | --- |
| Use defaults | member | setup finishes with Fibonacci and the four default columns |
| Finish | member | setup finishes with the chosen scale and columns |
| Save columns (settings) | member | the whole list is saved at once |
| Add / remove repository | member | saved at once, as today |

| Error | Message |
| --- | --- |
| Setup already finished by a teammate | toast: "A teammate already set up the board" |
| Removing a column that holds tasks | "Move its tasks to another column first" |
| Fewer than four, more than eight, empty or duplicate label | inline, before the save |
| Anything else | the kit's Alert with the server's message and a retry |

## 8. Kit additions we expect

- **Wizard**: the pattern of §5.0, as a kit component built on the Stepper, Button, Modal and Alert.
- **Stepper** (specified in the TSR round; ported by the codebase for this feature). Say whether the Wizard needs
  anything of it that the TSR spec lacks (the "Optional" mark, a visited-but-not-done state).
- Possibly a **reorderable list row** shared by the story list and the column editor. Tell us in `NOTES.md`
  whether it deserves to be a kit component or stays a feature pattern.
- No Combobox, FileUpload or MarkdownEditor: the codebase's kit lacks them.

## 9. Data contract (as the screens will receive it)

`sample-data.json` uses these shapes.

- Board: `project.needs_setup: boolean`, `project.estimate_scale`, `columns: [{ id, label, stage }]` with `stage`
  one of `todo`, `in_progress`, `done`, and each task's `column_id`.
- Setup: `POST /api/projects/{project_id}/scrum/setup` with `{ estimate_scale, columns: [{ id?, label }] }`.
- Columns: `PUT /api/projects/{project_id}/scrum/columns` with the same list. An entry without an `id` is a new
  column.
- Repositories: `{ id, repo_url, has_token }`.
- The count of tasks in a column, for the settings editor, comes from the board's tasks.

## 10. Questions we leave to you (answer in NOTES.md)

0. The Wizard as a pattern: whether visited steps should read as tabs or as a path; the largest number of steps it
   stays comfortable at; whether Review belongs in every flow; when a flow should not use it.
1. Board setup's frame: centred card or full panel; "Use defaults" on step 1 only, or always.
2. How anchored rows (first, last) differ from movable ones without looking disabled.
3. Telling two in-progress columns apart on the board.
4. Long labels in narrow columns.
5. Whether Board settings should save its sections separately or with one Save.
6. Whether the reorderable row is a kit component.
7. Anything in §2 that the screens make awkward: say so; the rules are settled, but we want to hear it.

## 11. Deliverables

0. The **Wizard** as a kit component with its guide and a gallery of the states in §6, and
   `ui_kits/grepthink/wizard.html`: the pattern in both containers, with create project and create assignment on it
   (§5.8) and a demo bar for the flow, the step, the error state, the theme and the viewport.
1. `ui_kits/grepthink/board-setup.html` with its screen component: the wizard in the app shell, Board settings, and
   the board, with a demo bar that switches the viewer (member, staff, preview), the step, the column count, the
   data (`sample-data.json` cases), the theme and the viewport.
2. The feature's components (the wizard, the column editor, the column header) as `.jsx` + `.d.ts` + `.prompt.md`,
   one CSS file of BEM `.gt-*` classes and tokens only, and a gallery of every state in §6.
3. `design_handoff_board_setup/README.md` (overview, decisions, screens, component specs with exact values,
   interactions and keyboard, states, tokens, the class names the port should keep) and `NOTES.md` (your decisions,
   your answers to §10, kit additions, questions for the port).
4. Leave the code-built parts of the project untouched: `components/<Name>/`, `components/bundle.*`, `tokens.*`.
   Put this round's work beside them, as the earlier `design_handoff_*` folders are.
