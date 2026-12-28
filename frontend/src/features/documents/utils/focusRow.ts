import { settled } from '@components/hooks/motion';

/**
 * Focuses a control in a list's row. A row just added is still shut and has no height to scroll to, so the page
 * waits: once the row has unfolded it is brought into view whole, or from its top when it is taller than the window.
 */
export function focusRow(row: HTMLElement, control: HTMLElement | null) {
  const unfolding = row.closest('.gt-fold--shut, [data-folding]') !== null;
  control?.focus({ preventScroll: unfolding });
  const content = row.closest('.gt-fold__content');
  if (!unfolding || !content) return;
  // The Fold starts to open in the commit after this one, before the next frame.
  requestAnimationFrame(() => {
    void settled(content).then(() => {
      if (row.contains(document.activeElement)) row.scrollIntoView?.({ block: 'nearest' });
    });
  });
}
