/** My Classes: the status filter is the same menu at every width. */
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { expect, it, vi } from 'vitest';

const cls = (id: string, status: string) => ({
  id, name: `Class ${id}`, created_by: 'p', created_at: '', status, my_role: 'student', institution: null, enrolled_count: 3,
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
