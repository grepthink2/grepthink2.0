# Meetings, TAs, deadlines and time zones

Read this before changing attendance, TA assignment, team meetings, final reviews, assignments' deadlines, the schedule, or anything that computes or shows a date.

- **Two project-TA roles (by design):** `projects.assigned_ta_id` = the team's *Meeting TA*
  (runs the weekly meeting, takes attendance and reviews the team's TSRs; set through
  `app/attendance`). `project_review_tas` = the *Review TA*, the second end-of-quarter reviewer (at
  most one per team; `app/tas`), a different class TA than the Meeting TA, who is reviewer #1 and is
  not stored there. Both draw from the one class-TA pool (`enrollment_role`). **Class-TA designation is unified** —
  designating via TA Management or TA Meetings writes the same `enrollment_role`
  (the legacy `class_tas` table was removed).
- **`meetings` holds two kinds of row.** `kind = 'ta_meeting'` is a TA's weekly slot
  (`app/attendance`); `kind = 'team_meeting'` is a team's one-off meeting (`app/team_meetings`,
  written by the team's Product Owner). TA code filters `cadence = 'weekly'`, team-meeting code
  filters `kind = 'team_meeting'`, and a CHECK (`meetings_team_meeting_shape`) ties `team_meeting`
  to `cadence = 'once'`, so the weekly filter never sees a team row. TA code must never read team
  rows: keep `cadence = 'weekly'` on every new TA query.
- **Office hours live in their own table, not in `meetings`.** `office_hours` holds the
  instructor's and each TA's weekly slots (day, campus start time, length, room or Zoom link, note),
  and `office_hour_cancellations` the single weeks a host called off (`app/office_hours`). The host
  is the caller's token, never the body; only the host edits or cancels weeks, the host or the class
  instructor deletes. Demoting a TA, or a TA leaving the class, deletes their office hours there.
  Every lens of `GET /api/schedule` shows them, a called-off week with `status: "cancelled"`.
- **The calendar feed is built from the schedule's builder.** `GET /api/calendar/{token}.ics`
  (`app/calendar_feed`) calls `app.schedule.controller.class_items` once per active class the person
  teaches or is enrolled in (at most 20, newest first), by that class's lens, so it never disagrees with
  Home: TA meetings, team meetings, final reviews and office hours, no deadlines and no sprint days, and
  no called-off office-hours week. It reaches from 30 days back through two weeks past the class's last
  day (finals week); weekly items stop at the last day by their own rule. Every time is UTC, and UIDs
  (`ta-<slot>-<YYYYMMDD>`, `team-meeting-<id>`, `final-review-<project>`, `office-hours-<id>-<YYYYMMDD>`,
  each `@grepthink2.com`) stay the same from fetch to fetch. The token is `<user id>.<HMAC of the user id
  and calendar_feeds.nonce>`: anything wrong with it is a plain 404, a reset writes a new nonce (the old
  link dies), and the token is filtered from Sentry and our logs (`app.core.sentry.redact_feed_token`).
  A change to what the schedule's builder reads or returns reaches the feed too: keep `class_reads`'
  kinds and the feed's `to_event` in step.
- **The chat reminders are built from the schedule's builder too.** `team_items(client, class_row,
  project_ids, lo, hi, reads)` answers the items of named teams as a member of each gets them (TA
  meetings, team meetings, the final review, sprint edges), with no attendance and no people read, each
  sprint edge kept per team, and each item with `source`, the stored fields it was built from.
  `app/chat/reminders.py` plans a team's posts from it and `app/chat/posts.py` reads those
  fields again before posting, so a change to an item's shape or to `class_reads` (which now selects an
  assignment's `open_date`) reaches them: `docs/agents/chat.md`.
- **A meeting link is checked by one function.** `app.utils.links.http_link` (a full `http(s)://`
  address with a host, no spaces or control characters) validates a team meeting's link, an office
  hours slot's (which also wants `https`) and a TA slot's when it is saved
  (`PATCH /api/projects/{project_id}/meeting`, a 422 otherwise; a blank still clears the link and an
  omitted field leaves it). Slot links saved before that check, and the class's final review link
  (`tas.controller.set_review_zoom`), are stored as typed, so anything that shows one checks it again:
  a chat post leaves a link that fails `is_http_link` off its line. `lib/links.ts` holds the same
  rule for the web client.
- **`projects.final_review_at` has one writer.** Only the SQL functions `book_final_review_slot`
  and `release_final_review_slot` set it, called over `.rpc()` from `app/tas/review_slots.py`, so
  a team's time moves with its slot in one transaction. Never update it directly.
  `classes.review_period_open` ("Sign-ups open") is the one switch for team booking and TA
  reviewer sign-up, and a TA self-appoints as Review TA only once the team holds a slot.
