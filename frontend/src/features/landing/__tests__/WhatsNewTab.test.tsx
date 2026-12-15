import type { ComponentType } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { cssRules } from '@/test/cssRules';
import '@/styles/tokens/spacing.css';
import { APP_VERSION } from '@features/releases/version';
import { SEEN_KEY } from '@features/releases/seenStore';

const mocks = vi.hoisted(() => ({ preload: vi.fn() }));
// A stand-in feed that shows the lastSeen its host hands it.
vi.mock('@features/releases/loadReleaseFeed', async () => {
  const { createElement } = await import('react');
  const FakeFeed = ({ lastSeen }: { lastSeen: string | null }) => createElement('p', null, `Feed since ${lastSeen ?? 'never'}`);
  return {
    loadReleaseFeed: () => Promise.resolve({ default: FakeFeed }),
    preloadReleaseFeed: mocks.preload,
  };
});

let WhatsNewTab: ComponentType;
let Header: ComponentType;

beforeEach(async () => {
  // A fresh seen store per test, as on a page load.
  localStorage.clear();
  vi.resetModules();
  mocks.preload.mockReset();
  WhatsNewTab = (await import('../components/WhatsNewTab')).default;
  Header = (await import('../components/Header')).default;
});

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

const tab = () => screen.getByRole('button', { name: "What's new" });
const dot = () => tab().querySelector('.gt-new-dot');

describe('WhatsNewTab', () => {
  it("is a button named What's new, described as new release notes and dotted while unseen", () => {
    render(<WhatsNewTab />);
    expect(tab()).toHaveAttribute('aria-haspopup', 'dialog');
    expect(tab()).toHaveAccessibleDescription('New release notes');
    expect(tab()).toHaveClass('landing-header__link', 'landing-header__tab');
    expect(tab().querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
    expect(dot()).toHaveClass('gt-new-dot', 'gt-new-dot--ring');
  });

  it('opens the dark modal, records the version and drops the dot and the description', async () => {
    render(<WhatsNewTab />);
    await userEvent.click(tab());
    const dialog = screen.getByRole('dialog', { name: "What's new" });
    expect(dialog).toHaveClass('gt-modal--dark');
    expect(localStorage.getItem(SEEN_KEY)).toBe(APP_VERSION);
    expect(tab()).not.toHaveAccessibleDescription();
    expect(dot()).toBeNull();
  });

  it('hands the feed the release seen before this opening, and keeps it while the modal is open', async () => {
    localStorage.setItem(SEEN_KEY, '0.90.0');
    render(<WhatsNewTab />);
    await userEvent.click(tab());
    expect(await screen.findByText('Feed since 0.90.0')).toBeInTheDocument();
    expect(localStorage.getItem(SEEN_KEY)).toBe(APP_VERSION);
  });

  it('hands the feed null on a first visit', async () => {
    render(<WhatsNewTab />);
    await userEvent.click(tab());
    expect(await screen.findByText('Feed since never')).toBeInTheDocument();
    expect(localStorage.getItem(SEEN_KEY)).toBe(APP_VERSION);
  });

  it('closes on Esc with focus back on the tab', async () => {
    const user = userEvent.setup();
    render(<WhatsNewTab />);
    await user.click(tab());
    await waitFor(() => expect(screen.getByRole('region', { name: 'Release notes' })).toHaveFocus());
    await user.keyboard('{Escape}');
    expect(tab()).toHaveFocus();
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('closes from the × with focus back on the tab', async () => {
    const user = userEvent.setup();
    render(<WhatsNewTab />);
    await user.click(tab());
    await user.click(within(screen.getByRole('dialog', { name: "What's new" })).getByRole('button', { name: 'Close' }));
    expect(tab()).toHaveFocus();
  });

  it('warms the feed on hover and on focus', () => {
    render(<WhatsNewTab />);
    fireEvent.mouseEnter(tab());
    expect(mocks.preload).toHaveBeenCalledTimes(1);
    fireEvent.focus(tab());
    expect(mocks.preload).toHaveBeenCalledTimes(2);
  });

  it('works when storage throws: the dot shows, the modal opens, and the dot clears', async () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('SecurityError');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('SecurityError');
    });
    render(<WhatsNewTab />);
    expect(tab()).toHaveAccessibleDescription('New release notes');
    await userEvent.click(tab());
    expect(screen.getByRole('dialog', { name: "What's new" })).toBeInTheDocument();
    expect(dot()).toBeNull();
  });

  it('keeps a 44px hit area around the link-height tab', () => {
    render(<WhatsNewTab />);
    const [hit] = cssRules('.landing-header__tab::after');
    expect(hit.getPropertyValue('width')).toBe('max(100%, 44px)');
    expect(hit.getPropertyValue('height')).toBe('max(100%, 44px)');
  });
});

describe('the landing header', () => {
  const renderHeader = () =>
    render(
      <MemoryRouter>
        <Header />
      </MemoryRouter>,
    );

  it('puts the tab between Features and Contact, and the menu button last', () => {
    renderHeader();
    const nav = screen.getByRole('navigation', { name: 'Primary' });
    const items = Array.from(nav.querySelectorAll('a, button')).map((el) => el.getAttribute('aria-label') ?? el.textContent);
    expect(items).toEqual(['Features', "What's new", 'Contact', 'Sign in', 'Get started', 'Menu']);
  });

  it('sits below the modal: the chrome layer, under --gt-z-modal', () => {
    renderHeader();
    expect(cssRules('.landing-header')[0].getPropertyValue('z-index')).toBe('var(--gt-z-sidebar)');
    const root = cssRules(':root').find((rule) => rule.getPropertyValue('--gt-z-modal'));
    const layer = (name: string) => Number(root?.getPropertyValue(name).trim());
    expect(layer('--gt-z-sidebar')).toBeLessThan(layer('--gt-z-modal'));
  });

  it('swaps the text links for the menu at 640px and below, and keeps Sign in and Get started', () => {
    renderHeader();
    // Wider than a phone: the menu is not drawn.
    expect(cssRules('.landing-header__menu')[0].getPropertyValue('display')).toBe('none');
    const [links] = cssRules('.landing-header__link', 'max-width: 640px');
    expect(links.getPropertyValue('display')).toBe('none');
    const [menu] = cssRules('.landing-header__menu', 'max-width: 640px');
    expect(menu.getPropertyValue('display')).toBe('inline-flex');
    // Features, the tab and Contact are the text links; the two buttons are not.
    const nav = screen.getByRole('navigation', { name: 'Primary' });
    const hidden = Array.from(nav.querySelectorAll('.landing-header__link')).map((el) => el.getAttribute('aria-label') ?? el.textContent);
    expect(hidden).toEqual(['Features', "What's new", 'Contact']);
    expect(cssRules('.landing-header__btn', 'max-width: 640px').every((rule) => rule.getPropertyValue('display') === '')).toBe(true);
  });
});
