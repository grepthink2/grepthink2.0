/** Modules' first tab: the rows stay on screen while the list is read again, and what changed is what moves. */
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ApiAssignment } from '@/lib/api';
import { deferred } from '@/test/deferred';
import { stubMotion } from '@/test/motion';
import { Where } from '@/test/Where';

const api = vi.hoisted(() => ({
  getAssignments: vi.fn(), getClassTurnInStats: vi.fn(), deleteAssignment: vi.fn(), updateAssignment: vi.fn(),
  createAssignment: vi.fn(),
}));
vi.mock('@/lib/api', () => ({ api }));
// The real form needs its date pickers filled in, and has tests of its own.
vi.mock('../CreateAssignmentModal', () => ({
  default: ({ onCreateAssignment }: { onCreateAssignment: (data: object) => Promise<void> }) => (
    <>
      <button
        type="button"
        onClick={() => void onCreateAssignment({
          name: 'Form 2', openDate: '2026-10-01 00:00', dueDate: '2026-10-12 23:59', template: 'Project Interest Form', status: 'draft',
        })}
      >
        Create it
      </button>
      <button
        type="button"
        onClick={() => void onCreateAssignment({
          name: 'Check-in', openDate: '2026-10-01 00:00', dueDate: '2026-10-12 23:59', template: 'Custom form', status: 'draft',
        })}
      >
        Create a custom form
      </button>
    </>
  ),
}));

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

  const edit = async (user: ReturnType<typeof userEvent.setup>, nth: number) => {
    await user.click(screen.getAllByRole('button', { name: 'Edit' })[nth]);
    return screen.findByRole('dialog');
  };
  const dialog = () => screen.queryByRole('dialog', { hidden: true });

  it('holds the drawer until the list without the deleted one is in, then fades its row from a list that stayed', async () => {
    const user = userEvent.setup();
    render(tab());
    await screen.findByText('Form 1');
    await motion.finish();
    await edit(user, 0);
    await user.click(screen.getByRole('button', { name: 'Delete' }));
    const next = deferred<{ assignments: ApiAssignment[] }>();
    api.getAssignments.mockReturnValue(next.promise);
    api.deleteAssignment.mockResolvedValue(undefined);
    await user.click(screen.getByRole('button', { name: 'Yes, delete' }));
    expect(dialog()).not.toHaveAttribute('inert');
    expect(titles()).toEqual(['Form 1', 'Form 2']);

    await act(async () => next.resolve(answer(assignment(2))));
    expect(dialog()).toHaveAttribute('inert');
    expect(dialog()).toHaveTextContent('Update the details for Form 1');
    expect(titles()).toEqual(['Form 1', 'Form 2']);
    await motion.finish();
    expect(titles()).toEqual(['Form 2']);
    expect(dialog()).not.toBeInTheDocument();
  });

  it('settles a saved row in its new place, ringed, and opens it on what was saved', async () => {
    const box = vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function boxOf(this: Element) {
      return new DOMRect(0, this instanceof HTMLTableRowElement ? this.sectionRowIndex * 40 : 0, 300, 40);
    });
    const drawn = vi.spyOn(Element.prototype, 'getClientRects').mockReturnValue([{}] as unknown as DOMRectList);
    const user = userEvent.setup();
    render(tab());
    await screen.findByText('Form 1');
    await motion.finish();
    await edit(user, 0);
    await user.type(screen.getByLabelText('Assignment Name'), ' b');
    api.updateAssignment.mockResolvedValue({});
    api.getAssignments.mockResolvedValue(answer({ ...assignment(1, '2026-10-20'), Title: 'Form 1 b' }, assignment(2)));
    await user.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => expect(titles()).toEqual(['Form 2', 'Form 1 b']));
    expect(dialog()).toHaveAttribute('inert');
    expect(screen.getByText('Form 1 b', { selector: 'td' }).closest('tr')).toHaveClass('gt-moved');
    expect(screen.getByText('Form 2').closest('tr')).not.toHaveClass('gt-moved');
    await motion.finish();
    await edit(user, 1);
    expect(screen.getByLabelText('Assignment Name')).toHaveValue('Form 1 b');
    box.mockRestore();
    drawn.mockRestore();
  });

  it('fades in a created row in its place', async () => {
    const user = userEvent.setup();
    api.getAssignments.mockResolvedValue(answer(assignment(1), assignment(3)));
    render(tab());
    await screen.findByText('Form 1');
    await user.click(screen.getByRole('button', { name: 'Add Assignment' }));
    api.createAssignment.mockResolvedValue({});
    api.getAssignments.mockResolvedValue(answer(assignment(1), assignment(2), assignment(3)));
    await user.click(await screen.findByRole('button', { name: 'Create it' }));
    await waitFor(() => expect(titles()).toEqual(['Form 1', 'Form 2', 'Form 3']));
    expect(screen.getByText('Form 2').closest('tr')).toHaveClass('assignment-list__row--added');
  });

  it('leaves the next dialog alone when a save from before the reader left the tab comes in', async () => {
    const user = userEvent.setup();
    const { rerender } = render(tab());
    await screen.findByText('Form 1');
    await edit(user, 0);
    await user.type(screen.getByLabelText('Assignment Name'), ' b');
    const saved = deferred<object>();
    api.updateAssignment.mockReturnValue(saved.promise);
    await user.click(screen.getByRole('button', { name: 'Save' }));
    rerender(tab(false));
    expect(dialog()).not.toBeInTheDocument();
    rerender(tab());

    await edit(user, 1);
    await user.type(screen.getByLabelText('Assignment Name'), ' c');
    expect(screen.getByRole('button', { name: 'Save' })).toBeEnabled();
    await act(async () => saved.resolve({}));
    expect(dialog()).not.toHaveAttribute('inert');
    expect(screen.getByLabelText('Assignment Name')).toHaveValue('Form 2 c');
  });

  it('keeps the rows when a later read fails, and says so until one works', async () => {
    const user = userEvent.setup();
    const { rerender } = render(tab());
    await screen.findByText('Form 1');
    rerender(tab(false));
    api.getAssignments.mockRejectedValueOnce(new Error('No connection'));
    rerender(tab());
    expect(await screen.findByRole('alert')).toHaveTextContent('No connection');
    expect(titles()).toEqual(['Form 1', 'Form 2']);
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    await motion.finish();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('takes the rows away when the list cannot be read after a save, so none is saved again on old values', async () => {
    const user = userEvent.setup();
    render(tab());
    await screen.findByText('Form 1');
    await edit(user, 0);
    await user.type(screen.getByLabelText('Assignment Name'), ' b');
    api.updateAssignment.mockResolvedValue({});
    api.getAssignments.mockRejectedValueOnce(new Error('No connection'));
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('No connection')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Edit' })).not.toBeInTheDocument();
    expect(dialog()).toHaveAttribute('inert');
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

it('creating a custom form makes a draft and opens its editor', async () => {
  const user = userEvent.setup();
  render(
    <MemoryRouter initialEntries={['/app/modules']}>
      <Routes>
        <Route path="/app/modules" element={<ModulesAssignments classId="c1" active onChanged={() => {}} />} />
        <Route path="*" element={<Where />} />
      </Routes>
    </MemoryRouter>,
  );
  await screen.findByText('Form 1');
  await user.click(screen.getByRole('button', { name: 'Add Assignment' }));
  api.createAssignment.mockResolvedValue({ id: 'cf' });
  await user.click(await screen.findByRole('button', { name: 'Create a custom form' }));
  expect(await screen.findByTestId('where')).toHaveTextContent('/app/forms/assignment/cf');
  expect(api.createAssignment).toHaveBeenCalledWith({
    class_id: 'c1', title: 'Check-in', open_date: '2026-10-01', close_date: '2026-10-12', status: 'draft', assignment_type: 'custom',
  });
});
