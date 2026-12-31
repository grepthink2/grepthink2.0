/**
 * Which of the sidebar's groups a person left open, for as long as this browser tab lives: it survives a reload, and
 * another tab has its own. Where the browser blocks storage nothing is kept, and nothing throws.
 */
const KEY = 'gt:sidebar:open-groups';

/** The groups `userId` left open in this tab; null when nothing is kept for them. */
export function readOpenGroups(userId: string): string[] | null {
  try {
    const kept = JSON.parse(sessionStorage.getItem(KEY) ?? 'null') as { userId?: unknown; open?: unknown } | null;
    if (kept?.userId !== userId || !Array.isArray(kept.open)) return null;
    return kept.open.every((id) => typeof id === 'string') ? kept.open : null;
  } catch {
    return null;
  }
}

export function keepOpenGroups(userId: string, open: readonly string[]): void {
  try {
    sessionStorage.setItem(KEY, JSON.stringify({ userId, open }));
  } catch {
    // They last until the page reloads.
  }
}

/** At sign-out: the next session starts afresh. */
export function forgetOpenGroups(): void {
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    // Nothing was kept.
  }
}
