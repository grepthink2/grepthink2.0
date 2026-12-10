# Office hours and the calendar feed — design (2026-12-09)

Two pieces, two pull requests. Office hours is new. The calendar feed is Piece D of
`2026-10-18-schedule-sources-and-calendar-feed-design.md`, which stays the reference for its token,
endpoints and Settings UI; this document changes only what the feed contains and how it is built.

## Intent

A student should see when any TA or the instructor is available, on the Home schedule they already
open, and should be able to put their class times into the calendar app they already use.

## Decisions made with the maintainer (2026-12-09)

1. **Everyone in the class sees every host's office hours.**
2. **TAs and the instructor post office hours,** each their own. The instructor can also remove a TA's.
3. **Office hours repeat weekly, and the host can cancel any number of single occurrences.**
4. **The feed holds TA meetings, team meetings, final reviews and office hours** for every active
   class. No deadlines and no sprint days.

## Non-goals (this round)

- One-off office hours on a date, and moving a single occurrence to another time.
- Email or in-app notice when an occurrence is cancelled.
- Booking a place in office hours.
- Lectures; the unified instructor schedule across classes; deadlines in the feed.

## Piece 1 — Office hours

### Data (my call: its own tables, not a third kind of `meetings` row)

`meetings` already holds two kinds that code must filter apart; a third would put every TA query at
risk. Migration `backend/database/migrations/2026-12/2026-12-09_office_hours.sql`:

- `office_hours`: `id uuid pk`, `class_id uuid not null → classes on delete cascade`,
  `host_id uuid not null → profiles on delete cascade`, `day_of_week text not null` (the check
  `meetings_day_valid` uses), `start_time time not null`, `duration_minutes int not null default 60`
  (15 to 240), `location text` (≤ 120), `zoom_url text` (≤ 500, https), `note text` (≤ 500),
  `created_at`, `updated_at`. Index on `class_id`. At least one of `location` and `zoom_url`.
- `office_hour_cancellations`: `office_hour_id uuid → office_hours on delete cascade`, `day date`,
  `created_at`; primary key `(office_hour_id, day)`.
- RLS on, no policies, no grants: the browser reads these through the backend only.

### Occurrences

The same rule as a TA meeting (`app.schedule.controller.weekly_occurrences`): every matching weekday
from the later of the class's `start_date` and the day the row was created, through the term's last
day, at `start_time` in the school's zone. A day in `office_hour_cancellations` is a cancelled
occurrence: it stays on the schedule, marked cancelled, so a student who expected it sees why it is
off. Changing a slot's day of week deletes its future cancellations.

### Authorization (Python, service role)

- Read: the class instructor or anyone enrolled.
- Create: the class instructor or a class TA (`enrollment_role = 'ta'`), as themselves; `host_id` is
  the caller, never a body field.
- Update and cancel: the host.
- Delete: the host, or the class instructor.
- A host who stops being a TA keeps no office hours: removing the TA role deletes their rows in that
  class (in `app/tas`, where the role is removed).
- At most 10 slots per host per class (409 past it).

### Endpoints (new module `backend/app/office_hours`, current response shape)

- `GET /api/classes/{class_id}/office-hours` → every slot in the class with its host and its
  cancelled days from today on.
- `POST /api/classes/{class_id}/office-hours`, `PATCH /api/office-hours/{id}`,
  `DELETE /api/office-hours/{id}`.
- `PUT /api/office-hours/{id}/cancellations` with `{ "days": ["YYYY-MM-DD", …] }`: the full set of
  cancelled days from today on. Each must be one of the slot's occurrences; past days are left as
  they are. One request cancels or restores any number of weeks.
- Client methods in `frontend/src/lib/api/officeHours.ts`, and catalog entries (roles `any`,
  `ta|instructor`).

### On the schedule

`GET /api/schedule` gains the kind `office_hours` for all three lenses: every slot in the class,
expanded as above. An item carries the host (`you: true` for the host's own), `location`, `zoom_url`,
`note`, and `status: "cancelled"` for a cancelled day. Two more reads join the first wave (round-trip
budget 10 → 12; the tests pin it). The web client already has the kind, its icon and the cancelled
status (`features/schedule/scheduleModel.ts`); a cancelled row shows no Join button.

### UI (my calls)

- **Managing:** the Home schedule card's header gets an "Office hours" button for the instructor and
  TAs of the selected class. It opens a lazy modal, "Your office hours": the caller's slots, an
  add/edit form (day, start time, length, room, Zoom link, note), Delete with a confirm, and per slot
  "Cancel dates": a checklist of the upcoming occurrences, saved in one request. The instructor's
  modal also lists the TAs' slots, each with Remove.
- **Seeing:** rows in the Home week like any other item, the host's name and avatar on them; a
  cancelled one reads "Cancelled" with its time struck through.
- Kit components only; times in the viewer's zone with the campus time when they differ.

## Piece 2 — The calendar feed

Everything in the October design's Piece D holds (the `calendar_feeds` table, the signed token, the
four routes, rate limit, Sentry scrubbing, the Settings section and its copy) except:

- **Contents** (decision 4): TA meetings, team meetings, final reviews and office hours.
- **Who gets what** now follows `GET /api/schedule`'s lens table, class by class, without its
  deadline and sprint rows. Compared with October: every lens also gets the class's office hours, and
  a cancelled occurrence is left out of the feed (the calendar app drops it at its next refresh).
- **How it is built** (my call): the feed calls the schedule's own item builder once per active class
  and maps items to events, so Home and the calendar can never disagree. The schedule controller is
  split so the builder can be called with a user id and a class without the HTTP range limit.
- **Range** (my call): from 30 days before today through each class's last day.
- **Office hours event:** UID `office-hours-<id>-<YYYYMMDD>@grepthink2.com`, summary
  "Office hours · <host>", room or Zoom in LOCATION, Zoom in URL, class and note in DESCRIPTION.
- At most 20 active classes per feed, newest first.

Module `backend/app/calendar_feed` (not `calendar`, which shadows the standard library); migration
`2026-12/2026-12-09_calendar_feeds.sql`.

## Order, pull requests and PROD

1. **Office hours** (backend, UI, migration).
2. **Calendar feed**, on top of it (migration).

Both are labelled `needs-prod-sql`. `GET /api/schedule` reads `office_hours` on every Home load, so
its SQL must be applied on PROD **before** the release that carries the code; the same goes for
`calendar_feeds` and the feed routes. DEV first, `schema.sql` after applying.

## Left to the builder

- Exact SQL and constraint names; response shapes beyond what is fixed here; whether to record
  product events for a slot created or a feed created (ids only in `meta`).
- The modal's layout within the kit, and where its tests sit.
- Updating `docs/agents/meetings-and-time.md` and AGENTS.md's module lists for the two new modules.
