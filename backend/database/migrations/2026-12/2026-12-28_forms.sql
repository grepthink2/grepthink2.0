-- 2026-12-28 — forms: an instructor's own review form and custom assignments, their versions and the answers
--
-- A class instructor builds a form out of blocks (app/forms): the class's final review form, which staff fill
-- in for each team, or a custom assignment's form, which students fill in. Design:
-- docs/superpowers/specs/2026-12-28-form-builder-design.md.
--
--   * forms: one row per form. use is 'final_review' (one per class: forms_one_review_per_class) or 'assignment'
--     (one per assignment: forms_assignment_unique), and assignment_id is set exactly for the second
--     (forms_assignment_pairing). filled_in_by says who hands in an assignment's form, 'each_student' or 'team',
--     and is NULL on a review form (forms_filled_in_by_valid). started_from is what the form was copied from.
--     team_page_on is a review form's "Show to students". draft is the list of blocks being edited, an array of
--     at most 256 KiB, and draft_rev goes up by one with every write of it: a save that names an older rev is
--     refused by the backend. published_version is the version in use, NULL until the first publish; it has no
--     foreign key, because the version row is written first and the two tables would point at each other.
--   * form_versions: the blocks as they were published, numbered from 1. A row never changes once its form
--     points at it.
--   * form_answers: one row per answer. The backend derives id from what the row answers (form, project, role,
--     respondent, block, subject), so one answer has one possible row and the primary key is the only unique
--     rule. version is the one it was given under. respondent_role is a staff role on a review, 'student' or
--     'team' on an assignment; respondent_id is the student, and set exactly for 'student'
--     (form_answers_respondent_pairing). subject_id is the member the answer is about, on a question asked for
--     each member. project_id is NULL for a student on no team. A cleared answer is a deleted row, so value is
--     never NULL.
--   * form_submissions: one row per hand-in of an assignment's form, its id derived from form, project and
--     respondent. submitted_at keeps the first time, updated_at the last.
--   * Deleting a class, an assignment or a form deletes everything under it; deleting a project, or the profile
--     an answer is by or about, deletes those answers and hand-ins. A deleted author (created_by, published_by,
--     updated_by, submitted_by) becomes NULL.
--   * RLS on and no policies, and the browser roles get nothing (2026-09-21 lock-down): the backend reads and
--     writes the four tables with the service role.
--
-- EXPAND, idempotent, one transaction: a re-run skips the tables and the indexes, and drops each CHECK and adds
-- it again by name. Nothing reads these tables before the code that uses them deploys, and until this is
-- applied the forms routes answer a database error, and a team's final review page cannot write its review notes,
-- since it cannot tell whether the class has a form. Everything else works. Apply on DEV before the branch
-- is tested there, and on PROD before the release that ships it. Update supabase/schema.sql once it is applied.
--
-- Applied: DEV — 2026-12-28 (by Claude, via the Supabase connector, after a rolled-back rehearsal; catalog check)
--          PROD —
--
-- PREFLIGHT (expect no rows; on a re-run, exactly the four tables):
--
--   SELECT table_name FROM information_schema.tables
--    WHERE table_schema = 'public'
--      AND table_name IN ('forms', 'form_versions', 'form_answers', 'form_submissions');

BEGIN;

-- Fail fast rather than queue live traffic: adding the foreign keys briefly locks classes, assignments,
-- projects and profiles against writes.
SET LOCAL lock_timeout = '5s';

CREATE TABLE IF NOT EXISTS public.forms (
  id                uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  class_id          uuid        NOT NULL,
  use               text        NOT NULL,
  assignment_id     uuid,
  title             text        NOT NULL,
  started_from      text        NOT NULL,
  filled_in_by      text,
  team_page_on      boolean     NOT NULL DEFAULT true,
  draft             jsonb       NOT NULL DEFAULT '[]'::jsonb,
  draft_rev         integer     NOT NULL DEFAULT 0,
  draft_saved_at    timestamptz NOT NULL DEFAULT now(),
  published_version integer,
  published_at      timestamptz,
  created_by        uuid,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT forms_class_id_fkey FOREIGN KEY (class_id)
    REFERENCES public.classes (id) ON DELETE CASCADE,
  CONSTRAINT forms_assignment_id_fkey FOREIGN KEY (assignment_id)
    REFERENCES public.assignments (id) ON DELETE CASCADE,
  CONSTRAINT forms_created_by_fkey FOREIGN KEY (created_by)
    REFERENCES public.profiles (id) ON DELETE SET NULL,
  CONSTRAINT forms_assignment_unique UNIQUE (assignment_id)
);

ALTER TABLE public.forms DROP CONSTRAINT IF EXISTS forms_use_valid;
ALTER TABLE public.forms ADD CONSTRAINT forms_use_valid
  CHECK (use IN ('final_review', 'assignment'));
