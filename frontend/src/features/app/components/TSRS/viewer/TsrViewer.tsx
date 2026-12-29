/**
 * The one TSR viewer staff have: a team, and all of its TSRs or one of them, as graphs or as the raw
 * responses. Modules and TA Review both show it; the address says which team and TSR (useTsrAddress).
 */
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Alert } from '@/components/Alert/Alert';
import { Button } from '@/components/Button/Button';
import { useStagger } from '@/components/hooks/useStagger';
import { FilterChip } from '@/components/FilterChip/FilterChip';
import { FilterChipGroup } from '@/components/FilterChip/FilterChipGroup';
import { IconButton } from '@/components/IconButton/IconButton';
import { SegmentedControl } from '@/components/SegmentedControl/SegmentedControl';
import { Skeleton } from '@/components/Skeleton/Skeleton';
import type { ApiAssignment } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { toProjectMember } from '@features/app/components/Project/projectMembers';
import { HowShared } from './HowShared';
import { Joining } from './Joining';
import {
  byNewestDeadline, countOf, makePart, QUESTIONS, sharedCount, type Kind, type Question, type Side, type TsrPart, type TsrPerson,
} from './model';
import { RawResponses } from './RawResponses';
import { SearchDropdown } from './SearchDropdown';
import { Stroke } from './Stroke';
import { TsrGraph } from './TsrGraph';
import { TsrSection } from './TsrSection';
import { useTextChecks } from './useTextChecks';
import { tsrOf, useTsrStore, type TsrData } from './useTsrStore';
import type { ViewerTeam } from './viewerTeams';
import { dayOf, firstName, nothingFor, sharedPart } from './words';
import './TsrViewer.scss';

interface TsrViewerProps {
  /** Key the viewer by it: another class starts with nothing read. */
  classId: string;
  /** The teams the reader may see, by name; null until they are loaded. */
  teams: readonly ViewerTeam[] | null;
  /** Why the teams couldn't be loaded. */
  teamsError?: string | null;
  onRetryTeams?: () => void;
  /** The TSR shown; '' for all of them. */
  tsrId: string;
  /** The team the address asks for; '' or one that isn't here starts with the first. */
  teamId: string;
  /** False while another tab hides the viewer: then it asks for nothing. @default true */
  active?: boolean;
  onTeam: (teamId: string) => void;
  /** Another TSR ('' for all), with the team shown and the TSR's title. */
  onTsr: (tsrId: string, teamId: string, title: string | undefined) => void;
  /** What is shown, once it is known: the team, and the title of the one TSR. */
  onShown?: (teamId: string | undefined, title: string | undefined) => void;
  /**
   * The class's published TSRs, for a reader who may change one before it opens: the TSR menu then lists
   * those that haven't opened too, after the team's own.
   */
  classTsrs?: readonly ApiAssignment[];
  /** The top of each open TSR. `replaceTsr` takes the TSR's row after a change to it was saved. */
  sectionTop?: (tsr: ApiAssignment, replaceTsr: (tsr: ApiAssignment) => void) => ReactNode;
}

interface Shown {
  tsr: ApiAssignment;
  part: TsrPart;
}

const KINDS: readonly { value: Kind; label: string }[] = [
  { value: 'shared', label: 'Shared text' },
  { value: 'reworded', label: 'Reworded' },
  { value: 'rest', label: 'Own words or too short' },
];

/** The TSRs of a team that are known so far, newest first: its own route's, or those overviews brought. */
function tsrsOf(data: TsrData, teamId: string | undefined): ApiAssignment[] {
  if (!teamId) return [];
  const own = data.teamTsrs[teamId];
  if (own) return own.map((id) => tsrOf(data, id)!);
  const parts = data.parts[teamId] ?? {};
  return Object.keys(parts)
    .map((id) => tsrOf(data, id)!)
    .filter((tsr) => tsr.status === 'publish' || parts[tsr.id].entries.length > 0)
    .sort(byNewestDeadline);
}

/** Every TSR a team's own route has listed: the ones the counts of all teams take. Null before the first. */
function comparedTsrs(data: TsrData): string[] | null {
  const lists = Object.values(data.teamTsrs);
  return lists.length > 0 ? [...new Set(lists.flat())] : null;
}

type Comparison = 'loading' | 'failed' | 'done';

