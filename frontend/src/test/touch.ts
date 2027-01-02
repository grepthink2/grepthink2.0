import { onTestFinished, vi } from 'vitest';

/** The rest of this test runs on a touch screen: `(pointer: coarse)` matches and no other media query does. */
export function onTouchScreen() {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query === '(pointer: coarse)', media: query, addEventListener() {}, removeEventListener() {},
  }));
  onTestFinished(() => { vi.unstubAllGlobals(); });
}
