/**
 * Asks the app shell to open Join Class or Create Class (AppView listens), as `openSettings` asks it for
 * Settings. The sidebar opens the same two dialogs; neither has an address. The shell closes both when the
 * path changes, so a page that also navigates asks once its new address is in place.
 */
export const OPEN_JOIN_CLASS_EVENT = 'gt:open-join-class';
export const OPEN_CREATE_CLASS_EVENT = 'gt:open-create-class';

export function openJoinClass(): void {
  window.dispatchEvent(new Event(OPEN_JOIN_CLASS_EVENT));
}

export function openCreateClass(): void {
  window.dispatchEvent(new Event(OPEN_CREATE_CLASS_EVENT));
}
