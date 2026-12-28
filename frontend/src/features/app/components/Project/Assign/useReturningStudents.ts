import { useCallback, useState, type RefObject } from 'react';
import { canAnimate } from '@/components/hooks/motion';

/** A place inside the page's two columns, in px. */
export interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface Returning {
  studentId: string;
  box: Box;
  home: boolean;
}

/** The part of a student's row to land on: its head, without the details under it. Null when it is out of sight. */
function rowInSight(root: HTMLElement, studentId: string): DOMRect | null {
  const row = root.querySelector(`[data-student-row="${CSS.escape(studentId)}"]`);
  const list = row?.closest('.students-panel__list')?.getBoundingClientRect();
  if (!row || !list) return null;
  const box = row.getBoundingClientRect();
  const middle = box.top + box.height / 2;
  const seen = middle > Math.max(list.top, 0) && middle < Math.min(list.bottom, window.innerHeight);
  return seen ? box : null;
}

/**
 * The students on their way out of a seat. `send` is called before the change that takes them out,
 * while the page still shows where they are, and answers which of them have a row on screen to go to.
 * One that has none fades where they were: in their seat, or at `from` when they were dropped.
 */
export function useReturningStudents(rootRef: RefObject<HTMLElement | null>) {
  const [returning, setReturning] = useState<Returning[]>([]);

  const send = useCallback((studentIds: readonly string[], from?: { left: number; top: number }): string[] => {
    const root = rootRef.current;
    if (!root || !canAnimate()) return [];
    const frame = root.getBoundingClientRect();
    const sent = studentIds.flatMap((studentId): Returning[] => {
      const seat = root.querySelector(`.assignment-panel__seat [data-reorder-id="${CSS.escape(studentId)}"]`);
      if (!seat) return [];
      const row = rowInSight(root, studentId);
      const { width, height } = seat.getBoundingClientRect();
      const at = row ?? from ?? seat.getBoundingClientRect();
      return [{
        studentId,
        home: row !== null,
        box: { left: at.left - frame.left, top: at.top - frame.top, width: row?.width ?? width, height: row?.height ?? height },
      }];
    });
    setReturning((now) => [...now.filter((one) => !studentIds.includes(one.studentId)), ...sent]);
    return sent.filter((one) => one.home).map((one) => one.studentId);
  }, [rootRef]);

  /** The card has faded, or the student took a seat again. */
  const drop = useCallback((studentId: string) => {
    setReturning((now) => (now.some((one) => one.studentId === studentId)
      ? now.filter((one) => one.studentId !== studentId)
      : now));
  }, []);

  /** The page they were on has gone, and their cards with it. */
  const clear = useCallback(() => setReturning([]), []);

  return { returning, send, drop, clear };
}
