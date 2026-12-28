import { useState } from 'react';
import { canAnimate } from '@/components/hooks/motion';

export interface LeavingSlot<T> {
  item: T;
  leaving: boolean;
}

/** The new items, with the ones that left still in their places: after the item each one followed. */
function merge<T extends { id: string }>(slots: readonly LeavingSlot<T>[], items: readonly T[]): LeavingSlot<T>[] {
  const now = new Set(items.map((item) => item.id));
  const left = new Map<string | null, LeavingSlot<T>[]>();
  let after: string | null = null;
  for (const { item } of slots) {
    if (now.has(item.id)) after = item.id;
    else left.set(after, [...(left.get(after) ?? []), { item, leaving: true }]);
  }
  return [
    ...(left.get(null) ?? []),
    ...items.flatMap((item) => [{ item, leaving: false }, ...(left.get(item.id) ?? [])]),
  ];
}

/**
 * The items of a grid, and the ones that have just left it, each in its place until `drop` is called for it. A new
 * `resetKey` (a filter) swaps the whole grid at once.
 */
export function useLeavingItems<T extends { id: string }>(
  items: readonly T[], resetKey: string,
): { slots: LeavingSlot<T>[]; drop: (id: string) => void } {
  const ids = items.map((item) => item.id).join(' ');
  const all = () => items.map((item) => ({ item, leaving: false }));
  const [state, setState] = useState(() => ({ ids, resetKey, slots: all() }));
  let slots = state.slots;
  if (ids !== state.ids || resetKey !== state.resetKey) {
    slots = resetKey === state.resetKey && canAnimate() ? merge(slots, items) : all();
    setState({ ids, resetKey, slots });
  }
  // The same ids can hold newer items (a poll's counts).
  const latest = new Map(items.map((item) => [item.id, item]));
  return {
    slots: slots.map((slot) => (slot.leaving ? slot : { ...slot, item: latest.get(slot.item.id) ?? slot.item })),
    drop: (id) => setState((now) => ({ ...now, slots: now.slots.filter((slot) => !slot.leaving || slot.item.id !== id) })),
  };
}
