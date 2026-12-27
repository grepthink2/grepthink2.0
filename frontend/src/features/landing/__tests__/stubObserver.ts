import { vi } from 'vitest';

type Entry = { target: Element; isIntersecting: boolean };
type Watch = { target: Element; report: (entries: Entry[]) => void };

let watches: Watch[] = [];

/** An `IntersectionObserver` for a test, which reports only what `arrive` says. Undo it with `vi.unstubAllGlobals()`. */
export function stubObserver() {
  watches = [];
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      private readonly report: Watch['report'];
      constructor(report: Watch['report']) {
        this.report = report;
      }
      observe(target: Element) {
        watches.push({ target, report: this.report });
      }
      disconnect() {
        watches = watches.filter(({ report }) => report !== this.report);
      }
    },
  );
}

/** Tells every observer of the elements that match `selector` that they came into view, or left it. */
export function arrive(selector: string, isIntersecting: boolean) {
  const matching = watches.filter(({ target }) => target.matches(selector));
  if (matching.length === 0) throw new Error(`Nothing observes ${selector}`);
  for (const { target, report } of matching) report([{ target, isIntersecting }]);
}
