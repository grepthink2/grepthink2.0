/**
 * The bell's pure logic: its name and what its live region says. Apart from notificationsModel.ts
 * (which re-exports it) because the bell is in the app's first download and the panel is not: the
 * bundler would otherwise put the whole model, shared by both, in the first download.
 */

/** The bell's badge shows "9+" past this; its name carries the real number. */
export const NOTIFICATION_UNREAD_CAP = 9;

/** The bell's name: "Notifications", or "Notifications, 12 unread" with the real number. */
export function bellLabel(unreadCount: number): string {
  return unreadCount > 0 ? `Notifications, ${unreadCount} unread` : 'Notifications';
}

/**
 * What the bell's polite live region says when the count rose between two reads: "1 new
 * notification", "3 new notifications". Null on the first read (`previous` null), and when the count
 * fell or stayed.
 */
export function announcement(previous: number | null, next: number): string | null {
  if (previous == null || next <= previous) return null;
  const added = next - previous;
  return added === 1 ? '1 new notification' : `${added} new notifications`;
}