ALTER TABLE public.forms DROP CONSTRAINT IF EXISTS forms_assignment_pairing;
ALTER TABLE public.forms ADD CONSTRAINT forms_assignment_pairing
  CHECK ((use = 'assignment') = (assignment_id IS NOT NULL));
-- The IS NOT NULL is needed: a CHECK that comes out NULL passes.
ALTER TABLE public.forms DROP CONSTRAINT IF EXISTS forms_filled_in_by_valid;
ALTER TABLE public.forms ADD CONSTRAINT forms_filled_in_by_valid
  CHECK ((use = 'final_review' AND filled_in_by IS NULL)
         OR (use = 'assignment' AND filled_in_by IS NOT NULL AND filled_in_by IN ('each_student', 'team')));
ALTER TABLE public.forms DROP CONSTRAINT IF EXISTS forms_title_len;
ALTER TABLE public.forms ADD CONSTRAINT forms_title_len
  CHECK (char_length(title) <= 200);
ALTER TABLE public.forms DROP CONSTRAINT IF EXISTS forms_draft_is_list;
ALTER TABLE public.forms ADD CONSTRAINT forms_draft_is_list
  CHECK (jsonb_typeof(draft) = 'array');
ALTER TABLE public.forms DROP CONSTRAINT IF EXISTS forms_draft_size;
ALTER TABLE public.forms ADD CONSTRAINT forms_draft_size
  CHECK (pg_column_size(draft) <= 262144);

CREATE UNIQUE INDEX IF NOT EXISTS forms_one_review_per_class
  ON public.forms (class_id) WHERE use = 'final_review';
-- A class's forms (the list, the starting points, the cascade from classes), and the cascade from profiles.
CREATE INDEX IF NOT EXISTS forms_class_idx ON public.forms (class_id);
CREATE INDEX IF NOT EXISTS forms_created_by_idx ON public.forms (created_by);

CREATE TABLE IF NOT EXISTS public.form_versions (
  form_id      uuid        NOT NULL,
  version      integer     NOT NULL,
  blocks       jsonb       NOT NULL,
  published_by uuid,
  published_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT form_versions_pkey PRIMARY KEY (form_id, version),
  CONSTRAINT form_versions_form_id_fkey FOREIGN KEY (form_id)
    REFERENCES public.forms (id) ON DELETE CASCADE,
  CONSTRAINT form_versions_published_by_fkey FOREIGN KEY (published_by)
    REFERENCES public.profiles (id) ON DELETE SET NULL
);

ALTER TABLE public.form_versions DROP CONSTRAINT IF EXISTS form_versions_version_valid;
ALTER TABLE public.form_versions ADD CONSTRAINT form_versions_version_valid
  CHECK (version >= 1);
ALTER TABLE public.form_versions DROP CONSTRAINT IF EXISTS form_versions_blocks_is_list;
ALTER TABLE public.form_versions ADD CONSTRAINT form_versions_blocks_is_list
  CHECK (jsonb_typeof(blocks) = 'array');

CREATE INDEX IF NOT EXISTS form_versions_published_by_idx ON public.form_versions (published_by);

CREATE TABLE IF NOT EXISTS public.form_answers (
  id              uuid        PRIMARY KEY,
  form_id         uuid        NOT NULL,
  block_id        text        NOT NULL,
  version         integer     NOT NULL,
  project_id      uuid,
  respondent_role text        NOT NULL,
  respondent_id   uuid,
  subject_id      uuid,
  value           jsonb       NOT NULL,
  updated_by      uuid,
  updated_at      timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT form_answers_form_id_fkey FOREIGN KEY (form_id)
    REFERENCES public.forms (id) ON DELETE CASCADE,
  CONSTRAINT form_answers_project_id_fkey FOREIGN KEY (project_id)
    REFERENCES public.projects (id) ON DELETE CASCADE,
  CONSTRAINT form_answers_respondent_id_fkey FOREIGN KEY (respondent_id)
    REFERENCES public.profiles (id) ON DELETE CASCADE,
  CONSTRAINT form_answers_subject_id_fkey FOREIGN KEY (subject_id)
    REFERENCES public.profiles (id) ON DELETE CASCADE,
  CONSTRAINT form_answers_updated_by_fkey FOREIGN KEY (updated_by)
    REFERENCES public.profiles (id) ON DELETE SET NULL
);

ALTER TABLE public.form_answers DROP CONSTRAINT IF EXISTS form_answers_block_id_valid;
ALTER TABLE public.form_answers ADD CONSTRAINT form_answers_block_id_valid
  CHECK (block_id ~ '^[A-Za-z0-9_-]{1,40}$');
