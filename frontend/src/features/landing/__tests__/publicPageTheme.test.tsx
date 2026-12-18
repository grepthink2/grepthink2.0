import { StrictMode, useState } from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import { Modal } from '@/components/Modal/Modal';
import { THEME_STORAGE_KEY, getThemeMode, setThemeMode } from '@/lib/theme';
import LandingPage from '../LandingPage';
import ContactPage from '../ContactPage';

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

afterEach(() => {
  setThemeMode('system');
  window.localStorage.removeItem(THEME_STORAGE_KEY);
  document.documentElement.removeAttribute('data-theme');
});

it.each([
  ['/', LandingPage],
  ['/contact', ContactPage],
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
