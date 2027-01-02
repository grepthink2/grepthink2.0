-- 2027-01-02 — analytics leaves out the classes of the old GrepThink
--
-- The old site's 40 classes and their people arrive in one night. Analytics is about how this site is used, so
-- they stay out of its numbers and its list of classes. Every row that came from there says so in its id, which
-- starts with 01d01d01 (app/core/imported.py knows the same range).
--
--   * is_imported(uuid): whether a row came from the old site. A range, so no id is read as text. Without a
--     search_path of its own on purpose: with one, Postgres calls it once a row instead of inlining it. It names
--     no table, and its operators are pg_catalog's.
--   * analytics_scope_classes() and analytics_user_roles() with `AND NOT is_imported(…)`; the rest of both is as it
--     was. The counts, conversations, scrum and rollup functions read classes and roles through these two.
--     analytics_trends reads analytics_daily: with this applied before the import, no row of an old class is ever
--     written there. One that is there already holds no activity, so it adds nothing to a chart.
--
-- No table and no row changes, and the answers are the same on a database without old classes. Idempotent, one
-- transaction. The code works with and without it. ⚠️  Apply it on PROD BEFORE the import, so that no rollup and no
-- chart ever counts an old class. Update supabase/schema.sql once it is applied.
--
-- Applied: DEV — 2027-01-02 (by Claude with psql, at the maintainer's request; the three checks below as expected)
--          PROD — pending

BEGIN;

SET LOCAL lock_timeout = '5s';

CREATE OR REPLACE FUNCTION public.is_imported(id uuid) RETURNS boolean
LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
  SELECT id >= '01d01d01-0000-0000-0000-000000000000'::uuid
     AND id <  '01d01d02-0000-0000-0000-000000000000'::uuid;
$$;

COMMENT ON FUNCTION public.is_imported(uuid) IS
  'Whether a row came from the old GrepThink, by its id (01d01d01-…). app/core/imported.py knows the same range.';

CREATE OR REPLACE FUNCTION public.analytics_scope_classes(p_institution uuid, p_class uuid)
RETURNS TABLE (class_id uuid, label text, start_date date, created_at timestamptz)
LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT c.id,
         c.name || CASE WHEN nullif(btrim(c.term), '') IS NOT NULL THEN ' · ' || btrim(c.term) ELSE '' END,
         c.start_date,
         c.created_at
    FROM classes c
   WHERE c.institution_id = p_institution
     AND (p_class IS NULL OR c.id = p_class)
     AND NOT is_imported(c.id);
$$;

CREATE OR REPLACE FUNCTION public.analytics_user_roles()
RETURNS TABLE (user_id uuid, class_id uuid, role text)
LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT ce.user_id, ce.class_id, ce.enrollment_role FROM class_enrollments ce
   WHERE NOT is_imported(ce.class_id)
  UNION ALL
  SELECT c.created_by, c.id, 'instructor' FROM classes c
   WHERE NOT is_imported(c.id);
$$;

-- As the other analytics functions: the backend's role only.
REVOKE ALL ON FUNCTION public.is_imported(uuid)                   FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.analytics_scope_classes(uuid, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.analytics_user_roles()              FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.is_imported(uuid)                   TO service_role;
GRANT EXECUTE ON FUNCTION public.analytics_scope_classes(uuid, uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.analytics_user_roles()              TO service_role;

COMMIT;

-- Check 1. Expected: f, t, t, f.
SELECT public.is_imported('01d01d00-ffff-ffff-ffff-ffffffffffff') AS before_the_first,
       public.is_imported('01d01d01-0000-0000-0000-000000000000') AS the_first,
       public.is_imported('01d01d01-ffff-ffff-ffff-ffffffffffff') AS the_last,
       public.is_imported('01d01d02-0000-0000-0000-000000000000') AS after_the_last;
-- Check 2. Expected: old_in_scope and old_roles are 0, and classes_in_scope is the classes of this site that have a
-- school.
SELECT (SELECT count(*) FROM public.classes WHERE public.is_imported(id)) AS old_classes,
       (SELECT count(*) FROM public.classes WHERE institution_id IS NOT NULL AND NOT public.is_imported(id)) AS classes_here,
       (SELECT count(*) FROM public.institutions i, public.analytics_scope_classes(i.id, NULL)) AS classes_in_scope,
       (SELECT count(*) FROM public.institutions i, public.analytics_scope_classes(i.id, NULL) s
         WHERE public.is_imported(s.class_id)) AS old_in_scope,
       (SELECT count(*) FROM public.analytics_user_roles() r WHERE public.is_imported(r.class_id)) AS old_roles;
-- Check 3. Expected: three rows, each with service_role t and the other two f.
SELECT p.oid::regprocedure AS function,
       has_function_privilege('service_role', p.oid, 'EXECUTE') AS service_role,
       has_function_privilege('authenticated', p.oid, 'EXECUTE') AS authenticated,
       has_function_privilege('anon', p.oid, 'EXECUTE') AS anon
  FROM pg_proc p
 WHERE p.pronamespace = 'public'::regnamespace
   AND p.proname IN ('is_imported', 'analytics_scope_classes', 'analytics_user_roles')
 ORDER BY 1;

-- Undo: the two functions as they were, and then the helper. Their grants stay.
--   BEGIN;
--   SET LOCAL lock_timeout = '5s';
--   CREATE OR REPLACE FUNCTION public.analytics_scope_classes(p_institution uuid, p_class uuid)
--   RETURNS TABLE (class_id uuid, label text, start_date date, created_at timestamptz)
--   LANGUAGE sql STABLE SET search_path = public AS $$
--     SELECT c.id,
--            c.name || CASE WHEN nullif(btrim(c.term), '') IS NOT NULL THEN ' · ' || btrim(c.term) ELSE '' END,
--            c.start_date,
--            c.created_at
--       FROM classes c
--      WHERE c.institution_id = p_institution
--        AND (p_class IS NULL OR c.id = p_class);
--   $$;
--   CREATE OR REPLACE FUNCTION public.analytics_user_roles()
--   RETURNS TABLE (user_id uuid, class_id uuid, role text)
--   LANGUAGE sql STABLE SET search_path = public AS $$
--     SELECT ce.user_id, ce.class_id, ce.enrollment_role FROM class_enrollments ce
--     UNION ALL
--     SELECT c.created_by, c.id, 'instructor' FROM classes c;
--   $$;
--   DROP FUNCTION IF EXISTS public.is_imported(uuid);
--   COMMIT;
