import { useEffectEvent, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { motionTokens, play } from '@/components/hooks/motion';
import { usePresence } from '@/components/hooks/usePresence';

export interface LeavingItem<T> {
  key: string;
  /** For one that is leaving, what it last showed. */
  item: T;
  open: boolean;
  /** It joined a list that was already there. */
  added: boolean;
}

/** How many items can come or go at once and still move, as in the kit's FoldList. */
const MOST = 20;

/** The new items, with the ones that left still in their places: after the item each one followed. Null for too many changes. */
function merge<T>(was: readonly LeavingItem<T>[], next: readonly LeavingItem<T>[]): LeavingItem<T>[] | null {
  const before = new Set(was.map((row) => row.key));
  const now = new Set(next.map((row) => row.key));
  const joined = next.filter((row) => !before.has(row.key)).length;
  const left = was.filter((row) => row.open && !now.has(row.key)).length;
  if (joined + left > MOST) return null;

  const leavingAfter = new Map<string | null, LeavingItem<T>[]>();
  let after: string | null = null;
  for (const row of was) {
    if (now.has(row.key)) after = row.key;
    else leavingAfter.set(after, [...(leavingAfter.get(after) ?? []), { ...row, open: false }]);
  }
  return [
    ...(leavingAfter.get(null) ?? []),
    ...next.flatMap((row) => [{ ...row, added: !before.has(row.key) }, ...(leavingAfter.get(row.key) ?? [])]),
  ];
}

/**
 * For a list whose items fade where they are and cannot fold: a table's rows, a field's chips. A removed item stays in
 * its place, not `open`, until `drop` is called with its key. A new `resetKey` swaps the whole list at once: a sort, a
 * filter, a page, another class. So does a change of more than 20. `swaps` counts those, for useReorder's `resetKey`.
 */
export function useLeavingItems<T>(
  items: readonly T[], keyOf: (item: T) => string, resetKey: string,
): { rows: LeavingItem<T>[]; drop: (key: string) => void; swaps: number } {
  const fresh = () => items.map((item): LeavingItem<T> => ({ key: keyOf(item), item, open: true, added: false }));
  const [list, setList] = useState(() => ({ items, resetKey, rows: fresh(), swaps: 0 }));
  if (resetKey !== list.resetKey) {
    setList({ items, resetKey, rows: fresh(), swaps: list.swaps + 1 });
  } else if (items.length !== list.items.length || items.some((item, i) => item !== list.items[i])) {
    const next = fresh();
    const merged = merge(list.rows, next);
    setList({ items, resetKey, rows: merged ?? next, swaps: merged ? list.swaps : list.swaps + 1 });
  }
  const drop = (key: string) => setList((now) => ({ ...now, rows: now.rows.filter((row) => row.open || row.key !== key) }));
  return { rows: list.rows, drop, swaps: list.swaps };
}

/**
 * One of those items: it fades in when it was added, and is inert while it leaves. Its `ref` goes on the element. Render it
 * for as long as the list holds it, never less: `onGone` drops it from the list before the next paint, and useReorder
 * has to find the places from before that still on the page.
 */
export function useLeavingItem<E extends HTMLElement>(
  { open, added }: Pick<LeavingItem<unknown>, 'open' | 'added'>, onGone: () => void,
): { ref: RefObject<E | null>; leaving: boolean } {
  const ref = useRef<E>(null);
  const { mounted, leaving, opened } = usePresence(open, ref);

  // Played once, not left on the element as a class: a tab that hides and shows the list would start that again.
  const arrive = useEffectEvent(() => {
    if (ref.current && (added || opened)) {
      play(ref.current, [{ offset: 0, opacity: 0 }], { duration: motionTokens().ms.fast, easing: 'linear' });
    }
  });
  useLayoutEffect(() => {
    if (open) arrive();
  }, [open]);

  const gone = useEffectEvent(onGone);
  useLayoutEffect(() => {
    if (!mounted) gone();
  }, [mounted]);

  return { ref, leaving };
}
