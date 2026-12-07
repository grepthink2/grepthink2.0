# Deadline reminders and unread message digests: the producers behind emails 12 and 13

**Date:** 2026-12-01 · **Status:** draft for the maintainer, built on branch `feat/email-reminders-digests`
· amended 2026-12-01 after review (section 9)

## 1. Why

`2026-11-30-email-templates-design.md` designed and rendered the deadline reminder (email 12) and the
unread message digest (email 13), with their sample data and Design System cards, and left them
unbuilt: nothing decides who gets one, nothing queues them, and three things they depend on do not exist
(a link to an assignment that works from an email, `/app/settings/email`, and an unsubscribe page that
matches the emails). Their switches already sit in Settings → Email, marked "coming soon".

## 2. What

### Goals

- A **deadline reminder** for each student with a TSR, feedback form or interest form still open, before
  it closes, and one before a late window closes. Several items due together are one email.
- An **unread message digest** for anyone whose messages have waited over an hour, at most one a day, with
  no message text.
- Both queued through the outbox, by producers that run on the dispatch tick, inside its budget.
- Each behind its own backend setting, **off by default**. With both off this branch sends nothing new. The
  per-user preferences (Settings → Email, the unsubscribe link) apply on top.
- The links the emails open: `/app/assignments/{id}` from a fresh sign-in, `/app/settings/email`, and
  `/unsubscribe` restyled off the landing page's gradient.

### Non-goals

- Reminders to TAs or instructors (who has not reviewed, who has not graded).
- Progress in a reminder ("2 of 4 teammates"), left out by the templates spec (its flag 10).
- Mentions in a digest: messages cannot mention anyone today (mentions exist on scrum cards only), so
  `mentions_you` is never set. The template keeps the branch for when they can.
- A per-user choice of reminder time or digest hour.
- Any SQL. The outbox, the preferences, the dedupe keys and every table read here exist on DEV and PROD.

## 3. Constraints found in the code

- **The dispatcher is the only scheduler.** `pg_cron` calls `POST /api/email/dispatch` every minute
  once `EMAIL_DISPATCH_SECRET` is set; until then each awake API process ticks every 5 s, and on Vercel
  an instance is awake only while requests keep it so. A tick runs its producers first, then delivers
  for `EMAIL_DISPATCH_BUDGET_SECONDS` (8 s). `invite_jobs` is the one producer today.
- **A deadline is midnight in the school's zone.** `due_at` is the first instant after `close_date`
  there, and the app shows it one minute earlier, as 11:59 PM. `accept_until` is any instant the
  instructor or a TA picks, shown as it is. Zones come from `institution_timezone()`, cached in process.
- **What "submitted" means differs by type.** A TSR: a `TSRs` row with the student as evaluator, per
  team (a row with no team counts for every team, as the Assignments page counts it). Feedback: a
  `feedback_submissions` row. An interest form: the class's `interest_submissions` row with
  `submitted_at` set (the form is per class, not per assignment).
- **Unread is two records.** `conversation_reads.last_read_at` against the messages is what the inbox
  counts. Each recipient also has one unread `message` notification per conversation, rewritten on every
  message with the newest sender (`actor_id`), the newest time (`created_at`) and `message_count`, and
  marked read when the conversation is. A notification can also be marked read from the bell alone.
- **The outbox dedupes by key, one row per email.** `enqueue` upserts with `ignore_duplicates` on the
  unique `dedupe_key`. A kind's `still_relevant` can only say yes or no; it cannot drop part of an email.
- **Rows outlive the code that queued them,** and the dispatcher may send a row hours later (backoff runs
  to about 14 hours; a pause holds rows 5 minutes at a time). Whatever a row says must still be true then.
