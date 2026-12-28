/**
 * The reads of a list whose rows are answered while it may be loading. Only the newest read counts. One that started
 * before an answer may still hold the answered row, so `current` leaves that row out of it; a later read is taken whole,
 * so a request that is made again shows again.
 */
export interface ListReads {
  /** A read starts: the older ones no longer count. Returns its number. */
  start: () => number;
  isNewest: (read: number) => boolean;
  /** The row with this id was answered. */
  answered: (id: string) => void;
  /** What read number `read` found, without the rows answered since it started. */
  current: <T extends { requestId: string }>(read: number, rows: T[]) => T[];
}

export function listReads(): ListReads {
  let newest = 0;
  // By id, the last read that had started when it was answered.
  const answeredDuring = new Map<string, number>();
  return {
    start: () => {
      newest += 1;
      return newest;
    },
    isNewest: (read) => read === newest,
    answered: (id) => {
      answeredDuring.set(id, newest);
    },
    current: (read, rows) => rows.filter((row) => (answeredDuring.get(row.requestId) ?? 0) < read),
  };
}

/** The reads kept under `key`, begun the first time they are asked for. */
export function readsOf(all: Record<string, ListReads>, key: string): ListReads {
  all[key] ??= listReads();
  return all[key];
}