- **Three people save the same final review.** The Meeting TA, the Review TA and the instructor often have
  it open at once, and the API takes a student's whole row and the whole worksheet. `FinalReviewDetail`
  reads the review again before each save and changes only what this person changed. Save through
  those functions, never straight from what the page loaded.
  Answers to a class's review form are saved one by one instead (`PUT /api/projects/{id}/review-form/answers`,
  `docs/agents/forms.md`): send only the ones this person changed. On `FinalReviewDetail` the form stands in the
  worksheet's place once the class has published one, and `useReviewForm` saves it from the same save bar.
- **The final review's score grid is one table in two shapes.** At 768px and below its rows are blocks (`FinalReviewDetail.scss`)
  and the headings are hidden, so each score cell carries its own name in `data-label`. A new column needs one too.
- **A feedback form counts students only,** the people its deadline reminder goes to: not the TAs, who may answer it
  too, nor a student the roster marks dropped. The instructor still reads those answers, each marked by its
  `respondent` (`_feedback_people` in `app/assignments/controller.py`), and `has_feedback_responses`, never the count,
  says whether there is anything to open.
- **Deadlines are instants.** `assignments.due_at` (first moment after `close_date` in the school's
  zone, derived by the backend) is the deadline; `accept_until` is a late window. A TA the instructor
  has granted `can_extend_deadlines` may set it too, on TSR assignments, through
  `PUT /api/assignments/{id}/late-window`: the instructor from TA Management's switch, the TA from
  TA Review, whose window line ("Deadline … · Late submissions until …" or "No late window") and
  "Accept late submissions…" dialog (`components/TAReview/LateWindowModal.tsx`, the campus time under
  its picker when the zones differ; the dialog only with the permission) start each open TSR of the TA's
  teams. With the permission, the TSR menu there also lists the published TSRs that haven't opened, since
  a late window can be set before then. A TA with the permission and no teams picks from the class's TSR
  assignments instead. Reviewers see a `tsr.late`
  badge on a TSR submitted at or after `due_at` and `tsr.edited_late` on one saved again after it
  (any save after the deadline counts, a reviewer's correction too) (`TSRS/tsrLateStatus.ts`). The
  TSR and feedback forms show the student "Submitted after the deadline" by the same rule
  (`isSubmittedLate` in that file), so the note and the badge agree.
  After a published assignment's `due_at` passes, moving
  `close_date` or unpublishing is refused (400): set `accept_until`. A draft can always be
  rescheduled. `create_tsr`, `update_tsr_entry` (students), `submit_feedback` and `submit_form` enforce the window
  (403 `"This assignment is not open yet"` / `"This assignment is closed"`).
  `app.assignments.deadlines` holds the arithmetic and the clock (`now_utc`, patched in tests).
  A deadline reminder (`app/outbox/reminders.py`, off until `EMAIL_DEADLINE_REMINDERS`) is due at
  9:00 AM school time on a window's last day (the day of the minute before it closes), or 9:00 AM the
  day before when it closes before 11:00 AM, and a late window's no earlier than the deadline itself;
  nothing goes in a window's last two hours, nor between 9 PM and 8 AM (a window with no daytime
  moment that leaves two hours gets none). Its words ("tonight", "tomorrow") are worked out again
  when it is sent.
- **Times: store instants, compute in the school's zone, show in the viewer's.**
  - The database holds `timestamptz` instants.
  - Calendar boundaries (a day, a term week, a deadline's `due_at`, the scrum board's burnup day) are
    computed in the school's zone: `institutions.timezone`, read through
    `app.institutions.controller.institution_timezone()`. A controller with no class row at hand embeds
    `classes(institution_id)` in a read it makes anyway: scrum's `_board_access` does, and answers the
    project's `institution_id` along with the caller's access.
  - The web client shows times in the viewer's zone, with the campus time beside them when the two
    differ (`features/schedule/scheduleModel.ts` `zoneDiffers` / `viewerZone`,
    `TeamMeetings/teamMeetingsModel.ts` `campusTimeOf`, `lib/dateUtils.ts` `formatInstantIn` for a
    date-and-time on another zone's clock). The campus zone is the class's school's, from
    `useSchoolTimezone(class.institution.id)` (`lib/institutions.ts`), and the components and helpers
    that show campus time take it as an argument, with no default of their own. `SCHOOL_ZONE`
    (`lib/schoolZone.ts`, Pacific) is only that hook's last resort, when no school's zone is known, and
    `viewerZone()`'s when the browser cannot say where it is.
  - Known exception, still to fix: the Final Reviews page shows the browser's zone with no campus time.
