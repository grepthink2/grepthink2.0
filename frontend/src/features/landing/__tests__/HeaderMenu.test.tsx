import type { ComponentType } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { stubMotion } from '@/test/motion';
import { APP_VERSION } from '@features/releases/version';
import { SEEN_KEY } from '@features/releases/seenStore';

const mocks = vi.hoisted(() => ({ preload: vi.fn(), scroll: vi.fn(() => true) }));
// A stand-in feed that shows the lastSeen its host hands it.
vi.mock('@features/releases/loadReleaseFeed', async () => {
  const { createElement } = await import('react');
  const FakeFeed = ({ lastSeen }: { lastSeen: string | null }) => createElement('p', null, `Feed since ${lastSeen ?? 'never'}`);
  return {
    loadReleaseFeed: () => Promise.resolve({ default: FakeFeed }),
    preloadReleaseFeed: mocks.preload,
  };
});
vi.mock('../sectionScroll', () => ({ scrollToSection: mocks.scroll }));

let HeaderMenu: ComponentType;

beforeEach(async () => {
  // A fresh seen store per test, as on a page load.
  localStorage.clear();
  vi.resetModules();
  mocks.preload.mockReset();
  mocks.scroll.mockClear();
  HeaderMenu = (await import('../components/HeaderMenu')).default;
});

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

const Where = () => {
  const { pathname, hash } = useLocation();
  return <p data-testid="where">{`${pathname}${hash}`}</p>;
};

const renderMenu = (at = '/') =>
  render(
    <MemoryRouter initialEntries={[at]}>
      <button type="button">Elsewhere</button>
      <HeaderMenu />
      <Routes>
        <Route path="*" element={<Where />} />
      </Routes>
    </MemoryRouter>,
  );

const button = () => screen.getByRole('button', { name: 'Menu' });
const menu = () => screen.queryByRole('menu', { name: 'Site' });
const row = (name: string) => screen.getByRole('menuitem', { name });

