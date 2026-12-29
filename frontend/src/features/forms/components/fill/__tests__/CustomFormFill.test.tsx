import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Link, MemoryRouter, Route, Routes } from 'react-router-dom';
import { api, type ApiAssignmentForm, type ApiFormAnswer, type ApiFormPlace } from '@/lib/api';
import { ApiError } from '@/lib/api/client';
import { formatInstant } from '@/lib/dateUtils';
import { deferred } from '@/test/deferred';
import { Where } from '@/test/Where';
import { checkin, q, TIDEPOOL } from '../../../model/__tests__/sample';
import type { Block } from '../../../model/types';
import CustomFormFill, { type CustomFormFillProps } from '../CustomFormFill';

// Only these two: any other request of the page (a TSR's, a feedback's) would throw.
vi.mock('@/lib/api', () => ({ api: { getAssignmentForm: vi.fn(), submitAssignmentForm: vi.fn() } }));
const mocked = vi.mocked(api);

const [RHEA, JONAH, MEI, TOMAS] = TIDEPOOL;
const answer = (block_id: string, value: ApiFormAnswer['value'], subject_id: string | null = null): ApiFormAnswer =>
  ({ block_id, role: null, subject_id, value, version: 2, updated_by: RHEA.user_id, updated_at: '2027-01-20T18:00:00Z' });
const place = (rest: Partial<ApiFormPlace> = {}): ApiFormPlace => ({
  project_id: 'p-1', project_name: 'Tidepool', people: [JONAH, MEI, TOMAS], submitted_at: null, updated_at: null, submitted_by: null,
  answers: [], earlier: [], ...rest,
});
const KELP = place({ project_id: 'p-2', project_name: 'Kelp', people: [MEI] });
const DONE: Partial<ApiFormPlace> = {
  submitted_at: '2027-01-20T18:00:00Z', updated_at: '2027-01-21T18:00:00Z', submitted_by: RHEA,
  answers: [answer('c-last-met', 'Jan 19'), answer('c-hours', 7.5), answer('c-clarity', 'o-clear'), answer('c-teammate', 'Ran the demo', MEI.user_id)],
};
const served = (rest: Partial<ApiAssignmentForm> = {}, form: Partial<ApiAssignmentForm['form']> = {}): ApiAssignmentForm => ({
  form: { id: 'f', title: 'Sponsor check-in, week 3', version: 2, filled_in_by: 'each_student', blocks: checkin(), ...form },
  window: { open_date: '2027-01-18', close_date: '2027-01-24', due_at: '2027-01-25T08:00:00Z', accept_until: null },
  can_submit: true,
  places: [place()],
  ...rest,
});

async function open(form: ApiAssignmentForm = served(), props: Partial<CustomFormFillProps> = {}) {
  mocked.getAssignmentForm.mockResolvedValue(form);
  const view = render(
    <MemoryRouter initialEntries={['/app/assignments/a']}>
      <Routes>
        <Route path="/app/assignments/a" element={<><CustomFormFill assignmentId="a" zone="Etc/GMT+8" {...props} /><Link to="/app/home">Away</Link></>} />
        <Route path="*" element={<Where />} />
      </Routes>
    </MemoryRouter>,
  );
  await screen.findByRole('heading', { level: 1 });
  return { ...view, user: userEvent.setup({ advanceTimers: vi.advanceTimersByTime }) };
}
type User = Awaited<ReturnType<typeof open>>['user'];

const MET = 'When did your team last meet the sponsor?';
const HOURS = 'Hours you worked on the project this week';
const TEAMMATE = 'One thing this teammate did for the sponsor this week';
const box = (name: string | RegExp) => screen.getByRole('textbox', { name });
const submitButton = (name = 'Submit') => screen.getByRole('button', { name });
async function fillRequired(user: User) {
  await user.type(box(MET), ' Jan 19 ');
  await user.type(box(HOURS), '7.5');
  await user.click(screen.getByRole('radio', { name: 'Clear' }));
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.useFakeTimers({ now: new Date('2027-01-20T20:00:00Z'), shouldAdvanceTime: true });
  mocked.submitAssignmentForm.mockResolvedValue(place(DONE));
});
afterEach(() => vi.useRealTimers());