ALTER TABLE public.form_answers DROP CONSTRAINT IF EXISTS form_answers_version_valid;
ALTER TABLE public.form_answers ADD CONSTRAINT form_answers_version_valid
  CHECK (version >= 1);
ALTER TABLE public.form_answers DROP CONSTRAINT IF EXISTS form_answers_role_valid;
ALTER TABLE public.form_answers ADD CONSTRAINT form_answers_role_valid
  CHECK (respondent_role IN ('meeting_ta', 'review_ta', 'instructor', 'student', 'team'));
ALTER TABLE public.form_answers DROP CONSTRAINT IF EXISTS form_answers_respondent_pairing;
ALTER TABLE public.form_answers ADD CONSTRAINT form_answers_respondent_pairing
  CHECK ((respondent_role = 'student') = (respondent_id IS NOT NULL));

-- A team's answers and a student's, within one form; then the cascades from projects and profiles.
CREATE INDEX IF NOT EXISTS form_answers_form_project_idx ON public.form_answers (form_id, project_id);
CREATE INDEX IF NOT EXISTS form_answers_form_respondent_idx ON public.form_answers (form_id, respondent_id);
CREATE INDEX IF NOT EXISTS form_answers_project_idx ON public.form_answers (project_id);
CREATE INDEX IF NOT EXISTS form_answers_respondent_idx
  ON public.form_answers (respondent_id) WHERE respondent_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS form_answers_subject_idx
  ON public.form_answers (subject_id) WHERE subject_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS form_answers_updated_by_idx ON public.form_answers (updated_by);

CREATE TABLE IF NOT EXISTS public.form_submissions (
  id            uuid        PRIMARY KEY,
  form_id       uuid        NOT NULL,
  project_id    uuid,
  respondent_id uuid,
  version       integer     NOT NULL,
  submitted_at  timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  submitted_by  uuid,
  CONSTRAINT form_submissions_form_id_fkey FOREIGN KEY (form_id)
    REFERENCES public.forms (id) ON DELETE CASCADE,
  CONSTRAINT form_submissions_project_id_fkey FOREIGN KEY (project_id)
    REFERENCES public.projects (id) ON DELETE CASCADE,
  CONSTRAINT form_submissions_respondent_id_fkey FOREIGN KEY (respondent_id)
    REFERENCES public.profiles (id) ON DELETE CASCADE,
  CONSTRAINT form_submissions_submitted_by_fkey FOREIGN KEY (submitted_by)
    REFERENCES public.profiles (id) ON DELETE SET NULL
);

ALTER TABLE public.form_submissions DROP CONSTRAINT IF EXISTS form_submissions_version_valid;
ALTER TABLE public.form_submissions ADD CONSTRAINT form_submissions_version_valid
  CHECK (version >= 1);

CREATE INDEX IF NOT EXISTS form_submissions_form_idx ON public.form_submissions (form_id);
CREATE INDEX IF NOT EXISTS form_submissions_project_idx ON public.form_submissions (project_id);
CREATE INDEX IF NOT EXISTS form_submissions_respondent_idx
  ON public.form_submissions (respondent_id) WHERE respondent_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS form_submissions_submitted_by_idx ON public.form_submissions (submitted_by);

ALTER TABLE public.forms ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.form_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.form_answers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.form_submissions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.forms, public.form_versions, public.form_answers, public.form_submissions
  FROM anon, authenticated;
GRANT ALL ON public.forms, public.form_versions, public.form_answers, public.form_submissions TO service_role;

COMMIT;

-- Check. Expected right after applying: the constraints and the indexes named above, RLS on for all four
-- tables, no policies, no anon or authenticated grants, and no rows yet.
SELECT conrelid::regclass AS "table", conname, pg_get_constraintdef(oid) AS definition
  FROM pg_constraint
 WHERE conrelid IN ('public.forms'::regclass, 'public.form_versions'::regclass,
                    'public.form_answers'::regclass, 'public.form_submissions'::regclass)
 ORDER BY 1, 2;
SELECT tablename, indexname, indexdef FROM pg_indexes
 WHERE schemaname = 'public'
   AND tablename IN ('forms', 'form_versions', 'form_answers', 'form_submissions')
 ORDER BY tablename, indexname;
SELECT c.relname AS "table", c.relrowsecurity AS rls_on,
       (SELECT count(*) FROM pg_policies x WHERE x.schemaname = 'public' AND x.tablename = c.relname) AS policies,
       (SELECT count(*) FROM information_schema.role_table_grants g
         WHERE g.table_schema = 'public' AND g.table_name = c.relname
           AND g.grantee IN ('anon', 'authenticated')) AS client_grants
  FROM pg_class c
 WHERE c.oid IN ('public.forms'::regclass, 'public.form_versions'::regclass,
                 'public.form_answers'::regclass, 'public.form_submissions'::regclass)
 ORDER BY 1;
