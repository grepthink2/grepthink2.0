import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { expect, it, vi } from 'vitest';

const session = vi.hoisted(() => ({ user: { id: 'ana' } }));
const getClasses = vi.hoisted(() => vi.fn());

// The shell's pieces, down to what this test reads: the classes its real provider holds.
vi.mock('@features/app/components/Layout/Sidebar', async () => {
  const { useClass } = await import('@/lib/classContext');
  function Sidebar() {
    return <nav aria-label="Sidebar">{useClass().classes.map((c) => c.name).join(', ')}</nav>;
  }
  return { default: Sidebar };
});
vi.mock('@features/app/components/Layout/Header', () => ({ default: () => null }));
vi.mock('@features/app/components/Layout/PreviewBanner', () => ({ default: () => null }));
vi.mock('@features/app/components/Layout/ClassRouteGuard', () => ({ default: () => null }));
vi.mock('@features/app/pages/Settings', () => ({ default: () => null }));
vi.mock('@features/messages/components/MessageWidget', () => ({ MessageWidget: () => null }));
vi.mock('@features/search/components/CommandPalette', () => ({ CommandPalette: () => null }));
vi.mock('@features/search/hooks/useSearchIndex', () => ({ useSearchIndex: () => ({ refresh: vi.fn() }) }));
vi.mock('@/lib/auth', () => ({ useAuth: () => ({ user: session.user, loading: false }) }));
vi.mock('@/lib/previewContext', () => ({ usePreview: () => ({ isPreviewing: false, exitPreview: () => {} }) }));
vi.mock('@/lib/api', () => ({ api: { getClasses } }));

import AppView from '../AppView';

const app = () => <MemoryRouter><AppView /></MemoryRouter>;

it("never shows the next account the last one's classes", async () => {
  getClasses.mockResolvedValueOnce({
    classes: [{ id: 'c1', name: 'CSE 115A', created_by: 'prof', created_at: '2026-01-01', my_role: 'student', institution: null }],
  });
  const { rerender } = render(app());
  expect(await screen.findByText('CSE 115A')).toBeInTheDocument();

  getClasses.mockReturnValue(new Promise(() => {})); // Ben's list is still on its way
  session.user = { id: 'ben' };
  rerender(app());
  expect(screen.getByRole('navigation', { name: 'Sidebar' })).toBeEmptyDOMElement();
  expect(getClasses).toHaveBeenCalledTimes(2);
});
