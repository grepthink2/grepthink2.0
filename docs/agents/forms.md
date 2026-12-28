# Forms: blocks, versions and answers

Read this before changing anything under `backend/app/forms/`, or anything that reads or writes `forms`,
`form_versions`, `form_answers` or `form_submissions`. The design is
`docs/superpowers/specs/2026-12-28-form-builder-design.md`.

## What it is

A class instructor builds a form out of blocks: the class's **final review form** (one per class, staff answer
it for each team), or a **custom assignment**'s form (one per assignment, students or teams answer it). The five
review scores are not blocks: `final_review_scores` and its routes stay as they are.

| File (`backend/app/forms/`) | Holds |
| --- | --- |
| `blocks.py` | what a block is: the limits, a draft's check, publishing's check, normalising, comparing. No database |
| `values.py` | one answer's value against its block. No database |
| `answers.py` | the only code that touches `form_answers` and `form_submissions` |
| `templates.py` | GrepThink's own starting points |
| `controller.py`, `views.py`, `url.py`, `models.py` | the routes, in three marked regions: authoring, the review form in use, custom assignments |

Web client: `lib/api/forms.ts`, and the types under `// Forms` in `lib/api/types.ts`.

## Two levels of validation

- **A draft must be well-formed** (`blocks.parse_draft`): known kinds and fields, types and limits, unique ids, at
  most 60 blocks and 200,000 bytes. It may be incomplete, because the editor saves while its author types. A
  question keeps the settings of a kind it used to have (a Long answer with a `min`), so choosing that kind
  again brings them back. A `DraftError` names a place and a field, never what was typed: it reaches logs.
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

The thread that builds the editor fills this in.

## The review form in use

The thread that puts the review form on the team's review page fills this in.

## Custom assignments

The thread that builds custom assignments fills this in.
