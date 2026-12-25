-- 2026-12-09 — calendar feeds: one private subscription link per person, for Google, Apple or Outlook calendars
--
-- A person turns the link on in Settings → Calendar (app/calendar_feed). The link is
-- /api/calendar/<user_id>.<signature>.ics, the signature an HMAC over the user id and this row's nonce
-- (key CALENDAR_FEED_SECRET, else one derived from SUPABASE_JWT_SECRET). Nothing secret is stored: the nonce
-- alone signs nothing.
--
--   * calendar_feeds: at most one row per person (user_id is the primary key). No row means the link is off.
--     Resetting the link writes a new nonce, so the old link stops working; turning it off deletes the row.
--     last_fetched_at is when a calendar app last read the feed, written at most once an hour. Deleting the
--     profile deletes the row.
--   * RLS on and no policies, and the browser roles get nothing (2026-09-21 lock-down): the backend reads and
--     writes the table with the service role.
--
-- EXPAND, idempotent, one transaction: a re-run skips the table. Until the table exists the Settings section
-- and the feed answer a database error; nothing else reads it. Apply this on DEV before the branch is tested
-- there, and on PROD before the release that ships it. Update supabase/schema.sql once it is applied.
--
-- Applied: DEV — 2026-12-09
--          PROD — applied, verified 2026-12-24 (catalog check)
--
-- PREFLIGHT (expect no rows; on a re-run, exactly the one table):
--
--   SELECT table_name FROM information_schema.tables
--    WHERE table_schema = 'public' AND table_name = 'calendar_feeds';

BEGIN;

-- Fail fast rather than queue live traffic: adding the foreign key briefly locks profiles against writes.
SET LOCAL lock_timeout = '5s';

CREATE TABLE IF NOT EXISTS public.calendar_feeds (
  user_id         uuid        PRIMARY KEY,
  nonce           text        NOT NULL,
  created_at      timestamptz NOT NULL DEFAULT now(),
  last_fetched_at timestamptz,
  CONSTRAINT calendar_feeds_user_id_fkey FOREIGN KEY (user_id)
    REFERENCES public.profiles (id) ON DELETE CASCADE
);

ALTER TABLE public.calendar_feeds ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.calendar_feeds FROM anon, authenticated;

COMMIT;
