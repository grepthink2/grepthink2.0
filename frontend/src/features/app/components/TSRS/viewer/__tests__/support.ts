/** An invented class for the viewer's tests: three teams, two TSRs, and what the API answers about them. */
import { vi } from 'vitest';
import type {
  ApiAssignment, ApiAssignmentTsrEntry, ApiProjectMember, ApiTeamTsr, ApiTeamTsrs, ApiTsrNonSubmitter, ApiTsrOverview, TsrQuestion,
} from '@/lib/api';
import type { AnswerLabel } from '../labels';
import { makePart, type TsrPart, type TsrPerson } from '../model';
import type { ViewerTeam } from '../viewerTeams';
import cases from './fixtures/cases.json';

interface CaseEntry extends Record<TsrQuestion, string> {
  id: string;
  from: string;
  about: string;
  percent: number;
}
export interface CaseTeam {
  name: string;
  people: TsrPerson[];
  entries: CaseEntry[];
  expected: Record<TsrQuestion, AnswerLabel[]>;
}
/** Team A shares 10 texts in "Went well" and 6 in "To improve", and rewords 1. Team B shares none. */
export const [TEAM_A, TEAM_B] = cases.teams as CaseTeam[];

export const CLASS_ID = 'c1';

export function tsrRow(id: string, title: string, day: string, more: Partial<ApiAssignment> = {}): ApiAssignment {
  return {
    id,
    Title: title,
    open_date: day,
    close_date: day,
    status: 'publish',
    class_id: CLASS_ID,
    assignment_type: 'tsr',
    due_at: `${day}T23:00:00Z`,
    accept_until: null,
    ...more,
  };
}
export const TSR3 = tsrRow('t3', 'TSR 3', '2026-11-13');
export const TSR4 = tsrRow('t4', 'TSR 4', '2026-12-02');

/** A case team's answers as the API's rows of one TSR. */
export function rowsOf(team: CaseTeam, tsrId: string, projectId: string): ApiAssignmentTsrEntry[] {
  const names = new Map(team.people.map((p) => [p.id, p.name]));
  return team.entries.map((e) => ({
    tsr_id: `${tsrId}/${e.id}`,
    evaluator_id: e.from,
    evaluator_name: names.get(e.from),
    evaluatee_id: e.about,
    evaluatee_name: names.get(e.about),
    project_id: projectId,
    percent_contribution: e.percent,
    positive_feedback: e.went_well,
    constructive_feedback: e.to_improve,
    submitted_at: '2026-11-10T20:00:00Z',
    updated_at: '2026-11-10T20:00:00Z',
  }));
}

export function partOf(team: CaseTeam, missing: ApiTsrNonSubmitter[] = [], tsrId = 't4'): TsrPart {
  return makePart('atlas', tsrId, rowsOf(team, tsrId, 'atlas'), missing, null);
}

/** A part from who wrote what about whom: every answer is to "Went well", with 25% each. */
export function partFrom(
  people: readonly TsrPerson[],
  texts: readonly (readonly [from: string, about: string, text: string])[],
  missing: readonly TsrPerson[] = [],
): TsrPart {
  const names = new Map(people.map((p) => [p.id, p.name]));
  return makePart(
    'atlas',
    't4',
    texts.map(([from, about, text]) => ({
      tsr_id: `${from}-${about}`,
      evaluator_id: from,
      evaluator_name: names.get(from),
      evaluatee_id: about,
      evaluatee_name: names.get(about),
      percent_contribution: 25,
      positive_feedback: text,
    })),
    missing,
    null,
  );
}

type Answered = Pick<ApiTeamTsr, 'entries' | 'non_submitters'>;
const nobody: Answered = { entries: [], non_submitters: TEAM_A.people };
export const ELI = TEAM_B.people[4];

/** By team, then TSR. Birch answered only the older TSR; Cedar never shared a text. */
export const PARTS: Record<string, Record<string, Answered>> = {
  atlas: {
    t4: { entries: rowsOf(TEAM_A, 't4', 'atlas'), non_submitters: [] },
    t3: { entries: rowsOf(TEAM_B, 't3', 'atlas'), non_submitters: [ELI] },
  },
  birch: { t4: nobody, t3: { entries: rowsOf(TEAM_A, 't3', 'birch'), non_submitters: [] } },
  cedar: { t4: { entries: rowsOf(TEAM_B, 't4', 'cedar'), non_submitters: [ELI] }, t3: nobody },
};
export const TEAMS: ViewerTeam[] = [
  { id: 'atlas', name: 'Atlas', members: 5 },
  { id: 'birch', name: 'Birch', members: 5 },
  { id: 'cedar', name: 'Cedar', members: 5 },
];
const TSRS: Record<string, ApiAssignment> = { t3: TSR3, t4: TSR4 };

export function teamAnswer(teamId: string, textChecks = false): ApiTeamTsrs {
  return {
    tsrs: ['t4', 't3'].map((id) => ({ assignment: TSRS[id], scrum_master_id: null, ...PARTS[teamId][id] })),
    text_checks: textChecks,
  };
}

export function overviewAnswer(tsrId: string, textChecks = false): ApiTsrOverview {
  return {
    assignment: TSRS[tsrId],
    projects: TEAMS.map(({ id, name }) => ({ id, name, scrum_master_id: null })),
    entries: TEAMS.flatMap(({ id }) => PARTS[id][tsrId].entries),
    non_submitters_by_project: Object.fromEntries(TEAMS.map(({ id }) => [id, PARTS[id][tsrId].non_submitters])),
    text_checks: textChecks,
  };
}

/** Everyone but Eli, who left the team. */
export const MEMBERS: ApiProjectMember[] = TEAM_A.people.slice(0, 4).map(({ id, name }) => ({
  user_id: id,
  first_name: name.split(' ')[0],
  last_name: name.split(' ')[1],
  email: `${id}@example.edu`,
  project_role: 'member',
  joined_at: '2026-10-01T00:00:00Z',
}));

type Read = ReturnType<typeof vi.fn>;
export interface ViewerApi {
  getTeamTsrs: Read;
  getAssignmentTsrOverview: Read;
  getProjectMembers: Read;
  getClassProjects: Read;
  checkTsrTexts: Read;
}

/** Every read answers with the invented class. */
export function serveClass(api: ViewerApi, textChecks = false) {
  api.getTeamTsrs.mockImplementation((id: string) => Promise.resolve(teamAnswer(id, textChecks)));
  api.getAssignmentTsrOverview.mockImplementation((id: string) => Promise.resolve(overviewAnswer(id, textChecks)));
  api.getProjectMembers.mockResolvedValue({ members: MEMBERS });
  api.getClassProjects.mockResolvedValue({
    projects: TEAMS.map(({ id, name, members }) => ({ id, name, member_count: members })),
  });
  api.checkTsrTexts.mockResolvedValue({ checks: [] });
}

/** The ids a read was asked for, in no particular order. */
export const askedFor = (read: Read): string[] => read.mock.calls.map(([id]) => id as string).sort();

/** A promise to settle by hand. */
export function later<T>() {
  let answer!: (value: T) => void;
  let fail!: (error: Error) => void;
  const promise = new Promise<T>((resolve, reject) => {
    answer = resolve;
    fail = reject;
  });
  return { promise, answer, fail };
}

/** jsdom has no layout: an open menu scrolls its highlighted row into view. */
export function stubScrolling() {
  Element.prototype.scrollIntoView = () => {};
}
