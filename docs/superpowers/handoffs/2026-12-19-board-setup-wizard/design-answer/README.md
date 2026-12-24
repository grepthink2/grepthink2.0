# Handoff — a Wizard for the kit, and scrum board setup on it

Design round of 2026-12-19, answering the brief in `uploads/2026-12-19-board-setup-wizard/`. The codebase builds
the screens from this file; `NOTES.md` holds the decisions, the answers to the brief's §10 and the questions for
the port. Nothing here changes the brief's §2: the rules are the specs'.

## Overview

- **Wizard** (kit addition): one frame for a flow of named steps over one kept draft, as a page or inside the
  kit's Modal. It carries board setup, create project and create assignment unchanged.
- **Stepper** (kit addition, from the TSR round) with an `optional` mark, a `visited` state and `compact`.
- **OrderControls** (kit addition): Move up, Move down and a grip, shared with the story list.
- **Board setup**: three steps on the Wizard, in place of the board, for a new project's team.
- **ColumnEditor**: one component for the wizard's second step and for Board settings.
- **ColumnHeader** and the board at four to eight columns.
- **Board settings** with a Columns section; what staff and the preview see.

## Files

| Path | What |
| --- | --- |
| `design_handoff_board_setup/board-setup.css` | The round's one stylesheet: BEM `.gt-*`, `var(--gt-*)` only |
| `design_handoff_board_setup/components/{Wizard,Stepper,OrderControls,ColumnEditor,ColumnHeader}.{jsx,d.ts,prompt.md}` | The components, their types and their guides |
| `design_handoff_board_setup/sample-data.json` | The brief's sample data, unchanged |
| `ui_kits/grepthink/wizard.html` | The Wizard in both containers, with create project and create assignment on it |
| `ui_kits/grepthink/board-setup.html` | The wizard in the app shell, Board settings, the board |
| `ui_kits/grepthink/wizard-gallery.html`, `board-setup-gallery.html` | Every state of brief §6, light and dark, desktop and phone |
| `ui_kits/grepthink/{BoardSetup,WizardFlows,BoardSetupScreen,WizardScreen,Shell}.jsx` | The flows and screens the pages render (reference code for the port) |
| `ui_kits/grepthink/board-setup-round.js` | Those sources, built. The pages load it; do not edit it |
| `ui_kits/grepthink/kit-snapshot/` | The kit as built from the code on `feat/dark-theme` (`cd188b4`): `NOTES.md`, "The kit these pages load" |
| `ui_kits/grepthink/kit-page.css`, `gallery.js` | Page scaffolding (app shell, demo bar, gallery). Not for the port |

Every state has a URL: `board-setup.html?frame=1&screen=setup&data=errors&theme=dark` is the bare screen; without
`frame=1` the same page shows the demo bar around it.

## Decisions made in this round

The brief's §2 stands. These are the design's own; the reasons are in `NOTES.md`.

1. Visited steps read as a **path**, not tabs: a `<nav>` of buttons, in order, numbered.
2. A step is **done** once it was passed with Next, **visited** if it was reached and left another way. A done step
   that later becomes invalid shows as **has errors**, live.
3. Board setup is a **centred card**, 760px wide at most, with no aside. The column preview sits under the list.
4. **"Use defaults" is on every step**, and asks first once the draft has changes.
5. Anchored rows carry an **icon and their meaning as text** where other rows carry controls. They are never dimmed.
6. In-progress columns are told apart by the **pip's fill**, not by colour.
7. A long label is **cut to one line with a Tooltip**.
8. Board settings keeps **saving each section its own way**; Columns gets Save and Cancel, and closing with unsaved
   column changes asks.
9. On phones the board shows **one column at a time**, chosen from a Select.
10. **OrderControls** becomes a kit component; the reorderable row itself stays a feature pattern.

## Screens

### Wizard, page container

