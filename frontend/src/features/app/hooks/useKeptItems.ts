import { useState } from 'react';

export interface KeptItem<T> {
  id: string;
  item: T;
  /** false once it has left the list: it is on its way out, and holds what it last showed. */
  open: boolean;
  /** It joined a list that was already there, and has not finished arriving. */
  added: boolean;
}

/** The new items, with the ones that left still in their places: after the item each one followed. */
function merge<T>(kept: readonly KeptItem<T>[], items: readonly T[], idOf: (item: T) => string): KeptItem<T>[] {
  const before = new Map(kept.map((row) => [row.id, row]));
  const next = items.map((item): KeptItem<T> => {
    const id = idOf(item);
    const row = before.get(id);
    return { id, item, open: true, added: row?.open ? row.added : true };
  });
  const now = new Set(next.map((row) => row.id));
  kept.forEach((row, i) => {
    if (now.has(row.id)) return;
    const at = i === 0 ? 0 : next.findIndex((other) => other.id === kept[i - 1].id) + 1;
    next.splice(at, 0, { ...row, open: false });
  });
  return next;
}

/**
 * A list whose items fade as they come and go, for what a FoldList cannot fold: a table's rows, chips on a line.
 * Give each item to `usePresence(open, ref)`, and call `drop(id)` once it is no longer mounted. `arrived(id)` ends an
 * arrival, so that a list hidden and shown again does not play it twice. The items it starts with are there at once.
 */
export function useKeptItems<T>(items: readonly T[], idOf: (item: T) => string) {
  const [shown, setShown] = useState(items);
  const [kept, setKept] = useState(() => items.map((item): KeptItem<T> => ({ id: idOf(item), item, open: true, added: false })));
  if (items !== shown) {
    setShown(items);
    setKept(merge(kept, items, idOf));
  }
  return {
    kept,
    drop: (id: string) => setKept((now) => now.filter((row) => row.open || row.id !== id)),
    arrived: (id: string) => setKept((now) => now.map((row) => (row.id === id ? { ...row, added: false } : row))),
  };
}