- **PostgREST answers at most 1 000 rows a request** (Supabase's default). A TSR's rows are one per
  evaluator and teammate, so a class can pass that.
- **`/app/assignments/:id` reads `location.state`** and the selected class, and the class route guard
  decides by the role in the *selected* class before the page mounts. Opened from an email it shows a TSR
  called "Assignment", or sends an instructor of another class to their dashboard.
- **There is no `GET /api/assignments/{id}`.**
- **Category emails are on unless switched off** (`email_preferences`: no row means on), so turning a
  producer on reaches every student who has not been to Settings.

## 4. Approaches

### 4.1 Where the producers run

1. **On the dispatch tick, beside `invite_jobs` (picked).** No new schedule, secret or route; the tick
   already has a budget, a pause and an outage path. Each producer runs at most every 5 minutes per
   process, so the in-process loop's 5 s ticks do not repeat its reads.
2. A `pg_cron` job per producer calling new routes. Rejected: two more secrets and schedules to set on
   PROD by hand, for work the tick can do.
3. A SQL function that finds who is due. Rejected: unapplied SQL, and authorization belongs in Python.

### 4.2 When a reminder goes

1. **Once per window, on a fixed local hour (picked).** 9:00 AM in the school's zone on the window's
   last day: a TSR due Thursday is reminded Thursday at 9, "TSR 3 closes tonight". Items due the same
   day reach a student in the same run, so they share one email.
2. A fixed lead time (24 hours before). Rejected: a midnight deadline is reminded at midnight, and two
   items due at different hours of one day never share an email.
3. A daily list of everything due in three days. Rejected: an item is reminded once (the dedupe key), so
   it would be reminded days early and never on its last day.

### 4.3 Several items in one email, with a key per item

The templates spec asks for both a dedupe key per assignment, recipient and window, and one email for
several items ("a per-recipient batch at send time"). An outbox row has one key.

1. **One row per item, batched at send time (picked).** Each item is a row with its own key. A run gives
   each student's new rows one `batch_id`. At send time the batch's first live row (the smallest id still
   pending or being sent) gathers every item of its batch into one email. Another row waits while that row
   may still send, is skipped as sent with it once a row of the batch is `sent`, and takes over the batch
   when the first row ends unsent. Any row can tell where the batch stands by reading it, so it holds
   whatever order the rows are claimed in, and when a row of the batch was dropped as a duplicate.
2. One row per student per run, with every item. Rejected: nothing would remember which items were
   reminded, so a later run would remind them again.
3. One row per item, each its own email. Rejected: the requirement.

### 4.4 Finding unread messages

1. **The unread message notifications (picked),** cross-checked with the read markers and membership:
   one read finds every person with something unread, the conversation, how many and from whom.
2. Recent messages against read markers. Rejected: every message of every busy channel for days, read
   every 5 minutes, past the 1 000-row cap.

## 5. The design

### 5.1 Settings

| Setting | Default | Effect |
| --- | --- | --- |
| `EMAIL_DEADLINE_REMINDERS` | off | The reminder producer runs. Off also skips reminder rows still queued ("turned off"). |
| `EMAIL_MESSAGE_DIGESTS` | off | The same for digests. |

`GET /api/email/preferences` answers each category with `sending` (whether its setting is on), and
Settings → Email shows "coming soon" only for a category that is not sending. Turning a producer on is
the one setting; nothing else changes.

### 5.2 The outbox

`Kind` gains `refresh(client, row)`: called just before rendering, it answers the payload to send now, a
`Skip(reason)`, or a `Wait(until, reason)`: the row goes back to `pending`, due at `until` (a minute away at
the soonest), its attempt not spent. Its errors are handled as `still_relevant`'s are (an outage pauses the
outbox, anything else retries the row). `_producers()` lists the two new producers after the invite jobs; each checks its
setting and its 5-minute spacing and returns at once when it has nothing to do. Two kinds are filed:
`deadline_reminder` (category `reminders`) and `message_digest` (category `digests`). Neither notifies
anyone when it fails.

### 5.3 Deadline reminders (`app/outbox/reminders.py`)

