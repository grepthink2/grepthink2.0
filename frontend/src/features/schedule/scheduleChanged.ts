/**
 * "A class's schedule changed": a writer that adds to what GET /api/schedule answers (office hours
 * today) says so, and every week on screen for that class asks again. In-process only; it lives
 * with the lazy schedule code, so the entry chunk does not carry it.
 */
const target = new EventTarget();
const EVENT = 'schedule-changed';

/** Tell every schedule on screen for `classId` to load again. */
export function announceScheduleChanged(classId: string): void {
  target.dispatchEvent(new CustomEvent<string>(EVENT, { detail: classId }));
}

/** Call `listener` each time `classId`'s schedule changes; returns the unsubscribe. */
export function onScheduleChanged(classId: string, listener: () => void): () => void {
  const handle = (event: Event) => {
    if ((event as CustomEvent<string>).detail === classId) listener();
  };
  target.addEventListener(EVENT, handle);
  return () => target.removeEventListener(EVENT, handle);
}
