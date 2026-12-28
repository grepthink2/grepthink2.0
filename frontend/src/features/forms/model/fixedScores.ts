import type { Block, Role } from './types';

const score = (id: string, question: string, answered_by: Role[]): Block => ({
  id, kind: 'number', question, guidelines_md: '', team_note_md: '', required: false, asked: 'each_member', answered_by,
  min: 1, max: 5, step: 0.1, unit: '',
});

/**
 * The five scores and their note, the same in every class. They are stored apart from the form
 * (`final_review_scores`) and cannot be edited; as blocks, the editor can show them and count them.
 */
export const FIXED_SCORES: Block[] = [
  { id: 's-scores', kind: 'section', title: 'Scores', intro_md: '1.0 to 5.0, in steps of 0.1.' },
  score('b-product', 'Product', ['meeting_ta']),
  score('b-team', 'Team', ['meeting_ta']),
  score('b-scrum', 'Scrum', ['meeting_ta']),
  score('b-overall', 'Overall', ['review_ta', 'instructor']),
  {
    id: 'b-score-note', kind: 'short_answer', question: 'Note', guidelines_md: '', team_note_md: '', required: false,
    asked: 'each_member', answered_by: ['meeting_ta', 'review_ta', 'instructor'], placeholder: 'Optional note',
  },
];
