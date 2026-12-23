/**
 * What the staff viewer has read, kept while the page is open (the page keys the viewer by class, so
 * another class starts empty, and Modules starts it afresh when an assignment changes). Parts are kept by team and TSR and come in two ways: a team's own route
 * fills its row, every TSR of one team; a TSR's overview fills a column, every team of one TSR. What is
 * shown comes from here, whichever read brought it. No address is read twice, except by a retry after
 * it failed.
 */
import { useCallback, useMemo, useReducer, useRef } from 'react';
import { api, type ApiAssignment, type ApiProjectMember, type ApiTeamTsrs, type ApiTsrOverview } from '@/lib/api';
import { makePart, type TsrPart } from './model';

/** How a read stands; none for one that was never asked for. */
export type ReadState = { status: 'loading' } | { status: 'done' } | { status: 'failed'; message: string };

/** How many overviews are read at a time for the counts of every team. */
const AT_A_TIME = 3;
const LOADING: ReadState = { status: 'loading' };
const DONE: ReadState = { status: 'done' };

type ById<T> = Readonly<Record<string, T>>;

export interface TsrData {
  tsrs: ById<ApiAssignment>;
  /** Rows a saved late window brought: a read that started before the save doesn't undo it. */
  saved: ById<ApiAssignment>;
  /** By team, then by TSR. */
  parts: ById<ById<TsrPart>>;
  /** The TSRs of each team its own route gave, newest first. */
  teamTsrs: ById<string[]>;
  members: ById<ApiProjectMember[]>;
  teamReads: ById<ReadState>;
  overviewReads: ById<ReadState>;
  /** Whether the check on close calls is switched on. */
  textChecks: boolean;
}

const EMPTY: TsrData = {
  tsrs: {},
  saved: {},
  parts: {},
  teamTsrs: {},
  members: {},
  teamReads: {},
  overviewReads: {},
  textChecks: false,
};

type Action =
  | { type: 'team'; id: string; read: ReadState; answer?: ApiTeamTsrs }
  | { type: 'overview'; id: string; read: ReadState; answer?: ApiTsrOverview }
  | { type: 'members'; id: string; members: ApiProjectMember[] }
  | { type: 'saved'; tsr: ApiAssignment };

/** `data` with these parts added. One that is there already stays, so nothing is compared twice. */
function withParts(data: TsrData, parts: TsrPart[]): TsrData['parts'] {
  const next: Record<string, ById<TsrPart>> = { ...data.parts };
  for (const part of parts) {
    if (!next[part.teamId]?.[part.tsrId]) next[part.teamId] = { ...next[part.teamId], [part.tsrId]: part };
  }
  return next;
}

function reduce(data: TsrData, action: Action): TsrData {
  switch (action.type) {
    case 'team': {
      const next = { ...data, teamReads: { ...data.teamReads, [action.id]: action.read } };
      if (!action.answer) return next;
      const { tsrs, text_checks: textChecks } = action.answer;
      return {
        ...next,
        tsrs: { ...data.tsrs, ...Object.fromEntries(tsrs.map((t) => [t.assignment.id, t.assignment])) },
        parts: withParts(
          data,
          tsrs.map((t) => makePart(action.id, t.assignment.id, t.entries, t.non_submitters, t.scrum_master_id)),
        ),
        teamTsrs: { ...data.teamTsrs, [action.id]: tsrs.map((t) => t.assignment.id) },
        textChecks: textChecks === true,
      };
    }
    case 'overview': {
      const next = { ...data, overviewReads: { ...data.overviewReads, [action.id]: action.read } };
      if (!action.answer) return next;
      const { assignment, projects, entries, non_submitters_by_project: missing, text_checks: textChecks } = action.answer;
      return {
        ...next,
        tsrs: { ...data.tsrs, [action.id]: assignment },
        parts: withParts(
          data,
          projects.map((p) =>
            makePart(p.id, action.id, entries.filter((e) => e.project_id === p.id), missing[p.id] ?? [], p.scrum_master_id),
          ),
        ),
        textChecks: textChecks === true,
      };
    }
    case 'members':
      return { ...data, members: { ...data.members, [action.id]: action.members } };
    case 'saved':
      return { ...data, saved: { ...data.saved, [action.tsr.id]: action.tsr } };
  }
}

