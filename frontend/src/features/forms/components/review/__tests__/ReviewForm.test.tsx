import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { api, type ApiReviewForm } from '@/lib/api';
import { ApiError } from '@/lib/api/client';
import { useReviewForm } from '../../../hooks/useReviewForm';
import { q, TIDEPOOL } from '../../../model/__tests__/sample';
import type { Block } from '../../../model/types';
import ReviewForm from '../ReviewForm';
import { answer, blocks115b, earlier, reviewForm } from './reviewData';

vi.mock('@/lib/api', () => ({ api: { getReviewForm: vi.fn(), saveReviewAnswers: vi.fn(), getEvidence: vi.fn() } }));
const mocked = vi.mocked(api);
const [rhea] = TIDEPOOL;

function Page() {
  const state = useReviewForm('p-1');
  if (state.status !== 'ready') return <p>{state.status}</p>;
  return (
    <>
      <ReviewForm state={state} teamName="Tidepool" projectId="p-1" />
      <button type="button" onClick={() => void state.save().catch(() => {})}>Save</button>
    </>
  );
}
async function open(rest: Partial<ApiReviewForm> = {}, blocks?: Block[]) {
  mocked.getReviewForm.mockResolvedValue(reviewForm(rest, blocks));
  const view = render(<MemoryRouter><Page /></MemoryRouter>);
  await screen.findByRole('button', { name: 'Save' });
  return { ...view, user: userEvent.setup() };
}
const box = (name: string) => screen.getByRole('textbox', { name });
const saves = () => mocked.saveReviewAnswers.mock.calls.map(([, body]) => body.answers);

beforeEach(() => {
  vi.resetAllMocks();
  mocked.getEvidence.mockResolvedValue({ evidence: {} });
  mocked.saveReviewAnswers.mockResolvedValue({ answers: [] });
});

describe('ReviewForm: who types what', () => {
  it('the Review TA types in their questions and reads the Meeting TA’s answers, each named', async () => {
    const { user } = await open({ answers: [answer('b-attendance-note', 'meeting_ta', 'Always on time')] });
    await user.type(box('Demo walkthrough'), 'Worked');
    expect(box('Demo walkthrough')).toHaveValue('Worked');
    expect(screen.getByText('Always on time').closest('div')).toHaveTextContent('Meeting TA');
    expect(screen.queryByRole('textbox', { name: 'Attendance over the term' })).not.toBeInTheDocument();
    expect(screen.queryByRole('radiogroup', { name: 'Fill in as' })).not.toBeInTheDocument();
  });

  it('the Meeting TA can answer a question that names them, and nothing else', async () => {
    const { user } = await open({ viewer_role: 'meeting_ta', answers: [answer('b-demo', 'review_ta', 'Worked')] });
    expect(screen.getAllByRole('textbox')).toEqual([box('Attendance over the term')]);
    expect(screen.queryByRole('radio')).not.toBeInTheDocument();
    expect(screen.getByText('Worked')).toBeInTheDocument();
    await user.type(box('Attendance over the term'), 'Good');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(saves()).toEqual([[{ block_id: 'b-attendance-note', role: 'meeting_ta', subject_id: null, value: 'Good' }]]);
  });

  it('another class TA reads everything and types nothing', async () => {
    await open({ viewer_role: 'ta', answers: [answer('b-demo', 'review_ta', 'Worked'), answer('b-attendance-note', 'meeting_ta', 'Always on time')] });
    expect(screen.getByText('Worked')).toBeInTheDocument();
    expect(screen.getByText('Always on time')).toBeInTheDocument();
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    expect(screen.queryByText(/required answer/)).not.toBeInTheDocument();
  });

  it('says so when there is nothing to answer and nothing to read yet', async () => {
    await open({ viewer_role: 'meeting_ta' }, [q({ answered_by: ['review_ta'] })]);
    expect(screen.getByText('Nobody has answered yet')).toBeInTheDocument();
  });

  it('the instructor fills in as the Review TA, then as themselves, and both sets are sent', async () => {
    const { user } = await open({ viewer_role: 'instructor' });
    await user.click(screen.getByRole('radio', { name: 'Review TA' }));
    await user.type(box('Demo walkthrough'), 'Worked');
    await user.click(screen.getByRole('radio', { name: 'Instructor' }));
    await user.type(box('Sponsor satisfaction'), '5');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(saves()).toEqual([[
      { block_id: 'b-demo', role: 'review_ta', subject_id: null, value: 'Worked' },
      { block_id: 'b-sponsor-satisfaction', role: 'instructor', subject_id: null, value: 5 },
    ]]);
  });
});

