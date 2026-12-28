/** What a form asks of each reader, and what it offers them. */
import { groups, isQuestion, nameOf, ownerOf } from './blocks';
import { ROLES } from './labels';
import type { Block, EvidenceSource, Guide, QuestionBlock, Role } from './types';

/** How many answers one respondent gives: a question for each person counts once per person. */
const answersTo = (questions: QuestionBlock[], people: number): number =>
  questions.reduce((n, b) => n + (b.asked === 'once' ? 1 : people), 0);

/** What a review form asks of each role, for a team of `members`. */
export const load = (blocks: Block[], members: number): { role: Role; questions: number; answers: number }[] =>
  ROLES.map((role) => {
    const mine = blocks.filter(isQuestion).filter((b) => b.answered_by?.includes(role));
    return { role, questions: mine.length, answers: answersTo(mine, members) };
  });

/** What an assignment asks of one respondent, with `people` to answer about. */
export const asked = (blocks: Block[], people: number): number => answersTo(blocks.filter(isQuestion), people);

/** The questions students read before a review: those with a note for the team. */
export const studentsRead = (blocks: Block[]): QuestionBlock[] =>
  blocks.filter(isQuestion).filter((b) => b.team_note_md?.trim());

/** "How you'll be reviewed", as the server builds it: nothing but the questions with a note, and their notes. */
export function guideOf(title: string, blocks: Block[]): Guide | null {
  const sections = groups(blocks)
    .map((g) => ({
      title: g.section ? nameOf(g.section) : null,
      items: studentsRead(g.items).map((b) => ({ question: nameOf(b), note_md: b.team_note_md ?? '' })),
    }))
    .filter((s) => s.items.length > 0);
  return sections.length ? { title, sections } : null;
}

const HINTS: [RegExp, EvidenceSource][] = [
  [/sprint report|retro/i, 'sprint_report'],
  [/release summary|acceptance criteria/i, 'release_summary'],
  [/test/i, 'test_report'],
  [/burnup|sprint plan|velocity/i, 'burnup'],
  [/attendance|contribution/i, 'attendance'],
  [/\bcode\b|repositor|style guide/i, 'repositories'],
];

/** What GrepThink holds that a question's words name, unless its Section shows it already. */
export function evidenceFor(blocks: Block[], b: Block): EvidenceSource | null {
  if (!isQuestion(b) || b.asked !== 'once') return null;
  const source = HINTS.find(([words]) => words.test(b.question))?.[1];
  if (!source) return null;
  return ownerOf(blocks, b.id)?.items.some((x) => x.kind === 'evidence' && x.source === source) ? null : source;
}
