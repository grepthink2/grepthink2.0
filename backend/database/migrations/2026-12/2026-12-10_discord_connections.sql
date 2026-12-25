-- 2026-12-10 — Discord: a team's connected channel, and the reminders queued for it
--
-- A team member connects the team to one channel of the team's Discord server from the team's page
-- (app/discord). Discord's install screen hands back a channel webhook, and GrepThink posts the team's
-- reminders to it from the dispatch tick: TA meetings, team meetings, the final review, deadlines, and
-- sprint start and end.
--
--   * discord_connections: at most one row per team (project_id is the primary key), and a channel belongs
--     to one team (channel_id is unique). webhook_token is the secret that posts to the channel: it is stored
--     as it is, because it must be replayed, and no route returns it. One boolean per reminder kind, on by
--     default. state turns 'broken' when Discord answers that the webhook is gone; nothing posts until the
--     team connects again. Deleting the team deletes the row; deleting the profile of the person who
--     connected keeps it (connected_by becomes NULL).
--   * discord_posts: one row per reminder, queued a few minutes before its window opens. dedupe_key is
--     unique, so planning twice queues once. A tick claims a row by moving it from 'pending' to 'sending'
--     in one conditional UPDATE, with a lease in locked_until, so two ticks never post one row. payload
--     holds what the line shows and the fields it was planned from, nothing more. Disconnecting a team
--     deletes its queue (the row cascades from discord_connections).
--   * RLS on and no policies, and the browser roles get nothing (2026-09-21 lock-down): the backend reads
--     and writes both tables with the service role.
--
-- EXPAND, idempotent, one transaction: a re-run skips the tables and the indexes. Until the tables exist
-- the Discord routes answer a database error and the reminder steps of the tick do nothing; nothing else
-- reads them. Apply this on DEV before the branch is tested there, and on PROD before the release that
-- ships it. Update supabase/schema.sql once it is applied.
--
-- Applied: DEV — 2026-12-10 (verified by catalog check: both tables with RLS on and no policies, their
--                 ten constraints and six indexes, no grants to anon or authenticated)
--          PROD — applied, verified 2026-12-24 (catalog check)
--
-- PREFLIGHT (expect no rows; on a re-run, exactly the two tables):
--
--   SELECT table_name FROM information_schema.tables
--    WHERE table_schema = 'public' AND table_name IN ('discord_connections', 'discord_posts');

BEGIN;

-- Fail fast rather than queue live traffic: adding the foreign keys briefly locks projects and profiles
-- against writes.
SET LOCAL lock_timeout = '5s';

CREATE TABLE IF NOT EXISTS public.discord_connections (
  project_id           uuid        PRIMARY KEY,
  guild_id             text        NOT NULL,
  channel_id           text        NOT NULL,
  webhook_id           text        NOT NULL,
  webhook_token        text        NOT NULL,
  connected_by         uuid,
  remind_ta_meetings   boolean     NOT NULL DEFAULT true,
  remind_team_meetings boolean     NOT NULL DEFAULT true,
  remind_final_review  boolean     NOT NULL DEFAULT true,
  remind_deadlines     boolean     NOT NULL DEFAULT true,
  remind_sprints       boolean     NOT NULL DEFAULT true,
  state                text        NOT NULL DEFAULT 'active',
  broken_at            timestamptz,
  created_at           timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT discord_connections_project_id_fkey FOREIGN KEY (project_id)
    REFERENCES public.projects (id) ON DELETE CASCADE,
  CONSTRAINT discord_connections_connected_by_fkey FOREIGN KEY (connected_by)
    REFERENCES public.profiles (id) ON DELETE SET NULL,
  CONSTRAINT discord_connections_channel_id_key UNIQUE (channel_id),
  CONSTRAINT discord_connections_state_valid CHECK (state IN ('active', 'broken'))
);

CREATE TABLE IF NOT EXISTS public.discord_posts (
  id           uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id   uuid        NOT NULL,
  kind         text        NOT NULL,
  dedupe_key   text        NOT NULL,
  payload      jsonb       NOT NULL DEFAULT '{}'::jsonb,
  due_at       timestamptz NOT NULL,
  expires_at   timestamptz NOT NULL,
  status       text        NOT NULL DEFAULT 'pending',
  locked_until timestamptz,
  attempts     integer     NOT NULL DEFAULT 0,
  last_error   text,
  sent_at      timestamptz,
  created_at   timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT discord_posts_project_id_fkey FOREIGN KEY (project_id)
    REFERENCES public.discord_connections (project_id) ON DELETE CASCADE,
  CONSTRAINT discord_posts_dedupe_key_key UNIQUE (dedupe_key),
  CONSTRAINT discord_posts_kind_valid
    CHECK (kind IN ('ta_meeting', 'meeting', 'final_review', 'deadline', 'sprint')),
  CONSTRAINT discord_posts_status_valid
    CHECK (status IN ('pending', 'sending', 'sent', 'skipped', 'failed'))
);

-- What a tick reads: the rows still to post, by when they are due.
CREATE INDEX IF NOT EXISTS discord_posts_due_idx
  ON public.discord_posts (due_at)
  WHERE status IN ('pending', 'sending');

-- The foreign key's side of a disconnect's cascade, and a broken connection's "skip this team's rows".
CREATE INDEX IF NOT EXISTS discord_posts_project_id_idx
  ON public.discord_posts (project_id);

ALTER TABLE public.discord_connections ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.discord_posts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.discord_connections FROM anon, authenticated;
REVOKE ALL ON public.discord_posts FROM anon, authenticated;

COMMIT;
