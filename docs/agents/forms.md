# Forms: blocks, versions and answers

Read this before changing anything under `backend/app/forms/`, or anything that reads or writes `forms`,
`form_versions`, `form_answers` or `form_submissions`. The design is
`docs/superpowers/specs/2026-12-28-form-builder-design.md`.

## What it is

A class instructor builds a form out of blocks: the class's **final review form** (one per class, staff answer
it for each team), a **custom assignment**'s form (one per assignment, students or teams answer it), or the class's
**description template** (one per class, the prompts of Create Project; "The description template" below). The five
review scores are not blocks: `final_review_scores` and its routes stay as they are.

| File (`backend/app/forms/`) | Holds |
| --- | --- |
| `blocks.py` | what a block is: the limits, a draft's check, publishing's check, normalising, comparing. No database |
| `values.py` | one answer's value against its block. No database |
| `answers.py` | the only code that touches `form_answers` and `form_submissions` |
| `templates.py` | GrepThink's own starting points |
| `project_template.py` | what a class's Create Project asks |
| `controller.py`, `views.py`, `url.py`, `models.py` | the routes, in marked regions: authoring, the review form in use, custom assignments, the description template in use |

Web client: `lib/api/forms.ts`, and the types under `// Forms` in `lib/api/types.ts`.

## Two levels of validation

- **A draft must be well-formed** (`blocks.parse_draft`): known kinds and fields, types and limits, unique ids, at
  most 60 blocks and 200,000 bytes. It may be incomplete, because the editor saves while its author types. A
  question keeps the settings of a kind it used to have (a Long answer with a `min`), so choosing that kind
  again brings them back. A `DraftError` names a place and a field, never what was typed: it reaches logs.
