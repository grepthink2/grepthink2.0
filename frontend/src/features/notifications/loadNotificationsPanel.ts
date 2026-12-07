/**
 * The panel's chunk: NotificationsPanel, its rows and their styles. The bell loads it the first time
 * it opens, and starts loading it when the pointer or focus reaches the bell, so the app's first
 * download carries only the bell.
 */
export const loadNotificationsPanel = () => import('./components/NotificationsPanel');

/** Starts loading the panel. A failure here is ignored: the bell shows its own when it opens. */
export function preloadNotificationsPanel(): void {
  loadNotificationsPanel().catch(() => {});
}
