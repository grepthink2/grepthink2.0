import { useLayoutEffect, useSyncExternalStore } from 'react';

export type ThemeMode = 'system' | 'light' | 'dark';
export type Theme = 'light' | 'dark';
export const THEME_STORAGE_KEY = 'gt-theme';

const DARK_QUERY = '(prefers-color-scheme: dark)';
const listeners = new Set<() => void>();
let mode: ThemeMode | undefined;
let lightHolds = 0;

function readMode(): ThemeMode {
  try {
    const stored = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (stored === 'light' || stored === 'dark') return stored;
  } catch {
    // Storage can be blocked by the browser.
  }
  return 'system';
}

export function getThemeMode(): ThemeMode {
  return mode ??= readMode();
}

export function getTheme(): Theme {
  return document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
}

function applyTheme(theme: Theme): void {
  document.documentElement.dataset.theme = theme;
  const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  // The browser reads this meta tag directly, so its colors are left as raw hex.
  if (meta) meta.content = theme === 'dark' ? '#0E1612' : '#EEEEEE';
}

// The landing, contact and showcase (/projects, /projects/:slug) pages stay light. A trailing slash,
// capital letters or percent-encoded letters are the same page to the router; an encoded slash (%2F)
// is not, and decodeURI keeps it.
function isPublicPath(pathname: string): boolean {
  let path = pathname;
  try {
    path = decodeURI(pathname);
  } catch {
    // The router matches a malformed path as it is written.
  }
  path = path.replace(/\/+$/, '').toLowerCase();
  return /^(\/contact|\/projects(\/[^/]+)?)?$/.test(path);
}

function resolveTheme(): Theme {
  const current = getThemeMode();
  if (current !== 'system') return current;
  return window.matchMedia?.(DARK_QUERY).matches ? 'dark' : 'light';
}

function applyResolvedTheme(): void {
  if (!lightHolds) applyTheme(resolveTheme());
}

// A public route can still be loading before its layout effect holds the theme, or after the
// previous page's hold has ended, so the path decides as well.
function applyThemeForPath(): void {
  if (lightHolds) return;
  if (isPublicPath(window.location.pathname)) applyTheme('light');
  else applyResolvedTheme();
}

function notifyModeChange(): void {
  for (const listener of listeners) listener();
}

/** On `<html>` while a picked theme uncovers the page (styles/theme-wipe.css). */
export const THEME_WIPE_CLASS = 'gt-theme-wipe';
let wipe: ViewTransition | null = null;

/**
 * Changes to the preferred theme behind a wipe, or at once where the browser has no view transitions. The
 * browser runs the change a frame later, so it applies whatever is preferred by then: a second pick, or another
 * tab, may have come first. A second pick skips the wipe under way, and only the last one takes the class off.
 */
function wipeToResolvedTheme(): void {
  if (typeof document.startViewTransition !== 'function') {
    applyResolvedTheme();
    return;
  }
  const root = document.documentElement;
  root.classList.add(THEME_WIPE_CLASS);
  const started = document.startViewTransition(applyResolvedTheme);
  wipe = started;
  const done = () => {
    if (wipe !== started) return;
    wipe = null;
    root.classList.remove(THEME_WIPE_CLASS);
  };
  started.finished.then(done, done);
  // A skipped transition rejects `ready`. The theme has changed all the same.
  started.ready.catch(() => {});
}

/** A person's pick. A theme other than the one on screen wipes down the window. */
export function setThemeMode(next: ThemeMode): void {
  mode = next;
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, next);
  } catch {
    // The choice still applies for the current page load.
  }
  if (!lightHolds && resolveTheme() !== getTheme()) wipeToResolvedTheme();
  else applyResolvedTheme();
  notifyModeChange();
}

export function startThemeSync(): () => void {
  const system = window.matchMedia?.(DARK_QUERY);
  const onSystemChange = () => {
    if (getThemeMode() === 'system') applyThemeForPath();
  };
  const onStorage = (event: StorageEvent) => {
    if (event.key !== THEME_STORAGE_KEY && event.key !== null) return;
    try {
      if (event.storageArea && event.storageArea !== window.localStorage) return;
    } catch {
      return;
    }
    // Read the current value in case another write followed this event.
    mode = readMode();
    applyThemeForPath();
    notifyModeChange();
  };

  applyThemeForPath();
  system?.addEventListener('change', onSystemChange);
  window.addEventListener('storage', onStorage);
  return () => {
    system?.removeEventListener('change', onSystemChange);
    window.removeEventListener('storage', onStorage);
  };
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function useThemeMode(): [ThemeMode, (mode: ThemeMode) => void] {
  return [useSyncExternalStore(subscribe, getThemeMode), setThemeMode];
}

export function useForceLightTheme(): void {
  useLayoutEffect(() => {
    lightHolds += 1;
    applyTheme('light');
    return () => {
      lightHolds -= 1;
      applyThemeForPath();
    };
  }, []);
}
