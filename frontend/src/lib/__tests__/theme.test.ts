import { waitFor } from '@testing-library/react';
import { matchRoutes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import indexHtml from '../../../index.html?raw';
import type { Theme, ThemeMode } from '../theme';

const head = new DOMParser().parseFromString(indexHtml, 'text/html').head;
const bootScript = head.querySelector('script')!;
const storageKey = 'gt-theme';

class SystemScheme extends EventTarget {
  matches = false;

  change(matches: boolean) {
    this.matches = matches;
    this.dispatchEvent(new Event('change'));
  }
}

let system: SystemScheme;
let stopSync: (() => void) | undefined;

function runBoot(target: Window = window) {
  const execute = new Function('window', 'document', 'localStorage', 'location', bootScript.textContent!);
  execute(target, target.document, target.localStorage, target.location);
}

function expectTheme(theme: Theme, target: Window = window) {
  expect(target.document.documentElement.dataset.theme).toBe(theme);
  // The expected colors are pinned hex so both implementations are checked against the same values.
  expect(target.document.querySelector('meta[name="theme-color"]')?.getAttribute('content')).toBe(
    theme === 'dark' ? '#0E1612' : '#EEEEEE',
  );
}

beforeEach(() => {
  vi.resetModules();
  system = new SystemScheme();
  vi.stubGlobal('matchMedia', (query: string) => {
    expect(query).toBe('(prefers-color-scheme: dark)');
    return system;
  });
  window.history.replaceState(null, '', '/app/home');
  document.head.append(head.querySelector('meta[name="theme-color"]')!.cloneNode());
});

afterEach(() => {
  stopSync?.();
  stopSync = undefined;
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  window.localStorage.clear();
  window.history.replaceState(null, '', '/');
  document.head.querySelector('meta[name="theme-color"]')?.remove();
  document.documentElement.removeAttribute('data-theme');
});

describe('theme startup', () => {
  it('runs inline before the first stylesheet and updates a single theme-color tag', () => {
    const stylesheet = head.querySelector('link[rel="stylesheet"]')!;
    expect(bootScript.hasAttribute('src')).toBe(false);
    expect(bootScript.compareDocumentPosition(stylesheet) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(head.querySelectorAll('meta[name="theme-color"]')).toHaveLength(1);
  });

  it.each<[string, string | null, boolean, ThemeMode, Theme]>([
    ['/app/home', 'light', true, 'light', 'light'],
    ['/app/home', 'dark', false, 'dark', 'dark'],
    ['/login', 'system', true, 'system', 'dark'],
    ['/select', 'system', false, 'system', 'light'],
    ['/app/home', 'junk', true, 'system', 'dark'],
    ['/app/home', null, false, 'system', 'light'],
    ['/app/home', null, true, 'system', 'dark'],
    ['/', 'dark', true, 'dark', 'light'],
    ['/contact', 'system', true, 'system', 'light'],
    ['/contact/', 'dark', false, 'dark', 'light'],
    ['/CONTACT', 'dark', false, 'dark', 'light'],
    ['/Contact/', 'system', true, 'system', 'light'],
    ['/%63ontact', 'dark', false, 'dark', 'light'],
    ['/%43ONTAC%54/', 'system', true, 'system', 'light'],
    ['/contacts', 'dark', false, 'dark', 'dark'],
    ['/contact%2F', 'dark', false, 'dark', 'dark'],
    ['/%63ontact%', 'dark', false, 'dark', 'dark'],
    ['/login/', 'dark', false, 'dark', 'dark'],
  ])('agrees for path %s, stored mode %s and OS dark %s', async (path, stored, osDark, mode, theme) => {
    window.history.replaceState(null, '', path);
    if (stored !== null) window.localStorage.setItem(storageKey, stored);
    system.matches = osDark;

    runBoot();
    expectTheme(theme);

    document.documentElement.removeAttribute('data-theme');
    document.querySelector('meta[name="theme-color"]')?.removeAttribute('content');
    const themeModule = await import('../theme');
    stopSync = themeModule.startThemeSync();
    expect(themeModule.getThemeMode()).toBe(mode);
    expect(themeModule.getTheme()).toBe(theme);
    expectTheme(theme);
  });

  it.each([
    '/', '/contact', '/contact//', '/CONTACT', '/%63ontact', '/%43ontact/', '/contact%2F', '/contact%20',
    '/%2563ontact', '/%63ontact%', '/contact/team', '/contacts', '/login',
    '/projects', '/PROJECTS/', '/%70rojects', '/projects/dell-lcbot', '/projects/dell-lcbot/', '/projects/a%2Fb',
    '/projects/dell-lcbot/team', '/projects%2Fdell-lcbot', '/projectsboard', '/app/projects', '/app/projects/7',
  ])('starts %s in light exactly when the router shows a public page there', async (path) => {
    const isPublic = matchRoutes(['/', '/contact', '/projects', '/projects/:slug'].map((route) => ({ path: route })), path) !== null;
    vi.spyOn(console, 'warn').mockImplementation(() => {}); // the router warns about a malformed path
    window.history.replaceState(null, '', path);
    window.localStorage.setItem(storageKey, 'dark');

    runBoot();
    expectTheme(isPublic ? 'light' : 'dark');

    document.documentElement.removeAttribute('data-theme');
    const { startThemeSync } = await import('../theme');
    stopSync = startThemeSync();
    expectTheme(isPublic ? 'light' : 'dark');
  });

  it('follows System when storage throws and can still switch in memory', async () => {
    const blocked = () => { throw new DOMException('Storage is blocked', 'SecurityError'); };
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(blocked);
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(blocked);
    system.matches = true;

    runBoot();
    expectTheme('dark');

    document.documentElement.dataset.theme = 'light';
    const { startThemeSync, getThemeMode, setThemeMode } = await import('../theme');
    stopSync = startThemeSync();
    expectTheme('dark');
    expect(getThemeMode()).toBe('system');

    setThemeMode('light');
    expect(getThemeMode()).toBe('light');
    expectTheme('light');
  });
});

describe('theme sync', () => {
  it('follows OS changes in System and detaches when stopped', async () => {
    const { startThemeSync, setThemeMode } = await import('../theme');
    stopSync = startThemeSync();
    expectTheme('light');
    system.change(true);
    expectTheme('dark');

    setThemeMode('dark');
    system.change(false);
    expectTheme('dark');
    setThemeMode('system');
    expectTheme('light');

    stopSync();
    stopSync = undefined;
    system.change(true);
    expectTheme('light');
  });

  it('uses the shared preference when another window changes or clears it', async () => {
    const { startThemeSync, getThemeMode, setThemeMode } = await import('../theme');
    stopSync = startThemeSync();
    const frame = document.body.appendChild(document.createElement('iframe'));
    const other = frame.contentWindow!;
    other.document.head.append(head.querySelector('meta[name="theme-color"]')!.cloneNode());
    try {
      setThemeMode('light');
      runBoot(other);
      expectTheme('light', other);

      other.localStorage.setItem(storageKey, 'dark');
      runBoot(other);
      await waitFor(() => expect(getThemeMode()).toBe('dark'));
      expectTheme('dark');
      expectTheme('dark', other);

      other.localStorage.clear();
      await waitFor(() => expect(getThemeMode()).toBe('system'));
      expectTheme('light');
    } finally {
      frame.remove();
    }
  });
});

describe("a person's pick", () => {
  interface Wipe { run: () => void; end: () => void; skip: () => void }
  let wipes: Wipe[];
  const html = document.documentElement;
  const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

  /** Stands in for the browser's: the change runs when the test says so, as the browser runs it a frame later. */
  function stubViewTransition() {
    wipes = [];
    Object.defineProperty(document, 'startViewTransition', {
      configurable: true,
      value: (change: () => void) => {
        let end = () => {};
        let skip = () => {};
        const finished = new Promise<void>((resolve) => { end = resolve; });
        const ready = new Promise<void>((_, reject) => { skip = () => reject(new DOMException('Skipped', 'AbortError')); });
        wipes.push({ run: change, end, skip: () => { skip(); end(); } });
        return { finished, ready };
      },
    });
  }
  beforeEach(stubViewTransition);
  afterEach(() => {
    Reflect.deleteProperty(document, 'startViewTransition');
    html.classList.remove('gt-theme-wipe');
  });

  it('wipes once, with the theme set inside the transition, and takes its class off at the end', async () => {
    const { startThemeSync, setThemeMode, getThemeMode } = await import('../theme');
    stopSync = startThemeSync();
    setThemeMode('dark');
    expect(wipes).toHaveLength(1);
    expect(getThemeMode()).toBe('dark'); // the control answers at once
    expectTheme('light');
    expect(html).toHaveClass('gt-theme-wipe');
    wipes[0].run();
    expectTheme('dark');
    expect(html).toHaveClass('gt-theme-wipe');
    wipes[0].end();
    await tick();
    expect(html).not.toHaveClass('gt-theme-wipe');
  });

  it('runs nothing for the theme on screen, or a System that comes to it', async () => {
    const { startThemeSync, setThemeMode, getThemeMode } = await import('../theme');
    stopSync = startThemeSync();
    setThemeMode('light');
    setThemeMode('system');
    expect(getThemeMode()).toBe('system');
    expectTheme('light');
    expect(wipes).toHaveLength(0);
  });

  it('runs nothing when the system or another tab changes the theme', async () => {
    const { startThemeSync } = await import('../theme');
    stopSync = startThemeSync();
    system.change(true);
    expectTheme('dark');
    window.localStorage.setItem(storageKey, 'light');
    window.dispatchEvent(new StorageEvent('storage', { key: storageKey, storageArea: window.localStorage }));
    expectTheme('light');
    expect(wipes).toHaveLength(0);
  });

  it('keeps a page that stays light as it is', async () => {
    const { startThemeSync, setThemeMode, useForceLightTheme } = await import('../theme');
    const { renderHook } = await import('@testing-library/react');
    stopSync = startThemeSync();
    const { unmount } = renderHook(() => useForceLightTheme());
    setThemeMode('dark');
    expect(wipes).toHaveLength(0);
    expectTheme('light');
    unmount();
    expectTheme('dark');
  });

  it('ends on the last of two quick picks, whose wipe keeps the class until it ends', async () => {
    const { startThemeSync, setThemeMode } = await import('../theme');
    stopSync = startThemeSync();
    setThemeMode('dark');
    wipes[0].run();
    setThemeMode('light');
    expect(wipes).toHaveLength(2);
    wipes[0].skip(); // the browser skips the one under way
    await tick();
    expect(html).toHaveClass('gt-theme-wipe');
    wipes[1].run();
    expectTheme('light');
    wipes[1].end();
    await tick();
    expect(html).not.toHaveClass('gt-theme-wipe');
  });

  it("applies another tab's theme when that comes between the pick and the change", async () => {
    const { startThemeSync, setThemeMode } = await import('../theme');
    stopSync = startThemeSync();
    setThemeMode('dark');
    window.localStorage.setItem(storageKey, 'light');
    window.dispatchEvent(new StorageEvent('storage', { key: storageKey, storageArea: window.localStorage }));
    wipes[0].run();
    expectTheme('light');
    wipes[0].skip();
    await tick();
    expect(html).not.toHaveClass('gt-theme-wipe');
  });
});
