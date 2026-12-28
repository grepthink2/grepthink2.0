/** Manage TAs: each person's button, and when the page behind hears of a change. */
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { deferred } from '@/test/deferred';
import { stubMotion } from '@/test/motion';

const api = vi.hoisted(() => ({ getClassTaRoster: vi.fn(), setClassTA: vi.fn() }));
vi.mock('@/lib/api', () => ({ api }));

import DesignateTAsModal from '../DesignateTAsModal';

const onChanged = vi.fn();
const modal = (isOpen: boolean) => (
  <DesignateTAsModal isOpen={isOpen} classId="c1" onClose={() => {}} onChanged={onChanged} />
);
const drawing = () => document.querySelectorAll('.gt-drawn-check--draws');

let motion: ReturnType<typeof stubMotion>;
beforeEach(() => {
  vi.resetAllMocks();
  motion = stubMotion();
  api.getClassTaRoster.mockResolvedValue({
    tas: [
      { user_id: 'u1', name: 'Grace Kim', email: null, is_ta: true },
      { user_id: 'u2', name: 'Ada Wong', email: null, is_ta: false },
    ],
  });
});
afterEach(() => motion.restore());

async function open() {
  const view = render(modal(true));
  await screen.findByText('Ada Wong');
  return { user: userEvent.setup(), ...view };
}

describe('DesignateTAsModal', () => {
  it('names the button by its new state at once, and tells the page when it closes', async () => {
    api.setClassTA.mockResolvedValue({});
    const { user, rerender } = await open();
    await user.click(screen.getByRole('button', { name: 'Make TA' }));
    expect(screen.getAllByRole('button', { name: 'TA' })).toHaveLength(2);
    expect(api.setClassTA).toHaveBeenCalledWith('c1', 'u2', true);
    await waitFor(() => expect(screen.getAllByRole('button', { name: 'TA' })[1]).toBeEnabled());
    expect(onChanged).not.toHaveBeenCalled();
    rerender(modal(false));
    expect(onChanged).toHaveBeenCalledTimes(1);
  });

  it('tells the page once more when the answer comes after it closed', async () => {
    const answer = deferred<unknown>();
    api.setClassTA.mockReturnValue(answer.promise);
    const { user, rerender } = await open();
    await user.click(screen.getByRole('button', { name: 'Make TA' }));
    rerender(modal(false));
    expect(onChanged).not.toHaveBeenCalled();
    answer.resolve({});
    await waitFor(() => expect(onChanged).toHaveBeenCalledTimes(1));
  });

  it('puts a refused change back and says why, and the page hears nothing', async () => {
    api.setClassTA.mockRejectedValue(new Error('You are not allowed to change this'));
    const { user, rerender } = await open();
    await user.click(screen.getByRole('button', { name: 'Make TA' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('You are not allowed to change this');
    expect(screen.getByRole('button', { name: 'Make TA' })).toBeEnabled();
    rerender(modal(false));
    expect(onChanged).not.toHaveBeenCalled();
  });

  it("draws the check of the one just made a TA, and of nobody else, nor when a removal is refused", async () => {
    api.setClassTA.mockResolvedValueOnce({}).mockRejectedValueOnce(new Error('No'));
    const { user } = await open();
    expect(drawing()).toHaveLength(0);
    await user.click(screen.getByRole('button', { name: 'Make TA' }));
    expect(drawing()).toHaveLength(1);
    expect(drawing()[0].closest('.designate-modal__row')).toHaveTextContent('Ada Wong');
    await motion.finish();
    await user.click(screen.getAllByRole('button', { name: 'TA' })[0]);
    await screen.findByRole('alert');
    expect(drawing()).toHaveLength(0);
  });
});