describe('ReviewForm: what it says', () => {
  it('counts required questions left empty and still saves', async () => {
    const need = (id: string) => q({ id, question: id, required: true, answered_by: ['review_ta'] });
    const { user } = await open({}, [need('One'), need('Two'), need('Three'), need('Four')]);
    await user.type(box('One'), 'x');
    expect(screen.getByText('3 required answers left')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(saves()).toHaveLength(1);
  });

  it('marks a Number off its range', async () => {
    const { user } = await open({ viewer_role: 'instructor' });
    await user.type(box('Sponsor satisfaction'), '9');
    expect(box('Sponsor satisfaction')).toBeInvalid();
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(saves()).toEqual([]);
  });

  it('a version change offers a reload that keeps what still fits and names what does not', async () => {
    const { user } = await open();
    await user.type(box('Demo walkthrough'), 'Worked');
    await user.type(box('Testing & CI/CD'), 'All green');
    mocked.saveReviewAnswers.mockRejectedValueOnce(new ApiError(409, 'Published again', '', 'FORM_VERSION_CHANGED'));
    await user.click(screen.getByRole('button', { name: 'Save' }));
    mocked.getReviewForm.mockRejectedValueOnce(new Error('Down'));
    await user.click(await screen.findByRole('button', { name: 'Reload the form' }));
    expect(await screen.findByText(/It could not be reloaded/)).toBeInTheDocument();
    mocked.getReviewForm.mockResolvedValue(reviewForm({}, blocks115b().filter((b) => b.id !== 'b-testing')));
    await user.click(screen.getByRole('button', { name: 'Reload the form' }));
    const told = (await screen.findByText('Not everything you typed fits the new form')).closest<HTMLElement>('.gt-alert')!;
    expect(told).toHaveTextContent('Testing & CI/CD');
    expect(told).toHaveTextContent('All green');
    expect(told).not.toHaveTextContent('Demo walkthrough');
    expect(box('Demo walkthrough')).toHaveValue('Worked');
    await user.click(within(told).getByRole('button', { name: 'Dismiss' }));
    await waitFor(() => expect(screen.queryByText('Not everything you typed fits the new form')).not.toBeInTheDocument());
  });

  it('draws per-member questions for the current members only', async () => {
    const [, gone] = TIDEPOOL;
    const asked = q({ id: 'c', kind: 'short_answer', question: 'Role', asked: 'each_member', answered_by: ['review_ta'] });
    await open({
      people: TIDEPOOL.map((p) => ({ ...p, on_team: p !== gone })),
      earlier: [earlier(asked, { value: 'Led the demo', subject_id: gone.user_id })],
    }, [asked]);
    expect(screen.getAllByRole('textbox')).toHaveLength(3);
    expect(screen.queryByText(gone.name)).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /From an earlier version/ }));
    expect(screen.getByText(`Review TA, about ${gone.name}`)).toBeInTheDocument();
    expect(screen.getByText('Led the demo')).toBeInTheDocument();
  });

  it('draws no per-member question for a team with nobody in it', async () => {
    await open({ people: [] }, [q({ id: 'c', asked: 'each_member', answered_by: ['review_ta'] }), q({ id: 'o', question: 'Once', answered_by: ['review_ta'] })]);
    expect(screen.getAllByRole('textbox')).toEqual([box('Once')]);
  });

  it('lists answers from an earlier version, read-only, under the question as it was asked', async () => {
    const was = q({ id: 'b-demo', kind: 'number', question: 'Demo, 1 to 10', min: 1, max: 10, step: 1, unit: 'points', answered_by: ['review_ta'] });
    const { user } = await open({ viewer_role: 'ta', earlier: [earlier(was, { value: 8 })] });
    expect(screen.queryByText('Demo, 1 to 10')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /From an earlier version/ }));
    expect(screen.getByText('Demo, 1 to 10')).toBeInTheDocument();
    expect(screen.getByText('8 points')).toBeInTheDocument();
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  });
});

describe('ReviewForm: evidence', () => {
  it('asks for evidence only for the sources the form shows, once', async () => {
    const { user } = await open();
    await act(async () => {});
    await user.type(box('Demo walkthrough'), 'Worked');
    expect(mocked.getEvidence).toHaveBeenCalledExactlyOnceWith(
      'p-1', ['attendance', 'burnup', 'release_summary', 'repositories', 'sprint_report', 'test_report'],
    );
  });

  it('an evidence card links to the team’s document or board', async () => {
    const doc = { state: 'final' as const, updated_at: null, finalized_at: null, document_id: 'd-1' };
    mocked.getEvidence.mockResolvedValue({
      evidence: {
        release_summary: doc,
        burnup: { state: 'data', sprint: null, unit: 'points', done: 1, total: 2, days: [] },
        attendance: { state: 'data', meetings: 1, by_member: [{ user_id: rhea.user_id, present: 1, late: 0, absent: 0 }] },
      },
    });
    await open();
    expect(await screen.findByRole('link', { name: /Open the document/ })).toHaveAttribute('href', '/app/projects/p-1/documents/d-1');
    expect(screen.getByRole('link', { name: /Open the board/ })).toHaveAttribute('href', '/app/projects/p-1/board');
    const attendance = screen.getByText('Tidepool’s TA meeting attendance').closest<HTMLElement>('.fb-evidence')!;
    expect(within(attendance).queryByRole('link')).not.toBeInTheDocument();
  });
});
