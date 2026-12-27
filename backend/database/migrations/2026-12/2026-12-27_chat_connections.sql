-- 2026-12-27 — Team chat: the Discord tables become the tables of every chat service
--
-- A team will be able to connect a channel of its Slack workspace beside, or instead of, its Discord
-- one, so the two Discord tables (2026-12-10_discord_connections.sql) are renamed in place and each row
-- says which service it belongs to.
--
--   * discord_connections becomes chat_connections: at most one row per team and service (the primary key
--     is project_id, provider), and a channel belongs to one team (unique per provider, workspace_id,
--     channel_id). workspace_id was guild_id. webhook_secret was webhook_token: what posts to the channel,
--     stored as it is because it must be replayed, and returned by no route. webhook_id may be NULL:
--     Slack gives none. Existing rows are 'discord'. provider has no default: a writer names the service.
--   * discord_posts becomes chat_posts: each reminder is queued once per service (unique per provider,
--     dedupe_key). A row points at its team's connection to that service, so disconnecting one service
--     deletes that service's queue and leaves the other's.
--   * RLS stays on with no policies, and the browser roles get nothing (2026-09-21 lock-down).
--
-- NOT additive: the release before this one reads the old names. From this SQL until the release that
-- reads the new ones, the Discord routes answer a database error and the reminder steps of the tick do
-- nothing. Apply it back to back with that release.
--
-- Idempotent, one transaction. With the Discord tables there, they are renamed and their rows kept; with
-- the chat tables there, a re-run changes nothing; with neither, the chat tables are created. Any other
-- mix (both pairs, or half of one) stops with an error and changes nothing. Do not run
-- 2026-12-10_discord_connections.sql after this file: it would create the old tables again, empty.
-- Update supabase/schema.sql once it is applied.
--
-- Applied: DEV — 2026-12-27 (verified by catalog check: the row of each table kept, both tables with RLS on
--                 and no policies, eleven constraints and six indexes, none named discord_, no grants to anon
--                 or authenticated)
--          PROD —
--
-- PREFLIGHT (expect the two discord_ tables; on a re-run, the two chat_ tables; on a database that never
-- had either, no rows):
--
--   SELECT table_name FROM information_schema.tables
--    WHERE table_schema = 'public'
--      AND table_name IN ('discord_connections', 'discord_posts', 'chat_connections', 'chat_posts')
--    ORDER BY table_name;

BEGIN;

-- Fail fast rather than queue live traffic: the renames lock both tables, and creating them instead
-- briefly locks projects and profiles against writes.
SET LOCAL lock_timeout = '5s';

-- 1. Rename the Discord tables, when they are there. The transaction makes this all or nothing, so the
--    tables' names alone say whether it has run.
DO $$
DECLARE
  old_tables integer := num_nonnulls(
    to_regclass('public.discord_connections'), to_regclass('public.discord_posts'));
  new_tables integer := num_nonnulls(
    to_regclass('public.chat_connections'), to_regclass('public.chat_posts'));
BEGIN
  IF old_tables = 1 OR new_tables = 1 OR (old_tables > 0 AND new_tables > 0) THEN
    RAISE EXCEPTION 'expected both discord_ tables, both chat_ tables or neither; found % discord_ and % chat_',
      old_tables, new_tables;
  END IF;

  IF old_tables = 0 THEN
    RETURN;
  END IF;

  ALTER TABLE public.discord_connections RENAME TO chat_connections;
  ALTER TABLE public.discord_posts RENAME TO chat_posts;

  -- The posts' foreign key rests on the connections' primary key, so it goes before that key changes
  -- and comes back after.
  ALTER TABLE public.chat_posts DROP CONSTRAINT discord_posts_project_id_fkey;

  ALTER TABLE public.chat_connections RENAME COLUMN guild_id TO workspace_id;
  ALTER TABLE public.chat_connections RENAME COLUMN webhook_token TO webhook_secret;
  ALTER TABLE public.chat_connections ALTER COLUMN webhook_id DROP NOT NULL;

  -- The default fills the rows already there, then goes.
  ALTER TABLE public.chat_connections ADD COLUMN provider text NOT NULL DEFAULT 'discord';
  ALTER TABLE public.chat_connections ALTER COLUMN provider DROP DEFAULT;
  ALTER TABLE public.chat_posts ADD COLUMN provider text NOT NULL DEFAULT 'discord';
  ALTER TABLE public.chat_posts ALTER COLUMN provider DROP DEFAULT;

  ALTER TABLE public.chat_connections DROP CONSTRAINT discord_connections_pkey;
  ALTER TABLE public.chat_connections
    ADD CONSTRAINT chat_connections_pkey PRIMARY KEY (project_id, provider);
  ALTER TABLE public.chat_connections DROP CONSTRAINT discord_connections_channel_id_key;
  ALTER TABLE public.chat_connections
    ADD CONSTRAINT chat_connections_channel_key UNIQUE (provider, workspace_id, channel_id);
  ALTER TABLE public.chat_connections
    ADD CONSTRAINT chat_connections_provider_valid CHECK (provider IN ('discord', 'slack'));
  ALTER TABLE public.chat_connections
    RENAME CONSTRAINT discord_connections_project_id_fkey TO chat_connections_project_id_fkey;
  ALTER TABLE public.chat_connections
    RENAME CONSTRAINT discord_connections_connected_by_fkey TO chat_connections_connected_by_fkey;
  ALTER TABLE public.chat_connections
    RENAME CONSTRAINT discord_connections_state_valid TO chat_connections_state_valid;

  ALTER TABLE public.chat_posts
    ADD CONSTRAINT chat_posts_connection_fkey FOREIGN KEY (project_id, provider)
    REFERENCES public.chat_connections (project_id, provider) ON DELETE CASCADE;
  ALTER TABLE public.chat_posts DROP CONSTRAINT discord_posts_dedupe_key_key;
  ALTER TABLE public.chat_posts
    ADD CONSTRAINT chat_posts_dedupe_key_key UNIQUE (provider, dedupe_key);
  ALTER TABLE public.chat_posts RENAME CONSTRAINT discord_posts_pkey TO chat_posts_pkey;
  ALTER TABLE public.chat_posts RENAME CONSTRAINT discord_posts_kind_valid TO chat_posts_kind_valid;
  ALTER TABLE public.chat_posts RENAME CONSTRAINT discord_posts_status_valid TO chat_posts_status_valid;

  ALTER INDEX public.discord_posts_due_idx RENAME TO chat_posts_due_idx;
  -- Step 3 builds its replacement, on both columns.
  DROP INDEX public.discord_posts_project_id_idx;
