-- 2026-12-16 — TSR submission stats: each TSR's complete and partial teams, counted in Postgres
--
-- Adds tsr_submission_stats(), which the backend calls over .rpc() for the instructor's Modules list
-- and the Dashboard's turn-in card. It answers one row per TSR asked for: the teams it counts, how
-- many are complete and how many partial, the students it counts, how many submitted, and whether it
-- has any responses. The backend used to read every TSR row of a class and count in Python, and
-- PostgREST's 1,000-row cap cut that read short.
--
-- Who counts, for one TSR:
--   * a team member who joined the team (project_members.created_at) at or before the TSR's due_at,
--     or who submitted that TSR for that team; a TSR without a due_at counts today's roster;
--   * a student listed twice on one team once, from their first join; a row without a user, never;
--   * a team with at least one member who counts. It is complete when every member it counts
--     submitted, partial when some did.
--
-- It authorizes nothing: the backend checks the class instructor before calling it, and the browser
-- roles cannot execute it. It changes no table and adds no index.
--
-- EXPAND, idempotent, one transaction.
--
-- Applied: DEV 2026-12-16 (by Claude, via the Supabase connector, after an Opus review)   PROD — applied, verified 2026-12-24 (catalog check)

BEGIN;

CREATE OR REPLACE FUNCTION public.tsr_submission_stats(p_assignment_ids uuid[])
RETURNS TABLE (
  assignment_id      uuid,
  teams_total        integer,
  teams_complete     integer,
  teams_partial      integer,
  students_total     integer,
  students_submitted integer,
  has_responses      boolean
)
LANGUAGE sql STABLE SET search_path = public AS $$
  WITH a AS (
    SELECT id, class_id, coalesce(due_at, now()) AS due_at
    FROM assignments
    WHERE id = ANY (p_assignment_ids) AND assignment_type = 'tsr'
  ),
  members AS (
    -- One row per student per team, from their first join.
    SELECT p.class_id, pm.project_id, pm.user_id, min(pm.created_at) AS joined_at
    FROM projects p
    JOIN project_members pm ON pm.project_id = p.id
    WHERE p.class_id IN (SELECT class_id FROM a) AND pm.user_id IS NOT NULL
    GROUP BY p.class_id, pm.project_id, pm.user_id
  ),
  submitted AS (
    SELECT DISTINCT t.assignment_id, t.project_id, t.evaluator_id
    FROM "TSRs" t
    WHERE t.assignment_id IN (SELECT id FROM a) AND t.evaluator_id IS NOT NULL
  ),
  counted AS (
    -- The members a TSR counts: on the team by its due date, or submitted it.
    SELECT a.id AS aid, m.project_id, (s.evaluator_id IS NOT NULL) AS done
    FROM a
    JOIN members m ON m.class_id = a.class_id
    LEFT JOIN submitted s
      ON s.assignment_id = a.id AND s.project_id = m.project_id AND s.evaluator_id = m.user_id
    WHERE m.joined_at <= a.due_at OR s.evaluator_id IS NOT NULL
  ),
  teams AS (
    SELECT aid, project_id, count(*) AS team_size, count(*) FILTER (WHERE done) AS done
    FROM counted
    GROUP BY aid, project_id
  )
  SELECT a.id,
         count(t.project_id)::int,
         (count(t.project_id) FILTER (WHERE t.done = t.team_size))::int,
         (count(t.project_id) FILTER (WHERE t.done > 0 AND t.done < t.team_size))::int,
         coalesce(sum(t.team_size), 0)::int,
         coalesce(sum(t.done), 0)::int,
         EXISTS (
           SELECT 1 FROM "TSRs" x JOIN projects p ON p.id = x.project_id
           WHERE x.assignment_id = a.id AND p.class_id = a.class_id
         )
  FROM a
  LEFT JOIN teams t ON t.aid = a.id
  GROUP BY a.id, a.class_id;
$$;

REVOKE ALL ON FUNCTION public.tsr_submission_stats(uuid[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.tsr_submission_stats(uuid[]) TO service_role;

COMMIT;