| Part | Values |
| --- | --- |
| Card | `--gt-surface`, `--gt-radius-md`, `--gt-shadow-card`; max-width 760px (1060px with an aside), centred |
| Head | padding 24px 24px 20px, hairline `--gt-border-subtle` under it; title 20px/28px 600 (an `h2`: the page header holds the `h1`); description 14px `--gt-text-secondary`, 4px below; Stepper 20px below |
| Body | padding 24px; step heading 16px/24px 600 (an `h3`, `tabindex="-1"`); lede 14px `--gt-text-secondary`, max 62ch; 20px between the step's blocks |
| Aside | 300px, `--gt-surface-muted`, hairline at its left, padding 24px; title 11px/600 caps. Under the body below 900px |
| Foot | padding 16px 24px, hairline above. Start: Cancel, then the secondary action (both `ghost`). End: Back (`secondary`), then Next or the final verb (`primary`; Next has `ChevronRight`) |
| Standing note | 12px/18px `--gt-text-tertiary`, `Info` 14px, padding 10px 24px 14px, hairline above |
| Step change | the card's top is brought to `--gt-wizard-pin` (80px) below the viewport's top if it had scrolled past; a 0.2s fade (`--gt-transition-fast`), none under reduced motion |

### Wizard, dialog container

The kit's Modal, `size="lg"`. Title and subtitle are the Modal's. The Stepper sits in the Modal's `tabs` slot
(padding 12px 24px 14px), the steps in its body, the foot in its `footer`. Esc, the scrim and the × run the same
leave check as Cancel; the × is off while saving.

### Wizard on phones (under 768px)

The card loses its radius and shadow and runs edge to edge; paddings become 16px. The Stepper is its compact form.
The foot sticks to the bottom (`--gt-surface`, `--gt-shadow-hairline`): the primary action full width on the first
line, the others sharing the second, all 44px tall.

### Board setup

- **Frame.** `Wizard` page form under the page header ("Scrum Board", the project name, the back link). No board
  actions in the header until setup is done. Title "Set up your board"; description "Three quick steps. You can
  change all of it later in Board settings."; no Cancel; secondary action "Use defaults"; final verb "Finish"
  (busy: "Setting up…"); standing note "Estimates and columns are saved when you finish. Repositories are saved as
  you add them."
