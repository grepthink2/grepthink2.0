-- 2027-01-02 — profiles.bio and profiles.location: a few words about a person, and where they are
--
-- Both are plain text that a person writes in Settings → Profile and that the people they share a class with can
-- read. The old GrepThink had them, and its import fills them for people without an account here.
--
--   * bio: 500 characters at most. location: 100. NULL: not filled in.
--
-- EXPAND, idempotent, one transaction. ⚠️  Apply it on PROD BEFORE the release that has the two fields: the code reads
-- them for everyone who signs in (GET /api/profiles/me). The release before it names neither, so early is safe.
--
-- Applied: DEV — 2027-01-02 (by Claude with psql, at the maintainer's request)   PROD — pending

BEGIN;

SET LOCAL lock_timeout = '5s';

ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS bio text, ADD COLUMN IF NOT EXISTS location text;
ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_bio_length, DROP CONSTRAINT IF EXISTS profiles_location_length;
ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_bio_length CHECK (char_length(bio) <= 500),
  ADD CONSTRAINT profiles_location_length CHECK (char_length(location) <= 100);

COMMENT ON COLUMN public.profiles.bio IS 'A few words the person wrote about themself. Plain text, 500 characters at most.';
COMMENT ON COLUMN public.profiles.location IS 'Where the person says they are. Plain text, 100 characters at most.';

COMMIT;

-- Check. Expected: two text columns, nullable, without a default, and two validated constraints.
SELECT column_name, data_type, is_nullable, column_default FROM information_schema.columns
 WHERE table_schema = 'public' AND table_name = 'profiles' AND column_name IN ('bio', 'location') ORDER BY 1;
SELECT conname, convalidated, pg_get_constraintdef(oid) AS definition FROM pg_constraint
 WHERE conrelid = 'public.profiles'::regclass AND conname IN ('profiles_bio_length', 'profiles_location_length') ORDER BY 1;

-- Undo (revert the release that reads them first; what people wrote in them is lost):
--   BEGIN;
--   SET LOCAL lock_timeout = '5s';
--   ALTER TABLE public.profiles DROP COLUMN IF EXISTS bio, DROP COLUMN IF EXISTS location;
--   COMMIT;
