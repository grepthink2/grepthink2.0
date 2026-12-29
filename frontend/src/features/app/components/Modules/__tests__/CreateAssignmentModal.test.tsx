import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { stubMotion } from '@/test/motion';
import CreateAssignmentModal from '../CreateAssignmentModal';

let motion: ReturnType<typeof stubMotion>;
beforeEach(() => {
  motion = stubMotion();
  vi.useFakeTimers({ now: new Date('2026-10-20T12:00:00Z'), shouldAdvanceTime: true });
});
afterEach(() => {
  motion.restore();
  vi.useRealTimers();
});

async function fillIn(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByLabelText('Assignment Name'), 'TSR 5');
  for (const [field, day] of [['Open Date & Time', /October 21st, 2026/], ['Due Date & Time', /October 28th, 2026/]] as const) {
    await user.click(screen.getByLabelText(field));
    await user.click(screen.getByRole('button', { name: day }));
    await user.click(screen.getByRole('button', { name: 'Done' }));
    await motion.finish();
  }
}

it('keeps its answers while it leaves, and opens empty after a create', async () => {
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
  const onCreate = vi.fn(() => Promise.resolve());
  const onClose = vi.fn();
  const dialog = (isOpen: boolean) => <CreateAssignmentModal isOpen={isOpen} onClose={onClose} onCreateAssignment={onCreate} />;
  const { rerender } = render(dialog(true));
  await fillIn(user);
  // The caller closes it in the same update as the create ends.
  onClose.mockImplementation(() => rerender(dialog(false)));
  await user.click(screen.getByRole('button', { name: 'Create Assignment' }));

  expect(onCreate).toHaveBeenCalledWith(expect.objectContaining({ name: 'TSR 5', status: 'draft', template: 'Team Status Report' }));
  expect(screen.getByRole('dialog', { hidden: true })).toHaveAttribute('inert');
  expect(screen.getByLabelText('Assignment Name')).toHaveValue('TSR 5');
  await motion.finish();
  expect(screen.queryByRole('dialog', { hidden: true })).not.toBeInTheDocument();

  rerender(dialog(true));
  expect(screen.getByLabelText('Assignment Name')).toHaveValue('');
});

it('keeps what was typed when it is closed without creating, and a refusal shows above the buttons', async () => {
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
  const dialog = (isOpen: boolean) => (
    <CreateAssignmentModal isOpen={isOpen} onClose={() => {}} onCreateAssignment={() => Promise.reject(new Error('Class not found'))} />
  );
  const { rerender } = render(dialog(true));
  await fillIn(user);
  rerender(dialog(false));
  await motion.finish();
  rerender(dialog(true));
  expect(screen.getByLabelText('Assignment Name')).toHaveValue('TSR 5');

  await user.click(screen.getByRole('button', { name: 'Create Assignment' }));
  const alert = await screen.findByRole('alert');
  expect(alert).toHaveTextContent('Class not found');
  expect(alert.closest('.gt-fold')).toHaveAttribute('data-folding');
  expect(alert.closest('.gt-modal__footer')).not.toBeNull();
});

it('a custom form starts as a draft: no status to choose, whatever was chosen before', async () => {
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
  const onCreate = vi.fn(() => Promise.resolve());
  render(<CreateAssignmentModal isOpen onClose={() => {}} onCreateAssignment={onCreate} />);
  await user.click(screen.getByRole('radio', { name: 'Published' }));
  await user.click(screen.getByRole('button', { name: /^Custom form/ }));
  expect(screen.getByRole('button', { name: /^Custom form/ })).toHaveTextContent('Your own questions, built from blocks.');
  expect(screen.queryByRole('radio')).not.toBeInTheDocument();
  expect(screen.getByText('It starts as a draft. You publish it from its form.')).toBeInTheDocument();
  await fillIn(user);
  await user.click(screen.getByRole('button', { name: 'Create Assignment' }));
  expect(onCreate).toHaveBeenCalledWith(expect.objectContaining({ template: 'Custom form', status: 'draft' }));
});