- **Step 1, Estimates** ("How progress is counted"). Three rules as a list; an example row (a story title, the
  kit's ProgressBar `size="sm"` at 6 of 14, the label `6/14h` in mono 12px) on a `--gt-surface-muted` panel with one
  line of explanation; then "Points scale" with the ScalePicker, Fibonacci chosen, and "Points are optional. They
  size a story for planning and never count toward progress."
- **Step 2, Columns** ("Design your columns"): the ColumnEditor, with its preview.
- **Step 3, Repositories** (optional; "Link your repositories"): the repository form. Its lede says the step can be
  skipped and that a repository is saved as soon as it is added.
- **Use defaults**, once the draft has changes, asks: "Use the default board?" / "Your changes on these steps are
  replaced by Fibonacci points and four columns: TODO, In progress, In review, Done. Repositories you added stay
  linked." / [Keep editing] [Use defaults].
- **Finishing** shows the board at once, empty, with its first-run empty state.
- **A teammate finished first**: the board, and the kit's Toast (`info`): "A teammate already set up the board".
- **Preview** ("View class as student"): the kit's Alert (`info`) above the wizard, "Viewing this class as a
  student. Nothing you do here is saved."; Finish, Use defaults and the repository controls are off. The steps can
  still be walked and the column list edited, since nothing leaves the page.
- **Staff before setup**: the kit's EmptyState (`page`), `LayoutGrid` icon, "The team hasn't set up its board yet."
  / "A team member does it the first time they open the board." No action.

### ColumnEditor

| Part | Values |
| --- | --- |
| List | 1px `--gt-border`, `--gt-radius-sm`, `--gt-surface`; rows divided by `--gt-border-subtle` |
| Row (desktop) | grid `64px 28px 1fr 124px 32px`, gap 8px, padding 10px 12px, cells 40px tall: order controls or anchor icon · position · field · meaning or task count · Remove |
| Anchored row | `--gt-surface-muted` band; icon 16px `--gt-text-secondary` (`Flag` first, `CircleCheck` last); meaning 12px/500 `--gt-text-secondary`, spanning the last two cells |
| Position | 13px/600 tabular, `--gt-text-tertiary`; hidden from assistive technology (the field's name says it) |
| Field | kit `Input`, label hidden, `maxLength` 24, counter from 18, placeholder "Column name" |
| Task count | 12px `--gt-text-tertiary`: "1 task", "3 tasks" (Board settings only) |
| Remove | kit `IconButton` `sm` `ghost`, `X` 16px, Tooltip at its left |
| Dragging | the row at 0.4 opacity; a 2px `--gt-accent` line at the landing edge, inset 8px |
| Bar | "Add column" (kit `Button` `secondary` `sm`, `Plus`) · "4 of 8" at the end (12px tabular) · reasons under it, 12px/18px `--gt-text-secondary` |
| Help | "Top to bottom here is left to right on the board." with a kit `InfoPopover`: "What a column's place means" |
| Preview | "Your board" (11px/600 caps); a strip of column headers, each on a `--gt-canvas` tile at least 132px wide, 8px apart, scrolling sideways; past five columns: "With 6 columns the board scrolls sideways on most screens." |
| Phone row | two lines: field and Remove (44px), then order buttons (44px each, in a row) and the meaning or count. No grip, no position |

### ColumnHeader and the board

| Part | Values |
| --- | --- |
| Board | a grid of columns, each `minmax(208px, 1fr)`, 12px apart; past the width it scrolls sideways inside itself (a focusable group named "Board, 8 columns") |
| Column | `--gt-canvas`, 1px `--gt-border-subtle`, `--gt-radius-md`, padding 10px, at least 220px tall; a drop target takes `--gt-accent` and `--gt-info-soft` |
| Header | pip 10px · label · count pill · hours at the end; gap 7px, padding 2px 4px 10px |
| Scroll hint | past five columns, above the board: "8 columns: scroll sideways to see them all." (12px) |
| Phone | one column at a time: a kit `Select` "Column" listing each column with its count, between Previous and Next `IconButton`s (44px) |
| Status select | in the task editor: the board's columns in order |
| A task without hours leaving the first column | the task editor opens with focus on "Estimate (hours)", Status already set to the chosen column, and an `info` Alert: "Estimate this task before it starts" |

### Board settings

The existing Modal (`size="lg"`), three sections in order, 24px apart, each with a 13px/600 title and a 13px hint.

- **Estimate scale**: saved as picked, as today.
- **Columns** (new projects only): the ColumnEditor in `settings` mode. Once the list differs from the saved one, a
  bar under it (`--gt-info-soft`, `role="status"`): "You have unsaved column changes." [Cancel] [Save columns].
  Saving: the editor is disabled and the button busy. A 409 on a removed column: an `error` Alert above the list,
  "QA wasn't removed" / "Move its tasks to another column first. A teammate moved a task into QA while you were
  editing." / [Reload columns]. Closing the Modal with unsaved changes asks in its footer (kit `InlineConfirm`).
- **Repositories**: saved as added, as today.
- **Staff**: the scale as a sentence, the columns as a text list (pip, label, meaning), the repositories as a list.
  No controls.
- **An existing project** (three fixed columns): no Columns section.

## Interactions and keyboard

| Where | Key or action | Result |
| --- | --- | --- |
| Wizard | Next | validates the step; refused: errors show, the Stepper marks it, focus goes to the first field with an error |
| Wizard | Back, or a Stepper step | never validates; the draft is untouched |
| Wizard | the final action | validates every step; lands on the first with an error |
| Wizard | a step change | focus on the step's heading; "Step 2 of 3, Columns" in a polite live region |
| Wizard (dialog) | Esc, scrim, × | as Cancel: leaves, or asks once if the draft has changes |
| Column row | Tab | Move up, Move down, the field, Remove. The grip is never a stop |
| Column row | Move up / Move down | swaps with its neighbour; focus stays on the pressed button; announced |
| Column row | drag from the grip | reorders among the rows between the anchored two |
| Add column | Enter or click | a row above the last, its field focused |
| Remove | Enter or click | the row goes; focus moves to the next row's field; announced |
| Board | Tab to the board, then arrow keys | scrolls it sideways |

## Tokens used

All exist in the kit: surfaces (`--gt-surface`, `-muted`, `--gt-canvas`), text (`-primary`, `-secondary`,
`-tertiary`, `--gt-success-text`, `--gt-error-text`, `--gt-info-text`), borders (`--gt-border`, `-subtle`,
`-control`, `-control-hover`), `--gt-primary`, `--gt-primary-soft`, `--gt-accent`, `--gt-error`, `--gt-error-soft`,
`--gt-info-soft`, `--gt-focus-ring`, `--gt-focus-ring-tight`, `--gt-shadow-card`, `--gt-shadow-hairline`,
`--gt-radius-sm`, `-md`, `-pill`, `--gt-opacity-disabled`, `--gt-transition-fast`, the type and weight tokens.
Three come with the dark theme and are not in the kit published today: `--gt-on-primary` (the current step's
number), `--gt-focus-ring-color` (the in-progress pip in dark) and `--gt-on-fill`. One custom property is the
Wizard's own: `--gt-wizard-pin`, the height of whatever sticks above it.

## Class names the port should keep

`gt-stepper` (`__list`, `__step` + `--upcoming|current|visited|done|error`, `__hit`, `__static`, `__marker`,
`__text`, `__label`, `__optional`, `__compact`, `__compact-text`, `__compact-error`, `--compact`) ·
`gt-wizard` (`--page`, `--dialog`, `--with-aside`, `__head`, `__title`, `__description`, `__stepper`, `__main`,
`__body`, `__aside`, `__aside-title`, `__step`, `__step-heading`, `__step-lede`, `__alert`, `__foot`,
`__foot-start`, `__foot-end`, `__back`, `__note`) · `gt-wizard-review` (`__group`, `__head`, `__step`, `__list`,
`__term`, `__value` + `--blank`) · `gt-order` (`__buttons`, `__grip`, `--inline`) ·
`gt-column-editor` (`__list`, `__row` + `--anchored|dragging|drop-before|drop-after`, `__order`, `__anchor`,
`__pos`, `__field`, `__meaning`, `__count`, `__remove`, `__bar`, `__tally`, `__reason`, `__help`, `__preview`,
`__preview-title`, `__preview-strip`, `__preview-col`, `__preview-note`, `__readlist`, `__readrow`) ·
`gt-stage-pip` (`--todo|in_progress|done`) · `gt-column-header` (`__label`, `__label-wrap`, `__count`, `__hours`) ·
`gt-board` (`__col` + `--over|shown`, `__cards`, `__empty`, `__hint`, `__pager`) · `gt-board-settings`
(`__section`, `__title`, `__hint`, `__save`) · `gt-repo-form` · `gt-board-setup__example`.

`gt-stage-pip`'s modifiers are the API's stage values. They are class names only; the word never reaches the screen.

## What was checked

In Chromium, from the files in this folder: 364 page loads (every demo-bar state of both pages, both themes, at
1280 and 375 wide) with no script error, no page-level sideways overflow and no "stage" in the rendered text; 54
behaviour checks drawn from the brief's acceptance list, all passing (the draft through Next, Back, the Stepper
and a simulated refetch on focus; when errors appear; the final action's landing; the editor's limits, reasons,
keyboard reordering and focus; the dialog's Esc; staff, preview and the "already set up" path; 44px targets on
phones); text contrast of the round's own classes at 4.5:1 or better in both themes (lowest: 4.9:1).

A drag from the grip was run with a simulated pointer: it reorders, and a drop on an anchored row does nothing.

Not checked: any browser but Chromium, a screen reader, a drag by hand, and the kit's own pieces beyond how they
render here.
