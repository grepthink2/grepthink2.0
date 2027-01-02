-- 2027-01-02 — roster_entries.section: which of the class's sections a roster row is from
--
-- UCSC can split one class into sections, such as 01 and 02, each with a roster file of its own. An upload
-- replaces a class's whole roster today, so the second section's file removes the first one's. With the section on
-- each row, an upload replaces only the sections its file lists. Design:
-- docs/superpowers/specs/2026-12-31-class-sections-design.md.
--
--   * section: text, read from the file's Section column. A number has two digits ('01'), anything else is in
--     capitals ('01A'). NULL: the file named no sections, the student was added by hand, or the row is from before
--     this.
--   * roster_entries_section_valid: letters in capitals, digits, and a space, a dot or a hyphen between them, 20
--     characters at most. NULL passes. app/classes/roster_sections.py (section_name) keeps the same rule.
--   * No unique constraint: a student listed in two sections has two rows, as the table already allows.
--
-- EXPAND, idempotent, one transaction: a re-run skips the column, and drops the CHECK and adds it again. Every row
-- that is there passes, because its section is NULL. The code that is live never names the column, so applying this
-- early is safe. ⚠️  Apply it on a database BEFORE the code that reads the column runs against it: on DEV before the
-- branch is tested there, on PROD before the release that ships it. Without it that code can't read or upload a
-- roster. Update supabase/schema.sql once it is applied.
--
-- Applied: DEV — 2027-01-02 (by Claude with psql, at the maintainer's request; verified: the column, the validated
-- CHECK, and all 523 roster rows kept)   PROD — pending

BEGIN;

-- Fail fast rather than queue live traffic behind the ALTERs. The column changes the catalog only; the CHECK scans
-- the table once.
SET LOCAL lock_timeout = '5s';

ALTER TABLE public.roster_entries ADD COLUMN IF NOT EXISTS section text;
ALTER TABLE public.roster_entries DROP CONSTRAINT IF EXISTS roster_entries_section_valid;
ALTER TABLE public.roster_entries ADD CONSTRAINT roster_entries_section_valid
  CHECK (section IS NULL OR section ~ '^[0-9A-Z]([0-9A-Z .-]{0,18}[0-9A-Z])?$');

COMMENT ON COLUMN public.roster_entries.section IS
  'The class section the roster file lists this student in (01, 01A). NULL: the file named none, or the student was added by hand.';

COMMIT;

-- Check. Expected: section is text, nullable, without a default; one constraint, validated, with the pattern above;
-- and right after the first apply, rows_with_a_section is 0.
SELECT column_name, data_type, is_nullable, column_default,
       col_description('public.roster_entries'::regclass, ordinal_position::int) AS comment
  FROM information_schema.columns
 WHERE table_schema = 'public' AND table_name = 'roster_entries' AND column_name = 'section';
SELECT conname, convalidated, pg_get_constraintdef(oid) AS definition FROM pg_constraint
 WHERE conrelid = 'public.roster_entries'::regclass AND conname = 'roster_entries_section_valid';
SELECT count(*) AS roster_rows, count(section) AS rows_with_a_section FROM public.roster_entries;

-- Undo (revert the release first: the code reads this column):
--   BEGIN;
--   SET LOCAL lock_timeout = '5s';
--   ALTER TABLE public.roster_entries DROP CONSTRAINT IF EXISTS roster_entries_section_valid;
--   ALTER TABLE public.roster_entries DROP COLUMN IF EXISTS section;
--   COMMIT;
-- The rosters stay, and only the section names are lost. A student in two sections is then listed twice until the
-- class's next upload, which replaces its whole roster.