describe('CustomFormFill: whose form it is', () => {
  it('opens from a link with no state and shows the form for the first team not submitted', async () => {
    await open(served({ places: [place(DONE), KELP] }));
    expect(screen.getByRole('heading', { level: 1, name: 'Sponsor check-in, week 3' })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Kelp' })).toBeChecked();
    expect(screen.getByText(/^Due Jan/)).toBeInTheDocument();
  });

  it('opens the team the row was for', async () => {
    await open(served({ places: [place(DONE), KELP] }), { projectId: 'p-1' });
    expect(screen.getByRole('radio', { name: 'Tidepool' })).toBeChecked();
    expect(box(MET)).toHaveValue('Jan 19');
  });

  it('asks about teammates only, and about nobody when I have no team', async () => {
    const { unmount } = await open();
    expect(screen.getAllByRole('textbox', { name: new RegExp(TEAMMATE) }).map((el) => el.getAttribute('aria-label') ?? ''))
      .toHaveLength(3);
    expect(screen.queryByText(RHEA.name)).not.toBeInTheDocument();
    unmount();
    await open(served({ places: [place({ project_id: null, project_name: null, people: [] })] }));
    expect(screen.queryByRole('textbox', { name: new RegExp(TEAMMATE) })).not.toBeInTheDocument();
    expect(submitButton()).toBeEnabled();
  });

  it('a team form shows a teammate’s answers and who submitted them', async () => {
    await open(served({ places: [place({ ...DONE, people: TIDEPOOL, submitted_by: JONAH })] }, { filled_in_by: 'team' }));
    expect(screen.getByText(`One per team: anyone on Tidepool can fill this in. Last submitted by ${JONAH.name}, ${formatInstant('2027-01-21T18:00:00Z')}.`)).toBeInTheDocument();
    expect(box(MET)).toHaveValue('Jan 19');
  });

  it('a team form with no team says to join one', async () => {
    await open(served({ places: [] }, { filled_in_by: 'team' }));
    expect(screen.getByRole('heading', { name: 'Join a team to fill this in' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Browse projects' })).toHaveAttribute('href', '/app/browse-projects');
    expect(screen.queryByRole('button', { name: 'Submit' })).not.toBeInTheDocument();
  });

  it('a TA reads the form, with no Submit and no prompt to join a team', async () => {
    await open(served({ can_submit: false, places: [] }, { filled_in_by: 'team' }));
    expect(screen.getByText('Students fill this in. You can read it here.')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: new RegExp(MET.replace('?', '')) })).toBeInTheDocument();
    expect(document.querySelector('.fb-input')).toHaveAttribute('inert');
    expect(screen.queryByRole('button', { name: /Submit/ })).not.toBeInTheDocument();
    expect(screen.queryByText(/Join a team/)).not.toBeInTheDocument();
  });

  it('in preview the form can be tried, and nothing is submitted', async () => {
    const { user } = await open(served({ can_submit: false, places: [] }), { preview: true });
    await user.type(box(MET), 'Jan 19');
    expect(box(MET)).toHaveValue('Jan 19');
    expect(submitButton()).toBeDisabled();
    expect(screen.getByText('Read-only preview — changes are disabled.')).toBeInTheDocument();
    await user.click(screen.getByRole('link', { name: 'Away' }));
    expect(screen.getByTestId('where')).toHaveTextContent('/app/home');
    expect(mocked.submitAssignmentForm).not.toHaveBeenCalled();
  });

  it('a failed load offers a retry', async () => {
    mocked.getAssignmentForm.mockRejectedValueOnce(new ApiError(400, 'Assignment is not published', ''));
    render(<MemoryRouter><CustomFormFill assignmentId="a" /></MemoryRouter>);
    expect(await screen.findByText('Assignment is not published')).toBeInTheDocument();
    mocked.getAssignmentForm.mockResolvedValue(served());
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('textbox', { name: MET })).toBeInTheDocument();
  });
});

describe('CustomFormFill: submitting', () => {
  it('submits every answer of the place, with the place’s team and the form’s version', async () => {
    const { user } = await open(served({ places: [KELP, place()] }), { projectId: 'p-1' });
    await fillRequired(user);
    await user.click(screen.getByRole('checkbox', { name: 'Changing scope' }));
    await user.type(box(`${TEAMMATE}, ${MEI.name}`), 'Ran the demo');
    await user.click(submitButton());
    expect(await screen.findByText('Submitted')).toBeInTheDocument();
    expect(mocked.submitAssignmentForm.mock.calls).toEqual([['a', {
      project_id: 'p-1',
      version: 2,
      answers: [
        { block_id: 'c-last-met', subject_id: null, value: 'Jan 19' },
        { block_id: 'c-hours', subject_id: null, value: 7.5 },
        { block_id: 'c-clarity', subject_id: null, value: 'o-clear' },
        { block_id: 'c-blockers', subject_id: null, value: ['o-scope'] },
        { block_id: 'c-teammate', subject_id: MEI.user_id, value: 'Ran the demo' },
      ],
    }]]);
    expect(submitButton('Submit again')).toBeEnabled();
    // The other team's place is as it was.
    await user.click(screen.getByRole('radio', { name: 'Kelp' }));
    expect(submitButton()).toBeEnabled();
    expect(box(MET)).toHaveValue('');
  });

  it('shows what I submitted before in its inputs, and sends what is unchanged with what is not; a cleared answer is left out', async () => {
    const { user } = await open(served({ places: [place(DONE)] }));
    expect(box(MET)).toHaveValue('Jan 19');
    expect(box(HOURS)).toHaveValue('7.5');
    expect(screen.getByRole('radio', { name: 'Clear' })).toBeChecked();
    expect(box(`${TEAMMATE}, ${MEI.name}`)).toHaveValue('Ran the demo');
    await user.clear(box(`${TEAMMATE}, ${MEI.name}`));
    await user.click(submitButton('Submit again'));
    await screen.findByText('Submitted');
    expect(mocked.submitAssignmentForm.mock.calls[0][1].answers.map((a) => a.block_id)).toEqual(['c-last-met', 'c-hours', 'c-clarity']);
  });

  it('marks required questions left empty, moves focus to the first and sends nothing', async () => {
    const { user } = await open();
    expect(screen.queryByText('Answer this question')).not.toBeInTheDocument();
    await user.click(submitButton());
    expect(screen.getAllByText('Answer this question')).toHaveLength(3);
    expect(box(MET)).toHaveFocus();
    await user.type(box(MET), 'Jan 19');
    expect(screen.getAllByText('Answer this question')).toHaveLength(2);
    await user.click(submitButton());
    expect(box(HOURS)).toHaveFocus();
    await user.type(box(HOURS), '3');
    await user.click(submitButton());
    expect(screen.getByRole('radio', { name: 'Clear' })).toHaveFocus();
    expect(mocked.submitAssignmentForm).not.toHaveBeenCalled();
  });

  it('marks a Number off its range and sends nothing', async () => {
    const { user } = await open(served({ places: [place(DONE)] }));
    await user.clear(box(HOURS));
    await user.type(box(HOURS), '41');
    await user.click(submitButton('Submit again'));
    expect(box(HOURS)).toBeInvalid();
    expect(box(HOURS)).toHaveFocus();
    expect(screen.queryByText('Answer this question')).not.toBeInTheDocument();
    expect(mocked.submitAssignmentForm).not.toHaveBeenCalled();
  });

  it('sends nothing while a text is past its limit', async () => {
    const { user } = await open(served({ places: [place(DONE)] }));
    fireEvent.change(box(MET), { target: { value: 'x'.repeat(501) } });
    await user.click(submitButton('Submit again'));
    expect(box(MET)).toHaveFocus();
    expect(mocked.submitAssignmentForm).not.toHaveBeenCalled();
  });

  it('marks the questions the server names', async () => {
    const { user } = await open(served({ places: [place(DONE)] }));
    mocked.submitAssignmentForm.mockRejectedValue(
      new ApiError(422, [{ block_id: 'c-teammate', subject_id: TOMAS.user_id, message: 'Answer this question' }], ''),
    );
    await user.click(submitButton('Submit again'));
    await waitFor(() => expect(box(`${TEAMMATE}, ${TOMAS.name}`)).toBeInvalid());
    expect(box(`${TEAMMATE}, ${TOMAS.name}`)).toHaveFocus();
    await user.type(box(`${TEAMMATE}, ${TOMAS.name}`), 'x');
    expect(box(`${TEAMMATE}, ${TOMAS.name}`)).toBeValid();
  });

  it('two presses are one submit', async () => {
    const { user } = await open(served({ places: [place(DONE)] }));
    const saved = deferred<ApiFormPlace>();
    mocked.submitAssignmentForm.mockReturnValue(saved.promise);
    await user.dblClick(submitButton('Submit again'));
    await act(async () => saved.resolve(place(DONE)));
    expect(mocked.submitAssignmentForm).toHaveBeenCalledTimes(1);
  });
});

describe('CustomFormFill: what is typed is not lost', () => {
  it('switching team asks before dropping unsaved answers', async () => {
    const { user } = await open(served({ places: [place(), KELP] }));
    await user.type(box(MET), 'Jan 19');
    await user.click(screen.getByRole('radio', { name: 'Kelp' }));
    const dialog = screen.getByRole('alertdialog');
    await user.click(within(dialog).getByRole('button', { name: 'Stay' }));
    expect(screen.getByRole('radio', { name: 'Tidepool' })).toBeChecked();
    expect(box(MET)).toHaveValue('Jan 19');
    await user.click(screen.getByRole('radio', { name: 'Kelp' }));
    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Leave' }));
    expect(screen.getByRole('radio', { name: 'Kelp' })).toBeChecked();
    expect(box(MET)).toHaveValue('');
  });

  it('leaving the page asks first, and tells the page while something is not submitted', async () => {
    const onUnsaved = vi.fn();
    const onStay = vi.fn();
    const { user } = await open(served(), { onUnsaved, onStay });
    await user.type(box(MET), 'Jan 19');
    expect(onUnsaved).toHaveBeenLastCalledWith(true);
    await user.click(screen.getByRole('link', { name: 'Away' }));
    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Stay' }));
    expect(onStay).toHaveBeenCalledTimes(1);
    expect(box(MET)).toHaveValue('Jan 19');
    await user.click(screen.getByRole('link', { name: 'Away' }));
    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Leave' }));
    expect(screen.getByTestId('where')).toHaveTextContent('/app/home');
  });

  it('a window that closes turns Submit off and says why', async () => {
    const { user } = await open(served({ places: [place(DONE)] }));
    expect(submitButton('Submit again')).toBeEnabled();
    await user.type(box(MET), ', noon');
    act(() => {
      vi.setSystemTime(new Date('2027-01-25T08:00:00Z'));
      vi.advanceTimersByTime(30_000);
    });
    expect(submitButton('Submit again')).toBeDisabled();
    expect(submitButton('Submit again')).toHaveAccessibleDescription('This assignment is closed');
    expect(box(MET)).toHaveValue('Jan 19, noon');
  });

  it('says until when late work is taken', async () => {
    vi.setSystemTime(new Date('2027-01-25T10:00:00Z'));
    await open(served({ window: { ...served().window, accept_until: '2027-01-27T08:00:00Z' } }));
    expect(screen.getByText(/Late submissions until/)).toHaveTextContent(formatInstant('2027-01-27T08:00:00Z'));
    expect(submitButton()).toBeEnabled();
  });

  it('a refusal on submit shows the server’s message and keeps what I typed', async () => {
    const { user } = await open(served({ places: [place(DONE)] }));
    await user.type(box(MET), ', noon');
    mocked.submitAssignmentForm.mockRejectedValue(new ApiError(403, 'This assignment is closed', ''));
    await user.click(submitButton('Submit again'));
    expect(await screen.findByRole('alert')).toHaveTextContent('This assignment is closed');
    expect(box(MET)).toHaveValue('Jan 19, noon');
    expect(submitButton('Submit again')).toBeEnabled();
  });

  it('a version change offers a reload that keeps what still fits, and gives back the rest to copy', async () => {
    const { user } = await open(served({ places: [place(DONE)] }));
    await user.type(box(MET), ', noon');
    await user.clear(box(HOURS));
    await user.type(box(HOURS), '9');
    mocked.submitAssignmentForm.mockRejectedValueOnce(new ApiError(409, 'The form changed.', '', 'FORM_VERSION_CHANGED'));
    await user.click(submitButton('Submit again'));
    const reload = await screen.findByRole('button', { name: 'Reload the form' });
    expect(submitButton('Submit again')).toBeDisabled();

    // Hours became a sentence; the first question is asked as it was, in other words.
    const blocks = checkin().map((b): Block =>
      (b.id === 'c-hours' ? q({ id: 'c-hours', question: 'What did you work on?' }) : b.id === 'c-last-met' ? { ...b, question: 'Last meeting' } as Block : b));
    mocked.getAssignmentForm.mockResolvedValue(served({ places: [place({ ...DONE, answers: [answer('c-last-met', 'Jan 19'), answer('c-clarity', 'o-clear')] })] }, { version: 3, blocks }));
    await user.click(reload);
    expect(await screen.findByRole('textbox', { name: 'Last meeting' })).toHaveValue('Jan 19, noon');
    expect(box('What did you work on?')).toHaveValue('');
    expect(screen.getByText(HOURS).closest('div')).toHaveTextContent('9 h');
    await user.click(submitButton('Submit again'));
    expect(mocked.submitAssignmentForm.mock.lastCall?.[1].version).toBe(3);
  });

  it('offers the reload when a teammate has left since', async () => {
    const { user } = await open(served({ places: [place(DONE)] }));
    mocked.submitAssignmentForm.mockRejectedValue(new ApiError(400, 'An answer is about someone this question is not asked about', ''));
    mocked.getAssignmentForm.mockResolvedValue(served({ places: [place({ ...DONE, people: [JONAH, TOMAS] })] }));
    await user.click(submitButton('Submit again'));
    await user.click(await screen.findByRole('button', { name: 'Reload the form' }));
    await waitFor(() => expect(screen.queryByText(MEI.name)).not.toBeInTheDocument());
    expect(submitButton('Submit again')).toBeEnabled();
  });
});

describe('CustomFormFill: a teammate, a reload, a team joined', () => {
  const team = (rest: Partial<ApiFormPlace> = {}) => served({ places: [place({ people: TIDEPOOL, ...rest })] }, { filled_in_by: 'team' });
  const THEIRS: Partial<ApiFormPlace> = {
    ...DONE, submitted_by: JONAH, answers: [...DONE.answers!, answer('c-asked', 'They asked for CSV export')],
  };

  it('a team form a teammate has submitted since is read again first, and what they wrote is sent with mine', async () => {
    const { user } = await open(team());
    await fillRequired(user);
    mocked.getAssignmentForm.mockResolvedValue(team(THEIRS));
    await user.click(submitButton());
    expect(await screen.findByText('A teammate has submitted this since you opened this page')).toBeInTheDocument();
    expect(mocked.submitAssignmentForm).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Reload the form' }));
    await waitFor(() => expect(box(/^What did the sponsor ask/)).toHaveValue('They asked for CSV export'));
    await user.clear(box(MET));
    await user.type(box(MET), 'Jan 20');
    await user.click(submitButton('Submit again'));
    await screen.findByText('Submitted');
    const sent = mocked.submitAssignmentForm.mock.calls[0][1].answers;
    expect(sent).toContainEqual({ block_id: 'c-last-met', subject_id: null, value: 'Jan 20' });
    expect(sent).toContainEqual({ block_id: 'c-asked', subject_id: null, value: 'They asked for CSV export' });
  });

  it('the same time written another way is not a teammate’s submit', async () => {
    const { user } = await open(team({ ...DONE, updated_at: '2027-01-21T18:00:00.120000+00:00' }));
    mocked.getAssignmentForm.mockResolvedValue(team({ ...DONE, updated_at: '2027-01-21T18:00:00.12+00:00' }));
    await user.click(submitButton('Submit again'));
    expect(await screen.findByText('Submitted')).toBeInTheDocument();
  });

  it('what a reload could not put back stays to copy after a submit, until it is dismissed', async () => {
    const { user } = await open(served({ places: [place(DONE), KELP] }), { projectId: 'p-1' });
    await user.clear(box(HOURS));
    await user.type(box(HOURS), '9');
    mocked.submitAssignmentForm.mockRejectedValueOnce(new ApiError(409, 'The form changed.', '', 'FORM_VERSION_CHANGED'));
    await user.click(submitButton('Submit again'));
    mocked.getAssignmentForm.mockResolvedValue(served({ places: [place(DONE), KELP] }, { version: 3, blocks: checkin().filter((b) => b.id !== 'c-hours') }));
    await user.click(await screen.findByRole('button', { name: 'Reload the form' }));
    await screen.findByText('9 h');
    await user.click(submitButton('Submit again'));
    await screen.findByText('Submitted');
    expect(screen.getByText('9 h')).toBeInTheDocument();
    await user.click(screen.getByRole('radio', { name: 'Kelp' }));
    expect(screen.getByText('9 h')).toBeInTheDocument();
  });

  it('what I typed on no team follows me to the team I have joined since', async () => {
    const { user } = await open(served({ places: [place({ project_id: null, project_name: null, people: [] })] }));
    await fillRequired(user);
    mocked.submitAssignmentForm.mockRejectedValueOnce(new ApiError(400, 'Choose the team this is for', ''));
    mocked.getAssignmentForm.mockResolvedValue(served());
    await user.click(submitButton());
    await user.click(await screen.findByRole('button', { name: 'Reload the form' }));
    await screen.findByText(/about your work on Tidepool/);
    expect(box(MET)).toHaveValue(' Jan 19 ');
    expect(box(HOURS)).toHaveValue('7.5');
    expect(screen.queryByText('Not everything you typed fits the new form')).not.toBeInTheDocument();
  });
});
