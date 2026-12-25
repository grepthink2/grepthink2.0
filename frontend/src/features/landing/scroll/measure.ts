/** How far down the viewport a section's top is when the section becomes the current one. */
export const CURRENT_LINE = 0.45;

export interface SectionMeasure {
  /** How far the page has scrolled, in px, when each section becomes current. */
  starts: number[];
  /** The same as a share of all the page can scroll, 0 to 1: where each section's mark sits on the rail. */
  marks: number[];
  /** All the page can scroll, in px. */
  scrollMax: number;
}

/**
 * One measure for both questions, "which section is the reader in" and "where does its mark sit", so
 * the two cannot disagree: the trail reaches a mark at the moment its section becomes current. A section
 * that starts past the end of scrolling becomes current at the end.
 *
 * `tops` is each section's distance from the top of the document, in page order.
 */
export function measureSections(tops: readonly number[], viewportHeight: number, scrollHeight: number): SectionMeasure {
  const scrollMax = Math.max(0, scrollHeight - viewportHeight);
  let start = 0;
  const starts = tops.map((top, index) => {
    // The first section starts with the page, and none starts before the one above it.
    if (index) start = Math.max(start, Math.min(scrollMax, top - CURRENT_LINE * viewportHeight));
    return start;
  });
  return { starts, marks: starts.map((at) => (scrollMax ? at / scrollMax : 0)), scrollMax };
}

/**
 * The index of the section the reader is in: the last one that has started. Less than a pixel short still
 * counts, since a browser can stop scrolling at a fraction of a pixel before the end.
 */
export function currentSection({ starts, scrollMax }: SectionMeasure, scrollY: number): number {
  if (!scrollMax) return 0;
  return starts.reduce((last, start, index) => (start < scrollY + 1 ? index : last), 0);
}

/** How far the page has scrolled, 0 to 1. */
export function progressAt({ scrollMax }: SectionMeasure, scrollY: number): number {
  return scrollMax ? Math.min(1, Math.max(0, scrollY / scrollMax)) : 0;
}

/**
 * Where to scroll so that a section stays where the reader has it after the page has changed shape around it.
 * `before` and `after` are the sections' tops, closed by the end of the document. A section whose top is on
 * screen keeps it at the same height; one the reader is part-way through keeps them as far through it. Null
 * when the section has not moved.
 */
export function placeKept(before: readonly number[], after: readonly number[], index: number, scrollY: number): number | null {
  if (Math.abs(after[index] - before[index]) < 1) return null;
  const past = scrollY - before[index];
  const growth = (after[index + 1] - after[index]) / (before[index + 1] - before[index] || 1);
  return after[index] + (past > 0 ? past * growth : past);
}
