import { useCallback, useEffect, useState } from 'react';
import { api, type ApiScheduleLens } from '@/lib/api';
import type { ScheduleItemData } from '../scheduleModel';
import { toScheduleItems } from '../scheduleApi';
import { onScheduleChanged } from '../scheduleChanged';

export interface ScheduleAnswer {
  lens: ApiScheduleLens;
  items: ScheduleItemData[];
}

export interface ScheduleState {
  /** idle: nothing asked (no class, or not enabled). loading: no answer to show yet. */
  status: 'idle' | 'loading' | 'ready' | 'error';
  /** The answer on screen: the last one for this class while the next loads. */
  answer: ScheduleAnswer | null;
  /** A newer answer is on its way while `answer` stays on screen. */
  reloading: boolean;
  /**
   * `answer` holds everything in the range asked for, though a newer one may be on its way: the same range asked again,
   * or one that has shrunk (today moved on at midnight). False while the answer is another range's.
   */
  covers: boolean;
  /**
   * The last request failed. With an answer still on screen (a reload for the same class, such as
   * the range rolling over at midnight) the status stays 'ready'; with nothing to show it is 'error'.
   */
  error: boolean;
  /** Ask again (after an error). */
  retry: () => void;
}

interface Settled {
  key: string;
  failed: boolean;
}

/**
 * The caller's schedule items in one class for [from, to), mapped for the schedule components. No
 * request without a class or while `enabled` is false. A new range for the same class keeps the last
 * answer on screen until the new one lands, and keeps it beside the error if that request fails;
 * another class starts from loading. An answer to a request a newer one replaced is dropped. A
 * change announced for the class (`announceScheduleChanged`) asks again.
 */
export function useSchedule(
  classId: string | null | undefined,
  from: Date,
  to: Date,
  { enabled = true }: { enabled?: boolean } = {},
): ScheduleState {
  const [attempt, setAttempt] = useState(0);
  const [settled, setSettled] = useState<Settled | null>(null);
  const [last, setLast] = useState<{ classId: string; fromIso: string; toIso: string; answer: ScheduleAnswer } | null>(null);
  const fromIso = from.toISOString();
  const toIso = to.toISOString();
  const key = classId && enabled ? `${classId} ${fromIso} ${toIso} ${attempt}` : null;

  useEffect(() => {
    if (!key || !classId) return undefined;
    const controller = new AbortController();
    api.getSchedule(classId, new Date(fromIso), new Date(toIso), controller.signal).then(
      (res) => {
        if (controller.signal.aborted) return;
        setLast({ classId, fromIso, toIso, answer: { lens: res.lens, items: toScheduleItems(res) } });
        setSettled({ key, failed: false });
      },
      () => {
        if (controller.signal.aborted) return;
        setSettled({ key, failed: true });
      },
    );
    return () => controller.abort();
  }, [key, classId, fromIso, toIso]);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);

  // A write elsewhere on the page (office hours) changed this class's schedule: ask again, keeping
  // the answer on screen until the new one lands.
  useEffect(() => {
    if (!classId || !enabled) return undefined;
    return onScheduleChanged(classId, retry);
  }, [classId, enabled, retry]);

  if (!key) return { status: 'idle', answer: null, reloading: false, covers: false, error: false, retry };
  const answer = last && last.classId === classId ? last.answer : null;
  // ISO strings of one format, so they compare as the instants do.
  const covers = answer !== null && last !== null && last.fromIso <= fromIso && last.toIso >= toIso;
  if (settled?.key === key) {
    if (settled.failed && !answer) return { status: 'error', answer: null, reloading: false, covers: false, error: true, retry };
    return { status: 'ready', answer, reloading: false, covers, error: settled.failed, retry };
  }
  return answer
    ? { status: 'ready', answer, reloading: true, covers, error: false, retry }
    : { status: 'loading', answer: null, reloading: false, covers: false, error: false, retry };
}
