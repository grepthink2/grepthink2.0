/**
 * One dialog replacing another keeps the scrim. React runs every layout cleanup of a commit before its
 * layout effects, so a dialog that opens finds here the scrims of those that closed in the same commit,
 * and marks theirs and its own with `data-swap` before the browser paints: the stylesheets then show the
 * new scrim from its first frame and clear the old one. The list is emptied as soon as the commit is over.
 */
/** Each scrim that closed in this commit, and whether it had itself arrived by a swap. */
const closedNow = new Map<Element, boolean>();

/** For a layout effect of the dialog that opens. */
export function openScrim(scrim: Element): void {
  // Its own scrim is here when React runs a new component's effects twice (StrictMode): it keeps its mark.
  const swapped = closedNow.get(scrim) ?? false;
  closedNow.delete(scrim);
  scrim.toggleAttribute('data-swap', swapped || closedNow.size > 0);
  for (const other of closedNow.keys()) other.setAttribute('data-swap', '');
}

/** For that effect's cleanup. A scrim that arrived by a swap still fades when its dialog closes alone. */
export function closeScrim(scrim: Element): void {
  closedNow.set(scrim, scrim.hasAttribute('data-swap'));
  scrim.removeAttribute('data-swap');
  queueMicrotask(() => closedNow.delete(scrim));
}
