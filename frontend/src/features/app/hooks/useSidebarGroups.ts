import { useEffect, useState } from 'react';
import { keepOpenGroups, readOpenGroups } from '@/lib/sidebarGroups';

export interface SidebarGroupsOptions {
  /** Whose groups they are; null keeps nothing beyond the page's life. */
  userId: string | null;
  /** What is open as a session starts (groupsAtStart). */
  start: readonly string[];
  /** The classes have loaded, and with them the person's role, so `start` is final. */
  ready: boolean;
}

export interface SidebarGroups {
  isOpen: (id: string) => boolean;
  toggle: (id: string) => void;
}

/**
 * Which of the sidebar's groups are open. The start is decided once, when the role is known; until then the sidebar
 * shows what it would be. After that only `toggle` changes it, so a page in a closed group leaves the group closed.
 * It is kept for the tab and the person (lib/sidebarGroups.ts), so a reload does not start again.
 */
export function useSidebarGroups({ userId, start, ready }: SidebarGroupsOptions): SidebarGroups {
  // Null until the start is decided: by what the tab has kept, by the role, or by a click before it.
  const [kept, setKept] = useState<readonly string[] | null>(() => (userId ? readOpenGroups(userId) : null));
  if (kept === null && ready) setKept(start);
  const open = kept ?? start;

  useEffect(() => {
    if (userId && kept) keepOpenGroups(userId, kept);
  }, [userId, kept]);

  return {
    isOpen: (id) => open.includes(id),
    toggle: (id) =>
      setKept((now) => {
        const before = now ?? start;
        return before.includes(id) ? before.filter((other) => other !== id) : [...before, id];
      }),
  };
}
