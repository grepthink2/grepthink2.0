/**
 * One team's part of one TSR as the staff viewer uses it, made from the API's rows, with its labels
 * and counts. A "text" is one answer to one question about one person, so an entry holds two.
 */
import type { ApiAssignment, ApiAssignmentTsrEntry, ApiTsrNonSubmitter, TsrQuestion } from '@/lib/api';
import { isSubmittedLate } from '../tsrLateStatus';
import {
  closeCalls,
  labelTeam,
  nameWords,
  type AnswerLabel,
  type CloseCall,
  type LabelledAnswer,
  type PairChecks,
} from './labels';

export type Question = TsrQuestion;
export const QUESTIONS: readonly { value: Question; label: string }[] = [
  { value: 'went_well', label: 'Went well' },
  { value: 'to_improve', label: 'To improve' },
];

/** What a filter chip and a line's look tell apart. */
export type Kind = 'shared' | 'reworded' | 'rest';

/** `from`: who gave the feedback. `about`: who received it. */
export type Side = 'from' | 'about';

export interface TsrPerson {
  id: string;
  name: string;
}

/** What one person answered about one teammate (or themselves). */
export interface TsrEntry extends Record<Question, string> {
  id: string;
  from: string;
  about: string;
  percent: number;
  row: ApiAssignmentTsrEntry;
}

export interface TsrPart {
  teamId: string;
  tsrId: string;
  /** Everyone who gave or got an answer, and those who should have submitted and didn't, by name. */
  people: TsrPerson[];
  entries: TsrEntry[];
  /** Those the TSR was due from who sent none, by name. */
  missing: TsrPerson[];
  scrumMasterId: string | null;
  /** How many different people gave answers. */
  submitted: number;
}

const UNKNOWN = 'Unknown';
const byName = (a: TsrPerson, b: TsrPerson) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id);

export function makePart(
  teamId: string,
  tsrId: string,
  rows: readonly ApiAssignmentTsrEntry[],
  nonSubmitters: readonly ApiTsrNonSubmitter[],
  scrumMasterId: string | null | undefined,
): TsrPart {
  const people = new Map<string, TsrPerson>();
  const meet = (id: string, name: string | null | undefined) => {
    if (!people.has(id)) people.set(id, { id, name: name?.trim() || UNKNOWN });
  };
  for (const row of rows) {
    meet(row.evaluator_id, row.evaluator_name);
    meet(row.evaluatee_id, row.evaluatee_name);
  }
  for (const { id, name } of nonSubmitters) meet(id, name);
  return {
    teamId,
    tsrId,
    people: [...people.values()].sort(byName),
    entries: rows.map((row) => ({
      id: row.tsr_id,
      from: row.evaluator_id,
      about: row.evaluatee_id,
      percent: row.percent_contribution,
      went_well: row.positive_feedback ?? '',
      to_improve: row.constructive_feedback ?? '',
      row,
    })),
    missing: nonSubmitters.map(({ id }) => people.get(id)!).sort(byName),
    scrumMasterId: scrumMasterId ?? null,
    submitted: new Set(rows.map((row) => row.evaluator_id)).size,
  };
}

/** How many people submitted at or after the deadline. Editing later doesn't count. */
export function lateCount(part: TsrPart, dueAt: string | null | undefined): number {
  return new Set(part.entries.filter((e) => isSubmittedLate(e.row.submitted_at, dueAt)).map((e) => e.from)).size;
}

export type Labels = ReadonlyMap<string, AnswerLabel>;

/** The checks a part's two questions have so far. */
export type PartChecks = Partial<Record<Question, PairChecks>>;

interface Compared {
  names: Set<string>;
  calls: Partial<Record<Question, CloseCall[]>>;
  /** By the words alone. */
  labels: Partial<Record<Question, Labels>>;
  /** With the check's answers, for the last ones asked about. */
  checked: Partial<Record<Question, { checks: PairChecks; labels: Labels }>>;
}
/** Comparing is the slow part, so what it found stays with the part. */
const compared = new WeakMap<TsrPart, Compared>();

function comparedOf(part: TsrPart): Compared {
  let found = compared.get(part);
  if (!found) {
    const names = nameWords(part.people.filter((p) => p.name !== UNKNOWN).map((p) => p.name));
    found = { names, calls: {}, labels: {}, checked: {} };
    compared.set(part, found);
  }
  return found;
}

const answersTo = (part: TsrPart, question: Question): LabelledAnswer[] =>
  part.entries.map((e) => ({ id: e.id, from: e.from, about: e.about, text: e[question] }));

/** Every answer's label for one question, by entry id. */
export function labelsOf(part: TsrPart, question: Question, checks?: PairChecks): Labels {
  const found = comparedOf(part);
  const work = () => new Map(labelTeam(answersTo(part, question), found.names, checks).map((l) => [l.id, l]));
  if (!checks) return (found.labels[question] ??= work());
  const had = found.checked[question];
  if (had?.checks === checks) return had.labels;
  const labels = work();
  found.checked[question] = { checks, labels };
  return labels;
}

export function closeCallsOf(part: TsrPart, question: Question): CloseCall[] {
  const found = comparedOf(part);
  found.calls[question] ??= closeCalls(answersTo(part, question), found.names);
  return found.calls[question];
}

export const kindOf = ({ label }: AnswerLabel): Kind => (label === 'shared' || label === 'reworded' ? label : 'rest');

/** How many texts of a kind a part has: both questions together, or one. */
export function countOf(part: TsrPart, kind: Kind, checks: PartChecks = {}, question?: Question): number {
  let n = 0;
  for (const { value } of QUESTIONS) {
    if (question && question !== value) continue;
    for (const label of labelsOf(part, value, checks[value]).values()) if (kindOf(label) === kind) n += 1;
  }
  return n;
}

/** Shared texts of both questions. The check never adds or takes one, so this needs none of its answers. */
export const sharedCount = (part: TsrPart): number => countOf(part, 'shared');

/** Newest deadline first; a TSR without one comes last. */
export function byNewestDeadline(a: ApiAssignment, b: ApiAssignment): number {
  const time = (tsr: ApiAssignment) => (tsr.due_at ? new Date(tsr.due_at).getTime() : -Infinity);
  const [first, second] = [time(a), time(b)];
  return first === second ? a.Title.localeCompare(b.Title) : second > first ? 1 : -1;
}
