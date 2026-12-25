-- 2026-12-10 — scrum master terms: who held each team's scrum master role, from when until when
--
-- A TSR's Scrum Master step belongs to whoever held the team's scrum master role when the TSR
-- opened (app/tsr/scrum_master.py), and the bell nudges the people who can change the role when a
-- sprint has ended with the same scrum master. Both read these terms.
--
--   * scrum_master_terms: one row per term. Only the trigger below writes it: a term opens when
--     someone becomes a team's scrum master, and closes when they stop being it or leave the team.
--     It never refuses a project_members write: no unique index on open terms, and a membership row
--     whose user_id or project_id is null (both columns are nullable) is skipped. Deleting the team
--     or the person deletes their terms.
--   * The trigger function is SECURITY DEFINER: when an account is deleted, the cascade removes its
--     memberships and the trigger runs as the role that deleted the account, which holds no
--     privileges on this table. Its search_path is pinned, its table names are schema-qualified,
--     and no client role may execute it. A term is never closed before it started, so the order
--     CHECK cannot refuse a membership write.
--   * Backfill: each of today's scrum masters gets an open term from when they joined the team (when
--     they took the role is recorded nowhere).
--   * RLS on and no policies, and the browser roles get nothing (2026-09-21 lock-down): the backend
--     reads the table with the service role.
--
-- EXPAND, idempotent, one transaction: a re-run replaces the function and the trigger and backfills
-- no second term. The code reads the table (TSR submission and editing, the assignment and TSR
-- overview reads, the bell's first page), so apply this on DEV before the branch is tested there and
-- on PROD before the release that ships it. Update supabase/schema.sql once it is applied.
--
-- Applied: DEV 2026-12-10 (by Claude, via the Supabase connector, after a rolled-back rehearsal)
--          PROD — applied, verified 2026-12-24 (catalog check)
--
-- PREFLIGHT (on a first run expect no rows from any of these):
--
--   SELECT table_name FROM information_schema.tables
--    WHERE table_schema = 'public' AND table_name = 'scrum_master_terms';
--
--   -- Teams with two scrum masters: the backfill gives each an open term, and a TSR's scrum
--   -- master is then the one whose term started last.
--   SELECT project_id, count(*) FROM public.project_members
--    WHERE role = 'scrum master' GROUP BY project_id HAVING count(*) > 1;
--
--   -- A person on a team twice: the Check's last two counts would differ.
--   SELECT project_id, user_id, count(*) FROM public.project_members
--    GROUP BY project_id, user_id HAVING count(*) > 1;

BEGIN;

-- Fail fast rather than queue live traffic: the trigger and the foreign keys briefly lock
-- project_members, projects and profiles against writes.
SET LOCAL lock_timeout = '5s';

CREATE TABLE IF NOT EXISTS public.scrum_master_terms (
  id         uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid        NOT NULL,
  user_id    uuid        NOT NULL,
  started_at timestamptz NOT NULL DEFAULT now(),
  ended_at   timestamptz,
  CONSTRAINT scrum_master_terms_project_id_fkey FOREIGN KEY (project_id)
    REFERENCES public.projects (id) ON UPDATE CASCADE ON DELETE CASCADE,
  CONSTRAINT scrum_master_terms_user_id_fkey FOREIGN KEY (user_id)
    REFERENCES public.profiles (id) ON UPDATE CASCADE ON DELETE CASCADE,
  CONSTRAINT scrum_master_terms_order CHECK (ended_at IS NULL OR ended_at >= started_at)
);

CREATE INDEX IF NOT EXISTS scrum_master_terms_project_idx
  ON public.scrum_master_terms (project_id, started_at);

ALTER TABLE public.scrum_master_terms ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.scrum_master_terms FROM anon, authenticated;

CREATE OR REPLACE FUNCTION public.trg_project_members_scrum_master_terms()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- A term ends when its holder stops being the scrum master or leaves the team.
  IF TG_OP IN ('UPDATE', 'DELETE') AND OLD.role = 'scrum master'
     AND OLD.project_id IS NOT NULL AND OLD.user_id IS NOT NULL
     AND (TG_OP = 'DELETE'
          OR NEW.role IS DISTINCT FROM 'scrum master'
          OR NEW.project_id IS DISTINCT FROM OLD.project_id
          OR NEW.user_id IS DISTINCT FROM OLD.user_id) THEN
    -- now() is when the transaction began, which can be before the term started (a promotion
    -- that committed while this write waited on its lock, or a backfilled start): never end a
    -- term before it started, or the order CHECK would refuse the membership write.
    UPDATE public.scrum_master_terms SET ended_at = greatest(now(), started_at)
     WHERE project_id = OLD.project_id AND user_id = OLD.user_id AND ended_at IS NULL;
  END IF;
  -- A term starts when someone becomes the scrum master.
  IF TG_OP IN ('INSERT', 'UPDATE') AND NEW.role = 'scrum master'
     AND NEW.project_id IS NOT NULL AND NEW.user_id IS NOT NULL
     AND (TG_OP = 'INSERT'
          OR OLD.role IS DISTINCT FROM 'scrum master'
          OR NEW.project_id IS DISTINCT FROM OLD.project_id
          OR NEW.user_id IS DISTINCT FROM OLD.user_id) THEN
    INSERT INTO public.scrum_master_terms (project_id, user_id)
    VALUES (NEW.project_id, NEW.user_id);
  END IF;
  RETURN NULL;
END
$$;

REVOKE ALL ON FUNCTION public.trg_project_members_scrum_master_terms()
  FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS project_members_scrum_master_terms ON public.project_members;
CREATE TRIGGER project_members_scrum_master_terms
  AFTER INSERT OR UPDATE OF role, project_id, user_id OR DELETE ON public.project_members
  FOR EACH ROW EXECUTE FUNCTION public.trg_project_members_scrum_master_terms();

-- Today's scrum masters, from when they joined the team (when they took the role is not known).
INSERT INTO public.scrum_master_terms (project_id, user_id, started_at)
SELECT m.project_id, m.user_id, m.created_at
  FROM public.project_members m
 WHERE m.role = 'scrum master' AND m.project_id IS NOT NULL AND m.user_id IS NOT NULL
   AND NOT EXISTS (SELECT 1 FROM public.scrum_master_terms t
                    WHERE t.project_id = m.project_id AND t.user_id = m.user_id
                      AND t.ended_at IS NULL);

COMMIT;

-- Check. Expected right after applying:
--   1. four constraints: scrum_master_terms_order, scrum_master_terms_pkey, and
--      scrum_master_terms_project_id_fkey and scrum_master_terms_user_id_fkey (both ON UPDATE
--      CASCADE ON DELETE CASCADE);
--   2. two indexes: scrum_master_terms_pkey and scrum_master_terms_project_idx;
--   3. the function SECURITY DEFINER with search_path=public, executable by neither anon nor
--      authenticated, and its trigger on project_members enabled ('O');
--   4. RLS on, no policies, no anon / authenticated grants, and service_role may read;
--   5. as many open terms as there are scrum masters on teams.
SELECT conname, pg_get_constraintdef(oid) AS definition
  FROM pg_constraint
 WHERE conrelid = 'public.scrum_master_terms'::regclass
 ORDER BY conname;
SELECT indexname, indexdef FROM pg_indexes
 WHERE schemaname = 'public' AND tablename = 'scrum_master_terms'
 ORDER BY indexname;
SELECT p.prosecdef AS security_definer, p.proconfig,
       has_function_privilege('anon', p.oid, 'EXECUTE')          AS anon_can_execute,
       has_function_privilege('authenticated', p.oid, 'EXECUTE') AS authenticated_can_execute,
       (SELECT t.tgenabled FROM pg_trigger t
         WHERE t.tgname = 'project_members_scrum_master_terms'
           AND t.tgrelid = 'public.project_members'::regclass)  AS trigger_enabled
  FROM pg_proc p
 WHERE p.oid = 'public.trg_project_members_scrum_master_terms'::regproc;
SELECT c.relrowsecurity AS rls_on,
       (SELECT count(*) FROM pg_policies
         WHERE schemaname = 'public' AND tablename = 'scrum_master_terms') AS policies,
       (SELECT count(*) FROM information_schema.role_table_grants g
         WHERE g.table_schema = 'public' AND g.table_name = 'scrum_master_terms'
           AND g.grantee IN ('anon', 'authenticated')) AS client_grants,
       has_table_privilege('service_role', 'public.scrum_master_terms', 'SELECT') AS service_role_reads
  FROM pg_class c
 WHERE c.oid = 'public.scrum_master_terms'::regclass;
SELECT (SELECT count(*) FROM public.scrum_master_terms WHERE ended_at IS NULL) AS open_terms,
       (SELECT count(*) FROM public.project_members
         WHERE role = 'scrum master' AND project_id IS NOT NULL AND user_id IS NOT NULL)
         AS scrum_masters;
