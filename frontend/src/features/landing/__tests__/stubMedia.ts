import { vi } from 'vitest';

/**
 * A `matchMedia` for a test: each query's answer, false for one it does not name, and `set` to change an
 * answer as a resize or a system setting would, telling whoever listens to that query. Undo it with
 * `vi.unstubAllGlobals()`.
 */
export function stubMedia(answers: Record<string, boolean>) {
  const now = new Map(Object.entries(answers));
  const listening = new Map<string, Set<() => void>>();
  const of = (query: string) => {
    const set = listening.get(query) ?? new Set();
    listening.set(query, set);
    return set;
  };
  vi.stubGlobal('matchMedia', (query: string) => ({
    media: query,
    get matches() {
      return now.get(query) ?? false;
    },
    addEventListener: (_type: string, listener: () => void) => of(query).add(listener),
    removeEventListener: (_type: string, listener: () => void) => of(query).delete(listener),
  }));
  return {
    set(query: string, matches: boolean) {
      now.set(query, matches);
      for (const listener of of(query)) listener();
    },
    listeners: () => [...listening.values()].reduce((sum, set) => sum + set.size, 0),
  };
}