**When.** For a window closing at instant C in the school's zone, its last day is the date of C less one
minute. The reminder is due from 9:00 AM that day; if C is before 11:00 AM, from 9:00 AM the day before. A
late window's reminder is due no earlier than the deadline itself (its note says the item "was due"). A
window is reminded at the first run at or after that moment, in the day (8 AM to 9 PM in the school's
zone, as for digests), while it is open and at least 2 hours remain: a form published at 3 PM and due
tonight is reminded at once; one published at 9:30 PM is not; a late window opened at midnight that closes
at 10 AM is reminded at 8 AM; one closing at 9:30 AM has no daytime moment with 2 hours left and is never
reminded. Only an active class's assignments (`classes.status`) are reminded.

**Who.** Students (`enrollment_role = 'student'`) of the assignment's class with an email address, never
TAs or the instructor, nor a student the roster marks `dropped` (`roster_entries`, by
`matched_profile_id`: a dropped student keeps their enrollment and only leaves their teams), who have not
submitted it: for a TSR, students on a team in the class with a team not yet submitted, and the email
names that team.

**A run.** Two reads of published assignments closing in the next 48 hours (by deadline, by late window),
with their class's name, school and status; nothing more when none is due, or when every due window was
queued by this process in the last hour (it remembers them, and reads them again hourly for a student who
joined since). Then one wave: the students, the roster's dropped students, the teams (TSR), the
submissions per type, each read in pages that go on until every row the first answer counted is read;
then the addresses. Each item is a row:

- key `reminder:{assignment}:{user}:{due|late}:{C as UTC, to the minute}`;
- payload `{"items": [item]}`, the item holding only what the template shows: `title`, `class_name`,
  `team_name` (TSR), `due_at` and `when`, `late_until` and `late_when` (late windows), `link`
  (`{app}/app/assignments/{id}`). Times are formatted in the school's zone and named ("Thursday, Oct 8,
  11:59 PM PDT"); `when` is "tonight", "today" (before 6 PM), "tomorrow", a weekday, or "on Oct 12";
- a student's rows in one run share a `batch_id`, and are inserted in one request.

**At send time** (`refresh`), a row reads its batch with each row's status (section 4.3: skip, wait or
send). The row that sends re-checks every item in one wave: still published in an active class, the
student still enrolled as a student and not dropped, not submitted, its close unchanged (it formats the
current one and compares), and at least 2 hours before it closes. It drops what fails, recomputes `when`
and the team for the hour it sends, and sends the rest, or skips the row when nothing is left. At night it
does not send: it waits until 8 AM if an item would still have 2 hours left then, and is skipped
("quiet hours") if not, which is the end of that reminder (its keys are used). The assignment's id is the
last segment of the item's link, so the payload carries nothing the template does not show.

**What a send costs.** Measured in the tests (`test_what_a_batch_costs_when_it_is_sent`): the row that
sends makes 10 requests in 4 round trips besides the send (its preference, its batch, a wave of 7 reads
about the student, the outcome); each other row of its batch 3 (preference, batch, outcome). The claim is
first in, first out, so a 9 AM burst holds the queued rows behind it (scheduled invites, retries) for as
long as it takes to drain: at roughly 0.3 to 0.6 s a sending row, a 200-student class's reminders take
about 10 to 20 one-minute ticks. Invites a request sends itself go at once, as before.

### 5.4 Unread message digests (`app/outbox/digests.py`)

