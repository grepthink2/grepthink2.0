import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ErrorBoundary } from '@/components/ErrorBoundary/ErrorBoundary';

// The shell's pieces, down to what this test reads: the header's search trigger warms the palette.
vi.mock('@features/app/components/Layout/Sidebar', () => ({ default: () => <nav aria-label="Sidebar" /> }));
vi.mock('@features/app/components/Layout/Header', () => ({
  default: ({ onPrefetchSearch }: { onPrefetchSearch: () => void }) => (
    <header>
      <button type="button" onMouseEnter={onPrefetchSearch}>Search</button>
    </header>
  ),
}));
vi.mock('@features/app/components/Layout/PreviewBanner', () => ({ default: () => null }));
vi.mock('@features/app/components/Layout/ClassRouteGuard', () => ({
  default: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));
vi.mock('@features/search/components/CommandPalette', () => ({ CommandPalette: () => null }));
const loads = vi.hoisted(() => ({ dialog: 0 }));
vi.mock('@features/search/components/PaletteDialog', () => {
  loads.dialog += 1;
  return { default: () => null };
});
const refresh = vi.hoisted(() => vi.fn());
vi.mock('@features/search/hooks/useSearchIndex', () => ({ useSearchIndex: () => ({ refresh }) }));
// The real chat tab; its panel's chunk is gone (a tab left open across a deploy).
vi.mock('@features/messages/hooks/useUnreadTotal', () => ({ useUnreadTotal: () => 0 }));
vi.mock('@features/messages/components/MessageWidgetPanel', () => {
  throw new TypeError('Failed to fetch dynamically imported module: /assets/MessageWidgetPanel-old.js');
});
vi.mock('@/lib/classContext', () => ({
  ClassProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  useClass: () => ({ selectedClass: null }),
}));
vi.mock('@/lib/auth', () => ({ useAuth: () => ({ user: { id: 'me' }, loading: false }) }));
vi.mock('@/lib/previewContext', () => ({ usePreview: () => ({ isPreviewing: false }) }));

import AppView from '../AppView';

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

const renderApp = () =>
  render(
    <ErrorBoundary>
      <MemoryRouter initialEntries={['/app']}><AppView /></MemoryRouter>
    </ErrorBoundary>,
  );

describe('AppView — the palette and the chat panel load on demand', () => {
  it('starts loading the palette’s dialog, and warms the index, when the search trigger is hovered', async () => {
    renderApp();
    expect(loads.dialog).toBe(0);
    await userEvent.hover(screen.getByRole('button', { name: 'Search' }));
    await waitFor(() => expect(loads.dialog).toBe(1));
    expect(refresh).toHaveBeenCalled();
  });

  it('keeps the shell on screen when the chat panel’s code fails to load', async () => {
    renderApp();
    await userEvent.click(screen.getByRole('button', { name: 'Open messages' }));

    expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't open this");
    expect(screen.queryByText('Something went wrong')).toBeNull();
    expect(screen.getByRole('navigation', { name: 'Sidebar' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Search' })).toBeInTheDocument();
  });
});
