import { act, fireEvent, render, screen } from '@testing-library/react';
import { lazy } from 'react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';

// The shell's pieces, down to what this test reads: whether Settings is open, and on which section.
vi.mock('@features/app/components/Layout/Sidebar', () => ({ default: () => null }));
vi.mock('@features/app/components/Layout/Header', () => ({
  default: ({ onOpenSettings }: { onOpenSettings: () => void }) => (
    <button type="button" onClick={onOpenSettings}>
      Open settings
    </button>
  ),
}));
vi.mock('@features/app/components/Layout/PreviewBanner', () => ({ default: () => null }));
vi.mock('@features/app/components/Layout/ClassRouteGuard', () => ({
  default: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));
vi.mock('@features/app/pages/Settings', () => ({
  default: ({ isOpen, onClose, initialSection }: { isOpen: boolean; onClose: () => void; initialSection?: string }) =>
    isOpen ? (
      <div role="dialog" aria-label="Settings" data-section={initialSection}>
        <button type="button" onClick={onClose}>
          Close settings
        </button>
      </div>
    ) : null,
}));
vi.mock('@features/messages/components/MessageWidget', () => ({ MessageWidget: () => null }));
vi.mock('@features/search/components/CommandPalette', () => ({ CommandPalette: () => null }));
vi.mock('@features/search/hooks/useSearchIndex', () => ({ useSearchIndex: () => ({ refresh: vi.fn() }) }));
vi.mock('@/lib/classContext', () => ({
  ClassProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  useClass: () => ({ selectedClass: null }),
}));
vi.mock('@/lib/auth', () => ({ useAuth: () => ({ user: { id: 'me' }, loading: false }) }));
vi.mock('@/lib/previewContext', () => ({ usePreview: () => ({ isPreviewing: false }) }));

import AppView from '../AppView';
import { openSettings } from '@/lib/openSettings';

const settings = () => screen.findByRole('dialog', { name: 'Settings' });
const show = () =>
  render(
    <MemoryRouter>
      <AppView />
    </MemoryRouter>,
  );

describe('AppView — a page asking for Settings', () => {
  it('opens Settings on the section the page names', async () => {
    show();
    expect(screen.queryByRole('dialog', { name: 'Settings' })).toBeNull();
    act(() => openSettings('email'));
    expect(await settings()).toHaveAttribute('data-section', 'email');
  });

  it('opens on Profile from the header, also after a page asked for another section', async () => {
    show();
    act(() => openSettings('email'));
    fireEvent.click(await screen.findByRole('button', { name: 'Close settings' }));
    expect(screen.queryByRole('dialog', { name: 'Settings' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Open settings' }));
    expect(await settings()).toHaveAttribute('data-section', 'profile');
  });

  it('stops listening once it is gone', () => {
    const { unmount } = show();
    unmount();
    expect(() => act(() => openSettings('apps'))).not.toThrow();
  });
});

describe('AppView — a link to Settings', () => {
  it.each([
    ['/app/settings/email', 'email'],
    ['/app/settings', 'profile'],
  ])('%s opens on %s, over Home, on a fresh load', async (path, section) => {
    // As App.tsx routes it, a lazy page under the shell, and not loaded yet, as on a fresh load.
    const SettingsRedirect = lazy(() => import('@features/app/components/Settings/SettingsRedirect'));
    render(
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route element={<AppView />}>
            <Route path="/app/home" element={<p>Home</p>} />
            <Route path="/app/settings/:section?" element={<SettingsRedirect />} />
          </Route>
        </Routes>
      </MemoryRouter>,
    );
    expect(await settings()).toHaveAttribute('data-section', section);
    expect(await screen.findByText('Home')).toBeInTheDocument();
  });
});

