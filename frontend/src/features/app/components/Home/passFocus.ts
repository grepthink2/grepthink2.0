/**
 * A row is about to leave with the focus in it: the same control (`data-action`) takes it in the next row that has one
 * to use, else in the one before, else `fallback` does. Rows are `[data-row]` elements inside `list`. Call it before the row
 * goes, and only its own focus moves: someone already on another row stays there.
 */
export function passFocus(list: HTMLElement | null, rowId: string, fallback: HTMLElement | null | undefined): void {
  const from = document.activeElement;
  const row = from?.closest<HTMLElement>('[data-row]');
  if (!list || !from || !row || row.dataset.row !== rowId || !list.contains(row)) return;
  const action = from.getAttribute('data-action');
  // A row that is still folding away is inert.
  const rows = Array.from(list.querySelectorAll<HTMLElement>('[data-row]')).filter((el) => !el.closest('[inert]'));
  const at = rows.indexOf(row);
  const next = [...rows.slice(at + 1), ...rows.slice(0, at).reverse()]
    .map((el) => el.querySelector<HTMLElement>(`[data-action="${action}"]:not(:disabled)`))
    .find(Boolean);
  (next ?? fallback)?.focus();
}
