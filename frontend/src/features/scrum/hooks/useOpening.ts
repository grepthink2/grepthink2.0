import { useState } from 'react';
import { useHeld } from '@/components/hooks/usePresence';

/**
 * What a dialog that stays mounted needs to leave: `open`, the item it goes on showing until it is gone (`shown`, null
 * until it first opens), and a `key` that is new at each opening, or for another item, so its form starts afresh.
 * `name` tells its keys from those of the dialogs beside it.
 */
export function useOpening<T>(name: string, item: T | null, id: string | null): { open: boolean; shown: T | null; key: string } {
  const shown = useHeld(item) ?? null;
  const [last, setLast] = useState({ id, count: 0 });
  if (id !== last.id) setLast({ id, count: id === null ? last.count : last.count + 1 });
  return { open: item !== null, shown, key: `${name}-${last.count}` };
}
