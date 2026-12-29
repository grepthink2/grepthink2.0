import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { api, type ApiAssignmentDetail, type ApiFormAnswer, type ApiFormSubmissionRow, type ApiFormSubmissions, type ClassRole } from '@/lib/api';
import { ApiError } from '@/lib/api/client';
import { formatInstant } from '@/lib/dateUtils';
import ClassRouteGuard from '@features/app/components/Layout/ClassRouteGuard';
import { Where } from '@/test/Where';
import { checkin, q, TIDEPOOL } from '../../model/__tests__/sample';
import CustomResponsesPage from '../CustomResponsesPage';

const ctx = vi.hoisted(() => ({ role: 'instructor' as ClassRole, selectedClass: { id: 'k', name: 'CSE 115B', institution_id: 'i' } }));
vi.mock('@/lib/classContext', () => ({ useClass: () => ctx, useSelectedClassRole: () => ctx.role }));
vi.mock('@/lib/institutions', () => ({ useSchoolTimezone: () => 'Etc/GMT+8' }));
vi.mock('@/lib/api', () => ({ api: { getAssignment: vi.fn(), getFormSubmissions: vi.fn() } }));
const mocked = vi.mocked(api);

const [RHEA, JONAH, MEI] = TIDEPOOL;
const ASSIGNMENT = {
  id: 'a', Title: 'Sponsor check-in', assignment_type: 'custom', status: 'publish', class_id: 'k', open_date: '2027-01-18', close_date: '2027-01-24',
  due_at: '2027-01-25T08:00:00Z', accept_until: null, teams: [],
} as ApiAssignmentDetail;
const answer = (block_id: string, value: ApiFormAnswer['value'], subject_id: string | null = null): ApiFormAnswer =>
  ({ block_id, role: null, subject_id, value, version: 2, updated_by: 'u', updated_at: '2027-01-20T18:00:00Z' });
const LONG = 'A long story.\n'.repeat(30).trim();
const row = (rest: Partial<ApiFormSubmissionRow> = {}): ApiFormSubmissionRow => ({
  project_id: 'p-1', project_name: 'Tidepool', respondent: RHEA, people: [JONAH, MEI], submitted_at: '2027-01-20T18:00:00Z',
  updated_at: '2027-01-20T18:00:00Z', late: false, version: 2,
  answers: [answer('c-hours', 7.5), answer('c-clarity', 'o-mostly'), answer('c-asked', LONG), answer('c-teammate', 'Ran the demo', MEI.user_id)],
  earlier: [], ...rest,
});
const served = (rest: Partial<ApiFormSubmissions> = {}, filled_in_by: 'each_student' | 'team' = 'each_student'): ApiFormSubmissions => ({
  form: { id: 'f', title: 'Sponsor check-in', version: 2, filled_in_by, blocks: checkin() },
  submissions: [row(), row({ respondent: JONAH, project_id: null, project_name: null, late: true, submitted_at: '2027-01-26T18:00:00Z' })],
  not_submitted: [{ ...MEI, project_id: 'p-1', project_name: 'Tidepool' }, { ...MEI, project_id: 'p-2', project_name: 'Kelp' }],
  submitted_count: 2, total_count: 3, ...rest,
});
const show = () => render(
  <MemoryRouter initialEntries={['/app/modules/custom/a']}>
    <ClassRouteGuard>
      <Routes>
        <Route path="/app/modules/custom/:assignmentId" element={<CustomResponsesPage />} />
        <Route path="*" element={<Where />} />
      </Routes>
    </ClassRouteGuard>
  </MemoryRouter>,
);
const rowOf = (name: string) => screen.getByRole('rowheader', { name }).closest('tr') as HTMLElement;

beforeEach(() => {
  vi.resetAllMocks();
  vi.useFakeTimers({ now: new Date('2027-01-26T20:00:00Z'), shouldAdvanceTime: true });
  ctx.role = 'instructor';
  mocked.getAssignment.mockResolvedValue(ASSIGNMENT);
  mocked.getFormSubmissions.mockResolvedValue(served());
});
afterEach(() => vi.useRealTimers());

