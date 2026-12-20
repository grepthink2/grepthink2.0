# Notes — the Wizard round, 2026-12-19

Decisions made in the round, answers to the brief's §10, the kit additions, and questions for the port.

## The kit these pages load

The brief asks for light and dark, tokens only. The kit published in this system today (synced at `b7cc4128`,
2026-11-24) is light only: its `tokens.css` has no dark values, and its components predate the dark theme's tokens.

So the round's pages load a snapshot: `ui_kits/grepthink/kit-snapshot/` is `tokens.css`, `bundle.css` and
`bundle.js` exactly as `npm run design:build` writes them from the code on `feat/dark-theme` at `cd188b4`. Nothing
in it was edited. The code-built parts of the system (`components/`, `tokens.*`) are untouched.

When the system is next synced from a commit that has the dark theme, point the two pages' three links at
`../../tokens.css` and `../../components/bundle.*`, and delete `kit-snapshot/`. Until then the pages show the kit
the feature will be built on, not the one on this system's own cards.

The round's stylesheet uses three tokens that exist only with the dark theme: `--gt-on-primary`, `--gt-on-fill` and
`--gt-focus-ring-color`.

## Decisions

1. **The Wizard's draft is component state, read from `initialDraft` once.** That one rule gives every guarantee
   the brief asks for: steps cannot lose it (they do not hold it), a refetch on focus cannot reset it (a new
   `initialDraft` is ignored), and it is gone when the Wizard unmounts (nothing stores it). The port's one duty is
   to never key the Wizard on fetched data.
2. **Done, visited, has errors.** A step is done once Next has passed it. A step that was reached and left with
   Back or the Stepper is visited: it keeps its number. This matters for the last step (it has no Next, so it is
   never "done") and for an optional step the user only looked at. A done step that becomes invalid later shows as
   "has errors" at once, because its errors have been earned: the brief's "once a field has shown an error, the
   error follows the field live" is applied to the step.
3. **The Stepper marks the current step's errors too**, so a refused step is red where the user is looking, with
   "has errors" in its hidden text.
4. **Board setup has no aside.** The brief offers the column preview as an aside. At 300px an aside holds two
   column headers; the preview's job is to show eight. It sits under the list, full width, and scrolls as the
   board will. Create project uses the aside ("What happens next"), which is what proves the slot.
5. **"Use defaults" stays on every step and asks once the draft has changes.** It is the one-click exit decision 7
   promises, so it should never be a step away. The confirmation says what is replaced and that repositories stay.
6. **Errors on the column list key on the column, not its position**, so an error follows its row through a
   reorder. `withKeys` gives a new column a client key; `toPayload` strips it.
7. **A duplicate label marks the later row**, as the sample data does ("Another column is already called TODO").
8. **Phones show one board column at a time.** A sideways scroll of eight 208px columns on a 375px screen shows
   one and a sliver. A Select names every column with its count, between Previous and Next.
9. **The preview viewer can still edit the column list.** Only saving controls are off: the draft never leaves
   the page, and a staff member previewing should be able to see the editor work.
10. **Create project's Cancel discards.** The brief says "Cancel leaves, keeping the draft" for that flow, and also
    that a draft is not stored and that leaving asks once before discarding. The second is the pattern's rule, so
    the flow follows it. Keeping a draft across a leave would need storage, which §5.0 rules out.

## Answers to the brief's §10

**0. The Wizard as a pattern.**
- *Tabs or a path?* A path. Tabs promise free movement and equal standing; a wizard's steps are ordered and the
  later ones are closed until reached. So: a `<nav>` around an `<ol>`, numbered, visited steps as buttons.
- *How many steps?* Three to six. At 760px six short labels fit beside their markers (a long label is cut with an
  ellipsis); a seventh step does not, so at seven the Stepper turns to "Step 4 of 7 · People" at every width. That form works, but the user can no longer
  see the path or jump along it: a flow that long should be split.
- *Can an earlier answer hide a step?* Yes: a step takes `hidden(draft)`. Only a step after the current one may
  appear or go, so the count ahead changes and the path behind never does. No flow in this round uses it, so it is built and not
  yet exercised.
- *Review in every flow?* No. It earns its place where the flow creates something others will see, and where the
  steps are far enough apart that the user has forgotten the first. Board setup has neither: everything can be
  changed later and the column preview already shows the result.
- *When not to use it?* Fewer than three steps or about six fields (a plain form); editing something that exists
  (sections that save on their own); more than six steps; steps the user must compare side by side.

**1. Board setup's frame.** A centred card, 760px. The full panel would stretch a four-row list and three rules
across 1100px. "Use defaults" on every step (decision 5).

**2. Anchored rows.** They keep the same live field at full strength. What changes is what surrounds it: an icon
where the order controls would be (`Flag`, `CircleCheck`), their meaning in words where Remove would be, and a
quiet band at the two ends of the list. Nothing is greyed, so nothing reads as off.

