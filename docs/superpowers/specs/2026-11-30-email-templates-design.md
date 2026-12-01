# Email templates: one family, in code, shown in the Design System

Status: draft for the maintainer's approval. The brief is `design/uploads/2026-11-19-email-templates/README.md`
(merged in #338); section numbers written "brief §n" point into it. The brief was written for a Claude Design
round. This spec does that round in code instead: the parts and the thirteen emails become templates in a
backend module, and the Design System artifact shows them as cards rendered from those same templates. The
backend's senders move onto the templates in the same pull request (the maintainer's answer, 2026-11-30).

## 1. Why

The brief's §1 holds: every email is HTML hand-written inside a Python string, in four widths, with no logo,
no brand colour, no button, no preheader and no footer. Deadline reminders and message digests are next and
have no frame to join. Supabase's four emails live only in two dashboards. And since 2026-11-24 the Design
System is built from code (`docs/superpowers/specs/2026-11-19-design-system-from-code-design.md`), so a design
that lives in `design/` would never reach it: `design/` is frozen.

## 2. What we are building

### Goals

- One email family in `backend/app/emails/`: the layout and the parts of brief §8, and the thirteen emails of
  brief §4, each an HTML template and a plain-text template, under the rules of brief §3.
- Sample data for every email that covers brief §5's stress cases, kept beside the templates.
- Supabase's four emails (brief §4, 8 to 11) generated from the same parts into `supabase/email-templates/`,
  for the maintainer to paste into each dashboard.
- An **Email** group in the Design System artifact: one card per email and one for the parts, each a static
  preview rendered from the templates with the sample data, and an Email section in the brand book.
- `design:build` and `design:check` learning about those cards.
- Every email the backend sends today rendered by the module: the three outbox kinds (`class_invite`,
  `custom_invite`, `document_finalized`) and the three direct senders (school email code, contact, issue report),
  with the payload gains section 5.5 lists (section 10).

### Non-goals

- Building the reminder and digest kinds (12, 13). They are designed, rendered and previewed here, with the
  data each needs written down (section 9), and no producer, schedule or `Kind` is filed.
- BIMI. The square inbox mark is left until the maintainer decides on BIMI (section 7, ⚑ 13).
- Applying the Supabase templates to PROD. The maintainer pastes them (section 5.7).
- Restyling `/unsubscribe` (section 8, question 8).
- Any `design/` file: no `emails/` at the design root, no `_ds_manifest.json` entry, no `PORTING.md` row.

### Anti-goals

- A heavy email. No band, card, border, shadow, background image or web font, one small image, and HTML a
  fraction of Gmail's 102 KB clip (section 5.3, "Weight").
- A template that looks right in Apple Mail and broken in Gmail, which is most readers. Classic Outlook must be
  readable and in order, with square corners and its own font, not identical.
- A colour, size or spacing written as a number that is not a token's value.
- A link that changes something when it is opened, or anything that tracks the reader.
- A preview card that shows something the backend would not send: the cards render the real templates.

## 3. Constraints found

- **The frontend CI job has no Python.** `.github/workflows/test.yml` runs `design:build` and `design:check`
  under Node only. The cards cannot call the backend's renderer at build time, so the renders are committed
  (section 4.2).