- **Each use has its own kinds** (`blocks.KINDS_OF_USE`, and the web client's `KINDS_OF_USE`: change both), and its own
  rules in `_check_use`.
- **Publishing asks for the rest** (`blocks.publish_errors`): `[{block_id, field, message}]`, at most one per field.
  `blocks.normalise` then keeps each kind's own fields only, trims texts and drops blank options. The texts are
  `blocks.MESSAGES`; the web client says the same ones, so change both.

## Versions

- **A block's id never changes.** Answers are stored by it: a new id is a new question.
- **A version never changes once its form points at it.** Publishing writes the `form_versions` row, then moves
  `forms.published_version`. There is no transaction across the two, so `controller._freeze` replaces a row that
  is there already only while the draft is still at the publisher's `rev` and the row's `published_at` is still
  the one read. Keep both checks, and keep writing the row even when its blocks are the same: without them a
  slow publisher could rewrite a version in use.
- **Every write of the draft names the `rev` it started from** and is refused (409 `FORM_DRAFT_STALE`) when the
  stored one moved on. Discard takes it too (optional): send it, or another tab's save goes unseen. A new writer of `forms.draft` goes through `controller._write_draft`.
- The **title**, `team_page_on` and `filled_in_by` belong to the form, not to a version: a change of title shows
  at once on a published form. `filled_in_by` is settled by the first publish.
- **An answer is current** while its block is in the published version and has the same `blocks.shape_key` as in the
  version the answer was given under; otherwise it is *from an earlier version* (`answers.split_earlier`), shown
  read-only beside the block as it was asked. An edit never deletes or alters an answer.

## The answer store

- **`answers.py` is the only door to the two answer tables.** It checks nothing about the caller: the controller
  that calls it does.
- **An answer's id is derived** from what it answers: `uuid5(FORMS_NAMESPACE, "form|project|role|respondent|block|subject")`,
  empty for a null part. So one answer has one possible row, the upsert is on `id`, and no unique key has to cover
  columns that may be null (Postgres never conflicts on a null). Never change the namespace or the order of the
  parts: every stored answer would be orphaned.
- A cleared answer is a deleted row. Ask `values.is_empty` before `values.check_value`.
- A submission keeps its first `submitted_at`: that is what "late" is measured by.

## Who may

Authoring is the class instructor's only (`authz.require_class_instructor`), a class TA excluded. A form that does
not exist is 404, one of another instructor's class 403. A start copied from another form must be a form of a class
the caller created, else 404.

Events, logs and exceptions hold ids only: never a title, a question or an answer.

## The editor

`/app/forms/review` and `/app/forms/assignment/:assignmentId` (`frontend/src/features/forms/pages/FormBuilderPage.tsx`,
one lazy page), for the class instructor only: the route guard sends everyone else away before anything is asked for.

| File (`frontend/src/features/forms/`) | Holds |
| --- | --- |
| `hooks/useFormEntry.ts` | which form the address means, or what one can start from |
| `hooks/formDraftStore.ts`, `useFormDraft.ts` | the draft on screen, the server's `rev`, and every write of either |
| `components/edit/FormWorkspace.tsx` | one form: which block is open, the view, publishing, the leave guard |
| `components/edit/Editor.tsx`, `BlockEditor.tsx` | the form on its sheet, and the block that is open |
| `components/edit/Preview.tsx`, `StudentGuide.tsx` | the form as a reader gets it; "How you'll be reviewed" |

- **`FormDraftStore` owns saving.** It sends the whole draft 800 ms after the last change, with the `rev` it has. Saves,
  publishes and discards run one at a time, since each moves `rev`: send none past it. A component calls `setBlocks`
  and never the API.
- **A failed save keeps what is on screen**, and the next change or "Try again" sends all of it. **A stale one stops
  saving** until the form is loaded again: sending it with a newer `rev` would overwrite the other tab's work.
- **A save whose answer is lost is not somebody else's.** After a 409 the store reads the form again, and goes on only when
  the server holds exactly what was sent from here (`landed`). Anything else is stale.
- **Another class can be picked with no change of address**, so the page stays on its class while something is not saved,
  and asks. It does not ask when the pick also ends the reader's right to the page (a class they TA, "View class as
  student"): the route guard takes the page away, and the draft is sent once on the way out.
- **Publishing saves first**, and publishes only what was saved. An assignment's form goes out before the assignment;
  if only the first lands, "Try again" sends only the second.
- **An edit keeps the block's id.** A copy and a new block get one of their own (`newId`), options too. Undo and "Put it
  back" bring the block back with its old id, so its answers are its own again.
- **`openId` belongs to the page**, not to a block, because a block that moves into another Section is mounted again.
  Moving returns focus to the button that was pressed: change `focusNext` in `Editor.tsx` with a test.
- **The team it is shown with** is only for show: nothing of it is saved.
- The design's own sources (`Editor.jsx`, `Screen.jsx`, `Preview.jsx`) are in
  `docs/superpowers/handoffs/2026-12-28-form-builder-claude-design/design-answer/reference/`. The spec wins over them.

## The review form in use

| File (`backend/app/forms/`) | Holds |
| --- | --- |
| `review.py` | a team's published form with its answers, and saving them |
| `evidence.py` | what GrepThink holds about a team: one reader per source |
| `guide.py` | "How you'll be reviewed", what students read |
| `review_views.py`, `review_models.py` | their views and request models |

- **Who may.** The class instructor and any class TA read a team's form, every role's answers, and the evidence.
  The instructor answers as any role, the Meeting TA as `meeting_ta`, the Review TA as `review_ta`, another class TA
  as none. The guide is for the instructor and anyone enrolled.
- **The role names change at the edge.** `tas.controller.review_context` says who the caller is, on every request, as
  `home`, `review`, `instructor` or `ta`; `review.ROLE_OF` maps that to `viewer_role`. Never store `home` or
  `review` in an answer.
- **Current against earlier.** `answers` holds what still belongs to the published form. `earlier` holds the answers
  whose question has changed since (`answers.split_earlier`) and those about someone who left the team, each with
  the block as it was asked; `people` names everyone an answer is about. Reading rewrites nothing.
- **A save sends only what changed**, because three people fill in one review at once. It names the version on
  screen (409 `FORM_VERSION_CHANGED`), and every answer is checked before the first write: one refused, nothing
  saved. `required` is not enforced. There is no transaction: a publish that lands between that check and the
  write leaves an answer under the older version, and a database failure between the delete and the upsert leaves
  the cleared answers cleared and the rest unsaved (the caller gets the error and can send it all again).
- **Evidence must never** write (so not `scrum.controller.get_board`, which saves a snapshot and records a view),
  select a repository's `access_token`, or widen who reads attendance: it is the instructor's and the Meeting TA's,
  and anyone else gets `{"state": "withheld"}` without its being read. A test report's
  counts come from the revision that was handed in, the one staff open, else the head. The burnup follows the board: its sprint
  (`select_sprint`), its unit (`default_unit`, which knows `projects.progress_unit`) and only the days within the sprint,
  though the board goes on saving one at each view after it ends.
- **The guide is built from the published version only**, field by field: a section's title, a question and its note.
  Never add a block to it whole: guidelines, `answered_by` and placeholders are not for students. The switch
  (`team_page_on`) and the title are the form's own and act at once.

**On the page.** `FinalReviewDetail` asks for the team's form beside the review itself. While the class has none
published it draws the "Review notes" worksheet and saves it as it always did; with one, the form stands in its place,
the notes route is not called, and notes saved before are folded under the form ("Earlier notes"). A form that cannot
be read never holds up the scores, but the notes can then only be read: so the forms tables must be there before this
page ships.

| File (`frontend/src/features/forms/`) | Holds |
| --- | --- |
| `hooks/useReviewForm.ts` | what the server has, what is typed over it, and sending the difference |
| `hooks/useEvidence.ts` | the evidence a form's blocks show about one team: each source asked for once (the editor uses it too) |
| `components/review/ReviewForm.tsx` | the form on the page: "Fill in as", the paper, the way on when the form changed |
| `components/review/EarlierAnswers.tsx`, `EarlierNotes.tsx` | the two folded, read-only cards |
| `pages/ReviewGuidePage.tsx`, `components/review/ReviewGuideCard.tsx` | `/app/review-guide`, and the card on a team's page that leads to it |

- **The save bar's notes half reads the form** (`dirty`, `save`). It sends what differs from what was loaded, for every
  role it was typed as, at most 200 answers a request. "Save all" sends the scores first; answers refused after that stay
  typed and unsaved.
- **What was typed is kept apart from what was loaded** (`Held.typed`). A fresh read replaces only the second, and a value
  typed and put back is let go of then, so it cannot overwrite a colleague's newer answer.
- **A change of the form under the page** (409 `FORM_VERSION_CHANGED`, or an answer about someone who has left the team)
  offers "Reload the form". `reload()` puts back each typed value whose question still takes it (same `kind` and `asked`, a
  role that still answers, an option that still says the same, a Number on the same scale) and shows the text of the rest, to copy.
- **A save that was never answered may have landed**, so its answers count as changed until a later save or a reload settles
  them (`Held.unsure`).
- **Roles:** use `ApiReviewForm.viewer_role` for the form and the review's own `viewer_role` for the scores.

## Custom assignments

A fourth assignment type, `custom` (`assignments.assignment_type`), whose questions are its form. The type's own
rules live in `app/assignments/controller.py`; reading, submitting and the instructor's read in
`app/forms/submissions.py`, with routes of their own (`assignment_views.py`, `assignment_models.py`).

- **The type.** Created as a draft only; published only once its form has a published version; never changed to or
  from `custom` (all 400). A published form cannot be deleted or unpublished, so a published custom assignment
  always has one, and the student-facing reads still leave out one that does not. Deleting the assignment deletes
  its form, answers and submissions (foreign keys).
- **The lists** read `forms` in a query of their own, and only when the class has a custom assignment. Don't embed
  `forms` in the read of `assignments`: every class's list would then depend on the forms tables.
- **A place** is where one submission goes, `(form, team, student)`. *Each student:* one per team they are on in the
  class, its `people` the teammates; a student on no team has one with no team and nobody, where per-member questions
  are not asked. *One per team:* one per team, its `people` every member; a student on no team has none. Places follow
  the teams as they are now: someone who left a team loses its place, and what they submitted stays with the
  instructor.
- **Who may, in this order:** the assignment exists (404), is custom, is published (400), the caller is enrolled, is
  a student (to submit), is on the team named (403), and the window is open, last, so an outsider never learns
  its state. Then the version (409 `FORM_VERSION_CHANGED`), what does not fit (400), and required questions left
  empty (422, once per person). The instructor and TAs read the form with no place; only the instructor reads the
  submissions.
- **A submit is the whole place.** A current answer the body leaves out is deleted. Answers from an earlier version,
  and answers about someone no longer among the place's people, are `earlier`: kept, read-only, until the same
  question is answered again about the same person (the same derived id). Everything is checked before the
  first write; answers are written before the submission, so a submit that stopped half-way is repaired by sending
  it again.
- **What a student reads** is built from `READER_FIELDS`. A new block field reaches nobody until it is added there.
  Classmates are named by `profile_name`, never by email; the instructor's read falls back on the email.
- **Counts** (`custom_form_counts`) are of the class's `student` enrollments, or its teams with a student on them, as
  they are now. A student with two teams counts once there, and is in `not_submitted` once per team. One
  who submitted and then changed team still counts as submitted, and their new place is in `not_submitted`.
- **In the web client**, `features/app/assignmentKind.ts` decides what an assignment is. A row with no type is a TSR; a
  type this client does not know is `unknown`, which draws as a title and a due date and opens nothing. Never let
  either fall through to TSR code: switch on the kind, or ask for `'tsr'` by name.
- **The pages.** Creating one makes the draft and opens its editor (`/app/forms/assignment/:id`). A student fills it in at
  `/app/assignments/:id` (`components/fill/CustomFormFill`, a lazy chunk), where a TA reads it. The instructor reads
  the submissions at `/app/modules/custom/:id` (`pages/CustomResponsesPage`), and is sent there from the student's address.
- **A row in the student's list is a place:** one per team, or one with no team. It is submitted when `my-submissions`'
  `custom` has its assignment and team, and it opens the form on that team (`projectId` in the link's state). With
  no state the form opens on the first place not yet submitted. A TA has one row, to read.
- **Typed answers are kept until submitted** (there is no draft on the server). Leaving or changing team asks first; a
  new version, people who changed, or (one per team) a teammate's submit since the page was read, asks for a reload, which keeps what `refit` says still fits and shows the rest to copy.
- **No reminder email.** `custom` stays out of `REMINDED_TYPES` (`app/outbox/reminders.py`): the last branch there
  means "interest form", and would tell a student to rank projects.

## The description template

The third use, `project_description`: what Create Project's Template mode asks in a class, one form per class. Its
instructor edits it at `/app/forms/project`.

- **The server never sees an answer.** It stores and serves the prompts (`project_template.py`,
  `GET /api/classes/{class_id}/project-template`, for the instructor and anyone enrolled). The browser writes the
  project's description, one Markdown text, from what is typed, and `POST /api/projects` takes that text as it always
  did. So nothing of this use is in `form_answers` or `form_submissions`, `FormOut.answers` is zero, an edit touches
  nobody's answers, and `required` is checked in the browser only.
- **Its blocks** are Section, Short answer, Long answer, Choice and Text; a question is asked once, with no
  `answered_by` and no `team_note_md`. A draft with anything else is malformed.
- **A class with none published gets GrepThink's start** from the same route, with `version` null. A draft is never
  served. What is served is built from `project_template._FIELDS`: a new block field reaches nobody until it is there.
- **The start's headings must not change** (`templates._PROJECT_DESCRIPTION`: `Project Overview`, `Problem Statement`,
  `Project Goals`, `Scope of Work`, `Tech Stack`). Descriptions written before this use existed have them, and Template
  mode finds an answer by its heading.
- **The description's shape** (`features/forms/model/describe.ts`): `### <title>` and the introduction for a Section,
  `#### <question>` and the answer for a question, a blank line between each. A Choice writes its labels, joined by
  `, `. A Text and an unanswered question write nothing, and nothing answered is an empty description. `describe`
  writes it; `readBack` reads it, and says with `fits` whether every word has a prompt to go to. When `fits` is false,
  going to Template mode asks first: never drop typed text without that dialog.
- **What is typed outlives the template** (`features/app/hooks/`): `useProjectTemplate` reads a class's template once
  while the page is open, so one published meanwhile changes nothing under the student. `useProjectDescription` holds
  what was typed: picking another class puts it in the new prompts if it fits, else keeps it whole as Markdown, and a
  template that did not load leaves Markdown mode with a way to try again.
- **One component draws the prompts**, `components/describe/DescriptionPrompts`, in Create Project and in the
  builder's Preview. Create Project loads it lazily.
