/** The handoff's 115B review form as a team's page gets it, with one question for the Meeting TA, which the draft lacks. */
import type { ApiEarlierAnswer, ApiFormAnswer, ApiReviewForm } from '@/lib/api';
import { draft115b, q, TIDEPOOL } from '../../../model/__tests__/sample';
import type { Block } from '../../../model/types';

export const ATTENDANCE_NOTE = q({
  id: 'b-attendance-note', kind: 'long_answer', question: 'Attendance over the term', asked: 'once', answered_by: ['meeting_ta'],
});
export const blocks115b = (): Block[] => [...draft115b(), ATTENDANCE_NOTE];

export const answer = (
  block_id: string, role: ApiFormAnswer['role'], value: ApiFormAnswer['value'], subject_id: string | null = null,
): ApiFormAnswer => ({ block_id, role, subject_id, value, version: 3, updated_by: 'u', updated_at: '2027-03-16T21:00:00Z' });

export const earlier = (block: Block, rest: Partial<ApiFormAnswer>): ApiEarlierAnswer =>
  ({ ...answer(block.id, 'review_ta', null), version: 1, ...rest, block });

export function reviewForm(rest: Partial<ApiReviewForm> = {}, blocks = blocks115b()): ApiReviewForm {
  return {
    form: { id: 'f', title: 'Final review form', version: 3, blocks },
    viewer_role: 'review_ta',
    people: TIDEPOOL.map((p) => ({ ...p, on_team: true })),
    answers: [],
    earlier: [],
    ...rest,
  };
}
