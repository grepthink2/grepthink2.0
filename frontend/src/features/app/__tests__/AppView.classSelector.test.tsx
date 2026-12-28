import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';

// The shell's pieces, down to what this test reads: whether the phone drawer is open.
vi.mock('@features/app/components/Layout/Sidebar', () => ({
  default: ({ mobileOpen, mobileLeaving, rootRef, onMobileClose }: {
    mobileOpen?: boolean; mobileLeaving?: boolean; rootRef?: React.Ref<HTMLElement>; onMobileClose?: () => void;
  }) => (
    <nav ref={rootRef} aria-label="Sidebar" data-mobile-open={String(Boolean(mobileOpen))} data-mobile-leaving={String(Boolean(mobileLeaving))}>
      <button type="button" onClick={onMobileClose}>Pick</button>
    </nav>
  ),
}));
vi.mock('@features/app/components/Layout/Header', () => ({
  default: () => <button type="button" className="app-header__menu-button">Open menu</button>,
}));
vi.mock('@features/app/components/Layout/PreviewBanner', () => ({ default: () => null }));
vi.mock('@features/app/components/Layout/ClassRouteGuard', () => ({
  default: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));
vi.mock('@features/app/pages/Settings', () => ({ default: () => null }));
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
import { openClassSelector } from '@/lib/openClassSelector';
import { stubMotion } from '@/test/motion';

const drawerOpen = () => screen.getByRole('navigation', { name: 'Sidebar' }).getAttribute('data-mobile-open');

function onScreen(phone: boolean) {
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: phone && query.includes('max-width'), media: query }) as MediaQueryList);
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('AppView — a page asking for the class selector', () => {
  it('opens the phone nav drawer, where the selector sits', () => {
    onScreen(true);
    render(<MemoryRouter><AppView /></MemoryRouter>);
    expect(drawerOpen()).toBe('false');
    act(() => openClassSelector());
    expect(drawerOpen()).toBe('true');
    expect(document.querySelector('.app-nav-backdrop')).not.toBeNull();
  });

  it('leaves the drawer shut on a wider screen, where the sidebar shows the selector', () => {
    onScreen(false);
    render(<MemoryRouter><AppView /></MemoryRouter>);
    act(() => openClassSelector());
    expect(drawerOpen()).toBe('false');
  });

  it('gives focus in the drawer to the button that opens it, as it closes', () => {
    onScreen(true);
    render(<MemoryRouter><AppView /></MemoryRouter>);
    act(() => openClassSelector());
    const pick = screen.getByRole('button', { name: 'Pick' });
    pick.focus();
    fireEvent.click(pick);
    expect(drawerOpen()).toBe('false');
    expect(screen.getByRole('button', { name: 'Open menu' })).toHaveFocus();
  });

  it('the backdrop leaves with the drawer', async () => {
    const motion = stubMotion();
    try {
      onScreen(true);
      render(<MemoryRouter><AppView /></MemoryRouter>);
      act(() => openClassSelector());
      const backdrop = document.querySelector('.app-nav-backdrop')!;
      const drawer = screen.getByRole('navigation', { name: 'Sidebar' });
      fireEvent.click(backdrop);
      expect(backdrop).toHaveClass('app-nav-backdrop--leaving');
      expect(drawer).toHaveAttribute('data-mobile-leaving', 'true');
      expect(drawer).toHaveAttribute('inert');
      await motion.finish();
      expect(backdrop).not.toBeInTheDocument();
      expect(drawer).toHaveAttribute('data-mobile-leaving', 'false');
      expect(drawer).not.toHaveAttribute('inert');
    } finally {
      motion.restore();
    }
  });
});
