/**
 * The viewer's address: the TSR in its path and the team in `?team=`, so a reload or a shared link
 * comes back to both. A team replaces the address, so Back doesn't walk through teams; a TSR adds one.
 */
import { useCallback, useEffect } from 'react';
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import type { ViewerTeam } from './viewerTeams';

interface TsrPaths {
  /** Every TSR of a team. */
  all: string;
  /** One TSR: this, then its id. */
  one: string;
}

/** The address of a team's TSRs, or of one, with the team when it is known. */
export function tsrAddress(paths: TsrPaths, tsrId: string, teamId: string | undefined): string {
  const path = tsrId ? `${paths.one}${encodeURIComponent(tsrId)}` : paths.all;
  if (!teamId) return path;
  return `${path}${path.includes('?') ? '&' : '?'}team=${encodeURIComponent(teamId)}`;
}

export interface TsrAddress {
  tsrId: string;
  teamId: string;
  showTeam: (teamId: string) => void;
  showTsr: (tsrId: string, teamId: string, title: string | undefined) => void;
}

/** `teams`: those the reader may see, null until loaded; a team that isn't among them leaves the address. */
export function useTsrAddress(paths: TsrPaths, teams: readonly ViewerTeam[] | null, active = true): TsrAddress {
  const { all, one } = paths;
  const { assignmentId: tsrId = '' } = useParams<{ assignmentId: string }>();
  const [params] = useSearchParams();
  const teamId = params.get('team') ?? '';
  const { state } = useLocation();
  const navigate = useNavigate();

  const showTeam = useCallback(
    (id: string) => navigate(tsrAddress({ all, one }, tsrId, id), { replace: true, state }),
    [navigate, all, one, tsrId, state],
  );
  const showTsr = useCallback(
    // The breadcrumb reads the TSR's title from here.
    (id: string, team: string, title: string | undefined) =>
      navigate(tsrAddress({ all, one }, id, team), { state: title ? { assignmentName: title } : null }),
    [navigate, all, one],
  );

  const unknown = active && teamId !== '' && teams !== null && !teams.some((t) => t.id === teamId);
  useEffect(() => {
    if (unknown) navigate(tsrAddress({ all, one }, tsrId, undefined), { replace: true, state });
  }, [unknown, navigate, all, one, tsrId, state]);

  return { tsrId, teamId, showTeam, showTsr };
}
