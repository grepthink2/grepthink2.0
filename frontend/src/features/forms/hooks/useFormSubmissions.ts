import { useEffect, useState } from 'react';
import { api, type ApiAssignmentDetail, type ApiFormSubmissions } from '@/lib/api';
import { reasonOf } from './formDraftStore';

interface Read {
  key: string;
  assignment: ApiAssignmentDetail | null;
  data: ApiFormSubmissions | null;
  error: string | null;
}

/** One custom assignment and everything submitted to it, for its class's instructor. */
export function useFormSubmissions(classId: string | undefined, assignmentId: string | undefined) {
  const [attempt, setAttempt] = useState(0);
  const [read, setRead] = useState<Read | null>(null);
  const key = `${classId}/${assignmentId}/${attempt}`;

  useEffect(() => {
    if (!classId || !assignmentId) return undefined;
    let current = true;
    Promise.all([api.getAssignment(assignmentId), api.getFormSubmissions(assignmentId)]).then(
      ([assignment, data]) => {
        if (!current) return;
        const elsewhere = assignment.class_id !== classId;
        setRead({ key, assignment, data: elsewhere ? null : data, error: elsewhere ? 'This assignment is in another of your classes.' : null });
      },
      (err: unknown) => current && setRead({ key, assignment: null, data: null, error: reasonOf(err) }),
    );
    return () => {
      current = false;
    };
  }, [classId, assignmentId, key]);

  const mine = read?.key === key ? read : null;
  return {
    loading: !mine,
    error: mine?.error ?? null,
    assignment: mine?.assignment ?? null,
    data: mine?.data ?? null,
    retry: () => setAttempt((n) => n + 1),
  };
}