END $$;

-- 2. Create the tables where there were none to rename. provider comes last, as the rename leaves it, so
--    both ways end in the same tables.
CREATE TABLE IF NOT EXISTS public.chat_connections (
  project_id           uuid        NOT NULL,
  workspace_id         text        NOT NULL,
  channel_id           text        NOT NULL,
  webhook_id           text,
  webhook_secret       text        NOT NULL,
  connected_by         uuid,
  remind_ta_meetings   boolean     NOT NULL DEFAULT true,
  remind_team_meetings boolean     NOT NULL DEFAULT true,
  remind_final_review  boolean     NOT NULL DEFAULT true,
  remind_deadlines     boolean     NOT NULL DEFAULT true,
  remind_sprints       boolean     NOT NULL DEFAULT true,
  state                text        NOT NULL DEFAULT 'active',
  broken_at            timestamptz,
  created_at           timestamptz NOT NULL DEFAULT now(),
  provider             text        NOT NULL,
  CONSTRAINT chat_connections_pkey PRIMARY KEY (project_id, provider),
  CONSTRAINT chat_connections_project_id_fkey FOREIGN KEY (project_id)
    REFERENCES public.projects (id) ON DELETE CASCADE,
  CONSTRAINT chat_connections_connected_by_fkey FOREIGN KEY (connected_by)
    REFERENCES public.profiles (id) ON DELETE SET NULL,
  CONSTRAINT chat_connections_channel_key UNIQUE (provider, workspace_id, channel_id),
  CONSTRAINT chat_connections_provider_valid CHECK (provider IN ('discord', 'slack')),
  CONSTRAINT chat_connections_state_valid CHECK (state IN ('active', 'broken'))
);

CREATE TABLE IF NOT EXISTS public.chat_posts (
  id           uuid        NOT NULL DEFAULT gen_random_uuid(),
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
  provider     text        NOT NULL,
  CONSTRAINT chat_posts_pkey PRIMARY KEY (id),
  CONSTRAINT chat_posts_connection_fkey FOREIGN KEY (project_id, provider)
    REFERENCES public.chat_connections (project_id, provider) ON DELETE CASCADE,
  CONSTRAINT chat_posts_dedupe_key_key UNIQUE (provider, dedupe_key),
  CONSTRAINT chat_posts_kind_valid
    CHECK (kind IN ('ta_meeting', 'meeting', 'final_review', 'deadline', 'sprint')),
  CONSTRAINT chat_posts_status_valid
    CHECK (status IN ('pending', 'sending', 'sent', 'skipped', 'failed'))
);

-- 3. Indexes. What a tick reads: the rows still to post, by when they are due.
CREATE INDEX IF NOT EXISTS chat_posts_due_idx
  ON public.chat_posts (due_at)
  WHERE status IN ('pending', 'sending');

-- The foreign key's side of a disconnect's cascade, and a broken connection's "skip this team's rows".
CREATE INDEX IF NOT EXISTS chat_posts_connection_idx
  ON public.chat_posts (project_id, provider);

-- 4. No browser role reaches either table.
ALTER TABLE public.chat_connections ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chat_posts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.chat_connections FROM anon, authenticated;
REVOKE ALL ON public.chat_posts FROM anon, authenticated;

COMMIT;
