import { act, cleanup } from '@testing-library/react';
import { vi } from 'vitest';

/** An idle browser for a test: what waits for it runs right after the render. Undo it with `endIdle()`. */
export function stubIdle() {
  vi.stubGlobal('requestIdleCallback', (callback: () => void) => {
    queueMicrotask(() => act(callback));
    return 1;
  });
  vi.stubGlobal('cancelIdleCallback', vi.fn());
}

/** Takes the page away first, since what was still waiting is called off as it goes. */
export function endIdle() {
  cleanup();
  vi.unstubAllGlobals();
}