describe('CustomResponsesPage', () => {
  it('lists each submission with its team, time and a Late tag', async () => {
    show();
    expect(await screen.findByText('2 of 3 students submitted')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Edit form' })).toHaveAttribute('href', '/app/forms/assignment/a');
    const rhea = rowOf(RHEA.name);
    expect(rhea).toHaveTextContent('Tidepool');
    expect(rhea).toHaveTextContent(formatInstant('2027-01-20T18:00:00Z'));
    expect(rhea).not.toHaveTextContent('Late');
    expect(within(rhea).getByRole('link', { name: RHEA.name })).toHaveAttribute('href', `/app/people/${RHEA.user_id}`);
    expect(rowOf(JONAH.name)).toHaveTextContent('No team');
    expect(within(rowOf(JONAH.name)).getByText('Late')).toBeInTheDocument();
  });

  it('opens a submission and shows its answers, whole, under their questions, per member where asked', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    mocked.getFormSubmissions.mockResolvedValue(served({
      submissions: [row({ earlier: [{ ...answer('old', 'It was fine', MEI.user_id), version: 1, block: q({ id: 'old', question: 'How was the demo?' }) }] })],
    }));
    show();
    await user.click(await screen.findByRole('button', { name: `Read the answers of ${RHEA.name}, Tidepool` }));
    const drawer = screen.getByRole('dialog', { name: RHEA.name });
    const under = (question: RegExp) => within(drawer).getByRole('heading', { name: question }).parentElement as HTMLElement;
    expect(under(/^Hours you worked/)).toHaveTextContent('7.5 h');
    expect(under(/^How clear are/)).toHaveTextContent('Mostly clear');
    expect(under(/^When did your team/)).toHaveTextContent('No answer');
    expect(under(/^What did the sponsor ask/).querySelector('.fb-read')?.textContent).toBe(LONG);
    expect(within(drawer).queryByRole('textbox')).not.toBeInTheDocument();
    expect(within(drawer).getByText('Ran the demo').closest('div,tr')).toHaveTextContent(MEI.name);
    await user.click(within(drawer).getByRole('button', { name: /From an earlier version/ }));
    expect(within(drawer).getByText('It was fine').closest('div')).toHaveTextContent(`about ${MEI.name}`);
    await user.click(within(drawer).getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('names a question about each member that nobody was answered about', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    mocked.getFormSubmissions.mockResolvedValue(served({ submissions: [row({ people: [], answers: [answer('c-hours', 7.5)] })] }));
    show();
    await user.click(await screen.findByRole('button', { name: /^Read the answers/ }));
    expect(screen.getByText('Asked about each member, with no answer: “One thing this teammate did for the sponsor this week”')).toBeInTheDocument();
  });

  it('lists who has not submitted, a student once per team and counted once', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    show();
    await user.click(await screen.findByRole('button', { name: /Not submitted yet/ }));
    expect(screen.getByText('1 student')).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: MEI.name }).map((a) => a.closest('li')?.textContent)).toEqual([`${MEI.name} Tidepool`, `${MEI.name} Kelp`]);
  });

  it('a team form lists teams', async () => {
    mocked.getFormSubmissions.mockResolvedValue(served({
      submissions: [row({ respondent: null })], not_submitted: [{ project_id: 'p-2', project_name: 'Kelp' }], submitted_count: 1, total_count: 2,
    }, 'team'));
    show();
    expect(await screen.findByText('1 of 2 teams submitted')).toBeInTheDocument();
    expect(rowOf('Tidepool')).toBeInTheDocument();
    expect(screen.queryByRole('columnheader', { name: 'Student' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Read the answers of Tidepool' })).toBeInTheDocument();
    expect(screen.getByText('1 team')).toBeInTheDocument();
  });

  it('says there is nothing yet, and who is asked', async () => {
    mocked.getFormSubmissions.mockResolvedValue(served({ submissions: [], submitted_count: 0, total_count: 41 }));
    show();
    expect(await screen.findByRole('heading', { name: 'No submissions yet' })).toBeInTheDocument();
    expect(screen.getByText('41 students are asked to fill this in.')).toBeInTheDocument();
  });

  it('says what to do before publishing', async () => {
    mocked.getAssignment.mockResolvedValue({ ...ASSIGNMENT, status: 'draft' });
    mocked.getFormSubmissions.mockResolvedValue({ form: null, submissions: [], not_submitted: [], submitted_count: 0, total_count: 0 });
    show();
    expect(await screen.findByRole('heading', { name: 'Students see this once you publish it' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Go to the form' })).toHaveAttribute('href', '/app/forms/assignment/a');
  });

  it.each(['ta', 'student'] as const)('a %s is sent away without a request', async (role) => {
    ctx.role = role;
    show();
    expect(await screen.findByTestId('where')).not.toHaveTextContent('/app/modules');
    expect(mocked.getAssignment).not.toHaveBeenCalled();
    expect(mocked.getFormSubmissions).not.toHaveBeenCalled();
  });

  it('a load error offers a retry', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    mocked.getFormSubmissions.mockRejectedValueOnce(new ApiError(503, 'The database is unavailable', ''));
    show();
    expect(await screen.findByText('The database is unavailable')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('2 of 3 students submitted')).toBeInTheDocument();
  });

  it('does not show an assignment of another class', async () => {
    mocked.getAssignment.mockResolvedValue({ ...ASSIGNMENT, class_id: 'other' });
    show();
    expect(await screen.findByText('This assignment is in another of your classes.')).toBeInTheDocument();
    expect(screen.queryByText(RHEA.name)).not.toBeInTheDocument();
  });
});
