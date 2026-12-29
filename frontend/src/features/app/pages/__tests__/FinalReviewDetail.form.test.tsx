/** The final review page of a class with its own review form: the form stands where the review notes stood. */
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import type { ApiFinalReviewDetail, ApiFormBlock, ApiReviewForm } from '@/lib/api';
import { ApiError } from '@/lib/api/client';
import { deferred } from '@/test/deferred';
import FinalReviewDetail from '../FinalReviewDetail';

vi.mock('@/lib/api', () => ({
  api: {
    getFinalReviewDetail: vi.fn(), saveFinalReviewScores: vi.fn(), saveFinalReviewNotes: vi.fn(),
    getReviewForm: vi.fn(), saveReviewAnswers: vi.fn(), getEvidence: vi.fn(),
  },
}));
import { api } from '@/lib/api';

const mocked = vi.mocked(api);
type Viewer = ApiFinalReviewDetail['viewer_role'];
const FORM_ROLE = { instructor: 'instructor', home: 'meeting_ta', review: 'review_ta', ta: 'ta' } as const;

const ask = (id: string, question: string, answered_by: ('meeting_ta' | 'review_ta' | 'instructor')[]): ApiFormBlock => ({
  id, kind: 'long_answer', question, guidelines_md: '', required: false, asked: 'once', answered_by,
});
const BLOCKS = [ask('demo', 'Demo', ['review_ta']), ask('attended', 'Attendance', ['meeting_ta'])];

let stored: ApiFinalReviewDetail;
let form: ApiReviewForm;

async function open(viewer: Viewer, blocks: ApiFormBlock[] | null = BLOCKS, notes: ApiFinalReviewDetail['notes'] = null) {
  stored = {
    project: { project_id: 'proj-1', name: 'Team Alpha', final_review_at: null },
    review_zoom_url: null, review_period_open: true, home_ta: null, review_ta: null,
    members: [{ user_id: 'ann', name: 'Ann Lee', email: null }],
    scores: [], notes, viewer_role: viewer,
  };
  form = {
    form: blocks && { id: 'f', title: 'How we review', version: 1, blocks }, viewer_role: FORM_ROLE[viewer],
    people: [{ user_id: 'ann', name: 'Ann Lee', on_team: true }], answers: [], earlier: [],
  };
  render(
    <MemoryRouter initialEntries={['/reviews/proj-1']}>
      <Routes><Route path="/reviews/:projectId" element={<FinalReviewDetail />} /></Routes>
    </MemoryRouter>,
  );
  await screen.findByRole('heading', { name: 'Team Alpha' });
  return userEvent.setup();
}
const box = (name: string) => screen.findByRole('textbox', { name });
const button = (name: string) => screen.getByRole('button', { name });
const score = (name: string) => screen.getByRole('spinbutton', { name });

beforeEach(() => {
  vi.resetAllMocks();
  mocked.getFinalReviewDetail.mockImplementation(async () => structuredClone(stored));
  mocked.getReviewForm.mockImplementation(async () => structuredClone(form));
  mocked.getEvidence.mockResolvedValue({ evidence: {} });
  mocked.saveFinalReviewScores.mockImplementation(async (project_id, role, entries) => {
    stored.scores = entries.map((e) => ({ product: null, team: null, scrum: null, overall: null, notes: null, ...e, role }));
    return { message: 'ok', project_id, role, saved: entries.length };
  });
  mocked.saveFinalReviewNotes.mockImplementation(async (project_id, content, template_version) => {
    stored.notes = { content, template_version };
    return { message: 'ok', project_id, notes: stored.notes };
  });
  mocked.saveReviewAnswers.mockImplementation(async (_id, { version, answers }) => ({
    answers: answers.map((a) => ({ ...a, version, updated_by: null, updated_at: '' })),
  }));
});

