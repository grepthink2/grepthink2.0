/** My Classes: the order of the cards, and the status filter, the same menu at every width. */
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { expect, it, vi } from 'vitest';

const cls = (id: string, status: string, more = {}) => ({
  id, name: `Class ${id}`, created_by: 'p', created_at: '', status, my_role: 'student', institution: null, enrolled_count: 3, ...more,
});
const ctx = vi.hoisted(() => ({ visibleClasses: [] as unknown[] }));
vi.mock('@/lib/classContext', () => ({
  useClass: () => ({
    visibleClasses: ctx.visibleClasses,
    loading: false,
    successMessage: null,
    setSuccessMessage: vi.fn(),
    getClassStatus: (c: { status: string }) => c.status,
    refreshClasses: vi.fn(),
    previewClassId: null,
  }),
}));
vi.mock('@/lib/auth', () => ({ useAuth: () => ({ canCreateClasses: true }) }));
vi.mock('@/lib/previewContext', () => ({ usePreview: () => ({ isPreviewing: false }) }));
vi.mock('react-router', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react-router')>()),
  useOutletContext: () => ({ openJoinClassModal: vi.fn() }),
}));

import MyClasses from '../MyClasses';

it('filters from a menu', async () => {
  ctx.visibleClasses = [cls('a', 'active'), cls('b', 'complete')];
  render(<MemoryRouter><MyClasses /></MemoryRouter>);

  await userEvent.click(screen.getByRole('button', { name: 'Filter courses: All' }));
  expect(screen.getAllByRole('menuitemradio').map((item) => item.textContent)).toEqual(['All', 'Active', 'Completed']);
  await userEvent.click(screen.getByRole('menuitemradio', { name: 'Completed' }));

  expect(screen.getByRole('button', { name: 'Filter courses: Completed' })).toBeInTheDocument();
  expect(screen.getByText('Class b')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /^Open Class a/ })).not.toBeInTheDocument();
});

it('lists active classes before finished ones, each the newest first, then by name', () => {
  const shuffled = [
    cls('old', 'complete', { start_date: '2017-09-28' }),
    cls('undated-b', 'active', { start_date: null }),
    cls('spring', 'active', { start_date: '2026-03-30' }),
    cls('fall-b', 'active', { start_date: '2026-09-24' }),
    cls('undated-finished', 'complete'),
    cls('undated-a', 'active'),
    // Started after every active class, and finished all the same.
    cls('recent', 'complete', { start_date: '2027-01-04' }),
    cls('fall-a', 'active', { start_date: '2026-09-24' }),
  ];
  ctx.visibleClasses = shuffled;
  const before = [...shuffled];
  render(<MemoryRouter><MyClasses /></MemoryRouter>);

  expect(screen.getByRole('button', { name: 'Filter courses: All' })).toBeInTheDocument();
  expect(Array.from(document.querySelectorAll<HTMLElement>('[data-reorder-id]'), (card) => card.dataset.reorderId)).toEqual([
    'fall-a', 'fall-b', 'spring', 'undated-a', 'undated-b', 'recent', 'old', 'undated-finished',
  ]);
  expect(ctx.visibleClasses).toEqual(before); // the class list itself keeps its order
});