**3. Two in-progress columns.** The pip's fill. The first column's pip is an empty ring, the last a full disc, and
each column between is a pie filled as far as the column sits along the board. Same colour, different shape, and
the shape means something: how close to done. The label remains what a person reads; the pip is for the glance.

**4. Long labels.** One line, cut with an ellipsis, the kit's Tooltip (focusable) showing it whole. Wrapping would
give neighbouring headers different heights and push one column's first card down. A 24-character label is about
170px in the header's type, so it is cut on every board of five or more columns on a laptop: teams will see it
often. The preview in the editor shows the cut before they commit to the name.

**5. Board settings: one Save or several?** Several, as today, with one change. The scale and the repositories are
single acts and save as they happen. The columns are a list that is only valid as a whole (four to eight, unique),
so they save together. The risk is a user who closes the Modal thinking everything saves as it goes: so unsaved
column changes show a bar with Save and Cancel, and closing with them unsaved asks.

**6. A reorderable row in the kit?** The controls, yes; the row, no. `OrderControls` (Move up, Move down, grip)
is the part both lists share exactly, and the part `lint:design` would otherwise see copied. The rows around it
have nothing in common (a story row is a toggle with chips; a column row is a text field). The drag logic could be
a hook beside it (`useDragReorder`: a list ref, the keys, `onReorder`), which the story list spec already leaves
to the builder.

**7. What §2 makes awkward.**
- *Decisions 3 and 1 together.* A new team cannot have the three columns every existing team has. A team that wants
  TODO, Doing, Done has to invent a fourth. If that turns up in use, a minimum of three would cost nothing in the
  design: the editor's limits are a prop.
- *Decision 7.* A member who opens the board only to look must either walk the wizard or press "Use defaults",
  which sets the team's board for everyone. The confirmation softens it; the rule still makes one curious teammate
  the decider.
- *Decision 8.* The teammate who loses the race loses their column names with no way to see them again. The toast
  could carry an action, "Open Board settings", so they can re-enter them while they remember.
- *Decision 10.* Repositories save at once inside a wizard whose other steps save at the end. The standing note and
  the step's lede both say so, but "Use defaults" and leaving the page do not undo a repository. That is right; it
  is also the one place the wizard is not all-or-nothing.
- *Decisions 5 and 11.* The editor's task counts are as fresh as the board's last load, so Remove can be offered
  for a column a teammate has just filled. The 409 covers it; the Alert offers "Reload columns".
- *Decision 9.* The hours rule is explained on a step that otherwise holds one optional choice. It reads a little
  like terms and conditions. It is short, and the example row carries most of it.

## Kit additions

| Component | Why it is kit |
| --- | --- |
| `Wizard` | The pattern itself: three flows in this round, at least two more named in the brief (create class, the TSR form) |
| `Stepper` | Needed by the Wizard; already specified by the TSR round. Additions: `steps[].optional`, the `visited` state, `compact`, and the compact text's "(optional)" and "N steps have errors" |
| `OrderControls` | Shared by the story list and the column editor |

`ColumnEditor`, `ColumnHeader` (with `StagePip`), the board, Board settings and the repository form are scrum
feature components.

## Where the pattern strained

- **Create assignment's Details step is thin**: one required field and one optional. It deserves a step only because
  Template and Schedule are real ones; with a single template it should fold into Schedule, leaving three steps.
- **Create assignment's status belongs to no step.** "Draft or published" is a decision about the whole thing, so
  it sits on the Review step under the summary. The Wizard allows that (a `review` step may also `render`).
- **Team size is needed by two steps.** Basics asks it; Team validates against it. One draft above the steps makes
  that easy, but the error ("A team of 4 has room for 3 teammates") appears on Team for a number chosen on Basics.
  The hint under the field names the size so the user knows where it came from.
- **Create project at five steps is the upper edge of comfortable.** Skills and Team are both optional and both
  short. On a phone the count is all the user sees ("Step 3 of 5"), and five feels long for a form that was one
  page. Worth testing against the single page before rebuilding it.
- **Create class**, not drawn: three fields. It should stay a plain form.

## Questions for the port

1. **A leave by an in-app link.** The Wizard asks on Cancel and the browser asks on reload. A router link away is
   the app's: is there a blocker today, or does this round add the first one?
2. **`--gt-wizard-pin`.** The Wizard pins its top 80px below the viewport on a step change (the 64px header plus
   air). Should the app shell publish its header height as a token instead?
3. **PasswordField's Tooltip near the right edge.** On a 375px screen the show/hide button's hidden Tooltip bubble
   reaches 15px past the viewport and widens the page. The kit page clips it in its shell. Seen with the repository
   token field; it is the kit's, not this round's.
4. **The ScalePicker** is drawn as it is built, with two changes for the brief's rules: a check on the chosen
   option (not colour alone) and a control border that meets 3:1. Its classes are the feature's own.
5. **The story list** is not in this round's pages. The board screens show columns and task cards only.
6. **Names.** `lint:design`'s `NAMES_ALLOWLIST` will need `Wizard`, `Stepper` and `OrderControls`, and the scrum
   manifest `ColumnEditor` and `ColumnHeader`.