**Who and when.** A person is due when an unread conversation's newest message is over an hour old and
newer than their last digest, they have had no digest for 24 hours, and it is between 8 AM and 9 PM in
their zone (a digest due overnight goes at 8). Their zone is the school of their newest class. Only a
digest queued, being sent or sent counts as their last; one skipped or failed does not, though its key (the
reader's day) means what is new later that day waits for the next.

**What it lists.** Every conversation with an unread `message` notification from the last 7 days that the
person still belongs to (`conversation_participants`), has not read since its newest message
(`conversation_reads` against `conversations.last_message_at`, as the inbox counts unread: a reader with
the thread open reads it before their notification row is written), and has not hidden since
(`conversation_deletes`), newest first; five shown, then
"and N more". Each row: the conversation's name (the other person's name for a direct message, never their
email; the team's name, with "· TAs" or "· Instructor" for those channels), `kind` (`direct` or `team`),
`unread_count` (the notification's `message_count`), `latest_sender` (its `actor_id`'s name, or
"Someone"), `latest_at` ("today 4:12 PM PST", "yesterday …", a weekday, or "Nov 23 …"), `link`.
`total_unread` sums every listed conversation. No message text.

**A run.** One read of the unread message notifications of the last 7 days, with their senders' names;
one read of the last digests of the people with something waiting; for those still due, one wave for
their addresses and zones; and only for those it is day for, one wave for the conversations,
memberships, read markers and hides. The process remembers whom it found nothing to send to and leaves
them out of later runs: at night until 8 AM, after a recent digest until 24 hours have passed, otherwise
for an hour or until a new message comes. One row per person: `message_digest:{user}:{local date}`.

**At send time** (`refresh`) the digest is built again for that one person from the same reads, so it
counts what is unread now. Nothing left: skipped. At night: skipped ("quiet hours"); a skipped digest does
not count, so the next morning's run queues the next one.

### 5.5 `GET /api/assignments/{assignment_id}`

The assignment row and, for a TSR, the caller's teams in its class with whether each has their
submission. The class instructor sees it in any status; an enrolled student or TA only once published.
A draft, and an assignment in a class the caller is not in, answer the 404 of a missing one, so an id says
nothing about itself to an outsider. Two waves, at most five requests. Client `getAssignment`; catalog
entry `get_assignment`.

### 5.6 The web client

- **`AssignmentDetail`** loads its assignment by id, selects its class, and renders the form from what it
  loaded (the team the Assignments table passed in `location.state` still wins). The class route guard lets
  `/app/assignments/<id>` through without judging the selected class; the page then holds itself to
  students and TAs of the assignment's class and sends its instructor to the instructor's view of it. A
  missing assignment, or one in a class the reader is not in, is an empty state.
- **`/app/settings/:section`** (`profile`, `email`, `apps`) is a lazy route that goes to Home and calls
  `openSettings(section)`. Lazy, so its code runs after the shell has mounted and is listening, and nothing
  of it is in the first download. Signed out, `ProtectedRoute` sends the reader through `/login` and back,
  as for any `/app` page.
- **`/unsubscribe`** moves onto a plain page: the email's mark and name, the heading, the text, a kit
  Button and a kit Alert. The flow and the copy do not change: checking, confirm, done, invalid,
  unavailable.

### 5.7 Samples and cards

No template or data key changes. The samples read as the producers write them where it shows (zones as
"PDT", not "PT"; a deadline at 11:59 PM; a late window ending tonight reminded that morning), both catalog
entries say who gets the email and that a setting turns it on, and the renders and cards are regenerated.
The samples stay illustrative where the producers do not write that case today: a deadline "tomorrow"
(only a late window closing before 11 AM is reminded the day before), the digest's class-wide channel and
its "Mentions you" row show what the template does.

## 6. Calls to check

Decisions the maintainer did not make, most consequential first.

1. **Off means off, on means everyone.** Both settings default off; turned on, every student who has not
   switched the category off gets it (category emails default on). Turning a setting off also skips rows
   already queued.
2. **Reminder time:** 9:00 AM school time on the window's last day ("closes tonight"); 9:00 AM the day
   before when it closes before 11 AM ("closes tomorrow"); at once when a window becomes due later in the
   day; never in its last 2 hours, and never between 9 PM and 8 AM (the maintainer's call, 2026-12-01): a
   window with no daytime moment that leaves 2 hours gets no reminder. A reminder held into the night (a
   retry, a backlog) waits until 8 AM if an item would still have 2 hours left then, and is skipped for
   good otherwise.
3. **A late window is reminded only after the deadline has passed,** once per late window.
4. **The dedupe key adds the close time** to the spec's `reminder:{assignment}:{user}:{due|late}`, so a
   deadline or late window moved after its reminder earns one new reminder at its new time. The old
   reminder, if still queued, is dropped as moved.
5. **Students only:** never TAs (the feedback form accepts a TA's answer, but TAs are staff) or the
   instructor, nor a student the roster marks dropped, nor anyone in a class marked complete; a TSR only to
   students on a team.
6. **Batching:** a student's items found in the same run share an email; the batch's first live row sends
   it, the others wait for it (until a minute after it is due again), are recorded as skipped, "sent with"
   that row, once it is sent, and send the batch themselves when it ends unsent.
7. **Digest trigger:** a conversation whose newest unread message is over an hour old and newer than the
   last digest; an active conversation waits until it has been quiet for an hour. Rolling 24 hours between
   digests that were queued or sent (a skipped or failed one does not count, but blocks the rest of that
   day through its key), none between 9 PM and 8 AM.
8. **Digest content:** every unread conversation of the last 7 days, not only the waiting ones; unread
   counts from the message notifications, cross-checked against the conversation's newest message with
   read markers, membership and hides. A conversation dismissed from the bell but not opened is left out.
9. **Zones named by abbreviation** (PDT, PST), as the document-finalized email and the app do; the
   digest's zone is the school of the person's newest class.
10. **Settings shows "coming soon" per category** from the API's `sending`, not from frontend copy.
11. **Producer spacing:** 5 minutes per process; reminders are sent within a few minutes of 9:00. A
    process rereads a window it has queued only hourly, and leaves out a digest reader it found nothing for.
12. **An instructor opening `/app/assignments/<id>`** is sent to their view of it
    (`/app/modules/tsr/<id>`, `/app/modules/feedback/<id>`, or `/app/modules` for an interest form).
13. **The first download grows by about 0.2 kB** (minified): the lazy Settings route and the guard's
    exception for `/app/assignments/<id>`.

## 7. Risks

- **Volume at 9 AM.** See "What a send costs" (section 5.3): a burst holds scheduled invites and retries
  behind it for 10 to 20 minutes. Giving invites priority would take a change to `claim_email_outbox` (SQL).
  The reminders stay correct while waiting: the check runs when each is sent.
- **The in-process dispatcher sleeps on Vercel.** Without the `pg_cron` schedule, reminders go when some
  request wakes an instance, not at 9:00.
- **A notification marked read from the bell** hides that conversation from the digest though it is
  unread in Messages.
- **The row cap.** Reads that can pass PostgREST's cap are paged until every counted row is read, whatever
  the cap; the rest are bounded by a class or a person.

## 8. Verification

- Backend: tests per producer against FakeSupabase with the clock pinned and `Etc/GMT+8` schools, each
  rule above, the authorization checks, and round-trip budgets (`FakeSupabase.executes`) for a run with
  nothing due, a run that queues, and each `refresh`; the engine's `refresh` and `Skip`; the new route.
  The full gates.
- Frontend: `AssignmentDetail` from a cold link, the guard, `/app/settings/email`, the unsubscribe page's
  existing tests on the new markup; the full gates and the design build.
- Not verified here: a run against DEV data, and real mail. Both are for the maintainer before turning a
  setting on in PROD.

## 9. Amendment, 2026-12-01: what the branch review found

- A class marked complete no longer gets reminders, and neither does a student the roster marks dropped
  (both in the run and when sent).
- The digest compares read markers and hides with the conversation's newest message, not the
  notification's time, which is written after it.
- `GET /api/assignments/{id}` answers 404 to anyone outside the class.
- Only a digest queued, being sent or sent holds back the next one.
- A batch's other rows skip only once a row of it is sent; they wait while the first row may still send,
  and send the batch when it ends unsent. The engine gains `Wait`.
- Reminders keep the digests' quiet hours (the maintainer's call), and `refresh` re-applies the timing: an
  item inside its last two hours is dropped, a reminder at night waits for 8 AM or is skipped, a digest at
  night is skipped.
- A process remembers the reminder windows it has queued (rereads hourly) and the digest readers it found
  nothing for, and reads zones before the digests' conversations, so runs at night or after a send cost
  one or two reads.
- Paging no longer takes a short page for the last.

