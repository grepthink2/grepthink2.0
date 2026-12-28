/**
 * One dialog replacing another keeps the scrim. React runs every layout cleanup of a commit before its
 * layout effects, so a dialog that opens finds here the scrims of those that closed in the same commit,
 * and marks theirs and its own with `data-swap` before the browser paints: the stylesheets then show the
 * new scrim from its first frame and clear the old one. The list is emptied as soon as the commit is over.
 */
const closedNow = new Set<Element>();

/** For a layout effect of the dialog that opens. */
export function openScrim(scrim: Element): void {
  // Its own scrim is here when React runs a new component's effects twice (StrictMode).
  closedNow.delete(scrim);
  scrim.toggleAttribute('data-swap', closedNow.size > 0);
  for (const other of closedNow) other.setAttribute('data-swap', '');
}

/** For that effect's cleanup. A scrim that arrived by a swap still fades when its dialog closes alone. */
export function closeScrim(scrim: Element): void {
  scrim.removeAttribute('data-swap');
  closedNow.add(scrim);
  queueMicrotask(() => closedNow.delete(scrim));
}
