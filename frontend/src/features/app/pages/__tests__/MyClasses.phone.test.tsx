/** My Classes on a phone: the status filter is a menu, and its tabs are the desktop's. */
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';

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
vi.mock('react-router-dom', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react-router-dom')>()),
  useOutletContext: () => ({ openJoinClassModal: vi.fn() }),
}));

import MyClasses from '../MyClasses';

const renderAt = (phone: boolean) => {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: phone && query === '(max-width: 767px)',
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
  ctx.visibleClasses = [cls('a', 'active'), cls('b', 'complete')];
  render(<MemoryRouter><MyClasses /></MemoryRouter>);
};
afterEach(() => vi.unstubAllGlobals());

it('filters from a menu on a phone', async () => {
  renderAt(true);
  expect(screen.queryByRole('tablist')).not.toBeInTheDocument();

  await userEvent.click(screen.getByRole('button', { name: 'Filter courses: All' }));
  await userEvent.click(screen.getByRole('menuitemradio', { name: 'Completed' }));

  expect(screen.getByRole('button', { name: 'Filter courses: Completed' })).toBeInTheDocument();
  expect(screen.getByText('Class b')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /^Open Class a/ })).not.toBeInTheDocument();
});

it('keeps the three tabs on a wider screen', () => {
  renderAt(false);
  expect(screen.getAllByRole('tab').map((tab) => tab.textContent)).toEqual(['All', 'Active', 'Completed']);
  expect(screen.queryByRole('button', { name: /^Filter courses/ })).not.toBeInTheDocument();
});