describe('FinalReviewDetail: a class without a review form', () => {
  it('with no published form, draws the Review notes card and saves it as before', async () => {
    const user = await open('review', null);
    await user.type(await box('Closing comments'), 'Strong demo');
    await user.click(button('Save notes'));
    expect(await screen.findByText('Notes saved')).toBeInTheDocument();
    expect(mocked.saveFinalReviewNotes).toHaveBeenCalledExactlyOnceWith('proj-1', { comments: 'Strong demo' }, 1);
    expect(mocked.getReviewForm).toHaveBeenCalledTimes(1);
    expect(mocked.getEvidence).not.toHaveBeenCalled();
    expect(mocked.saveReviewAnswers).not.toHaveBeenCalled();
  });

  it('shows neither until it knows which', async () => {
    const reply = deferred<ApiReviewForm>();
    mocked.getReviewForm.mockReturnValueOnce(reply.promise);
    await open('review');
    expect(screen.queryByRole('heading', { name: 'Review notes' })).not.toBeInTheDocument();
    reply.resolve(form);
    expect(await screen.findByRole('heading', { name: 'How we review' })).toBeInTheDocument();
  });
});

describe('FinalReviewDetail: a class with a review form', () => {
  it('with a published form, draws the form and no Review notes card', async () => {
    await open('review');
    expect(await box('Demo')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Scores' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Review notes' })).not.toBeInTheDocument();
    expect(screen.queryByText('Earlier notes')).not.toBeInTheDocument();
  });

  it('shows notes saved in the old worksheet under "Earlier notes", read-only', async () => {
    const user = await open('review', BLOCKS, {
      content: { comments: 'Strong demo', testing: '  ', member_contributions: { ann: 'The parser', gone: 'The logo' } }, template_version: 1,
    });
    await box('Demo');
    expect(screen.queryByText('Strong demo')).not.toBeInTheDocument();
    await user.click(button('Show “Earlier notes”'));
    expect(screen.getByText('Strong demo').closest('div')).toHaveTextContent('Closing comments');
    expect(screen.getByText('The parser').closest('div')).toHaveTextContent('Contribution, Ann Lee');
    expect(screen.getByText('The logo').closest('div')).toHaveTextContent('Contribution, a former member');
    expect(screen.queryByText('Testing & CI/CD')).not.toBeInTheDocument();
    expect(screen.queryByDisplayValue('Strong demo')).not.toBeInTheDocument();
  });

  it('typing an answer opens the save bar with "Save answers"', async () => {
    const user = await open('review');
    await user.type(await box('Demo'), 'Worked');
    await user.click(button('Save answers'));
    expect(await screen.findByText('Answers saved')).toBeInTheDocument();
    expect(mocked.saveReviewAnswers).toHaveBeenCalledExactlyOnceWith('proj-1', {
      version: 1, answers: [{ block_id: 'demo', role: 'review_ta', subject_id: null, value: 'Worked' }],
    });
    expect(await box('Demo')).toHaveValue('Worked');
  });

  it('saving the answers leaves a score that is being typed', async () => {
    const user = await open('home');
    await user.type(score('product for Ann Lee'), '4');
    await user.type(await box('Attendance'), 'Good');
    await user.click(button('Save answers'));
    await waitFor(() => expect(mocked.saveReviewAnswers).toHaveBeenCalled());
    await waitFor(() => expect(score('product for Ann Lee')).toBeEnabled());
    expect(score('product for Ann Lee')).toHaveValue(4);
  });

  it('"Save all" saves the scores, then the answers', async () => {
    const user = await open('review');
    await user.type(score('Review overall for Ann Lee'), '4');
    await user.type(await box('Demo'), 'Worked');
    await user.click(button('Save all'));
    expect(await screen.findByText('All changes saved')).toBeInTheDocument();
    expect(mocked.saveFinalReviewScores.mock.invocationCallOrder[0]).toBeLessThan(mocked.saveReviewAnswers.mock.invocationCallOrder[0]);
  });

  it('says only the answers were saved when no score changed', async () => {
    const user = await open('review');
    await user.type(score('Review overall for Ann Lee'), '4');
    await user.clear(score('Review overall for Ann Lee'));
    await user.type(await box('Demo'), 'Worked');
    await user.click(button('Save all'));
    expect(await screen.findByRole('alert')).toHaveTextContent('Scores: nothing to save yet');
    expect(mocked.saveReviewAnswers).toHaveBeenCalledTimes(1);
  });

  it('when the scores save and the answers are refused, the answers stay typed and unsaved', async () => {
    const user = await open('review');
    await user.type(score('Review overall for Ann Lee'), '4');
    await user.type(await box('Demo'), 'Worked');
    mocked.saveReviewAnswers.mockRejectedValueOnce(new ApiError(409, 'The form was published again', '', 'FORM_VERSION_CHANGED'));
    await user.click(button('Save all'));
    expect(await screen.findByRole('alert')).toHaveTextContent('The form was published again');
    expect(await box('Demo')).toHaveValue('Worked');
    expect(screen.queryByRole('button', { name: 'Save all' })).not.toBeInTheDocument();
    await user.click(button('Reload the form'));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Reload the form' })).not.toBeInTheDocument());
    expect(screen.queryByText('The form was published again')).not.toBeInTheDocument();
    await user.click(button('Save answers'));
    expect(await screen.findByText('Answers saved')).toBeInTheDocument();
    expect(mocked.saveFinalReviewScores).toHaveBeenCalledTimes(1);
  });

  it('says at the save bar that a marked answer holds the save back', async () => {
    const user = await open('review', [{ ...ask('n', 'Hours', ['review_ta']), kind: 'number', min: 1, max: 5, step: 1, unit: '' } as ApiFormBlock]);
    await user.type(await box('Hours'), '9');
    expect(screen.getByText('Unsaved changes · Fix the marked answers first')).toBeInTheDocument();
    await user.click(button('Save answers'));
    expect(await screen.findByRole('alert')).toHaveTextContent('Fix the marked answers first');
    expect(mocked.saveReviewAnswers).not.toHaveBeenCalled();
  });

  it('the Meeting TA gets the save bar for an answer that is theirs', async () => {
    const user = await open('home');
    await user.type(await box('Attendance'), 'Good');
    expect(button('Save answers')).toBeEnabled();
  });

  it('the instructor can still save what they typed for another role', async () => {
    const user = await open('instructor', [...BLOCKS, ask('own', 'Own', ['review_ta'])]);
    await user.type(await box('Demo'), 'Worked');
    // Nothing in this form is the instructor's own.
    await user.click(screen.getByRole('radio', { name: 'Instructor' }));
    await user.click(button('Save answers'));
    expect(await screen.findByText('Answers saved')).toBeInTheDocument();
  });

  it('never calls saveFinalReviewNotes while a form is shown', async () => {
    const user = await open('instructor');
    await user.type(await box('Demo'), 'Worked');
    await user.click(button('Save answers'));
    await screen.findByText('Answers saved');
    await user.type(score('Instructor overall for Ann Lee'), '4');
    await user.type(await box('Demo'), ' well');
    await user.click(button('Save all'));
    await screen.findByText('All changes saved');
    expect(mocked.saveReviewAnswers).toHaveBeenCalledTimes(2);
    expect(mocked.saveFinalReviewNotes).not.toHaveBeenCalled();
  });

  it('the form failing to load leaves the scores usable', async () => {
    mocked.getReviewForm.mockRejectedValueOnce(new Error('Down'));
    const user = await open('review', BLOCKS, { content: { comments: 'Strong demo' }, template_version: 1 });
    const told = await screen.findByRole('alert');
    expect(told).toHaveTextContent('could not be loaded');
    expect(screen.queryByRole('textbox', { name: 'Closing comments' })).not.toBeInTheDocument();
    await user.click(button('Show “Review notes”'));
    expect(screen.getByText('Strong demo')).toBeInTheDocument();
    await user.type(score('Review overall for Ann Lee'), '4');
    await user.click(button('Save scores'));
    expect(await screen.findByText('Scores saved')).toBeInTheDocument();
    await user.click(within(told).getByRole('button', { name: 'Try again' }));
    expect(await box('Demo')).toBeInTheDocument();
  });
});
