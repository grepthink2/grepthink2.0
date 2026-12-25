import { useCallback, useSyncExternalStore } from 'react';

/** Whether a media query matches now. Undefined where `matchMedia` is missing. */
export const mediaMatches = (query: string): boolean | undefined => globalThis.matchMedia?.(query).matches;

/** Whether a media query matches, from the first render, following its changes. False where `matchMedia` is missing. */
export function useMediaQuery(query: string): boolean {
  const subscribe = useCallback(
    (onChange: () => void) => {
      const list = globalThis.matchMedia?.(query);
      list?.addEventListener?.('change', onChange);
      return () => list?.removeEventListener?.('change', onChange);
    },
    [query],
  );
  return useSyncExternalStore(subscribe, () => mediaMatches(query) ?? false);
}
