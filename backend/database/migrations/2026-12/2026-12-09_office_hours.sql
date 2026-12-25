-- 2026-12-09 — office hours: a class's weekly office hours, and the single weeks a host calls off
--
-- The class instructor and each class TA post their own office hours (app/office_hours); everyone in the class
-- sees every host's on the Home schedule (app/schedule). Their own tables, not a third kind of meetings row:
-- every TA query filters meetings by cadence, and a third kind would put each of them at risk.
--
--   * office_hours: one row per weekly slot. It meets on day_of_week at start_time, a wall-clock time in the
--     school's zone (institutions.timezone), for duration_minutes (15 to 240), every week from the later of the
--     class's start_date and the day the row was created through the term's last day. location (a room, at most
--     120 characters) or zoom_url (an https link, at most 500) or both: office_hours_place_given refuses a row
--     with neither. note is at most 500 characters. host_id is who holds them; the backend takes it from the
--     caller's token and allows at most 10 slots per host and class. Deleting the class or the host's profile
--     deletes the rows, and the backend deletes a TA's rows in a class when that TA is demoted or leaves it.
--   * office_hour_cancellations: one row per (slot, day) called off. day is the school's calendar day of the
--     occurrence. Deleting the slot deletes its cancellations; changing its day of week deletes those from today
--     on (the backend does).
--   * RLS on and no policies, and the browser roles get nothing (2026-09-21 lock-down): the backend reads and
--     writes both tables with the service role.
--
-- EXPAND, idempotent, one transaction: a re-run skips the tables and the indexes, and drops each CHECK and adds
-- it again by name. GET /api/schedule reads office_hours on every Home load; until the tables exist it
-- leaves office hours out, and the office-hours routes answer a database error. Apply this on DEV before
-- the branch is tested there, and on PROD before the release that ships it. Update supabase/schema.sql
-- once it is applied.
--
-- Applied: DEV — 2026-12-09
--          PROD — applied, verified 2026-12-24 (catalog check)
--
-- PREFLIGHT (expect no rows; on a re-run, exactly the two tables):
--
--   SELECT table_name FROM information_schema.tables
--    WHERE table_schema = 'public' AND table_name IN ('office_hours', 'office_hour_cancellations');

BEGIN;

-- Fail fast rather than queue live traffic: adding the foreign keys briefly locks classes and profiles against
-- writes.
SET LOCAL lock_timeout = '5s';

CREATE TABLE IF NOT EXISTS public.office_hours (
  id               uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  class_id         uuid        NOT NULL,
  host_id          uuid        NOT NULL,
  day_of_week      text        NOT NULL,
  start_time       time        NOT NULL,
  duration_minutes integer     NOT NULL DEFAULT 60,
  location         text,
  zoom_url         text,
  note             text,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT office_hours_class_id_fkey FOREIGN KEY (class_id)
    REFERENCES public.classes (id) ON DELETE CASCADE,
  CONSTRAINT office_hours_host_id_fkey FOREIGN KEY (host_id)
    REFERENCES public.profiles (id) ON DELETE CASCADE
);

ALTER TABLE public.office_hours DROP CONSTRAINT IF EXISTS office_hours_day_valid;
ALTER TABLE public.office_hours ADD CONSTRAINT office_hours_day_valid
  CHECK (lower(day_of_week) IN ('monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'));
ALTER TABLE public.office_hours DROP CONSTRAINT IF EXISTS office_hours_duration_valid;
ALTER TABLE public.office_hours ADD CONSTRAINT office_hours_duration_valid
  CHECK (duration_minutes BETWEEN 15 AND 240);
ALTER TABLE public.office_hours DROP CONSTRAINT IF EXISTS office_hours_location_length;
ALTER TABLE public.office_hours ADD CONSTRAINT office_hours_location_length
  CHECK (location IS NULL OR char_length(location) <= 120);
ALTER TABLE public.office_hours DROP CONSTRAINT IF EXISTS office_hours_zoom_url_valid;
ALTER TABLE public.office_hours ADD CONSTRAINT office_hours_zoom_url_valid
  CHECK (zoom_url IS NULL OR (char_length(zoom_url) <= 500 AND zoom_url LIKE 'https://%'));
ALTER TABLE public.office_hours DROP CONSTRAINT IF EXISTS office_hours_note_length;
ALTER TABLE public.office_hours ADD CONSTRAINT office_hours_note_length
  CHECK (note IS NULL OR char_length(note) <= 500);
ALTER TABLE public.office_hours DROP CONSTRAINT IF EXISTS office_hours_place_given;
ALTER TABLE public.office_hours ADD CONSTRAINT office_hours_place_given
  CHECK (location IS NOT NULL OR zoom_url IS NOT NULL);

-- A class's office hours (the schedule and the list, the cascade from classes); the host's (the 10-slot count,
-- a demotion's delete, the cascade from profiles).
CREATE INDEX IF NOT EXISTS office_hours_class_idx ON public.office_hours (class_id);
CREATE INDEX IF NOT EXISTS office_hours_host_idx ON public.office_hours (host_id);

CREATE TABLE IF NOT EXISTS public.office_hour_cancellations (
  office_hour_id uuid        NOT NULL,
  day            date        NOT NULL,
  created_at     timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT office_hour_cancellations_pkey PRIMARY KEY (office_hour_id, day),
  CONSTRAINT office_hour_cancellations_office_hour_id_fkey FOREIGN KEY (office_hour_id)
    REFERENCES public.office_hours (id) ON DELETE CASCADE
);

ALTER TABLE public.office_hours ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.office_hour_cancellations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.office_hours, public.office_hour_cancellations FROM anon, authenticated;

COMMIT;