const failure = (error: unknown): ReadState => ({
  status: 'failed',
  message: error instanceof Error && error.message ? error.message : 'Failed to load TSR responses',
});

export interface TsrStore {
  data: TsrData;
  /** Each asks once; again only after a failure, with `retry`. */
  readTeam: (teamId: string, retry?: boolean) => void;
  readOverview: (tsrId: string, retry?: boolean) => void;
  /** Several overviews, three at a time. */
  readOverviews: (tsrIds: readonly string[], retry?: boolean) => void;
  readMembers: (teamId: string) => void;
  /** A TSR's row as the server has it after a late window was saved. */
  replaceTsr: (tsr: ApiAssignment) => void;
}

export function useTsrStore(classId: string): TsrStore {
  const [data, tell] = useReducer(reduce, EMPTY);
  /** The reads that are under way or done, by their address. */
  const asked = useRef(new Set<string>());
  const failed = useRef(new Set<string>());

  /** Whether to ask for `key` now; marks it asked. */
  const claim = useCallback((key: string, retry: boolean) => {
    if (asked.current.has(key) || (failed.current.has(key) && !retry)) return false;
    asked.current.add(key);
    failed.current.delete(key);
    return true;
  }, []);
  const giveBack = useCallback((key: string) => {
    asked.current.delete(key);
    failed.current.add(key);
  }, []);

  const readTeam = useCallback(
    (id: string, retry = false) => {
      const key = `team ${id}`;
      if (!claim(key, retry)) return;
      tell({ type: 'team', id, read: LOADING });
      api.getTeamTsrs(id).then(
        (answer) => tell({ type: 'team', id, read: DONE, answer }),
        (error: unknown) => {
          giveBack(key);
          tell({ type: 'team', id, read: failure(error) });
        },
      );
    },
    [claim, giveBack],
  );

  /** The overviews still to ask for, and how many are under way: one line for every caller. */
  const queue = useRef<string[]>([]);
  const running = useRef(0);
  const askNext = useCallback(async function next(): Promise<void> {
    if (running.current >= AT_A_TIME) return;
    const id = queue.current.shift();
    if (id === undefined) return;
    running.current += 1;
    try {
      const answer = await api.getAssignmentTsrOverview(id);
      // An instructor may read another class's TSR by its address, but not among this class's teams.
      if (answer.assignment.class_id !== classId) throw new Error('This TSR belongs to another class.');
      tell({ type: 'overview', id, read: DONE, answer });
    } catch (error) {
      giveBack(`overview ${id}`);
      tell({ type: 'overview', id, read: failure(error) });
    }
    running.current -= 1;
    return next();
  }, [classId, giveBack]);

  const readOverviews = useCallback(
    (ids: readonly string[], retry = false) => {
      const waiting = ids.filter((id) => claim(`overview ${id}`, retry));
      for (const id of waiting) tell({ type: 'overview', id, read: LOADING });
      queue.current.push(...waiting);
      for (let i = 0; i < Math.min(AT_A_TIME, waiting.length); i++) void askNext();
    },
    [claim, askNext],
  );
  const readOverview = useCallback((id: string, retry = false) => readOverviews([id], retry), [readOverviews]);

  const readMembers = useCallback(
    (id: string) => {
      if (!claim(`members ${id}`, false)) return;
      // Only the contact cards need them: without the list there are no cards, and that is all.
      api.getProjectMembers(id).then(
        ({ members }) => tell({ type: 'members', id, members }),
        () => {},
      );
    },
    [claim],
  );

  const replaceTsr = useCallback((tsr: ApiAssignment) => tell({ type: 'saved', tsr }), []);

  return useMemo(
    () => ({ data, readTeam, readOverview, readOverviews, readMembers, replaceTsr }),
    [data, readTeam, readOverview, readOverviews, readMembers, replaceTsr],
  );
}

export const tsrOf = (data: TsrData, id: string): ApiAssignment | undefined => data.saved[id] ?? data.tsrs[id];