export function TsrViewer({
  classId, teams, teamsError, onRetryTeams, tsrId, teamId, active = true, onTeam, onTsr, onShown, classTsrs, sectionTop,
}: TsrViewerProps) {
  const { user } = useAuth();
  const { data, readTeam, readOverview, readOverviews, readMembers, replaceTsr } = useTsrStore(classId);

  const [mode, setMode] = useState<'graph' | 'raw'>('graph');
  const [show, setShow] = useState<Kind[]>([]);
  const [questions, setQuestions] = useState<Readonly<Record<string, Question>>>({});
  const [onlyShared, setOnlyShared] = useState(false);
  const [menuOpened, setMenuOpened] = useState(false);
  const [memberId, setMemberId] = useState('');
  const [side, setSide] = useState<Side>('about');
  /** The open TSRs; null until the first team's list is in, or a header is pressed. */
  const [opened, setOpened] = useState<readonly string[] | null>(null);
  /** The lines draw themselves in once: until they have, or until anything else happens. */
  const [drawn, setDrawn] = useState(false);
  const stopDrawing = useCallback(() => setDrawn(true), []);

  // ── Which team ──────────────────────────────────────────────
  const overview = tsrId ? data.overviewReads[tsrId] : undefined;
  const overviewSettled = overview?.status === 'done' || overview?.status === 'failed';
  const team = useMemo(() => {
    const asked = teams?.find((t) => t.id === teamId);
    if (asked || !teams) return asked;
    if (!tsrId) return teams[0];
    // With one TSR, the first team that answered it: that takes the overview.
    if (!overviewSettled) return undefined;
    return teams.find((t) => (data.parts[t.id]?.[tsrId]?.entries.length ?? 0) > 0) ?? teams[0];
  }, [teams, teamId, tsrId, overviewSettled, data.parts]);
  const shownTeam = team?.id;

  const [place, setPlace] = useState({ team: shownTeam, tsrId });
  if (place.team !== shownTeam || place.tsrId !== tsrId) {
    setPlace({ team: shownTeam, tsrId });
    if (place.team !== shownTeam) setMemberId('');
    if (place.team !== undefined) setDrawn(true);
  }

  // ── Reading ─────────────────────────────────────────────────
  useEffect(() => {
    if (active && tsrId) readOverview(tsrId);
  }, [active, tsrId, readOverview]);
  useEffect(() => {
    if (!active || !shownTeam) return;
    readMembers(shownTeam);
    // With one TSR the team's other ones only fill the TSR menu, so they come after it.
    if (!tsrId || overviewSettled) readTeam(shownTeam);
  }, [active, shownTeam, tsrId, overviewSettled, readTeam, readMembers]);

  const compared = useMemo(() => comparedTsrs(data), [data]);
  const comparing = !tsrId && (menuOpened || onlyShared);
  useEffect(() => {
    if (active && comparing && compared) readOverviews(compared);
  }, [active, comparing, compared, readOverviews]);

  const ownRead = shownTeam ? data.teamReads[shownTeam] : undefined;
  const comparison = ((): Comparison => {
    if (!tsrId && !compared) return ownRead?.status === 'failed' ? 'failed' : 'loading';
    const reads = (tsrId ? [tsrId] : compared!).map((id) => data.overviewReads[id]?.status);
    if (reads.every((status) => status === 'done')) return 'done';
    return reads.some((status) => status !== 'done' && status !== 'failed') ? 'loading' : 'failed';
  })();
  const retryComparison = () => {
    if (!tsrId && !compared) {
      if (shownTeam) readTeam(shownTeam, true);
      return;
    }
    const failed = (tsrId ? [tsrId] : compared!).filter((id) => data.overviewReads[id]?.status === 'failed');
    readOverviews(failed, true);
  };

  // ── What is shown ───────────────────────────────────────────
  const tsrs = useMemo(() => tsrsOf(data, shownTeam), [data, shownTeam]);
  const theTsr = tsrId ? tsrOf(data, tsrId) : undefined;
  const overviewDone = overview?.status === 'done';
  const sections = useMemo((): Shown[] => {
    if (!shownTeam) return [];
    const parts = data.parts[shownTeam] ?? {};
    if (!tsrId) return tsrs.map((tsr) => ({ tsr, part: parts[tsr.id] }));
    const tsr = tsrOf(data, tsrId);
    // A team the overview doesn't have came after it was read, so it has no answers in it.
    const part = parts[tsrId] ?? (overviewDone ? makePart(shownTeam, tsrId, [], [], null) : undefined);
    return tsr && part ? [{ tsr, part }] : [];
  }, [data, shownTeam, tsrId, tsrs, overviewDone]);

  // The first answer arrives; another team's, or one a retry brought, is there at once.
  const list = useRef<HTMLDivElement>(null);
  const firstRead = tsrId ? overview : ownRead;
  const unread = sections.length === 0 && firstRead?.status !== 'done' && firstRead?.status !== 'failed';
  const reading = !teamsError && (!teams || unread);
  const [answered, setAnswered] = useState(false);
  if (!reading && !answered) setAnswered(true);
  useStagger(list, answered);

  const newest = (sections.find((s) => s.part.entries.length > 0) ?? sections[0])?.tsr.id;
  if (opened === null && !tsrId && newest !== undefined && ownRead?.status === 'done') setOpened([newest]);
  const openIds = useMemo(() => new Set(opened ?? (newest === undefined ? [] : [newest])), [opened, newest]);
  const isOpen = useCallback((id: string) => tsrId !== '' || openIds.has(id), [tsrId, openIds]);

  const questionOf = useCallback((id: string) => questions[id] ?? 'went_well', [questions]);
  const onScreen = useMemo(
    () =>
      sections
        .filter(({ tsr }) => active && isOpen(tsr.id))
        .flatMap(({ tsr, part }) => {
          if (mode === 'graph') return [{ part, question: questionOf(tsr.id) }];
          return show.length > 0 ? QUESTIONS.map(({ value }) => ({ part, question: value })) : [];
        }),
    [sections, active, isOpen, mode, show, questionOf],
  );
  const { checksOf, isWaiting } = useTextChecks(data.textChecks, onScreen);

  const people = useMemo(() => {
    const found = new Map<string, TsrPerson>();
    for (const part of Object.values((shownTeam && data.parts[shownTeam]) || {})) {
      for (const person of part.people) if (!found.has(person.id)) found.set(person.id, person);
    }
    return [...found.values()].sort((a, b) => a.name.localeCompare(b.name));
  }, [data.parts, shownTeam]);
  const member = mode === 'raw' ? people.find((p) => p.id === memberId) : undefined;

  const teamMembers = shownTeam ? data.members[shownTeam] : undefined;
  const members = useMemo(() => new Map((teamMembers ?? []).map((m) => [m.user_id, toProjectMember(m)])), [teamMembers]);

  const title = theTsr?.Title;
  useEffect(() => onShown?.(shownTeam, title), [onShown, shownTeam, title]);

  // ── The team menu ───────────────────────────────────────────
  /** Shared texts by team; null until every team's are known, so none is ever short of some. */
  const shared = useMemo(() => {
    if (comparison !== 'done' || !teams || (!tsrId && !comparing)) return null;
    return new Map(
      teams.map((t) => {
        const parts = data.parts[t.id] ?? {};
        const ids = tsrId ? [tsrId] : (data.teamTsrs[t.id] ?? compared!);
        return [t.id, ids.reduce((n, id) => n + (parts[id] ? sharedCount(parts[id]) : 0), 0)];
      }),
    );
  }, [comparison, comparing, compared, teams, tsrId, data.parts, data.teamTsrs]);
  const listed = (teams ?? []).filter((t) => !onlyShared || !shared || shared.get(t.id)! > 0);
  const at = teams && team ? teams.indexOf(team) : -1;
  const before = at < 0 ? undefined : listed.filter((t) => teams!.indexOf(t) < at).at(-1);
  const after = at < 0 ? undefined : listed.find((t) => teams!.indexOf(t) > at);

  const teamLine = (t: ViewerTeam): string | undefined => {
    const size = tsrId ? data.parts[t.id]?.[tsrId]?.submitted : t.members;
    const sharing = shared?.get(t.id) ?? 0;
    const first = size === undefined ? '' : tsrId ? `${size} submitted` : `${size} ${size === 1 ? 'member' : 'members'}`;
    return (first ? first + sharedPart(sharing) : sharing > 0 ? `${sharing} shared` : '') || undefined;
  };

  if (teams?.length === 0) return <p className="tsr-viewer__empty">No projects in this class yet.</p>;

  // ── The TSR menu ────────────────────────────────────────────
  const ownDone = ownRead?.status === 'done';
  // A team's own list has every published TSR that has opened, so the ones it leaves out haven't.
  const unopened = ownDone ? (classTsrs ?? []).filter(({ id }) => !tsrs.some((own) => own.id === id)) : [];
  const isUnopened = (id: string) => unopened.some((tsr) => tsr.id === id);
  const menuTsrs = [
    ...(theTsr && !tsrs.includes(theTsr) && !isUnopened(tsrId) ? [...tsrs, theTsr].sort(byNewestDeadline) : tsrs),
    ...unopened,
  ];
  const tsrLine = (tsr: ApiAssignment) => {
    if (isUnopened(tsr.id)) return `Opens ${dayOf(tsr.open_date)}`;
    const part = shownTeam ? data.parts[shownTeam]?.[tsr.id] : undefined;
    return `Due ${dayOf(tsr.close_date)}${ownDone && part ? sharedPart(sharedCount(part)) : ''}`;
  };

  const press = (next: Kind[]) => {
    setDrawn(true);
    setShow(next);
    // Asking for shared or reworded text opens the TSRs that have some.
    const asked = next.filter((kind) => kind !== 'rest' && !show.includes(kind));
    const having = sections.filter(({ part }) => asked.some((kind) => countOf(part, kind, checksOf(part)) > 0));
    if (!tsrId && having.length > 0) setOpened([...new Set([...openIds, ...having.map(({ tsr }) => tsr.id)])]);
  };
  const toggle = (id: string) => {
    setDrawn(true);
    setOpened(openIds.has(id) ? [...openIds].filter((other) => other !== id) : [...openIds, id]);
  };
  const openAll = () => setOpened(sections.map(({ tsr }) => tsr.id));
  const allOpen = sections.every(({ tsr }) => openIds.has(tsr.id));

  const body = ({ tsr, part }: Shown) => {
    const checks = checksOf(part);
    if (mode === 'raw') {
      return <RawResponses part={part} dueAt={tsr.due_at} member={member} side={side} show={show} checks={checks} />;
    }
    if (part.entries.length === 0) return <p className="tsr-viewer__empty">No submissions for this team yet.</p>;
    if (show.length > 0 && show.every((kind) => countOf(part, kind, checks) === 0)) {
      return <p className="tsr-viewer__empty">{nothingFor(show)}</p>;
    }
    const question = questionOf(tsr.id);
    return (
      <TsrGraph
        key={part.teamId}
        part={part}
        title={tsr.Title}
        question={question}
        onQuestion={(next) => {
          setDrawn(true);
          setQuestions((had) => ({ ...had, [tsr.id]: next }));
        }}
        show={show}
        checks={checks}
        checked={data.textChecks}
        waiting={isWaiting(part, question)}
        members={members}
        currentUserId={user?.id}
        animate={!drawn}
        onDrawn={stopDrawing}
      />
    );
  };

  const failedRead = (message: string, retry: (() => void) | undefined) => (
    <Alert tone="error" actions={retry && <Button size="sm" variant="outline" onClick={retry}>Try again</Button>}>
      {message}
    </Alert>
  );
  const loading = (
    <div className="tsr-viewer__loading" aria-busy="true">
      <Skeleton height={660} radius={10} />
      {!tsrId && [1, 2, 3].map((i) => <Skeleton key={i} height={50} radius={10} />)}
    </div>
  );
  const status = (): ReactNode => {
    if (teamsError) return failedRead(teamsError, onRetryTeams);
    if (tsrId) {
      if (sections.length > 0) return null;
      if (overview?.status === 'failed') return failedRead(overview.message, () => readOverview(tsrId, true));
      return loading;
    }
    if (ownRead?.status === 'failed') return failedRead(ownRead.message, () => readTeam(shownTeam!, true));
    if (sections.length > 0) return null;
    return ownDone ? <p className="tsr-viewer__empty">No TSR has opened yet.</p> : loading;
  };

  return (
    <div className="tsr-viewer">
      <div className="tsr-viewer__controls">
        <div className="tsr-viewer__control tsr-viewer__control--team">
          <span className="tsr-viewer__label">Team{onlyShared && ' · with shared text'}</span>
          <div className="tsr-viewer__step">
            <SearchDropdown
              label="Team"
              options={listed.map((t) => ({ id: t.id, name: t.name, sub: teamLine(t) }))}
              value={shownTeam ?? ''}
              valueName={team?.name}
              placeholder={teamsError ? 'Not loaded' : 'Loading…'}
              disabled={!teams}
              onChange={onTeam}
              onOpen={() => {
                if (!tsrId) setMenuOpened(true);
              }}
              emptyText="No team has shared text."
              filter={
                <FilterChip size="sm" selected={onlyShared} onClick={() => setOnlyShared(!onlyShared)}>
                  With shared text
                </FilterChip>
              }
              message={
                comparison === 'loading' ? <p role="status">Comparing answers…</p>
                : comparison === 'failed' ? (
                  <>
                    <p role="alert">Some teams couldn't be compared.</p>
                    <Button size="sm" variant="outline" onClick={retryComparison}>Try again</Button>
                  </>
                ) : null
              }
            />
            <IconButton ariaLabel="Previous team" disabled={!before} onClick={() => onTeam(before!.id)}>
              <ChevronLeft size={18} />
            </IconButton>
            <IconButton ariaLabel="Next team" disabled={!after} onClick={() => onTeam(after!.id)}>
              <ChevronRight size={18} />
            </IconButton>
          </div>
        </div>

        <div className="tsr-viewer__control">
          <span className="tsr-viewer__label">TSR</span>
          <SearchDropdown
            label="TSR"
            searchable={false}
            options={[
              { id: '', name: 'All TSRs', sub: ownDone ? `${tsrs.length} so far` : undefined },
              ...menuTsrs.map((tsr) => ({ id: tsr.id, name: tsr.Title, sub: tsrLine(tsr) })),
            ]}
            value={tsrId}
            valueName={tsrId ? title : undefined}
            placeholder={overview?.status === 'failed' ? 'Not loaded' : 'Loading…'}
            disabled={!teams}
            onChange={(id) => onTsr(id, shownTeam ?? teamId, menuTsrs.find((tsr) => tsr.id === id)?.Title)}
            message={
              ownRead?.status === 'failed' && (
                <>
                  <p role="alert">{ownRead.message}</p>
                  <Button size="sm" variant="outline" onClick={() => readTeam(shownTeam!, true)}>Try again</Button>
                </>
              )
            }
          />
        </div>

        <div className="tsr-viewer__control tsr-viewer__control--fit">
          <span className="tsr-viewer__label">View</span>
          <SegmentedControl
            ariaLabel="View"
            value={mode}
            onChange={(next) => {
              setDrawn(true);
              setMode(next);
            }}
            options={[{ value: 'graph', label: 'Graph' }, { value: 'raw', label: 'Raw responses' }]}
          />
        </div>

        <Joining shown={mode === 'raw'} className="tsr-viewer__control">
          <span className="tsr-viewer__label">Member</span>
          <SearchDropdown
            label="Member"
            options={[{ id: '', name: 'All members' }, ...people]}
            value={member?.id ?? ''}
            disabled={people.length === 0}
            onChange={(id) => {
              setMemberId(id);
              if (id && !tsrId) openAll();
            }}
          />
        </Joining>
      </div>

      <div className="tsr-viewer__title">
        <h2>
          {member ? (side === 'about' ? `What teammates said about ${member.name}` : `What ${member.name} said about teammates`)
            : (team?.name ?? (!teamsError && <Skeleton width={180} height={20} />))}
        </h2>
        <Joining shown={member !== undefined} className="tsr-viewer__side">
          {member && (
            <SegmentedControl
              ariaLabel="Answers"
              size="sm"
              value={side}
              onChange={setSide}
              options={[
                { value: 'about', label: `About ${firstName(member.name)}` },
                { value: 'from', label: `From ${firstName(member.name)}` },
              ]}
            />
          )}
        </Joining>
        {!tsrId && sections.length > 0 && (
          <Button
            size="sm"
            variant="ghost"
            className="tsr-viewer__all"
            onClick={() => {
              setDrawn(true);
              if (allOpen) setOpened([]);
              else openAll();
            }}
          >
            {allOpen ? 'Close all' : 'Open all'}
          </Button>
        )}
      </div>

      <div className="tsr-viewer__filters">
        <FilterChipGroup
          ariaLabel="Show"
          size="sm"
          value={show}
          onChange={(next) => press(next as Kind[])}
          options={KINDS.map(({ value, label }) => ({
            value,
            label: <>{mode === 'graph' && <Stroke kind={value} />}{label}</>,
            count: sections.reduce((n, { part }) => n + countOf(part, value, checksOf(part)), 0),
          }))}
        />
        {mode === 'graph' ? (
          <p className="tsr-viewer__legend">
            <span>
              <svg width="12" height="12" aria-hidden="true">
                <circle cx="6" cy="6" r="4.5" fill="none" stroke="currentColor" strokeWidth="1.5" />
              </svg>
              Self-review
            </span>
            {' '}
            <span>Thicker line = higher contribution</span>
          </p>
        ) : (
          <HowShared checked={data.textChecks} align="end" />
        )}
      </div>

      {status()}
      {sections.length > 0 && (
        <div ref={list} className="tsr-viewer__list">
          {sections.map((shown) => {
            const { tsr, part } = shown;
            const open = isOpen(tsr.id);
            return (
              <TsrSection
                // Alone it is always open. One that is closed among all is another section, so the menu folds nothing.
                key={tsrId && !openIds.has(tsr.id) ? `${tsr.id} alone` : tsr.id}
                tsr={tsr}
                part={part}
                unopened={isUnopened(tsr.id)}
                open={open}
                onToggle={tsrId ? undefined : () => toggle(tsr.id)}
              >
                {open && sectionTop?.(tsr, replaceTsr)}
                {open && body(shown)}
              </TsrSection>
            );
          })}
        </div>
      )}
    </div>
  );
}
