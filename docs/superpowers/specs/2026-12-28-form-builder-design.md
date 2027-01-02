# The Form Builder — Design Spec

**Date:** 2026-12-28
**Base:** `origin/beta` (`c9ea1208`). Code references are to that commit.
**Status:** Built, and released in 0.104.0. The amendment of 2026-12-29 at the end (the description template
of Create Project) is a draft for the maintainer's review; nothing of it is built.
**Design round:** the brief is `docs/superpowers/handoffs/2026-12-28-form-builder-claude-design/README.md`; Claude
Design's answer is in that folder's `design-answer/` (`NOTES.md`, the stylesheet, and the mockup's sources under
`reference/`). The clickable pages are in the design project (`ui_kits/grepthink/form-builder.html` and
`form-builder-gallery.html`). This spec cites them as "the brief" and "the mockup".

## The ask

The maintainer, 2026-12-28: "Can we design something like a custom assignment creator for instructors like
Richard Jullig? He can lay out the template for the final review forms that TAs are supposed to fill in, design
assignments in greater detail than what the current functionality offers. As a starting point, can he edit
starting from a template? Add in form fields, numeric inputs, edit the question tags on each field, add in
guidelines below for students, add support for some bits of markdown like bold, italics, code and links (no
images for now). I'm thinking a set of basic building blocks that he can add onto the running form, move each
around and edit that block. How can we make this truly novel compared to other such builders out there?"

Then: "The coming quarter has CSE115B (which is sponsored by corporate companies) and may include
additional/alternate types of assignments."

Settled by the maintainer during the design round, 2026-12-28:

1. **The five scores stay fixed.** Product, Team, Scrum and the two Overalls, with their note, are not blocks.
   The editor shows them at the top of every review form, folded, marked "Same in every class", and they cannot
   be edited there. `final_review_scores` and its routes do not change.
2. **"How you'll be reviewed" shows nothing until a question has a note for the team.** Then it shows that
   question and its note. One switch for the whole form, "Show to students", on by default; notes are kept
   while it is off. It acts at once on a published form.

## What exists today

- **The review worksheet is a frontend constant.** `features/app/pages/finalReviewTemplate.ts` holds 8 sections
  and 16 text fields, plus one field per team member. Answers are one JSON document per team in
  `final_review_notes.content`, keyed by field, replaced whole on every save
  (`PUT /api/tas/projects/{project_id}/final-review/notes`). The server knows nothing about the worksheet: it
  accepts any object, and `template_version` is stored and never read.
- **Who may, on a team's review** (`app/tas/controller.py`, `_load_review_context`): the instructor, the team's
  Meeting TA (`projects.assigned_ta_id`, called `home` in the API), its Review TA (`project_review_tas`,
  `review`), and any other class TA, who only reads. The instructor may write the notes and every role's
  scores; the Review TA writes the notes and the `review` scores; the Meeting TA writes the `home` scores.
  Every permitted viewer reads every role's scores and the notes.
- **Students have no final review page.** `RequireReviewAccess` sends them away from
  `/app/ta-review/final-reviews`, and nothing student-facing reads notes or scores. They see their team's
  review time in the schedule only.
- **Assignments have three types**, fixed in three allowlists (`ALLOWED_ASSIGNMENT_TYPES` and two Literals in
  `app/assignments/models.py`). `assignments.assignment_type` and `status` have no CHECK. Status is `draft` or
  `publish`. A submission is accepted while `deadlines.is_open` says so (`_require_window_open`).
- **Feedback is the closest model** for a student-filled form: one row per student, upserted, enrolled users
  only, the window checked last, read by the instructor only.
- **The web client treats any type it does not know as a TSR** (`Assignments.tsx`, `AssignmentDetail.tsx`,
  `AssignmentList.tsx`, `Dashboard.tsx`, `ModulesAssignments.tsx`, `dashboardData.ts`).
- **What the app already holds about a team**, and who may read it: documents, the burnup and the repositories
  are readable by members and by "staff" (`scrum.controller.board_access`: the instructor and any class TA);
  attendance is readable only by the instructor and the team's Meeting TA. No endpoint gives a student's
  attendance over the term, and none combines these.
