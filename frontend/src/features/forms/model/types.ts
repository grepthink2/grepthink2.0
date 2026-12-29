/**
 * A form as data: one flat, ordered list of blocks. A Section owns every block after it up to the next
 * Section; the blocks before the first Section are "the opening". The design is
 * docs/superpowers/specs/2026-12-28-form-builder-design.md.
 */

import type { ApiFormBlock, ApiFormOption, ApiFormRole, ApiFormSource, ApiFormUse } from '@/lib/api';

export type Role = ApiFormRole;
export type FormUse = ApiFormUse;
export type EvidenceSource = ApiFormSource;
export type Option = ApiFormOption;

export type Block = ApiFormBlock;
export type BlockKind = Block['kind'];
export type QuestionKind = Exclude<BlockKind, 'section' | 'text' | 'evidence'>;
export type SectionBlock = Extract<Block, { kind: 'section' }>;
/**
 * A question. A draft may be incomplete, and it keeps the settings of a kind it used to have (a Number
 * turned into a Long answer keeps its range), so choosing that kind again brings them back.
 */
export type QuestionBlock = Exclude<Block, { kind: 'section' | 'text' | 'evidence' }>;

export interface Person {
  user_id: string;
  name: string;
}

export interface Team {
  id: string;
  name: string;
  members: Person[];
}

/** Text, a number, an option's id, or the ids of several options; null clears the answer. */
export type AnswerValue = string | number | string[] | null;

/** What one answer is to: a block, by a role (null on an assignment), about a person (null when asked once). */
export interface AnswerKey {
  block_id: string;
  role: Role | null;
  subject_id: string | null;
}

export interface Answer extends AnswerKey {
  value: AnswerValue;
  version?: number;
  updated_by?: string | null;
  updated_at?: string;
}

/** Answers by `keyOf()`. While someone types, a Number that does not read yet is here as its text. */
export type AnswerMap = Record<string, AnswerValue>;

/** Messages by `keyOf()` for one answer, or by a block's id for the whole question. */
export type AnswerErrors = Record<string, string>;

/** "How you'll be reviewed": the questions that have a note for the team. */
export interface Guide {
  title: string;
  sections: { title: string | null; items: { question: string; note_md: string }[] }[];
}

/** One block that differs between the published form and the draft. */
export interface Change {
  id: string;
  name: string;
  change: 'added' | 'removed' | 'reworded' | 'edited' | 'kind' | 'range' | 'options' | 'asked' | 'answered_by';
  /** The block as it was published. */
  was?: Block;
  /** How answers given before were asked for: "when it was 1 to 10". */
  line?: string;
  /** How many teams (or students) have answered the block. */
  teams: number;
}

/* ── What GrepThink already holds about a team, one shape per source ── */

/** A release summary, and what every document has. */
export interface DocumentEvidence {
  state: 'none' | 'draft' | 'final';
  updated_at: string | null;
  finalized_at: string | null;
  document_id: string | null;
}

/** The newest sprint that has a report; `made` of the project's `sprints` have one. */
export interface SprintReportEvidence extends DocumentEvidence {
  sprint_name: string | null;
  made: number;
  sprints: number;
}

/** The counts are null when the report records no results. */
export interface TestReportEvidence extends DocumentEvidence {
  tests_passed: number | null;
  tests_total: number | null;
}

export interface BurnupEvidence {
  state: 'none' | 'data';
  sprint: { name: string; starts_at: string; ends_at: string } | null;
  unit: 'points' | 'hours';
  done: number;
  total: number;
  days: { day: string; scope: number; completed: number }[];
}

/** The weekly TA meetings. Withheld from a reader who may not see attendance. */
export interface AttendanceEvidence {
  state: 'none' | 'data' | 'withheld';
  meetings: number;
  by_member: { user_id: string; present: number; late: number; absent: number }[];
}

export interface RepositoriesEvidence {
  state: 'none' | 'data';
  repos: { repo_url: string; provider: string }[];
}

export type EvidenceData =
  | DocumentEvidence
  | SprintReportEvidence
  | TestReportEvidence
  | BurnupEvidence
  | AttendanceEvidence
  | RepositoriesEvidence;

export type EvidenceMap = Partial<Record<EvidenceSource, EvidenceData | 'loading'>>;