describe('HeaderMenu', () => {
  it('is a closed menu button, described as new release notes and dotted while unseen', () => {
    renderMenu();
    expect(button()).toHaveAttribute('aria-haspopup', 'menu');
    expect(button()).toHaveAttribute('aria-expanded', 'false');
    expect(button()).toHaveAccessibleDescription('New release notes');
    expect(button().querySelector('.gt-new-dot')).toHaveClass('gt-new-dot--ring');
    expect(menu()).not.toBeInTheDocument();
  });

  it('carries no dot and no description once the release was seen', () => {
    localStorage.setItem(SEEN_KEY, APP_VERSION);
    renderMenu();
    expect(button()).not.toHaveAccessibleDescription();
    expect(button().querySelector('.gt-new-dot')).toBeNull();
  });

  it('opens on the first row, with Product, Projects, What\'s new and Contact, and warms the feed', async () => {
    renderMenu();
    await userEvent.click(button());
    expect(button()).toHaveAttribute('aria-expanded', 'true');
    const rows = within(menu()!).getAllByRole('menuitem').map((el) => el.textContent);
    expect(rows).toEqual(['Product', 'Projects', "What's new", 'Contact']);
    expect(row('Product')).toHaveFocus();
    expect(row("What's new")).toHaveAccessibleDescription('New release notes');
    expect(mocks.preload).toHaveBeenCalledTimes(1);
  });

  it('is reachable and operable from the keyboard: Enter opens, the arrows move, Esc closes onto the button', async () => {
    const user = userEvent.setup();
    renderMenu();
    await user.tab();
    await user.tab();
    expect(button()).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(row('Product')).toHaveFocus();
    await user.keyboard('{ArrowDown}');
    expect(row('Projects')).toHaveFocus();
    await user.keyboard('{ArrowDown}');
    expect(row("What's new")).toHaveFocus();
    await user.keyboard('{End}');
    expect(row('Contact')).toHaveFocus();
    await user.keyboard('{ArrowDown}');
    expect(row('Product')).toHaveFocus();
    await user.keyboard('{Escape}');
    expect(menu()).not.toBeInTheDocument();
    expect(button()).toHaveFocus();
    expect(button()).toHaveAttribute('aria-expanded', 'false');
  });

  it('closes on a press outside, and on a second press of the button', async () => {
    const user = userEvent.setup();
    renderMenu();
    await user.click(button());
    await user.click(screen.getByRole('button', { name: 'Elsewhere' }));
    expect(menu()).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Elsewhere' })).toHaveFocus();
    await user.click(button());
    expect(menu()).toBeInTheDocument();
    await user.click(button());
    expect(menu()).not.toBeInTheDocument();
    expect(button()).toHaveFocus();
  });

  it('closes when Tab leaves it', async () => {
    const user = userEvent.setup();
    renderMenu();
    await user.click(button());
    await user.tab({ shift: true });
    await user.tab({ shift: true });
    await waitFor(() => expect(menu()).not.toBeInTheDocument());
  });

  it('Projects goes to the showcase and closes the menu', async () => {
    renderMenu();
    await userEvent.click(button());
    await userEvent.click(row('Projects'));
    expect(screen.getByTestId('where')).toHaveTextContent(/^\/projects$/);
    expect(menu()).not.toBeInTheDocument();
  });

  it('Contact goes to the contact page and closes the menu', async () => {
    renderMenu();
    await userEvent.click(button());
    await userEvent.click(row('Contact'));
    expect(screen.getByTestId('where')).toHaveTextContent('/contact');
    expect(menu()).not.toBeInTheDocument();
  });

  it('Product goes to the Observe band, from another page too', async () => {
    renderMenu('/contact');
    await userEvent.click(button());
    await userEvent.click(row('Product'));
    expect(screen.getByTestId('where')).toHaveTextContent('/#observe');
    expect(mocks.scroll).not.toHaveBeenCalled();
  });

  it('Product scrolls itself when the page is already at the band', async () => {
    renderMenu('/#observe');
    await userEvent.click(button());
    await userEvent.click(row('Product'));
    expect(mocks.scroll).toHaveBeenCalledWith('observe');
    expect(screen.getByTestId('where')).toHaveTextContent('/#observe');
  });

  it("What's new closes the menu, opens the dark modal and clears the dot", async () => {
    renderMenu();
    await userEvent.click(button());
    await userEvent.click(row("What's new"));
    expect(menu()).not.toBeInTheDocument();
    const dialog = screen.getByRole('dialog', { name: "What's new" });
    expect(dialog).toHaveClass('gt-modal--dark');
    expect(await screen.findByText('Feed since never')).toBeInTheDocument();
    expect(localStorage.getItem(SEEN_KEY)).toBe(APP_VERSION);
    expect(button()).not.toHaveAccessibleDescription();
    expect(button().querySelector('.gt-new-dot')).toBeNull();
  });

  it('gives focus back to the menu button when the modal closes', async () => {
    const user = userEvent.setup();
    renderMenu();
    await user.click(button());
    await user.click(row("What's new"));
    await waitFor(() => expect(screen.getByRole('region', { name: 'Release notes' })).toHaveFocus());
    await user.keyboard('{Escape}');
    expect(button()).toHaveFocus();
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('crossfades its three lines and its x, the dot with the lines', async () => {
    const motion = stubMotion();
    try {
      renderMenu();
      await userEvent.click(button());
      const layers = () => Array.from(button().querySelectorAll('.gt-swap__layer'));
      expect(layers().map((el) => el.className.split('--')[1])).toEqual(['out', 'in']);
      expect(layers()[0].querySelector('.gt-new-dot')).not.toBeNull();
      expect(layers()[1].querySelector('.gt-new-dot')).toBeNull();
      await motion.finish();
      expect(layers()).toHaveLength(1);
      expect(button().querySelector('.lucide-x')).not.toBeNull();
    } finally {
      motion.restore();
    }
  });
});
