/** What moves in the feedback form, and in the page of its answers. */
import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { stubMotion } from '@/test/motion';

const api = vi.hoisted(() => ({ getMyFeedback: vi.fn(), submitFeedback: vi.fn(), getFeedbackOverview: vi.fn() }));
vi.mock('@/lib/api', () => ({ api }));

import FeedbackForm from '../FeedbackForm';
import FeedbackView from '../FeedbackView';

let motion: ReturnType<typeof stubMotion>;
beforeEach(() => {
  vi.resetAllMocks();
  motion = stubMotion();
  api.getMyFeedback.mockResolvedValue({ submission: null });
});
afterEach(() => {
  motion.restore();
  vi.useRealTimers();
});

const DUE_AT = '2026-10-03T21:00:00+00:00';
async function openForm() {
  render(
    <MemoryRouter>
      <FeedbackForm assignment={{ id: 'f1', name: 'Feedback', dueDate: 'Oct 3', classId: 'c1', dueAt: DUE_AT }} />
    </MemoryRouter>,
  );
  return screen.findAllByRole('textbox');
}

it('folds the closed notice in when the deadline passes, and leaves focus in the answer', async () => {
  vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
  vi.setSystemTime(new Date('2026-10-03T20:59:45Z'));
  const [answer] = await openForm();
  answer.focus();
  act(() => {
    vi.advanceTimersByTime(30_000);
  });
  expect(screen.getByText('This assignment is closed').closest('.gt-fold')).toHaveAttribute('data-folding');
  expect(answer).toHaveFocus();
});

it('folds a refusal in above the button, then draws the check once the answers are in', async () => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-10-03T12:00:00Z') });
  api.submitFeedback.mockRejectedValueOnce(new Error('Try later')).mockResolvedValue({});
  for (const answer of await openForm()) fireEvent.change(answer, { target: { value: 'An answer' } });
  const submit = () => act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Submit Feedback' }));
  });
  await submit();
  expect(screen.getByRole('alert')).toHaveTextContent('Try later');
  expect(screen.getByRole('alert').closest('.gt-fold')).toHaveAttribute('data-folding');
  await submit();
  expect(screen.getByRole('heading', { name: 'Submission Received' })).toBeInTheDocument();
  expect(document.querySelector('.gt-drawn-check--draws')).toBeInTheDocument();
});

const answers = (n: number) => ({ id: `s${n}`, assignment_id: 'a1', student_id: `u${n}`, student_name: `Student ${n}`, q1_liked: 'Yes' });

it('staggers the answers once, and folds a hundred missing names in and out', async () => {
  api.getFeedbackOverview.mockResolvedValue({
    assignment: { id: 'a1', Title: 'Term feedback' },
    submissions: [answers(1), answers(2)],
    submitted_count: 2,
    total_count: 102,
    non_submitters: Array.from({ length: 100 }, (_, i) => ({ id: `m${i}`, name: `Missing ${i}` })),
  });
  const user = userEvent.setup();
  render(<FeedbackView assignmentId="a1" />);
  // The skeleton has every column, so none is added as the rows arrive.
  expect(screen.getAllByRole('columnheader')).toHaveLength(6);
  await screen.findByText('Student 1');
  expect(motion.played.map(({ el }) => el.tagName)).toEqual(['TR', 'TR']);

  const header = screen.getByRole('button', { name: /^Missing Submissions/ });
  expect(header).toHaveAttribute('aria-expanded', 'false');
  await user.click(header);
  expect(header).toHaveAttribute('aria-expanded', 'true');
  expect(screen.getAllByRole('listitem')).toHaveLength(100);
  await motion.finish();

  await user.click(header);
  expect(screen.getByText('Missing 99').closest('[inert]')).not.toBeNull();
  await motion.finish();
  expect(screen.queryByText('Missing 99')).not.toBeInTheDocument();
  expect(motion.played).toHaveLength(2);
});
