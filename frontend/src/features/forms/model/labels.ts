import {
  CalendarCheck, ClipboardCheck, Database, FileText, FolderGit2, Hash, List, ListChecks, Menu, MessageSquareText, Minus,
  TrendingUp, type LucideIcon,
} from 'lucide-react';
import type { BlockKind, EvidenceSource, FormUse, Role } from './types';

export const KIND_LABEL: Record<BlockKind, string> = {
  section: 'Section',
  short_answer: 'Short answer',
  long_answer: 'Long answer',
  number: 'Number',
  choice: 'Choice',
  text: 'Text',
  evidence: 'From GrepThink',
};

const KINDS = Object.keys(KIND_LABEL) as BlockKind[];

/** The kinds of block a form of each use may have, in the order they are offered. The server refuses the others. */
export const KINDS_OF_USE: Record<FormUse, readonly BlockKind[]> = {
  final_review: KINDS,
  assignment: KINDS.filter((k) => k !== 'evidence'),
  project_description: ['section', 'short_answer', 'long_answer', 'choice', 'text'],
};

/** What its instructor calls it. */
export const NOUN: Record<FormUse, string> = { final_review: 'form', assignment: 'form', project_description: 'template' };

/** What each kind is for, under its name where a block is added. */
export const KIND_ABOUT: Record<BlockKind, string> = {
  section: 'A heading that groups the blocks under it',
  short_answer: 'One line of text',
  long_answer: 'A paragraph or more',
  number: 'A value in a range you set, such as a score or hours',
  choice: 'Pick one, or several, from your options',
  text: 'Your own words, with nothing to answer',
  evidence: 'What GrepThink already holds about the team',
};

export const KIND_ICON: Record<BlockKind, LucideIcon> = {
  section: List,
  short_answer: Minus,
  long_answer: Menu,
  number: Hash,
  choice: ListChecks,
  text: MessageSquareText,
  evidence: Database,
};

export const ROLE_LABEL: Record<Role, string> = {
  meeting_ta: 'Meeting TA',
  review_ta: 'Review TA',
  instructor: 'Instructor',
};

export const ROLES: readonly Role[] = ['meeting_ta', 'review_ta', 'instructor'];

export const SOURCE_LABEL: Record<EvidenceSource, string> = {
  sprint_report: 'Sprint report',
  release_summary: 'Release summary',
  test_report: 'Test plan and report',
  burnup: 'Burnup',
  attendance: 'TA meeting attendance',
  repositories: 'Repositories',
};

export const SOURCE_ICON: Record<EvidenceSource, LucideIcon> = {
  sprint_report: FileText,
  release_summary: FileText,
  test_report: ClipboardCheck,
  burnup: TrendingUp,
  attendance: CalendarCheck,
  repositories: FolderGit2,
};
