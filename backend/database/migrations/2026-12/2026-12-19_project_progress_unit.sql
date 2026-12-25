-- 2026-12-19 — projects.progress_unit: which unit a project's scrum board counts progress in
--
-- 'points' is today's board: a story's bar fills by tasks done, its label and the column headers
-- show points, and nothing requires an estimate. 'hours' counts the estimated hours of done tasks
-- over the estimated hours of all tasks, opens the burnup in hours, and refuses to move a task out
-- of To do without an estimate_hours. projects.controller.create_project writes 'hours' on every
-- project it creates; every project that exists when this is applied stays 'points'.
--
-- EXPAND, idempotent, one transaction. ⚠️  Apply on a database BEFORE the code that reads or writes
-- the column runs against it: on PROD, before beta is merged into main. Without it every request
-- that checks board access reads a column that is not there and answers 500: the scrum board and its
-- summary (the project page's sprint card with it), every scrum write and comment, the pull request
-- refresh, the document endpoints, the connector's board context and import, and creating a project
-- (its insert names the column). The code before it never names the column, so applying this early
-- is safe.
--
-- Applied: DEV — 2026-12-20   PROD — applied, verified 2026-12-24 (catalog check)
--
--   * progress_unit: text, NOT NULL DEFAULT 'points'. The default stays 'points' so a project
--     inserted by code older than this (during the rollout) is a points project; only the new code
--     writes 'hours'. A constant default adds the column without rewriting the table.
--   * projects_progress_unit_valid: progress_unit IN ('points', 'hours'). Dropped and re-added, so
--     running the file again leaves one CHECK.

BEGIN;

-- Fail fast if the lock is contended rather than queue live traffic behind the ALTERs. The column
-- only changes the catalog; the CHECK scans the table once, which every row passes by its default.
SET LOCAL lock_timeout = '5s';

ALTER TABLE public.projects ADD COLUMN IF NOT EXISTS progress_unit text NOT NULL DEFAULT 'points';
ALTER TABLE public.projects DROP CONSTRAINT IF EXISTS projects_progress_unit_valid;
ALTER TABLE public.projects ADD CONSTRAINT projects_progress_unit_valid
  CHECK (progress_unit IN ('points', 'hours'));

COMMIT;

-- Check. Expected right after applying:
--   1. progress_unit: text, NOT NULL, default 'points';
--   2. one constraint, CHECK ((progress_unit = ANY (ARRAY['points'::text, 'hours'::text])));
--   3. no hours project yet: projects_in_hours is 0.
SELECT column_name, data_type, column_default, is_nullable FROM information_schema.columns
 WHERE table_schema = 'public' AND table_name = 'projects' AND column_name = 'progress_unit';
SELECT conname, pg_get_constraintdef(oid) AS definition FROM pg_constraint
 WHERE conrelid = 'public.projects'::regclass AND conname = 'projects_progress_unit_valid';
SELECT count(*) AS projects,
       count(*) FILTER (WHERE progress_unit = 'hours') AS projects_in_hours
  FROM public.projects;
