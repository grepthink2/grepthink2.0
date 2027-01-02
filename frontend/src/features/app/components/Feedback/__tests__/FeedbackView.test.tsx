/** FeedbackView: the instructor reads every student's answers, and who has not answered. */
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, it, vi } from 'vitest';

const api = vi.hoisted(() => ({ getFeedbackOverview: vi.fn() }));
vi.mock('@/lib/api', () => ({ api }));

import FeedbackView from '../FeedbackView';

const answers = (id: string, student_name: string, q: string[]) => ({
  id, assignment_id: 'a1', student_id: `u-${id}`, student_name,
  q1_liked: q[0], q2_frustrating: q[1], q3_missing_feature: q[2], q4_bugs: q[3], q5_suggestions: q[4],
});

beforeEach(() => {
  vi.resetAllMocks();
  api.getFeedbackOverview.mockResolvedValue({
    assignment: { id: 'a1', Title: 'Term feedback' },
    submissions: [
      answers('s1', 'Ana Lopez', ['The board', 'The menus', 'Dark mode', 'A blank page', 'More colours']),
      answers('s2', 'Ben Ortiz', ['The burnup', 'Too many emails', '', 'A slow list', 'Fewer clicks']),
    ],
    submitted_count: 2,
    total_count: 5,
    non_submitters: [
      { id: 'u3', name: 'Casey Park' },
      { id: 'u4', name: 'Drew Parker' },
      { id: 'u5', name: 'Lee Wong' },
    ],
  });
});

it('puts each answer under its own question, and a dash for a blank one', async () => {
  render(<FeedbackView assignmentId="a1" />);
  await screen.findByRole('heading', { name: 'Term feedback' });

  const headers = screen.getAllByRole('columnheader').map((header) => header.textContent);
  const rows = screen.getAllByRole('row').slice(1).map((row) =>
    Object.fromEntries(within(row).getAllByRole('cell').map((cell, n) => [headers[n], cell.textContent])));
  expect(rows).toEqual([
    {
      Student: 'Ana Lopez',
      'What did you like most?': 'The board',
      'Most frustrating or confusing?': 'The menus',
      'Feature expected but not found?': 'Dark mode',
      'Bugs or issues?': 'A blank page',
      'Other suggestions?': 'More colours',
    },
    {
      Student: 'Ben Ortiz',
      'What did you like most?': 'The burnup',
      'Most frustrating or confusing?': 'Too many emails',
      'Feature expected but not found?': '—',
      'Bugs or issues?': 'A slow list',
      'Other suggestions?': 'Fewer clicks',
    },
  ]);
  expect(api.getFeedbackOverview).toHaveBeenCalledExactlyOnceWith('a1');
});

it('counts who responded, and lists who has not, by name', async () => {
  const user = userEvent.setup();
  render(<FeedbackView assignmentId="a1" />);
  expect(await screen.findByText('2 of 5 students responded')).toBeInTheDocument();
  const missing = () => screen.getAllByRole('listitem').map((item) => item.textContent);
  expect(screen.queryByText('Lee Wong')).not.toBeInTheDocument();

  await user.click(screen.getByRole('button', { name: /^Missing Submissions/ }));
  expect(missing()).toEqual(['Casey Park', 'Drew Parker', 'Lee Wong']);

  await user.type(screen.getByPlaceholderText('Search by name…'), 'PARK');
  expect(missing()).toEqual(['Casey Park', 'Drew Parker']);
});

it('marks the answers that are not in the count, and no others', async () => {
  const given = (id: string, name: string, respondent: string) => ({ ...answers(id, name, ['', '', '', '', '']), respondent });
  api.getFeedbackOverview.mockResolvedValue({
    assignment: { id: 'a1', Title: 'Term feedback' },
    submissions: [
      given('s1', 'Ana Lopez', 'student'), given('s2', 'Tara Singh', 'ta'),
      given('s3', 'Drew Parker', 'dropped'), given('s4', 'Lee Wong', 'left'),
    ],
    submitted_count: 1, total_count: 1, non_submitters: [],
  });
  render(<FeedbackView assignmentId="a1" />);
  expect(await screen.findByText('1 of 1 students responded')).toBeInTheDocument();
  const names = screen.getAllByRole('row').slice(1).map((row) => within(row).getAllByRole('cell')[0].textContent);
  expect(names).toEqual(['Ana Lopez', 'Tara Singh TA', 'Drew Parker Dropped', 'Lee Wong Left the class']);
});

it("shows the API's message when the responses can't load", async () => {
  api.getFeedbackOverview.mockRejectedValue(new Error('Assignment not found'));
  render(<FeedbackView assignmentId="a1" />);
  expect(await screen.findByText('Assignment not found')).toBeInTheDocument();
  expect(screen.queryByText(/students responded/)).not.toBeInTheDocument();
});
