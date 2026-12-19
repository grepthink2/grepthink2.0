import { StrictMode, useState } from 'react';
import { render, renderHook, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Modal } from '@/components/Modal/Modal';
import { THEME_STORAGE_KEY, getThemeMode, setThemeMode, useForceLightTheme } from '@/lib/theme';
import LandingPage from '../LandingPage';
import ContactPage from '../ContactPage';
import ShowcasePage from '../showcase/ShowcasePage';

// Use the default modal tone to exercise the page's theme through a portal.
vi.mock('../components/Header', () => ({
  default: function TestHeader() {
    const [open, setOpen] = useState(false);
    return (
      <>
        <button type="button" onClick={() => setOpen(true)}>Open dialog</button>
        <Modal open={open} title="Public page dialog" onClose={() => setOpen(false)} />
      </>
    );
  },
}));

// The pages render in a MemoryRouter; the window's own path is what the theme reads once the hold ends.
beforeEach(() => {
  window.history.replaceState(null, '', '/login');
});

afterEach(() => {
  window.history.replaceState(null, '', '/');
  setThemeMode('system');
  window.localStorage.removeItem(THEME_STORAGE_KEY);
  document.documentElement.removeAttribute('data-theme');
});

it.each([
  ['/', LandingPage],
  ['/contact', ContactPage],
  ['/projects', ShowcasePage],
] as const)('keeps a dialog on %s in the light theme', async (path, Page) => {
  setThemeMode('dark');
  expect(document.documentElement).toHaveAttribute('data-theme', 'dark');

  const { container, unmount } = render(
    <StrictMode>
      <MemoryRouter initialEntries={[path]}>
        <Page />
      </MemoryRouter>
    </StrictMode>,
  );
  expect(container.firstElementChild).toHaveAttribute('data-theme', 'light');
  await userEvent.click(screen.getByRole('button', { name: 'Open dialog' }));
  const dialog = screen.getByRole('dialog', { name: 'Public page dialog' });
  expect(container).not.toContainElement(dialog);
  expect(dialog.closest('[data-theme]')).toBe(document.documentElement);
  expect(document.documentElement).toHaveAttribute('data-theme', 'light');

  setThemeMode('light');
  setThemeMode('dark');
  expect(getThemeMode()).toBe('dark');
  expect(document.documentElement).toHaveAttribute('data-theme', 'light');
  unmount();
  expect(document.documentElement).toHaveAttribute('data-theme', 'dark');
});

it.each([
  ['/contact', 'light'],
  ['/contact/', 'light'],
  ['/', 'light'],
  ['/projects', 'light'],
  ['/projects/dell-lcbot', 'light'],
  ['/login', 'dark'],
] as const)('ending the light hold at %s leaves the theme %s', (path, theme) => {
  setThemeMode('dark');
  const { unmount } = renderHook(() => useForceLightTheme());
  expect(document.documentElement).toHaveAttribute('data-theme', 'light');

  window.history.replaceState(null, '', path);
  unmount();
  expect(document.documentElement).toHaveAttribute('data-theme', theme);
});