- **The kit** has `MarkdownText` (all of GitHub's Markdown, no element is restricted), `OrderControls` and
  `useReorder`, `Menu` (a `MenuItem` has one line), `Badge` with a status table, and no Markdown editor. No
  page saves to the server by itself: the documents editor has an explicit Save.

## Goals, non-goals, anti-goals

**Goals.** An instructor builds the class's final review form from a starting point and changes it block by
block; staff fill it in on the team's review page; students can read what their instructor wrote for them. The
same builder makes a custom assignment that students fill in. A form can be edited after people have answered
it, and no answer is lost or re-labelled by an edit. A class that never opens the builder works exactly as it
does today.

**Non-goals.** Grading (weights, totals, a gradebook). Conditional questions, file uploads, images. Sharing
templates between instructors. Moving the five scores into the builder. Rebuilding the TSR, the interest form
or the feedback form on it. Email reminders for a custom assignment. TAs reading a custom assignment's
submissions. Migrating answers already in `final_review_notes`. Showing, per question, how many reviewers left
it empty (the design's third idea).

**Anti-goals.** A class's existing review notes becoming unreadable. A student reading guidelines, answers or
scores through the form. An evidence card that widens who can read something. A custom assignment rendering as
a TSR.

## Approaches

**Where answers live.**
1. *One JSON document per team and respondent* (today's `final_review_notes` shape). Few rows, but every save
   replaces the document: two people saving at once lose one save, which is today's known gap, and counting
   who answered a block means reading every document.
2. *One row per answer* (chosen). A save writes only what that person changed, so the rule in
   `docs/agents/meetings-and-time.md` ("the Meeting TA, Review TA and instructor may save the same review at
   once") holds without a client-side merge. A row's id is derived from what it answers, so the upsert needs no
   nullable conflict column.
3. *Columns per question.* Ruled out: the questions are the instructor's.

**Where a form's definition lives.**
1. *One JSON list of blocks per form, with a frozen copy per published version* (chosen). It is the mockup's
   data contract, a draft is one write, and a version is immutable.
2. *A row per block.* Reordering and a draft-on-top-of-published become many writes for no reader's benefit.

**What happens to the worksheet a class has today.**
1. *Migrate every class to a form and its notes to answers.* Touches every past review for no user.
2. *Leave it* (chosen). A class with no published form shows today's worksheet, unchanged. A class that
   publishes a form shows the form; notes already saved in the old worksheet stay readable under it.

## Design

### Vocabulary

"Form", "block", "template", "question", "guidelines", and "note for the team". The interface never says
"field", "widget", "schema" or "rubric". The API and the stored JSON call the three roles `meeting_ta`,
`review_ta` and `instructor`; the review routes' `home` and `review` map to the first two.

### Stages

Each stage is shippable and leaves the app working.

1. **Foundations:** the tables, the authoring API, the kit additions, the form's model and its reading
   components. Nothing is reachable from the interface.
2. **The editor,** for the final review form: start, edit, preview, publish. The instructor can build and
   publish; publishing changes what the review page shows only once stage 3 is in.
3. **The review form in use:** the team's review page renders the published form and saves answers, the
   evidence cards, and "How you'll be reviewed".
4. **Custom assignments:** the fourth type, the student's page, the instructor's reading page.

Stages 3 and 4 do not depend on each other. Stage 2's entry point (the button on Final Reviews) ships with
stage 3, so no instructor can publish a form the review page cannot show.

### Blocks

A form is one flat, ordered list of blocks. A Section owns every block after it up to the next Section; blocks
before the first Section are "the opening". The stored shape is the brief's §12, without the scores:

| Kind | Fields |
| --- | --- |
| `section` | `title`, `intro_md` |
| `short_answer`, `long_answer` | `question`, `guidelines_md`, `team_note_md`, `placeholder`, `required`, `asked`, `answered_by` |
| `number` | the same without `placeholder`, plus `min`, `max`, `step`, `unit` |
| `choice` | the same without `placeholder`, plus `options: [{ id, label }]`, `multiple` |
| `text` | `body_md` |
| `evidence` | `source` |

- Every block has `id` and `kind`. An id is 1 to 40 of `A-Z a-z 0-9 _ -`, unique in the form, made by the
  client, and never changes: answers are stored by it.
- `asked` is `once` or `each_member`. `answered_by` is a non-empty list of distinct roles, on a review form
  only. `team_note_md` exists on a review form only. `evidence` blocks exist on a review form only.
- `source` is one of `sprint_report`, `release_summary`, `test_report`, `burnup`, `attendance`, `repositories`.
- A block keeps the settings of a kind it used to have (a Number turned into a Long answer keeps its range), so
  choosing the kind again brings them back. Publishing drops them.

**Limits.** 60 blocks. A question or a Section title: 200 characters. Guidelines, a note, an introduction, a
Text: 2,000. A placeholder: 200. A unit: 8. A Choice: 2 to 12 options of up to 80 characters. A Number: `step`
is 1, 0.5 or 0.1; `min` and `max` are between -1,000,000 and 1,000,000. A form's title: 200.

**Two levels of validation.**
- *A draft* must be well-formed: known kinds and fields, the types and limits above, unique ids, at most 60
  blocks. It may be incomplete (an empty question, one option, `min` above `max`).
- *Publishing* also needs: at least one question; every Section a title; every question its text; every Text a
  body; `min` below `max`; a Choice two to twelve non-empty options, no two the same once trimmed and
  lower-cased; every Markdown link an `http://` or `https://` address. The messages are the brief's §8, plus
  "Write the section's title" and "Write the text".

The same rules run in the browser (to mark blocks) and on the server (to refuse). The cases of
`sample-data.json` in the handoff folder are the shared examples: `draft_with_errors` names its four errors,
and the other cases publish.

**Markdown.** Guidelines, notes, introductions and Text render bold, italics, inline code, links and
paragraphs, and nothing else: a heading, a list, a table or an image shows as typed. Links open in a new tab.

### Schema (one migration, expand only)

```
forms
  id uuid pk, class_id uuid -> classes (cascade), use text ('final_review' | 'assignment'),
  assignment_id uuid null -> assignments (cascade), unique
  title text, started_from text, filled_in_by text null ('each_student' | 'team'),
  team_page_on boolean default true,
  draft jsonb default '[]', draft_rev integer default 0, draft_saved_at timestamptz,
  published_version integer null, published_at timestamptz null,
  created_by uuid -> profiles, created_at, updated_at
  unique (class_id) where use = 'final_review'
  check: use = 'assignment' exactly when assignment_id is set; filled_in_by set exactly then
  check: pg_column_size(draft) <= 262144

form_versions
  form_id uuid -> forms (cascade), version integer >= 1, blocks jsonb,
  published_by uuid, published_at timestamptz
  primary key (form_id, version)

form_answers
  id uuid pk            -- derived, see below
  form_id uuid -> forms (cascade), block_id text, version integer,
  project_id uuid null -> projects (cascade),
  respondent_role text ('meeting_ta' | 'review_ta' | 'instructor' | 'student' | 'team'),
  respondent_id uuid null -> profiles (cascade),   -- the student, for 'student'
  subject_id uuid null -> profiles (cascade),      -- the member it is about, for each_member
  value jsonb, updated_by uuid, updated_at timestamptz
  index (form_id, project_id), index (form_id, respondent_id)

form_submissions
  id uuid pk            -- derived
  form_id uuid -> forms (cascade), project_id uuid null -> projects (cascade),
  respondent_id uuid null -> profiles (cascade), version integer,
  submitted_at timestamptz, updated_at timestamptz, submitted_by uuid
```

Row-level security on, no policies, `REVOKE ALL ... FROM anon, authenticated`, as every recent table.
`assignments` gains nothing: the form points at its assignment.

**Derived ids.** `form_answers.id` is `uuid5(FORMS_NAMESPACE, "form|project|role|respondent|block|subject")`
with an empty string for a null part, and `form_submissions.id` is the same over
`"form|project|respondent"`. One answer therefore has one possible row, the primary key is the only unique
constraint needed, and an upsert on `id` behaves the same on PostgREST and on the test double (which inserts
whenever a conflict column is null).

### Versions, and answers from an earlier one

- A form with no `published_version` is a **draft**: only its instructor can see it.
- **Publishing** writes `form_versions (form_id, published_version + 1, blocks)` from the validated, normalised
  draft, then moves `forms.published_version`. The version row is upserted on its key, so a publish that failed
  between the two writes can be repeated. The draft stays equal to what was published.
- **Editing a published form** changes `draft` only. The form is "published, with changes" while the draft
  differs from the published blocks, in content or in order. **Discard changes** copies the published blocks
  back into the draft.
- **An answer records the version it was given under.** When it is read, it is *current* if its block is in the
  published version and answers the same way as it did then; otherwise it is *from an earlier version*. "The
  same way" compares, between the two versions of the block: `kind`, `asked`, `answered_by` as a set, and for a
  Number `min`, `max` and `step`, for a Choice the option ids with their labels and `multiple`. Rewording a
  question, its guidelines or a placeholder, changing `required` or a unit, and moving a block change nothing.
- An earlier answer is never deleted or altered by an edit. It is returned beside the block as it was asked,
  and shown read-only under "From an earlier version". Answering the block again under the new version replaces
  that one row, by its author's own act.
- The editor works the list of changes out from the published blocks, the draft and the count of answers per
  block (the mockup's `changesOf`), and marks an edit that touches answers on the block itself. Unlike the
  mockup, **a change of order alone counts as a change** ("order changed"), or it could never be published.

### Who may

| Action | Who |
| --- | --- |
| Create, read, edit, publish, discard, delete a form; read its starting points | the class instructor (`classes.created_by`) |
| Read a team's review form with its answers; read evidence | the instructor and any class TA (today's rule for the review detail) |
| Answer as a role on a team's review | the holder of that role for that team; the instructor as any role (today's rule for notes and scores) |
| Read attendance evidence | the instructor and the team's Meeting TA (today's rule for attendance); others get it withheld |
| Read "How you'll be reviewed" | the instructor and anyone enrolled in the class |
| Read a published custom assignment's form | the instructor and anyone enrolled |
| Submit a custom assignment | a student of the class (not its TAs or instructor), in the order feedback checks: exists, type, published, enrolled, on the team, window open last |
| Read a custom assignment's submissions | the class instructor |

A review form's guidelines, answers and `answered_by` never reach a student: the student-facing reads build
their own response from the published blocks, field by field. A custom assignment's guidelines are written for
the student and are shown under each question; a student reads only their own answers, or their team's.

### API

Every route needs a signed-in user. Authoring routes answer the form as `FormOut`:

```
{ id, class_id, use, assignment_id, title, started_from, filled_in_by, team_page_on,
  status: 'draft' | 'published', version: int | null, published_at,
  rev, saved_at, blocks, published_blocks: [...] | null,
  answers: { answered, total, unit: 'teams' | 'students' }, answers_by_block: { <block id>: n } }
```

| Route | Who | What |
| --- | --- | --- |
| `GET /api/classes/{class_id}/forms` | instructor | `{forms: [{id, use, title, status, version, has_changes, assignment_id, saved_at}]}` |
| `GET /api/classes/{class_id}/form-starts?use=` | instructor | `{starts: [{id, from: 'grepthink' \| 'own' \| 'blank', title, about, class_label, sections, questions, section_names}]}` |
| `POST /api/classes/{class_id}/forms` | instructor | body `{use, assignment_id?, start: {from: 'template' \| 'form' \| 'outline' \| 'blank', id?, blocks?}, title?}`; 201 `FormOut`; 409 when the class has a review form or the assignment has a form. An assignment's form starts as filled in by each student |
| `GET /api/forms/{form_id}` | instructor | `FormOut` |
| `PUT /api/forms/{form_id}/draft` | instructor | body `{rev, title, blocks, filled_in_by?}`; `{rev, saved_at}`; 409 `FORM_DRAFT_STALE` when `rev` is not the stored one |
| `PATCH /api/forms/{form_id}` | instructor | body `{team_page_on}`; `FormOut`. Acts at once |
| `POST /api/forms/{form_id}/publish` | instructor | body `{rev}`; `FormOut`; 409 as above; 422 with `detail: [{block_id, field, message}]` |
| `POST /api/forms/{form_id}/discard` | instructor | body `{rev?}` (amended 2026-12-28: with it, 409 `FORM_DRAFT_STALE` when another tab saved since); `FormOut`; 409 when never published |
| `DELETE /api/forms/{form_id}` | instructor | 204; 409 once published |
| `GET /api/projects/{project_id}/review-form` | instructor, class TAs | `{form: {id, title, version, blocks} \| null, viewer_role, people: [{user_id, name, on_team}], answers: [...], earlier: [...]}` |
| `PUT /api/projects/{project_id}/review-form/answers` | by role | body `{version, answers: [{block_id, role, subject_id, value}]}`; `{answers: [...]}`; 409 `FORM_VERSION_CHANGED` |
| `GET /api/projects/{project_id}/evidence?sources=` | instructor, class TAs | `{evidence: {<source>: {...}}}` |
| `GET /api/classes/{class_id}/review-guide` | instructor, enrolled | `{guide: {title, sections: [{title, items: [{question, note_md}]}]} \| null}` |
| `GET /api/assignments/{assignment_id}/form` | instructor, enrolled | `{form, window, can_submit, places: [...]}`; only a student has places |
| `PUT /api/assignments/{assignment_id}/form/submission` | a student of the class | body `{project_id, version, answers: [{block_id, subject_id, value}]}`; the place |
| `GET /api/assignments/{assignment_id}/form/submissions` | instructor | `{form, submissions: [...], not_submitted: [...], submitted_count, total_count}` |

- An answer in a response is `{block_id, role, subject_id, value, version, updated_by, updated_at}`; an earlier
  one adds `block`, the block as it was asked. `role` is null on a custom assignment's answers. An answer about
  someone who has left the team is returned with the earlier ones, and `people` still names them.
- **A value** is a string for a Short answer (up to 500 characters) or a Long answer (up to 10,000), a number
  for a Number, an option id for a Choice of one, a list of distinct option ids for a Choice of several, and
  `null` to clear, which deletes the row. A Number is rounded to one decimal place (none when the step is 1),
  then must be within the range and a whole number of steps from the lowest.
- **Saving review answers** takes up to 200 answers. Each is checked before anything is written: the form's
  published version is the body's `version`; the block is a question; `role` is in its `answered_by` and the
  caller may write as that role; `subject_id` is null for `once` and a current member of the team for
  `each_member`; the value fits. Then one delete and one upsert. `required` is never enforced here: a review is
  filled in as it happens, and the page says how many required answers are left.
- **The draft save** is the editor's autosave: refused when `rev` is stale, so two tabs cannot silently
  overwrite each other.
- Rate limits, per signed-in user: the draft save 60 a minute; publish, discard, create and delete 20 a
  minute; saving answers and submitting 30 a minute.
- Events: `form_published` (meta: `form_id`, `use`, `version`) and `form_submitted` (meta: `form_id`,
  `assignment_id`), both added to `events.KINDS`.
- Each route moves its client method (`frontend/src/lib/api/forms.ts`) and its catalog entry in the same pull
  request. The assignment routes that change still answer `{"message", ...}` and move to the current shape.

### Starting points

- **From GrepThink** (constants in the backend, never changed by use): for a review form, *Final review
  worksheet*, today's 8 sections and 17 questions (the handoff sample's `review_form_default` without its
  Scores section, same ids); for an assignment, *Sponsor check-in* (the sample's
  `assignment_sponsor_checkin`), *Sprint retrospective* and *Project proposal* (the mockup's `model.js`).
- **Your earlier forms:** the caller's other forms of the same use, in any of their classes, that hold at
  least one block, named with the class as the class selector names it. Its published blocks are copied, or
  its draft if it was never published.
- **Blank.**
- **Paste an outline:** the browser reads the text (a line with `#`, or an unindented line when others are
  bulleted, numbered or indented, is a Section; the rest are Long answers), the instructor can change each
  line's reading or leave it out, and the blocks are sent as `start.blocks`. No AI.

A start is copied into the new form's draft. Each entry says what it holds before it is picked.

### The editor

Built from the mockup; `design-answer/NOTES.md` holds its reasons. What is binding:

- **The form is the editor.** One column; each block is drawn as its reader will meet it, inert. Only one
  block is open at a time, edited where it stands. A press outside, Escape or Done closes it and keeps what was
  typed. Enter in a question closes the block; Ctrl or Cmd with Enter adds another of the same kind. There is
  no `/` menu.
- **Controls stand in the margin** and never indent the form: `OrderControls` on every block and Section, an
  Add control between any two blocks, at each Section's end, and "Add a section" at the form's end. They show on
  hover and focus, and always where there is no pointer to hover with.
- **A Section is a sheet** holding its blocks. It can be folded; "Fold all, to rearrange" folds every one. A
  block moved past a heading joins the neighbouring Section; a Section moves with its blocks. After a move,
  focus stays on the button used and the new place is announced ("Testing & CI/CD, 3 of 5 in Code").
- **An open question ends in a sentence**: "**Review TA** gives a **Long answer**, **Once**", each bold word a
  menu, then Required. A new question copies who answers and how often from the question above it. A Section
  can set who answers all its questions at once; that is an action, nothing is inherited.
- **Neighbours asked for each team member stand side by side** as one table when they are Numbers or Short
  answers: a column per block, or per person when several people answer a Number. A column's heading opens its
  block under the table; its arrows move it left and right. "Add a column" adds a Number.
- **The margin of the page** (a rail from 1100px, two buttons below it) holds: the Sections, with the one in
  view, errors and edits marked; "Shown with", the team the editor borrows names and evidence from; what the
  form asks of each role for that team ("Review TA, 33 answers"), the fixed scores included; and, on a review
  form, "Show to students" with a line saying what students read and a link to their page.
- **The fixed scores** stand above the form on a review form: folded, "Same in every class", to look at only.
- **A note for the team** is what shows a question to students. Adding one is a button on the open block; the
  note sits in its own strip, with the line "Students read this before the review, with the question. They
  never see your guidelines or the answers."
- **From GrepThink** is a block. When a question's words name something GrepThink holds (a plain word match,
  the mockup's `HINTS`) and its Section does not show it yet, the open block offers "Show it here".
- **Preview** is a switch on the page, not another page: a team, and on a review form a role (Review TA,
  Meeting TA, Instructor, Student). It takes input and saves none, and says so. The Student preview is "How
  you'll be reviewed".
- **Saving.** The draft saves by itself 800 ms after the last change, one request at a time. The head says
  Saving, Saved, or Not saved; a failed save shows the kit's Alert with the server's message and a retry, and
  nothing typed is lost. Leaving with an unsaved change asks first (`useLeaveGuard`).
- **Publishing** a review form asks in a ConfirmDialog that says who fills it in from now and what students
  will read. Publishing changes lists them ("2 blocks added, 1 reworded, 1 removed"), and for each one that
  touches answers, how many teams answered. Errors: Publish goes to the first block that has one and an Alert
  counts them.
- **After answers exist:** a block at rest says how many teams answered it. An edit that touches them says so
  on the block, with "Put it back as it was". Removing an answered question asks first, and leaves a line where
  it was, with "Put it back".
- **Deleting** a block removes it at once with an Undo toast. Deleting a Section keeps its blocks.
- **Limits and errors** show as the brief's §8 gives them. Errors appear on a block once it has been opened
  and closed, or once Publish was pressed.

**Where it lives.** `/app/forms/review` is the selected class's review form; `/app/forms/assignment/:assignmentId`
is that assignment's form. Both are instructor-only lazy routes that show the starting points while no form
exists. Final Reviews gains an instructor's button, "Review form", with the form's status.

**Differences from the mockup,** decided here:
- A change of order is a change (above).
- A custom assignment's Publish stays in the editor: the button is "Publish", its dialog states the dates the
  assignment already has and links to Modules to change them, and confirming publishes the form and then the
  assignment. The mockup sent the instructor to the assignment for this.
- One line in the rail says the up and down arrow keys go from block to block (the mockup's own doubt).
- The evidence card is a component of this feature, not of the kit. The block frame stays a feature pattern.
- Feature classes are the mockup's with `gt-fb-` shortened to `fb-`; only the kit's own classes start `gt-`.

### Kit additions

1. **`MarkdownField`**: a `Textarea` with four buttons (Bold Ctrl/Cmd+B, Italics +I, Code +E, Link +K) that
   wrap the selection or take the mark off again, a link popover that refuses an address that is not
   `http(s)`, a count near the limit, and under it, once there is a mark to read, the result as its reader
   will see it. The text stays Markdown as typed.
2. **`MarkdownText` gains `marks="inline"`**: only paragraphs, bold, italics, inline code and links render;
   everything else shows as typed, and a bare address is not turned into a link.
3. **`MenuItem` gains `description`**, a second line under its label.
4. **`Badge` statuses** `form.draft` ("Draft"), `form.published` ("Published") and `form.changed`
   ("Published, with changes").
5. **`Textarea` gains `autoGrow`**, so the one-line question grows with its text.

Each comes with its guide, its preview and its tests, and passes `design:build`, `design:test` and
`design:check`.

### The team's review page

`FinalReviewDetail` keeps its Scores card unchanged. Below it:

- **No published form in the class:** today's "Review notes" card, unchanged.
- **A published form:** the form, a card per Section, as the mockup's preview draws it. A question is editable
  for the roles the viewer holds; the instructor has "Fill in as" (Instructor, Review TA, Meeting TA) to answer
  for another role, as they can today. Every viewer reads every role's saved answers. Neighbouring per-member
  Numbers and Short answers are one table. Evidence blocks show that team's cards. Changed answers save
  together from the page's save bar, and only what the viewer changed is sent. A required question left empty
  is counted, never blocked.
- **Answers from an earlier version** are listed, read-only, in a folded card at the end, each under the
  question as it was asked.
- **Notes saved in the old worksheet**, if the team has any, are listed read-only in a folded "Earlier notes"
  card. The old save route stays; the page no longer calls it once a form is published.
- If the form's version changed while the page was open, the save answers 409 and the page offers to reload,
  keeping what was typed for blocks that still fit.

### How you'll be reviewed

`/app/review-guide`, a lazy route for the selected class. It shows the published form's title, then each
Section that has a question with a note, with those questions and their notes. It is built on the server from
the **published** version; guidelines, placeholders, `answered_by`, evidence and answers are never in the
response. It is `null`, and the page says "Nothing here yet", while the form is unpublished, the switch is
off, or no question has a note. A student's team page shows a card linking to it when the guide is not `null`.

### Evidence

One read per team and request, with one `fan_out`, no write and no event:

| Source | Answers |
| --- | --- |
| `sprint_report` | `{state: 'none' \| 'draft' \| 'final', sprint_name, updated_at, finalized_at, document_id, made, sprints}`: the newest sprint that has a report |
| `release_summary`, `test_report` | `{state, updated_at, finalized_at, document_id}`; the test report adds `tests_passed` and `tests_total`, null when its body records no results |
| `burnup` | `{state: 'none' \| 'data', sprint: {name, starts_at, ends_at}, unit, done, total, days: [{day, scope, completed}]}`: the sprint the board's summary would pick, and the days already saved for it |
| `attendance` | `{state: 'none' \| 'data' \| 'withheld', meetings, by_member: [{user_id, present, late, absent}]}`: weekly TA meetings only |
| `repositories` | `{state, repos: [{repo_url, provider}]}`; never a token, nor whether one is set |

The burnup never comes from `get_board`, which saves a snapshot and records a view. A card links to the
document or the board it describes. The same route serves the editor, for the team it borrows.

*Amended 2026-12-29:* the burnup's unit is the one the board opens in, so `projects.progress_unit` counts, and its
`days` are only those within the sprint: the board saves one at every view, after the sprint's end too. The test
report's counts are its scenarios', in the finalized revision when there is one, which is what staff open; one not
run yet counts as not passed.

### Custom assignments

- **The type** is `custom`, added to the three allowlists. A custom assignment is created as a draft; it cannot
  be published until its form has a published version; its type cannot be changed afterwards. Deleting it
  deletes its form and the answers (the foreign key).
- **Creating:** "Custom form" is a fourth choice in the create dialog. Creating goes to
  `/app/forms/assignment/:assignmentId`, which shows the starting points.
- **Filled in by** each student, or one per team, chosen in the editor's head until the form is first
  published. No `answered_by`, no note for the team, no From GrepThink.
- **A place** is where one submission goes. *Each student:* one per team the student is on in the class, with
  the teammates as the people of a "for each team member" question; a student on no team has one place with no
  team, where those questions are not asked. *One per team:* one per team the student is on, shared by its
  members, with every member as its people; a student on no team has none, and the page says to join a team.
- **Submitting** sends every answer of the place at once; what is left out is cleared. Every required question
  must be answered, for every person where it is asked for each. Resubmitting is allowed while the window is
  open; `submitted_at` keeps the first time, so "late" stays "first submitted after the deadline".
- **The student's page** is `AssignmentDetail` with the form as the mockup's preview draws it, and the usual
  window notice. The list shows one row per place, as it does for a TSR.
- **The instructor's page**, `/app/modules/custom/:assignmentId`: one row per submission (student or team),
  opening to its answers, and who has not submitted. Totals count students, not TAs.
- **Everywhere a type is branched on** gets an explicit `custom` case, so nothing falls through to the TSR:
  `my-submissions`, the instructor's stats, the student and instructor lists, the dashboard, the schedule's
  links, the breadcrumbs and `DETAIL_PAGES`. A custom assignment is not added to `REMINDED_TYPES`: the
  reminder's last branch means "interest form". Chat reminders and the schedule already carry every type.

### Tests

- **Backend** (`tests/fake_supabase.py`): draft and publish validation against the handoff's sample cases;
  publish twice, publish after a failed second write, discard; the stale `rev`; the changes and "earlier
  version" rule for each kind of edit; every row of "Who may", with the refusals; a student-facing response
  holding no guideline, `answered_by` or answer of another; evidence with attendance withheld; a custom
  submission's order of checks, the window pinned with `deadlines.now_utc`; a read budget
  (`FakeSupabase.executes`) on the review form, the evidence and the submissions reads.
- **Against DEV**, in a transaction that rolls back, since the double enforces nothing: the migration's
  constraints (one review form per class, the `use` and `assignment_id` pairing, the size CHECK), the cascades,
  and an upsert on the derived id.
- **Frontend:** the model (groups, runs, move, drop, changes, errors, outline, the four marks) as pure tests on
  the same sample cases; the kit additions' own tests; the editor by role and label (open, edit, move by
  keyboard, add, delete and undo, publish with errors, an edit that touches answers); the autosave with fake
  timers; the review page for each viewer role; the custom form's submit.
- One test reads the web client's and the server's messages for the same invalid blocks and fails if they
  differ.

## Decisions to check

Made while writing this, each the maintainer's to change:

1. **Where students read "How you'll be reviewed":** a new page, `/app/review-guide`, linked from a card on
   the team's page. Students have no final review page today.
2. **Attendance evidence is withheld from the Review TA** and other TAs, because attendance is today the
   instructor's and the Meeting TA's. The mockup shows it to the Review TA. Widening it is one line, and a
   decision about who reads attendance.
3. **The instructor can answer as any role** on a review, through "Fill in as", because they can today.
4. **Other class TAs read a team's form and answers**, as they read its notes and scores today.
5. **From GrepThink is for review forms only.** In an assignment it would need a student's rights checked
   source by source.
6. **Custom submissions are read by the instructor only**, and get no reminder email, in this build.
7. **Publishing a custom assignment from the editor** instead of sending the instructor to the assignment.
8. **A class with no published form keeps today's worksheet**, and its old notes are never migrated.
9. **`required` does not block saving a review.**

## Left to the builder

- The exact SQL of the migration and its preflight, within the schema above.
- How `forms` controllers share the review context with `app/tas` (an exported name, as `app/scrum` exports
  its helpers).
- The ids of the two templates the mockup invented, and the wording of each start's `about`.
- Component boundaries inside `features/forms/`, within the plan's file map.
- The save bar's wording on the review page, following the one it has.
- What the evidence cards say in words for each state, following the mockup's lines.

## Amendment, 2026-12-29: the description template of Create Project

The maintainer, 2026-12-29: "Can we let the instructor edit the template for Create Project as well?", with the
page's Project Description section: four prompts ("What problem are you solving?", "Project Goals", "What you'll
be working on", "Tech Stack"), a Template and Markdown switch, and a clear button.

### What exists today

- The four prompts are fixed in the web client (`components/CreateProject/DescriptionEditor.tsx`). They have no
  labels, only placeholders.
- **A project's description is one Markdown text** (`projects.description`). In Template mode the browser writes
  it from the four answers under fixed headings (`utils/projectDescriptionTemplate.ts`: "Project Overview", then
  "Problem Statement", "Project Goals", "Scope of Work", "Tech Stack"), with a `{{token}}` where a prompt was left
  empty. Switching from Markdown back to Template reads the text again by those headings, and warns when
  something would not fit.
- The server stores the text it is sent and knows nothing about the prompts. The project page, the edit dialog
  (a plain Markdown box), search and the public showcase all read `projects.description`.

### The design

**A third use of a form, `project_description`: one per class, the prompts of Create Project's Template mode.**
The instructor builds it in the same editor and publishes it. The description stays one Markdown text, written in
the browser from the answers, so everything that reads a description keeps working and no project that exists is
touched.

| Block | While writing | In the description |
| --- | --- | --- |
| Section | its title and introduction | `### <title>`, then the introduction |
| Short answer, Long answer | the question as the label, the placeholder inside, the guidelines under | `#### <question>`, then the answer |
| Choice | the same, as options | `#### <question>`, then the chosen labels, comma-separated |
| Text | shown | left out: it is advice to the author |

- **Only those kinds.** No Number and no From GrepThink. A question is asked once: no "for each team member", no
  "who answers", no note for the team. The draft and publish checks refuse the rest for this use.
- **An optional question left empty is left out** of the description, heading and all (today it leaves a
  `{{token}}`).
- **Required** is checked in the browser when Create Project is pressed, in both modes: in Markdown mode a
  required question must have text under its heading.
- **Markdown mode stays.** It opens with the template's headings, as today. Going back to Template reads the
  text by the template's headings and keeps the warning it has.
- **GrepThink's start, "Project description"**, is today's four prompts under today's headings, so a description
  written before this parses as it does now. Earlier forms of the same use, a blank form and a pasted outline
  are offered as for the other uses.
- **A class with no published template gets GrepThink's start**, from the same route and through the same code,
  so its Create Project asks what it asks today.
- **A new version changes only what Create Project asks from then on.** Nothing is stored per prompt, so there
  are no answers for an edit to touch: `FormOut.answers` is zero and the editor shows none of the "after answers"
  marks.

**Routes.** Authoring uses the routes that exist, with `use: "project_description"` (a second form for the class
is 409, as for the review form). One new read:

| Route | Who | What |
| --- | --- | --- |
| `GET /api/classes/{class_id}/project-template` | the instructor, anyone enrolled | `{template: {version: int \| null, title, blocks}}`: the published version's blocks, or GrepThink's start with `version: null` |

`POST /api/projects` does not change.

**Schema** (one migration, expand only): `forms_use_valid` gains the value; `forms_filled_in_by_valid` lets it be
null for this use; a unique index allows one such form per class.

**The editor** is at `/app/forms/project`, instructor only. For this use: the Add menu offers the four kinds
above; an open question's last line is Required alone; the rail has no team and no answer counts; the preview
shows the section as Create Project draws it, and under it the description those answers would make. Publishing
says: "From now on, new projects in this class are described with this template. Projects that exist keep their
description."

**Create Project** draws the published blocks with the form's reading components, inside the section it has, and
keeps its Template and Markdown switch and its clear button. The class instructor sees "Edit template" there,
and the same link beside the way into Create Project on the Projects page.

### Not in this amendment

Storing an answer per prompt, or comparing teams prompt by prompt. Checking the prompts on the server. A template
for the sponsor's details, the skills or "Looking for". Template mode in the edit dialog. Changing a project
that exists.

### Decisions to check

1. **The description stays one Markdown text, written in the browser.** The other way, an answer row per prompt,
   means every reader of a description changes. The headings are stable, so a text can still be read back by
   prompt later.
2. **Required is enforced in the browser only.** The server takes any description, as it does today.
3. **Students keep Markdown mode.**
4. **A class without a template moves to the same code path**, and so stops writing `{{token}}` for an empty
   prompt.
5. **No Number and no "for each team member"** in a description.
