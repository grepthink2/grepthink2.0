import { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { api } from '@/lib/api';
import { useClass } from '@/lib/classContext';
import { TabPanel, Tabs } from '@/components/Tabs/Tabs';
import { ModulesAssignments } from '@features/app/components/Modules/ModulesAssignments';
import { TsrViewer } from '@features/app/components/TSRS/viewer/TsrViewer';
import { tsrAddress, useTsrAddress } from '@features/app/components/TSRS/viewer/useTsrAddress';
import { byTeamName, type ViewerTeam } from '@features/app/components/TSRS/viewer/viewerTeams';
import './Modules.scss';

type ModulesTab = 'assignments' | 'teams';

const ASSIGNMENTS = '/app/modules';
const TSR_PATHS = { all: '/app/modules?tab=teams', one: '/app/modules/tsr/' };

/**
 * "TSRs by team": the class's teams in the TSR viewer. While the other tab is shown the viewer stays
 * where it was (`active` false), so coming back finds everything as it was left.
 */
function ModulesTsrs({ classId, active, onTeamShown }: {
  classId: string;
  active: boolean;
  onTeamShown: (teamId: string | undefined) => void;
}) {
  const [teams, setTeams] = useState<ViewerTeam[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let ignore = false;
    api.getClassProjects(classId).then(
      ({ projects }) => {
        if (!ignore) setTeams(projects.map((p) => ({ id: p.id, name: p.name, members: p.member_count })).sort(byTeamName));
      },
      (e: unknown) => {
        if (!ignore) setError(e instanceof Error && e.message ? e.message : 'Failed to load teams');
      },
    );
    return () => {
      ignore = true;
    };
  }, [classId, attempt]);

  const address = useTsrAddress(TSR_PATHS, teams, active);
  const { tsrId, teamId } = address;
  const [place, setPlace] = useState({ tsrId, teamId });
  if (active && (place.tsrId !== tsrId || place.teamId !== teamId)) setPlace({ tsrId, teamId });

  // The breadcrumb names the TSR from the address's state, which a reload or a shared link comes without.
  const navigate = useNavigate();
  const { pathname, search, state } = useLocation();
  const unnamed = active && tsrId !== '' && !(state as { assignmentName?: string } | null)?.assignmentName;
  const onShown = useCallback(
    (team: string | undefined, title: string | undefined) => {
      onTeamShown(team);
      if (unnamed && title) navigate(`${pathname}${search}`, { replace: true, state: { assignmentName: title } });
    },
    [onTeamShown, unnamed, navigate, pathname, search],
  );

  return (
    <TsrViewer
      classId={classId}
      teams={teams}
      teamsError={error}
      onRetryTeams={() => {
        setError(null);
        setAttempt((n) => n + 1);
      }}
      tsrId={active ? tsrId : place.tsrId}
      teamId={active ? teamId : place.teamId}
      active={active}
      onTeam={address.showTeam}
      onTsr={address.showTsr}
      onShown={onShown}
    />
  );
}

/** Modules: the class's assignments, and its TSRs team by team. One TSR's address opens the second tab. */
function Modules() {
  const { selectedClass } = useClass();
  const classId = selectedClass?.id;
  const { assignmentId } = useParams<{ assignmentId: string }>();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const tab: ModulesTab = assignmentId || params.get('tab') === 'teams' ? 'teams' : 'assignments';

  // Once opened for a class, the list stays too, so its rows are there when the reader comes back to it.
  const [listOf, setListOf] = useState<string | undefined>(undefined);
  if (tab === 'assignments' && listOf !== classId) setListOf(classId);
  // Once opened for a class, the viewer stays: what it read and what was chosen in it are kept.
  const [viewerOf, setViewerOf] = useState<string | undefined>(undefined);
  if (tab === 'teams' && viewerOf !== classId) setViewerOf(classId);
  // Until an assignment changes: what it read is out of date then, so it starts afresh, on the same team.
  const [changes, setChanges] = useState(0);
  const forgetViewer = useCallback(() => {
    setViewerOf(undefined);
    setChanges((n) => n + 1);
  }, []);
  const lastTeam = useRef<{ classId: string | undefined; teamId: string } | undefined>(undefined);
  const rememberTeam = useCallback((teamId: string | undefined) => {
    if (teamId) lastTeam.current = { classId, teamId };
  }, [classId]);

  if (!classId) {
    return (
      <div className="modules">
        <div className="modules__empty">
          <h2>No Class Selected</h2>
          <p>Please select a class from the sidebar to view modules.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="modules">
      <Tabs
        className="modules__tabs"
        idBase="modules"
        ariaLabel="Modules"
        activation="manual"
        tabs={[{ value: 'assignments', label: 'Assignments' }, { value: 'teams', label: 'TSRs by team' }]}
        value={tab}
        onChange={(next: ModulesTab) => {
          const team = lastTeam.current?.classId === classId ? lastTeam.current?.teamId : undefined;
          navigate(next === 'teams' ? tsrAddress(TSR_PATHS, '', team) : ASSIGNMENTS);
        }}
      />
      <TabPanel idBase="modules" value="assignments" active={tab === 'assignments'} keepMounted focusable={false}>
        {(tab === 'assignments' || listOf === classId) && (
          <ModulesAssignments key={classId} classId={classId} active={tab === 'assignments'} onChanged={forgetViewer} />
        )}
      </TabPanel>
      <TabPanel idBase="modules" value="teams" active={tab === 'teams'} keepMounted focusable={false}>
        {(tab === 'teams' || viewerOf === classId) && (
          <ModulesTsrs key={`${classId} ${changes}`} classId={classId} active={tab === 'teams'} onTeamShown={rememberTeam} />
        )}
      </TabPanel>
    </div>
  );
}

export default Modules;
