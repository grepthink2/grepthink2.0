/**
 * A form as data: one flat, ordered list of blocks. A Section owns every block after it up to the next
 * Section; the blocks before the first Section are "the opening". The design is
 * docs/superpowers/specs/2026-12-28-form-builder-design.md.
 */

export type BlockKind = 'section' | 'short_answer' | 'long_answer' | 'number' | 'choice' | 'text' | 'evidence';
export type QuestionKind = 'short_answer' | 'long_answer' | 'number' | 'choice';
export type Role = 'meeting_ta' | 'review_ta' | 'instructor';
export type Asked = 'once' | 'each_member';
export type FormUse = 'final_review' | 'assignment';
export type EvidenceSource = 'sprint_report' | 'release_summary' | 'test_report' | 'burnup' | 'attendance' | 'repositories';

export interface SectionBlock {
  id: string;
  kind: 'section';
  title: string;
  intro_md: string;
}

export interface TextBlock {
  id: string;
  kind: 'text';
  body_md: string;
}

export interface EvidenceBlock {
  id: string;
  kind: 'evidence';
  source: EvidenceSource;
}

export interface Option {
  id: string;
  label: string;
}

/**
 * A question. A draft may be incomplete, and it keeps the settings of a kind it used to have (a Number
 * turned into a Long answer keeps its range), so choosing that kind again brings them back.
 */
export interface QuestionBlock {
  id: string;
  kind: QuestionKind;
  question: string;
  guidelines_md: string;
  /** What students read before the review. On a review form only. */
  team_note_md?: string;
  placeholder?: string;
  required: boolean;
  asked: Asked;
  /** On a review form only. */
  answered_by?: Role[];
  min?: number;
  max?: number;
  step?: number;
  unit?: string;
  options?: Option[];
  /** A Choice of several. */
  multiple?: boolean;
}

export type Block = SectionBlock | TextBlock | EvidenceBlock | QuestionBlock;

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
