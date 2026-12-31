import { useState } from 'react';

export interface SidebarGroupsOptions {
  /** Whose groups they are; null keeps nothing beyond the page's life. */
  userId: string | null;
  /** What is open as a session starts (groupsAtStart). */
  start: readonly string[];
  /** The person's role in the class is known, so `start` is final. */
  ready: boolean;
}

export interface SidebarGroups {
  isOpen: (id: string) => boolean;
  toggle: (id: string) => void;
}

/**
 * Which of the sidebar's groups are open. The start is decided once, when the role is known; until then the sidebar
 * shows what it would be. After that only `toggle` changes it, so a page in a closed group leaves the group closed.
 */
export function useSidebarGroups({ start, ready }: SidebarGroupsOptions): SidebarGroups {
  // Null until the start is decided, by the role or by a click before it.
  const [kept, setKept] = useState<readonly string[] | null>(null);
  if (kept === null && ready) setKept(start);
  const open = kept ?? start;

  return {
    isOpen: (id) => open.includes(id),
    toggle: (id) =>
      setKept((now) => {
        const before = now ?? start;
        return before.includes(id) ? before.filter((other) => other !== id) : [...before, id];
      }),
  };
}
