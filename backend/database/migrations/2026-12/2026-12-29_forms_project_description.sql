-- 2026-12-29 — forms: a class's description template for Create Project
--
-- A third use of a form, 'project_description': the prompts a class's Create Project asks for a project's
-- description. The class instructor builds and publishes it like the class's review form. Design:
-- docs/superpowers/specs/2026-12-28-form-builder-design.md, "Amendment, 2026-12-29".
--
--   * forms_use_valid allows the new use.
--   * forms_filled_in_by_valid: filled_in_by is NULL on it, as on a review form.
--   * forms_one_project_description_per_class: a class has at most one.
--   * forms_assignment_pairing is unchanged, and already keeps assignment_id NULL on it.
--   * No table or column is added. A project's description stays one text in projects.description, so nothing
--     writes form_answers or form_submissions for this use.
--
-- EXPAND, idempotent, one transaction: a re-run drops each CHECK and adds it again by name, and skips the index.
-- Both CHECKs only widen, so every row that is there passes and the code that is live is unaffected. Needs
-- 2026-12-28_forms.sql. Until this is applied, creating a description template is refused by the database;
-- everything else works, Create Project included. Apply on DEV before the branch that uses it is tested there,
-- and on PROD before the release that ships it. Update supabase/schema.sql once it is applied.
--
-- Applied: DEV —
--          PROD —
--
-- PREFLIGHT (expect the two uses at most, and no 'project_description'; on a re-run it may be there):
--
--   SELECT use, count(*) FROM public.forms GROUP BY use ORDER BY use;

BEGIN;

-- Fail fast rather than queue live traffic: changing a CHECK briefly locks forms against reads and writes.
SET LOCAL lock_timeout = '5s';

ALTER TABLE public.forms DROP CONSTRAINT IF EXISTS forms_use_valid;
ALTER TABLE public.forms ADD CONSTRAINT forms_use_valid
  CHECK (use IN ('final_review', 'assignment', 'project_description'));
-- The IS NOT NULL is needed: a CHECK that comes out NULL passes.
ALTER TABLE public.forms DROP CONSTRAINT IF EXISTS forms_filled_in_by_valid;
ALTER TABLE public.forms ADD CONSTRAINT forms_filled_in_by_valid
  CHECK ((use IN ('final_review', 'project_description') AND filled_in_by IS NULL)
         OR (use = 'assignment' AND filled_in_by IS NOT NULL AND filled_in_by IN ('each_student', 'team')));

CREATE UNIQUE INDEX IF NOT EXISTS forms_one_project_description_per_class
  ON public.forms (class_id) WHERE use = 'project_description';

COMMIT;

-- Check. Expected: both constraints name 'project_description', forms_assignment_pairing is as it was, and the
-- unique index is there with its WHERE.
SELECT conname, convalidated, pg_get_constraintdef(oid) AS definition
  FROM pg_constraint
 WHERE conrelid = 'public.forms'::regclass
   AND conname IN ('forms_use_valid', 'forms_filled_in_by_valid', 'forms_assignment_pairing')
 ORDER BY conname;
SELECT indexname, indexdef FROM pg_indexes
 WHERE schemaname = 'public' AND tablename = 'forms'
   AND indexname = 'forms_one_project_description_per_class';
