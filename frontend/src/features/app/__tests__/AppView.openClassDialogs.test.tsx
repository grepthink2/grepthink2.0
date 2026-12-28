import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';

// The shell's pieces, down to what this test reads: which class dialog is open.
vi.mock('@features/app/components/Layout/Sidebar', () => ({ default: () => null }));
vi.mock('@features/app/components/Layout/Header', () => ({ default: () => null }));
vi.mock('@features/app/components/Layout/PreviewBanner', () => ({ default: () => null }));
vi.mock('@features/app/components/Layout/ClassRouteGuard', () => ({
  default: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));
vi.mock('@features/app/pages/Settings', () => ({ default: () => null }));
vi.mock('@/features/app/components/Classes/JoinClassModal', () => ({
  default: ({ isOpen }: { isOpen: boolean }) => (isOpen ? <div role="dialog" aria-label="Join Class" /> : null),
}));
vi.mock('@/features/app/components/Classes/CreateClassModal', () => ({
  default: ({ isOpen }: { isOpen: boolean }) => (isOpen ? <div role="dialog" aria-label="Create Class" /> : null),
}));
vi.mock('@features/messages/components/MessageWidget', () => ({ MessageWidget: () => null }));
vi.mock('@features/search/components/CommandPalette', () => ({ CommandPalette: () => null }));
vi.mock('@features/search/hooks/useSearchIndex', () => ({ useSearchIndex: () => ({ refresh: vi.fn() }) }));
vi.mock('@/lib/classContext', () => ({
  ClassProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  useClass: () => ({ selectedClass: null }),
  useSelectedClassRole: () => 'student',
}));
vi.mock('@/lib/auth', () => ({ useAuth: () => ({ user: { id: 'me' }, loading: false, canCreateClasses: false }) }));
vi.mock('@/lib/previewContext', () => ({ usePreview: () => ({ isPreviewing: false }) }));
vi.mock('@features/help/content', async () => ({
  helpContent: (await import('@features/help/__tests__/fixture')).fixture,
}));

import HelpCenterPage from '@features/help/pages/HelpCenterPage';
import { openCreateClass, openJoinClass } from '@/lib/openClassDialogs';
import AppView from '../AppView';

const show = (path = '/app/home') =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route element={<AppView />}>
          <Route path="/app/home" element={null} />
          <Route path="/app/help-center/:guideId?" element={<HelpCenterPage />} />
        </Route>
      </Routes>
    </MemoryRouter>,
  );

describe('AppView — a page asking for a class dialog', () => {
  it.each([
    ['Join Class', openJoinClass],
    ['Create Class', openCreateClass],
  ])('opens %s, and stops listening once it is gone', async (name, ask) => {
    const { unmount } = show();
    expect(screen.queryByRole('dialog')).toBeNull();
    act(() => ask());
    expect(await screen.findByRole('dialog', { name })).toBeInTheDocument();
    unmount();
    expect(() => act(() => ask())).not.toThrow();
  });

  it("stays open when a guide's \"Take me there\" asked for it, though the guide's address has just gone", async () => {
    show('/app/help-center/join');
    await userEvent.click(await screen.findByRole('button', { name: 'Take me there: Join Class' }));
    expect(await screen.findByRole('dialog', { name: 'Join Class' })).toBeInTheDocument();
    expect(screen.queryByRole('dialog', { name: 'Join your class' })).toBeNull();
  });
});
