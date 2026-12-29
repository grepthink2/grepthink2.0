import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import type { Guide } from '../model/types';

export interface ReviewGuide {
  status: 'loading' | 'error' | 'ready';
  /** Null while there is nothing for students to read. */
  guide: Guide | null;
  retry: () => void;
}

/** What a class's students read before their review. */
export function useReviewGuide(classId: string | undefined): ReviewGuide {
  const [read, setRead] = useState<{ key: string; guide: Guide | null; failed: boolean } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const key = `${classId}/${attempt}`;

  useEffect(() => {
    if (!classId) return undefined;
    let current = true;
    api.getReviewGuide(classId).then(
      ({ guide }) => current && setRead({ key, guide, failed: false }),
      () => current && setRead({ key, guide: null, failed: true }),
    );
    return () => {
      current = false;
    };
  }, [classId, key]);

  const mine = read?.key === key ? read : null;
  return {
    status: !mine ? 'loading' : mine.failed ? 'error' : 'ready',
    guide: mine?.guide ?? null,
    retry: () => setAttempt((n) => n + 1),
  };
}
