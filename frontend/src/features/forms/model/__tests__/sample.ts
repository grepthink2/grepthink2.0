/** The handoff's sample cases, which the server's tests read too. A review case's Scores are not blocks of the form. */
import data from '../../../../../../docs/superpowers/handoffs/2026-12-28-form-builder-claude-design/sample-data.json';
import type { Block, QuestionBlock } from '../types';

export { data };

/** The Scores section and its blocks, as the sample has them at the top of a review form. */
function scoresIn(blocks: Block[]): Block[] {
  const at = blocks.findIndex((b) => b.id === 's-scores');
  if (at < 0) return [];
  const end = blocks.findIndex((b, i) => i > at && b.kind === 'section');
  return blocks.slice(at, end < 0 ? undefined : end);
}

const blocksOf = (form: { blocks: unknown }) => structuredClone(form.blocks) as Block[];
const withoutScores = (blocks: Block[]) => {
  const scores = scoresIn(blocks);
  return blocks.filter((b) => !scores.includes(b));
};

export const sampleScores = () => scoresIn(blocksOf(data.cases.review_form_default.form));
export const worksheet = () => withoutScores(blocksOf(data.cases.review_form_default.form));
export const draft115b = () => withoutScores(blocksOf(data.cases.review_form_115b_draft.form));
export const checkin = () => blocksOf(data.cases.assignment_sponsor_checkin.form);
export const withErrors = () => blocksOf(data.cases.draft_with_errors.form);

export const TIDEPOOL = data.preview_team.members.map(({ user_id, name }) => ({ user_id, name }));

/** One question of a sample form, by its id. */
export function question(blocks: Block[], id: string): QuestionBlock {
  const b = blocks.find((x) => x.id === id);
  if (!b || b.kind === 'section' || b.kind === 'text' || b.kind === 'evidence') throw new Error(`No question ${id}`);
  return b;
}

/** A question with nothing in it, for a test to fill. */
export const q = (rest: Partial<QuestionBlock> = {}) => ({
  id: 'q', kind: 'long_answer', question: 'How did it go?', guidelines_md: '', required: false, asked: 'once', ...rest,
}) as QuestionBlock;