- **The page lists cards from folders too.** The format (design-system spec, section 8) lists components from
  the bundle header, "then from each `components/<Name>/` folder that has a guide or a preview". A card that
  is not a bundle export can exist; `design:check` refuses it today ("`components/<entry>/` is not in the
  bundle header").
- **Card groups come from the `@dsCard` marker,** not the index: the live `design-system.json` lists only the
  asset groups `Other` and `notes`, and the kit's four groups appear on the page all the same.
  `PREVIEW_GROUPS` (`scripts/design-system/previews.mjs`) allows `Primitives`, `Display`, `Feedback`,
  `Navigation`.
- **A preview may not hold an `<iframe>`,** so an email cannot sit in the card as its own document. Its
  `<style>` block would leak into the card's page.
- **Outbox payloads are stored at enqueue.** A row queued before a deploy renders with the new code, so every
  key a payload gains must be optional in the renderer.
- **Supabase's link form is not settled by the code.** `AuthConfirm.tsx` handles a `token_hash` link
  (`/auth/confirm?token_hash={{ .TokenHash }}&type=…`), and `ChangeEmailModal.tsx` sends an email change to
  `/auth/callback?source=email-change`, where the default `{{ .ConfirmationURL }}` lands
  (`2026-10-05-login-email-change-design.md`). Only the dashboards say which form each template uses, so the new
  templates keep whatever link each one uses now, read from DEV (section 5.7).
- **Email 8 may be unused.** `SignUp.tsx` expects a session straight after `signUp`, which Supabase returns only
  while email confirmation is off (`AUTH.md`). The DEV read says whether it is on; template 8 is made either way,
  so turning confirmation on later needs no design work.
- **Emails 10 and 11 are one Supabase template.** GoTrue has one "Change email address" template; under secure
  email change it sends that template to both addresses, and nothing in its data says which one is reading.
- **`--gt-text-link` is `--gt-blue-600` now** (`#1B57D6`, 6.2:1), so brief §3's link rule is the link token.
- **Tokens with no email equivalent:** no letter-spacing token. Section 5.3 says how the gap is filled without a
  raw value. The `--gt-dark-*` tokens are `rgba()` values whose contrast is measured on `--gt-dark-surface`, so
  the dark page must be that surface.
- **Logo:** `frontend/src/assets/grepthink-mark.svg` is the mascot alone (viewBox 304 × 407, `#006837` with
  `#fff` details); `grepthink l logo.svg` adds the wordmark (1920 × 540). `rsvg-convert` is on the maintainer's
  machine.
- **The kit's large Button** is 48px tall with 32px side padding and 16px type (`Button.scss`, `.gt-button--lg`),
  and 44px is its floor on touch screens. The email's button takes those numbers.
- **The brief's unmarked decisions are the maintainer's.** Two are changed here on the maintainer's later
  instruction that the emails be extremely modern and lightweight (2026-11-30): §2.1's white card on the grey
  canvas becomes a white page with no card, and §2.3's green band (a ⚑) is not taken. §2.5's URL under the
  button stays.
- **Settings has no URL.** `/app/settings` redirects to Home; `openSettings('email')` opens the modal from code.

## 4. Approaches

### 4.1 How the templates are written

1. **Jinja2 templates (picked).** One `.html` and one `.txt` file per email, a base layout each extends, and the
   parts as macros. Autoescape on for HTML, off for text. Reads like the brief's own notation
   (`{{ class_name }}`), keeps markup out of Python strings (brief §1's complaint), and the same engine
   renders Supabase's templates by passing their Go placeholders in as plain values. Cost: one small pure-Python
   dependency (`jinja2`, with `markupsafe`), pinned in `requirements.txt`.
2. **Python builder functions** that return HTML through `html.escape`, as today but with shared helpers. No new
   dependency, but the markup stays inside strings, which is what made today's emails drift.
3. **React Email or MJML** compiled by Node. Rejected: the backend renders at send time on Vercel's Python
   runtime, which has no Node.

### 4.2 How the cards get their renders

1. **Committed renders (picked).** A backend command renders every email and every sample case to
   `frontend/design-system/emails/`; a backend test fails when the committed files differ from a fresh
   render. `design:build` reads those files under Node. The renders double as snapshots a reviewer can diff.
2. **Python inside `design:build`.** Rejected: the frontend CI job and the publish steps would need the backend's
   venv.
3. **A Node port of the templates** (Nunjucks reads Jinja syntax). Rejected: two renderers that can disagree.

## 5. The design

### 5.1 Where the files go (replaces brief §10)

| Path | What |
| --- | --- |
| `backend/app/emails/` | the module: `render.py`, `tokens.py`, `sanitize.py`, `catalog.py`, `previews.py`, `templates/`, `samples.json` |
| `backend/tests/emails/` | its tests |
| `frontend/design-system/emails/` | committed renders: `<email>/<case>.html`, `<email>/<case>.txt`, `index.json` (generated) |
| `frontend/scripts/design-system/emails.mjs` | turns the renders into cards |
| `frontend/public/email/` | the mark PNG (served at `https://www.grepthink2.com/email/…`) |
| `supabase/email-templates/` | `confirm-signup.html`, `reset-password.html`, `change-email.html` (generated), and a `README.md` with each subject and where to paste it |
| `frontend/design-system/README.md` | the brand book's new Email section |
| `docs/agents/backend.md`, `docs/agents/frontend.md` | how to add an email; what a sync owns |

Nothing under `design/`. The brief's `NOTES.md` and handoff README are this spec.

### 5.2 The module, `backend/app/emails/`

- **`render.py`**: `render_email(name, data, *, recipient_email=None, unsubscribe_url=None) -> Rendered`.
  Adds `app_url` (`frontend_url()`), `image_url` (the canonical host, a constant, never `frontend_url()`: a
  preview deploy's URL would break images in mail that outlives it), and the footer's values. Subject and
  preheader are blocks of the email's `.txt` template, which is not autoescaped: a subject is a header, so
  "CSE 115A & B" must reach it as typed, and the HTML template receives both as values and escapes them into
  `<title>` and the preheader. Both are collapsed to one line (a class name is typed by a person, and a line
  break in a subject is a header injection). The environment uses `StrictUndefined`, so a missing required key
  raises (a bug, which fails the outbox row as today); a template tests an optional key before using it. The
  sanitizer's output is the only value passed as safe markup.
- **`templates/`**: `_layout.html`, `_layout.txt`, `_parts.html` (macros: `button`, `secondary_button`,
  `link`, `code`, `access_code`, `facts`, `item_row`, `note`, `divider`, `footer`), `_parts.txt`, then one
  `<name>.html` and `<name>.txt` per email: `class_invite_new`, `class_invite_member`, `custom_invite`,
  `document_finalized`, `school_email_code`, `contact_message`, `issue_report`, `deadline_reminder`,
  `message_digest`, and `supabase_confirm_signup`, `supabase_reset_password`, `supabase_change_email`.
- **`tokens.py`**: every value the templates use, as `{token name: literal}` (`"gt-green-500": "#018156"`), and
  `LAYOUT` for the few structural numbers that are not tokens (the 560px column, the mark's 32px, the button's
  48px height from the kit's large Button, the initials' 32px, the facts label column's 35%). Templates read `tok["gt-green-500"]`; a literal in a template is
  refused by a test (below).
- **`sanitize.py`**: an allowlist pass over the custom-invite composer's HTML with `html.parser` (no new
  dependency): `p div br ul ol li strong b em i u a span`, `href` only for `https:`, `http:` and `mailto:`,
  every other attribute dropped, tags balanced. It also converts the composer's two token spans
  (`<span data-token="SIGNUP_LINK|ACCESS_CODE" data-value="…">`, `InviteModal.tsx`), reading `data-token` and
  `data-value` before the attributes go (section 5.5, email 3). It replaces `wrap_editor_html_for_email` and
  `normalize_editor_html_for_email`, which are deleted (section 10).
- **`catalog.py`**: one entry per email: name, kind (`outbox` / `direct` / `supabase`), category, who gets it
  and when (one sentence, which the card's guide prints), required and optional keys, and the reason line the
  footer prints.
- **`samples.json`**: for each email, named cases (`"default"`, `"long-class-name"`, …) with a value for every
  key, covering brief §5 (section 5.5 lists them). Invented names and `example.edu` addresses.
- **`previews.py`**: `python -m app.emails.previews --write` renders every case of every email to
  `frontend/design-system/emails/`, writes `index.json` (per email: title, group, who and when, subject and
  preheader per case, the data keys), and writes the three Supabase files. Without `--write` it compares and
  exits 1 on a difference.

**Tests** (`backend/tests/emails/`):

- every literal in `tokens.py` equals its token in `frontend/src/styles/tokens/*.css`, following `var()`
  aliases;
- no colour (`#…`, `rgb(…)`, `rgba(…)`) appears in a template file, and every colour in every rendered sample
  is a `tokens.py` value;
- weight: every sample is under 20 KB of HTML, and the layout with an empty body under 5 KB; one `<style>`
  block under 1 KB; at most one `<img>`; no conditional comment (`<!--[if`), VML, `background` image or
  `@font-face`; layout tables nest two deep at most; the mark PNG is under 4 KB;
- the subject: a class name holding `&` and a line break gives a one-line subject with a literal `&`, and an
  escaped `<title>`;
- the committed renders and Supabase files equal a fresh render;
- per sample: one `<h1>`; `lang="en"`; `<title>` equals the subject; every layout `<table>` has
  `role="presentation"`; every `<img>` has `width`, `height` and `alt`; no `<script>`, `<form>`, `<iframe>`,
  `<svg>`, `position`, `display:flex`/`grid`, `var(`; every link `https:` or `mailto:` (the samples use an
  `https` app URL); no tracking parameter (`utm_`); no raw Cf or Cc character (the preheader filler is
  written as entities);
- the text version holds every URL of the HTML version, each on a line of its own;
- escaping: a sample whose values hold `<script>`, `"` and `{{ }}` renders them as text;
- the sanitizer: allowed tags kept, `javascript:` links and `on*` attributes and `<style>` dropped, tokens
  converted, unbalanced input balanced;
- the initials colour equals `hashColor` for the vectors the frontend's avatar test pins.

### 5.3 The layout and the parts

The look is a plain white page: a small mark and the name, the message in the reader's own font size, one
button, and a footer in fine print. Nothing frames the message. All values below are token literals unless
marked LAYOUT. Weights 400 and 600 only.

| Part | Values |
| --- | --- |
| Document | `<!doctype html>`, `lang="en"`, `<meta name="color-scheme" content="light dark">` and `supported-color-schemes`, `<title>` = subject. One `<style>` block holding only the dark rules and one phone rule. No conditional comments, VML or ghost tables: the column's `width="560"` attribute is what classic Outlook reads, and `max-width:560px; width:100%` what the others read |
| Preheader | hidden `div` (`display:none; max-height:0; overflow:hidden; mso-hide:all`), then filler written as `&#847;&zwnj;&nbsp;` entities so body text stays out of the inbox row, only as much as fills the row (under 1 KB) |
| Page | `--gt-surface` `#FFFFFF`, edge to edge: no canvas, card, border or shadow. One centred column, 560px at most (LAYOUT) and fluid below it; padding `--gt-space-xl` 32px top and bottom and `--gt-space-lg` 24px at the sides, at every width |
| Brand row | the mark, 32 × 32 (LAYOUT), then "GrepThink" as text: `--gt-text-body-lg` 16px / 600 / `--gt-text-primary`, `--gt-space-sm` 8px from the mark, both on one line (`vertical-align:middle`, no table). `--gt-space-xl` 32px under it. The mark is decoration (`alt=""`): the name is the text, so nothing is lost with images off |
| Type | sans stack of brief §3 with `Arial` named, Poppins named but never loaded: a Google Fonts link or `@font-face` would make a third-party request each time the email is opened, which the no-tracking rule forbids, so Poppins shows only where it is installed and the design is drawn for Arial and Roboto; `<h1>` `--gt-text-h2` 24px / `--gt-leading-snug` 1.4 / 600 / `--gt-text-primary` `#303030`; body `--gt-text-body-lg` 16px / `--gt-leading-normal` 1.5 / `--gt-text-primary`; secondary lines `--gt-text-secondary` `#424242`; fine print `--gt-text-body` 14px `--gt-text-tertiary` `#616161`; paragraph gap `--gt-space-md` 16px |
| Link | `--gt-text-link` `#1B57D6`, underlined; long URLs `word-break:break-all` |
| Button | a table cell: `--gt-primary` `#018156`, label `--gt-text-inverse` white, 16px / 600; 48px tall and 32px at the sides (LAYOUT, the kit's large Button); radius `--gt-radius-sm` 7px (square in classic Outlook); at its own width, left-aligned, and full width under 480px through the `<style>` block. `--gt-space-lg` 24px above it. Under it, one line of fine print: "Or open this link:" and the URL as a link |
| Secondary button | the same cell on `--gt-surface` with 1px `--gt-border-control` `#858585`, label `--gt-green-700` `#016547` |
| Code (verification) | Fira Code stack with `Consolas, 'Courier New'` named; `--gt-text-h1` 32px / 600 / `--gt-text-primary`; letter spacing `--gt-space-xs` 4px (a spacing token, the closest honest value); on `--gt-surface-sunken` `#EEEEEE`, no border, radius `--gt-radius-sm`, padding `--gt-space-md` × `--gt-space-lg`; plain text in a table cell, so a long press selects only the code |
| Access code | the same stack at 16px / 600 on `--gt-surface-sunken`, padding `--gt-space-xs` × `--gt-space-sm`, radius `--gt-radius-sm`, inline |
| Facts | a two-column table with no rules: label 14px tertiary 400 at 35% (LAYOUT), value 16px primary; rows `--gt-space-sm` 8px apart; a value wraps, never widens the column |
| Item row | the title 16px/600, a meta line 14px secondary, and a trailing text link ("Open", "Reply") named for screen readers ("Reply to Team Falcon"). A conversation's row leads with a 32px circle (LAYOUT) of initials in white on the `--gt-avatar-*` slot `hashColor` picks, or `#` for a channel; an assignment's row has no mark, its date being the meta line. Rows separated by 1px `--gt-border-subtle` |
| Note | a 4px (`--gt-space-xs`) left rule and `--gt-space-md` of padding beside it, no fill; the rule `--gt-primary` for information, `--gt-warning` `#B26A00` with a bold "Late window" label for a late window, so colour never carries it alone |
| Divider | 1px `--gt-border-subtle` `#E0E0E0`, `--gt-space-lg` above and below |
| Footer | after a divider, 12px `--gt-text-caption` / 1.5 / `--gt-text-tertiary` (6.2:1 on white). Transactional: why it came ("You got this because …"), "Sent to {recipient_email}", "Questions? Contact us" → `/contact`. Category: the same, plus "Turn off {category label}" → `{unsubscribe_url}` and "Email settings" → `/app/settings/email` |

**Weight.** An email is one outer table that centres the column and one row per part; a part that needs columns
(facts, an item row, the button) is one table inside it, never deeper. The only image is the mark. A typical
email is 6 to 10 KB of HTML, against Gmail's 102 KB clip; the tests hold every sample under 20 KB (section 5.2).

**Dark mode.** Light is the design. Then:

- *Apple Mail and iOS Mail* honour `prefers-color-scheme`. The `<style>` block's dark rules: page
  `--gt-dark-surface` `#14291F`, text `--gt-dark-text` `#F4F7F5`, secondary and fine print
  `--gt-dark-text-muted`, links `--gt-dark-link` (`--gt-blue-300`), hairlines `--gt-dark-hairline`, code and
  access code on `--gt-dark-fill`. The button keeps `--gt-green-500` (white on it is 4.91:1 in both schemes).
- *Gmail's apps* darken a white page and lighten its text themselves, and leave a mid-dark solid alone: the
  button stays green, and the mark carries its own green tile, so it reads on any background. No text is
  lighter than `--gt-gray-600`, so nothing inverts to nothing.
- *Outlook* inverts in part; the same choices cover it.

### 5.4 Images

One file: `frontend/public/email/mark@2x.png`, 64 × 64, shown at 32 × 32: a `--gt-green-500` square with
`--gt-radius-sm` corners (transparent outside them) and the mascot of `grepthink-mark.svg` centred on it, its
body white and its details the tile's green so they read as cut-outs. `python -m app.emails.logo` writes a
recoloured SVG and runs `rsvg-convert`, so a new mark is one command. Because the tile is opaque, no client's
dark mode can put the mascot on a background it cannot be read on. It is the artwork a BIMI mark would use, if
the maintainer takes that up later.

### 5.5 The emails

Copy below is final unless the maintainer changes it; the templates hold it. "Footer" is the reason line.
Every deadline is written in the school's zone, named ("Thursday, Oct 9, 11:59 PM PT"). New keys are optional.

**1. Class invite, new to GrepThink** (outbox `class_invite`, `registered: false`)
- Subject: `Join {class_name}` · Preheader: `{instructor} invited you to {class_name} on GrepThink. Create your account to join your team.`
- Body: h1 "Join {class_name}"; "{instructor} invited you to {class_name} on GrepThink, where your team plans
  its sprints, submits TSRs and meets with its TA."; facts Class, Term, School, Instructor (rows without a value
  left out); button "Create your account" → `/studentsignup`; "Then join the class with this access code:"
  and the access code; fine print "Not expecting this? Ignore this email. Nothing happens unless you sign up."
- Footer: "You got this because {instructor} added {recipient_email} to the roster of {class_name}."
- Data: `class_name`, `course_code`, `instructor_name`, `registered`; gains `term_label` ("Fall 2026", from
  `classes.term` and `classes.year`) and `school_name` (`institutions.name`).
- Cases: default; a 60-character class name; no instructor name ("Your instructor"); no term or school.

**2. Class invite, has an account** (outbox `class_invite`, `registered: true`)
- Subject: `You've been added to {class_name}` · Preheader: `{instructor} added you. It's in your class list the next time you sign in.`
- Body: h1 "You've been added to {class_name}"; that sentence; facts; button "Open {class_name}" →
  `/app/home` (no class URL exists; signed out, `ProtectedRoute` sends the reader through `/login` and back; section 8, question 7); no access code (question 4).
- Cases: default; long class name; no instructor name.

**3. Custom invite** (outbox `custom_invite`)
- Subject: the instructor's · Preheader: the first 90 characters of the instructor's text, cut at a word.
- Body: a context line above the message, 14px secondary: "From {instructor} about {class_name}" (left out
  while the payload lacks both); h1 the subject; the instructor's HTML through the sanitizer at the layout's
  body size, not restyled further. The first sign-up token becomes the primary button in place ("Create your
  account", with its URL under it), splitting its paragraph if it sat inside one; later sign-up tokens become
  links that show their URL. An access-code token becomes the access code part. With no sign-up token, a join
  block follows the message: a divider, "New to GrepThink? Create your account, then join with this access
  code." (button and code), and "Already have an account? Sign in, choose Join a class and enter the code."
  The join block needs `course_code`, so a row queued before the deploy, which lacks it, goes without one.
  A sign-up token links to `{app_url}/studentsignup` whatever origin the composer recorded in `data-value` (an
  instructor composing on a preview deploy would otherwise send its address); an access-code token shows the
  value it recorded, which is what the instructor saw. CC and BCC as today.
- Footer: "You got this because {instructor} invited {recipient_email} to {class_name}." (or "…because an
  instructor invited {recipient_email} to a class on GrepThink." without the gains)
- Data gains: `class_name`, `course_code`, `instructor_name`.
- Cases: a short message; a long one with a list, a link and both tokens; a message without the sign-up token.

**4. Document finalized** (outbox `document_finalized`)
- Subject: `{team} finalized {document_title}` · Preheader: `{class_name} · finalized by {finalizer} on {date}. Read it before your next meeting.`
- Body: h1 the subject; "{finalizer} finalized it {when}."; facts Team, Class, Document (the kind's title from
  `app/documents/kinds.py`: Sprint report, Release summary, Test plan and report), Finalized; button "Read {document_title}" →
  `/app/projects/{project_id}/documents/{document_id}`.
- Footer: "You got this because you're {team}'s {Meeting TA | Review TA} in {class_name}."
- Data: `project_name`, `document_title`, `link`; gains `class_name`, `document_kind`, `finalizer_name`,
  `finalized_at` (the instant) with `timezone` (the school's zone, in which the renderer formats it), and
  `recipient_role` (per row).
- Cases: a sprint report; a release summary; a test plan and report; a long team name with a 100-character
  title.

**5. School email code** (sent at once)
- Subject: `{code} is your school email code` (question 3) · Preheader: `Enter it in GrepThink to verify {email}. It expires in 10 minutes.`
- Body: h1 "Verify your school email"; "Enter this code in GrepThink to confirm {email}."; the code; "It
  expires in 10 minutes."; fine print "Didn't ask for this? Ignore it. Nothing changes."
- Footer: "You got this because someone entered {email} as a school email on GrepThink." No button.
- Cases: the code; the card shows it at 200% text size.

**6. Contact message** (sent at once, to the maintainers; Reply-To the writer)
- Subject: `Contact: {name}` · Preheader: the first 90 characters of the message.
- Body: h1 "Contact message from {name}"; facts Name, Email (mailto link); the message in a note, line breaks
  kept; "Reply to this email to answer {name}."
- Footer: "Sent from the Contact page, {app_url}/contact." No button.
- Cases: default; a long message with an unbroken URL.

**7. Issue report** (sent at once, to the maintainers; Reply-To the reporter)
- Subject: `Issue #{n}: {title}`, or `Issue (not filed): {title}` · Preheader: `From @{login}. {first words of the description}`
- Body: h1 the title; facts GitHub user (→ `https://github.com/{login}`), Email, Issue; the description in a
  note; button "Open issue #{n}" → the issue. Not filed: no button, and a warning note "GitHub didn't take this
  report. File it by hand." "Reply to this email to answer the reporter."
- Cases: filed; not filed; a long description.

**8 to 11. Supabase** (section 5.7)
- 8 Confirm sign-up. Subject `Confirm your email` · h1 the same · "Confirm {{ .Email }} to finish creating your
  GrepThink account." · button "Confirm your email".
- 9 Reset password. Subject `Reset your password` · button "Choose a new password" · fine print "Didn't ask?
  Your password hasn't changed."
- 10 and 11, one template. Subject `Confirm your email change` · h1 the same · "Your GrepThink login is changing
  from {{ .Email }} to {{ .NewEmail }}. Confirm it from this address. If you turned on secure email change, we
  sent this to both addresses, and both must confirm." · button "Confirm the change" · fine print "Didn't ask?
  Ignore this email and your login stays {{ .Email }}."
- Footer: transactional, "Sent to {{ .Email }}" (`{{ .NewEmail }}` cannot be told apart, so 10/11 say "Sent
  about {{ .Email }}"), the contact link on `{{ .SiteURL }}/contact`.

**12. Deadline reminder** (outbox, category `reminders`; designed, not built)
- One item. Subject `{title} closes {when}` ("TSR 3 closes tonight") · Preheader `{class_name} · {team}. Closes {due_at}.`
  Body: h1 the subject; "{class_name} · {team}"; facts Closes; button "Open {title}" → `/app/assignments/{id}`.
- Late window. Subject `Late submissions for {title} close {late_when}` · a "Late window" note: "{title} was due
  {due_at}. Late submissions close {late_until}."
- Several. Subject `{n} deadlines close soon` · h1 the same · item rows grouped by class, each "Open" →
  its assignment · button "See your deadlines" → `/app/home`.
- Footer: category: "You're getting deadline reminders because they're on in your email settings."
- Cases: one TSR tonight; one tomorrow; three items from two classes (a TSR, a feedback form, an interest form);
  a TSR in its late window. No progress line (⚑ 10).

**13. Unread message digest** (outbox, category `digests`; designed, not built)
- Subject `{total_unread} unread messages` · Preheader `{name 1}, {name 2} and {n} more conversations`.
- Body: h1 "You have {total_unread} unread messages"; up to five item rows (initials or `#`, the conversation's
  name, "{unread_count} unread · latest from {latest_sender}, {latest_at}", "Mentions you" as a word when it
  does), each "Reply" → `/app/messages/{conversation_id}`; past five, "and {more_count} more conversations" →
  `/app/messages`; button "Open messages" → `/app/messages`. No message text (question 2).
- Footer: category, digests.
- Cases: one conversation; five (a team channel, a direct message, a class channel, one that mentions you);
  nine, capped with "and 4 more conversations".

### 5.6 Plain text

`_layout.txt`: "GrepThink", a blank line, the body, then the footer after a `--` line. The same content in the
same order; headings as plain lines; a button as `{label}:` and its URL on the next line; facts as `Label:
value`; item rows as `- {title}` with the meta and URL on lines of their own; the code on a line by itself.
No hard wrapping.

### 5.7 Supabase's templates

`python -m app.emails.previews --write` renders 8 to 11 with the Supabase variables passed in as literal text
(`{{ .Email }}`, the link), so the files hold Go template syntax and nothing else does. Before writing them,
the builder reads DEV's current templates (`scripts/supabase.sh dev` against the Management API's auth config,
read-only) and keeps each link exactly as DEV builds it today; PROD's are read only with the maintainer's
leave. If the CLI cannot read them, the builder asks the maintainer to paste the three link lines.
`supabase/email-templates/README.md` lists each file, its subject and its dashboard slot. The maintainer
pastes them into DEV, checks each by triggering it, then PROD. The PR changes neither dashboard.

### 5.8 The cards

- **Renders.** `frontend/design-system/emails/<email>/<case>.html` and `.txt`, and `index.json`, written by
  `previews.py`. The mark's `src` is replaced by a data URI of the same PNG in the card only (the canonical URL
  serves nothing until the PNG deploys, and the artifact has no network guarantee).
- **Folders.** One card per email and one for the parts, named `Email` + the email in PascalCase
  (`EmailClassInviteNew`, …, `EmailParts`): 13 cards, as 10 and 11 share one. No name collides with a kit export,
  and the check refuses one that does.
- **`preview.html`.** Line 1 `<!-- @dsCard group="Email" height=N -->`, then a document with `#ds-preview`
  and one script. The script holds the case renders as strings and mounts the selected one in a shadow root,
  so its `<style>` block stays inside. Controls: Case, Width (560 / 375), Look (Light / Apple Mail dark /
  Gmail dark, the last a simulation: an invert filter with images re-inverted, labelled as such), Images (on /
  off: `img` swapped for its alt text), Font (the stack as sent, which shows the system font, / Arial, as Gmail and Outlook show it), and Plain text
  beside the email. Above the email, its inbox row: From "GrepThink", the subject, the preheader. The parts card
  shows each part and variant with captions, in the same frame. Each file stays under 256 KB.
- **`README.md`** per card, generated from `catalog.py`: who gets it and when, subject and preheader, the button
  and links, the data it takes, the cases. The kit guides' section rules do not apply to email cards (they
  describe JSX); the email guide has `## When it's sent`, `## Copy`, `## Data`, `## Cases`.
- **`emails.mjs`** (build): reads `index.json` and the renders, writes `components/<Card>/preview.html` and
  `README.md`, and adds the cards to `report.json` under `emails`.
- **`design:check`**: a folder under `components/` is allowed when the bundle header names it or the build's
  email list does. For each email card: guide and preview present, line 1 a marker with group `Email`, the
  size cap, no `<iframe>`/`<object>`/`<embed>`, the script runs in jsdom and fills `#ds-preview` (a shadow root
  with a `<h1>`), the same with the clock a year apart, and no name shared with a bundle export. The bundle
  header keeps naming kit cards only. `Email` is not added to `PREVIEW_GROUPS`: a kit preview still cannot
  claim it.
- **Brand book.** A new `## EMAIL` section in `frontend/design-system/README.md`: the family's rules in brief
  (tables and inline styles, tokens as literals, fonts falling back to Arial, one button with its URL, no
  tracking, no link that acts, plain text always), the parts with their tokens, where the templates live and how
  to add an email, and the cards' names.
- **A sync** owns `components/Email*/**` as it owns the kit's cards (amendment to the design-system spec).

## 6. Order of work

1. The module: tokens and their test, layout and parts, the parts' samples.
2. The mark PNG.
3. Emails 1 to 7, then 12 and 13, then the Supabase three; samples and plain text with each.
4. `previews.py`, the committed renders, the Supabase files, the module's tests.
5. The cards: `emails.mjs`, the check, the brand book, `docs/agents/*`.
6. The senders on the templates, with their payload gains (section 10).
7. The gates, then one whole-branch review, then the pull request.
8. With the maintainer's leave, after the merge into `beta`: the artifact sync (`docs/agents/frontend.md`,
   "Publishing to the artifact"). Before writing the check (step 5), the builder reads the Design System type's
   current guide (the Artifact tool, `type_url`, read-only) to confirm the page still lists cards from their
   folders, so the risk in section 14 is settled before review, not at the sync.

## 7. The brief's ⚑ decisions

| # | Brief | Call |
| --- | --- | --- |
| 1 | §2.2 no marketing gradients or `--gt-mkt-*` | Taken. |
| 2 | §2.3 green band, white logo | Not taken: a white page with the mark on its own green tile (question 1). |
| 3 | §2.7 no Gmail schema.org actions | Taken. |
| 4 | §2.11 commit Supabase's templates | Taken: generated into `supabase/email-templates/`. |
| 5 | §3 body at 16px | Taken. |
| 6 | §3 links `--gt-blue-600`, underlined | Taken: that is `--gt-text-link` now. |
| 7 | §3 full-width button on a phone | Taken, under 480px, through the `<style>` block; left-aligned at its own width where the block is dropped. It is the block's only phone rule. |
| 8 | §3 Apple Mail dark variant | Taken (section 5.3). |
| 9 | §3 no exclamation marks or emoji; subject needn't say GrepThink | Taken. |
| 10 | §5 reminder progress ("2 of 4 teammates") | Left out: it needs each draft's per-teammate completeness, read per recipient at send time, and the reminder already says what is open. Worth adding when the reminder kind is built if TAs ask. |
| 11 | §5 restyle `/unsubscribe` only if it does not match | It does not match (it sits on the marketing gradient), but the restyle waits (question 8). |
| 12 | §5 the square inbox mark | Deferred with BIMI (non-goals). BIMI wants SVG Tiny PS, not a PNG, and a paid certificate for Gmail; the email's own mark (section 5.4) is the same artwork, so it is an hour's work once the maintainer says yes. |
| 13 | §6 email 2's button "Open {class}" → `/login` | Taken, → `/app/home`, which passes through `/login` when signed out and returns; access code dropped (question 4). |
| 14 | §6 email 3's sign-up token as the button | Taken (question 5). |
| 15 | §6 "See your deadlines" for several items | Taken, → `/app/home` (the schedule card). |
| 16 | §6 "Email settings" link | Taken, → `/app/settings/email`, a route that lands with the first category email (question 7). |
| 17 | §7 `recipient_email` for a "Sent to" line | Taken. |
| 18 | §7 the reminder's and digest's proposed fields | Taken, with section 9's additions. |
| 19 | §8 initials, not photos | Taken, for conversations. An assignment's row has no leading mark: its date is in the meta line, and a date block is weight the row does not need. |
| 20 | §9 a new backend module | Taken: `backend/app/emails/`. |
| 21 | §4 emails 6 and 7 plainer, in the layout | Taken. |

## 8. Answers to the brief's questions (§11)

1. **Band or white?** White, with neither the band nor a logo image on it. The brief's worry about a green
   logo on white is right: Gmail's apps turn a white header dark, and the green mascot on dark grey is 2.6:1. The
   band answers it with a heavy block at the top of every email. The mark on its own small green tile answers it
   with 32 pixels: the tile is opaque, so the mascot is white on `--gt-green-500` whatever the client does to the
   page, and the name beside it is text, which every dark mode recolours correctly. The real-client pass
   (section 12) confirms it.
2. **Message text in the digest?** No: who wrote, how many, and whether it mentions you. A digest lands on lock
   screens and shared laptops, the words are a classmate's (sometimes about a grade or a teammate), and the
   reader is one tap from the thread. Revisit if people ask.
3. **The code in the subject?** Yes. It is the one email someone is waiting on with the app open, the code dies
   in 10 minutes, and it only confirms an address the reader is typing; a lock screen showing it costs little.
   iOS and macOS offer it for autofill from Mail either way.
4. **The access code for someone already enrolled?** No. The instructor's enrolment already put them in the
   class; a code invites the wrong action.
5. **A custom invite's tokens?** The first sign-up token is the button in place, later ones links; the access
   code is the access-code part. With no sign-up token, a join block after the message (section 5.5, 3).
6. **What the reminder and digest need** is section 9.
7. **Links without a page:** Settings → Email (`/app/settings/email`: Home with the modal open on Email,
   through `/login` when signed out), to land with the reminder kind. A class has no page of its own, so
   email 2 opens Home; selecting the class from a link is a later change if it is wanted.
8. **The unsubscribe page** works and its flow is right (check, confirm, done, invalid, unavailable). It sits on
   the landing page's gradient, which the emails avoid. Restyle it onto a plain page with the same mark and name
   and a kit Button when the first category email ships; that pull request owns its look.

## 9. What the reminder and digest need

**Reminder.** First, a link that stands alone: `AssignmentDetail` (`/app/assignments/{id}`) takes the
assignment's name, type, team and dates from `location.state` and the selected class, so opened from an email it
shows a TSR called "Assignment" in whatever class is selected. It must load the assignment by its id (and select
its class) before the reminder ships. Then, per recipient and assignment: `first_name`; `items[]` with `title`, `kind` (`tsr`, `feedback`,
`interest_form`), `class_name`, `team_name` (TSRs), `due_at` and `late_until` formatted in the school's zone with
the zone named, `when` and `late_when` ("tonight", "tomorrow", "Friday"), `link`. And around it: a `still_relevant`
check that skips the row once the student has submitted, the deadline has moved or the late window has closed;
a dedupe key per assignment, recipient and window (`reminder:{assignment}:{user}:{due|late}`); the school zone
from `institutions.timezone` per class. Several items in one email means a per-recipient batch at send time.

**Digest.** Per recipient: `first_name`, `total_unread`, `conversations[]` (`name`, `kind`, `unread_count`,
`latest_sender`, `latest_at`, `mentions_you`, `link`), `more_count`. Unread counts and mentions come from the
conversations' read markers and the notifications already recorded; `latest_at` is formatted in the zone of the
school of the recipient's newest class (a direct message has no class), named. At most one a day, only for
messages waiting over an hour, and `still_relevant` skips it when everything has been read since.

## 10. Moving the senders onto the templates

In this pull request (the maintainer's answer, 2026-11-30). Afterwards every email the backend sends is rendered by
`render_email`, and the Design System shows what is sent.

- **The outbox.** `RenderContext` gains `recipient_email`, and `_message` passes the row's `to_email` (both the
  dispatcher and `deliver_now` go through it). `Rendered` stays the outbox's type and is what `render_email`
  returns; a kind's render function becomes a call to `render_email`, adding cc and bcc for `custom_invite`. A row
  queued before the deploy renders with the new templates from its old payload, so every gain is optional, and a
  test renders each kind from today's payload shape.
- **`class_invite`** (`classes/controller.py` `_email_invites`, `outbox/invite_jobs.py`). `_INVITE_CLASS_COLUMNS`
  adds `term`, `year` and the institution's `name` to the read it already makes, and `_invite_email_context` adds
  `term_label` and `school_name`. No new round trip. `registered` picks email 1 or 2.
- **`custom_invite`** (`invite_jobs.py`). The custom branch reads the class with `_INVITE_CLASS_COLUMNS` as the
  standard branch does (one round trip per job, none per email) and adds `class_name`, `course_code` and
  `instructor_name` to the payload. The stored `body_html` goes through the sanitizer when the row is rendered,
  not when it is queued, so a sanitizer fix reaches rows already queued. `body_text` stays the plain-text body,
  inside the text layout.
- **`document_finalized`** (`documents/notify.py`). The class and its institution's zone are read beside the
  Review TAs, and the finalizer's name with the recipients' addresses, so a finalize still makes three round
  trips. `notify_finalized` takes the `document_kind` from its caller. Each row gets its own payload (today they
  share one dict): the shared keys plus `recipient_role`, `meeting_ta` or `review_ta`; a TA who is both reads as
  Meeting TA. The in-app notification does not change.
- **School email code** (`profiles/controller.py`), **contact** (`contact/controller.py`) and **issue report**
  (`issues/controller.py`). Each builds its data, calls `render_email` with `recipient_email`, and hands subject,
  text and HTML to `send_email` as now; Reply-To, the honeypots and the error handling stay as they are.
- **Deleted:** `app/classes/invite_email.py`, the inline HTML in `render_document_finalized`, and
  `normalize_editor_html_for_email` and `wrap_editor_html_for_email` (`app/utils/email.py` keeps `send_email`).
  Their tests (`test_outbox_dispatch.py`, `test_documents_notify.py`, `test_email_transport.py`) are changed so
  that each sender's test checks the email's name and data and the payload it stores, and the words are tested in
  `tests/emails/`.
- **What readers see change:** every email takes the new look at once. Class invite subjects drop "on
  GrepThink". The registered invite loses the access code and opens `/app/home` instead of the site root. A custom
  invite's sign-up token becomes a button. The issue email's subject goes from `Issue report from {login}: {title}
  (#n)` to `Issue #{n}: {title}`, so a mail filter on the old subject needs changing.
- No SQL, route, client method or catalog entry changes.

## 11. Calls to check while reading

- Jinja2 as a new dependency (section 4.1), and committed renders as the cards' source (4.2).
- The canonical image host as a constant, not `frontend_url()`.
- Poppins named but not loaded, so no email makes a third-party request.
- The look: a white page with no card, band or canvas, which changes the brief's §2.1 and §2.3 (section 3).
- The mark on a green tile with the name as text, in place of the logo lockup.
- No Outlook-only markup, so classic Outlook shows square corners and its own font.
- The button at the kit's large size (48px), and the column at 560px.
- No date block on an assignment's row.
- Letter spacing for the code taken from `--gt-space-xs`.
- The weight limits: 20 KB a sample, one image, one `<style>` block.
- Subjects: `Join {class_name}`, `{code} is your school email code`, `Contact: {name}`, `Issue #{n}: {title}`.
- Supabase emails 10 and 11 as one template, and keeping DEV's current link form over the brief's
  `{{ .ConfirmationURL }}`.
- The thirteen card names, and `/app/home` for email 2.
- The issue email's new subject (section 10), and a custom invite's sign-up link built from the app's URL
  rather than the origin the composer recorded.

## 12. Verification

- Backend: the module's tests (section 5.2), each sender's tests, a dispatch test per kind from today's payload
  shape, and the full gates.
- Frontend: the gates, then `design:build`, `design:test`, `design:check`.
- Real clients: with the maintainer's leave, the builder sends each sample from DEV's transport to a Gmail
  address and an iCloud address the maintainer names, and checks Gmail web and iOS, Apple Mail light and dark,
  with images off; classic Outlook is checked by the maintainer if one is at hand. Then one email from each real
  sender on a local backend against DEV: an invite to a new and to a registered address, a custom invite, a
  finalize, a school email code, a contact message, and an issue report with the GitHub token unset (the
  not-filed path, so nothing is filed). Screenshots go in the pull request.
- The artifact, after the maintainer's leave: the page shows the Email group with 13 cards and no "No preview
  yet".

## 13. Left to the builder

- Each macro's signature and the template file layout inside `templates/`.
- The exact preheader filler length and the MSO conditional markup.
- The card's control styling (it is a preview harness, not a product surface), within the kit's tokens.
- Card heights.

## 14. Risks

- **The page may not list an email card** that the bundle header does not name, if the format changed since the
  design-system spec pinned it. Found at the first sync (the page shows "No preview yet" or nothing); the fallback
  is adding the cards to the header with a no-op export, which the check would then allow.
- **Committed renders go stale** when a template changes without `--write`. The backend test fails in CI.
- **One template bug now reaches every email,** since all of them share the layout. A render that raises
  fails the outbox row, which the dispatcher records, and a direct sender's request fails with it. The per-kind
  dispatch tests, the structural tests over every sample and the real-sender pass are the guard.
- **The mark's URL serves nothing until the frontend that holds it is deployed.** Between the merge into `beta`
  and the release to `main`, an email sent from DEV shows the name without the mark. Nothing reads wrong: the
  name is text.
- **A long custom invite can pass the weight limit,** since its body is the instructor's. The layout adds under
  5 KB to it; the builder checks the composer's existing length limit keeps the whole under Gmail's clip, and
  adds one if there is none.
- **Gmail's dark mode differs by app and version.** The simulation is an approximation, labelled as one; the
  real-client pass in section 12 is the evidence.
- **Supabase's dashboards drift from the committed files.** The README says the files are the source; a later
  change could push them through the Management API on DEV.
