/** Modules' first tab: the rows stay on screen while the list is read again, and what changed is what moves. */
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ApiAssignment } from '@/lib/api';
import { deferred } from '@/test/deferred';
import { stubMotion } from '@/test/motion';

const api = vi.hoisted(() => ({
  getAssignments: vi.fn(), getClassTurnInStats: vi.fn(), deleteAssignment: vi.fn(), updateAssignment: vi.fn(),
}));
vi.mock('@/lib/api', () => ({ api }));

import { ModulesAssignments } from '../ModulesAssignments';

const assignment = (n: number, close = `2026-10-1${n}`): ApiAssignment => ({
  id: `a${n}`, class_id: 'c1', Title: `Form ${n}`, open_date: '2026-10-01', close_date: close,
  status: 'publish', assignment_type: 'interest_form', due_at: null, accept_until: null,
} as unknown as ApiAssignment);
const answer = (...list: ApiAssignment[]) => ({ assignments: list });
const tab = (active = true) => (
  <MemoryRouter><ModulesAssignments classId="c1" active={active} onChanged={() => {}} /></MemoryRouter>
);
const titles = () => Array.from(document.querySelectorAll('.assignment-list__td-title'), (cell) => cell.textContent);
const skeleton = () => document.querySelector('[aria-busy="true"]');

let motion: ReturnType<typeof stubMotion>;
const staggered = () => motion.played.filter(({ el, frames }) => el.tagName === 'TR' && 'opacity' in frames[0]).map(({ el }) => el);
beforeEach(() => {
  vi.resetAllMocks();
  motion = stubMotion();
  api.getClassTurnInStats.mockResolvedValue(null);
  api.getAssignments.mockResolvedValue(answer(assignment(1), assignment(2)));
});
afterEach(() => motion.restore());

describe('ModulesAssignments', () => {
  it('staggers the rows on the first list alone; coming back to the tab reads again behind them', async () => {
    const { rerender } = render(tab());
    expect(skeleton()).toBeInTheDocument();
    await screen.findByText('Form 1');
    expect(staggered()).toHaveLength(2);
    await motion.finish();

    rerender(tab(false));
    const next = deferred<{ assignments: ApiAssignment[] }>();
    api.getAssignments.mockReturnValue(next.promise);
    rerender(tab());
    expect(api.getAssignments).toHaveBeenCalledTimes(2);
    expect(skeleton()).not.toBeInTheDocument();
    expect(titles()).toEqual(['Form 1', 'Form 2']);
    await act(async () => next.resolve(answer(assignment(1), assignment(2), assignment(3))));
    expect(titles()).toEqual(['Form 1', 'Form 2', 'Form 3']);
    expect(staggered()).toHaveLength(2);
  });

  it('closes the drawer as the delete is saved, and the row fades from a list that stayed', async () => {
    const user = userEvent.setup();
    render(tab());
    await screen.findByText('Form 1');
    await motion.finish();
    await user.click(screen.getAllByRole('button', { name: 'Edit' })[0]);
    await user.click(await screen.findByRole('button', { name: 'Delete' }));
    const next = deferred<{ assignments: ApiAssignment[] }>();
    api.getAssignments.mockReturnValue(next.promise);
    api.deleteAssignment.mockResolvedValue(undefined);
    await user.click(screen.getByRole('button', { name: 'Yes, delete' }));

    await waitFor(() => expect(screen.getByRole('dialog', { hidden: true })).toHaveAttribute('inert'));
    expect(screen.getByRole('dialog', { hidden: true })).toHaveTextContent('Update the details for Form 1');
    expect(titles()).toEqual(['Form 1', 'Form 2']);
    await motion.finish();
    await act(async () => next.resolve(answer(assignment(2))));
    expect(titles()).toEqual(['Form 1', 'Form 2']);
    await motion.finish();
    expect(titles()).toEqual(['Form 2']);
  });

  it('keeps the last reading when an earlier one answers late', async () => {
    const first = deferred<{ assignments: ApiAssignment[] }>();
    api.getAssignments.mockReturnValueOnce(first.promise);
    const { rerender } = render(tab());
    rerender(tab(false));
    rerender(tab());
    await screen.findByText('Form 2');
    await act(async () => first.resolve(answer(assignment(9))));
    expect(titles()).toEqual(['Form 1', 'Form 2']);
  });

  it('closes an open dialog when the browser leaves the tab', async () => {
    const user = userEvent.setup();
    const { rerender } = render(tab());
    await screen.findByText('Form 1');
    await user.click(screen.getAllByRole('button', { name: 'Edit' })[0]);
    await screen.findByRole('dialog');
    rerender(tab(false));
    await motion.finish();
    rerender(tab());
    await motion.finish();
    expect(screen.queryByRole('dialog', { hidden: true })).not.toBeInTheDocument();
  });

  it("shows the API's message in place of the list", async () => {
    api.getAssignments.mockRejectedValue(new Error('Not your class'));
    render(tab());
    expect(await screen.findByText('Not your class')).toBeInTheDocument();
    expect(skeleton()).not.toBeInTheDocument();
  });
});
