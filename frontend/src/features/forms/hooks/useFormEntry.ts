import { useCallback, useEffect, useState } from 'react';
import { api, type ApiAssignmentDetail, type ApiFormStart, type CreateFormInput } from '@/lib/api';
import { ApiError } from '@/lib/api/client';
import type { FormUse } from '../model/types';
import { reasonOf } from './formDraftStore';

interface Found {
  /** What was asked for: the class, the use, the assignment and the try. */
  key: string;
  formId: string | null;
  starts: ApiFormStart[];
  assignment: ApiAssignmentDetail | null;
  error: string | null;
}

export interface FormEntry {
  loading: boolean;
  /** Why it could not be read. */
  error: string | null;
  /** The form, when there is one. */
  formId: string | null;
  /** What a new form can start from, when there is none. */
  starts: ApiFormStart[];
  /** The assignment the form is of. */
  assignment: ApiAssignmentDetail | null;
  creating: boolean;
  createError: string | null;
  create: (start: CreateFormInput['start'], title?: string) => Promise<void>;
  /** The assignment was published from here. */
  setAssignmentPublished: () => void;
  reload: () => void;
}

const NO_STARTS: ApiFormStart[] = [];

async function find(classId: string, use: FormUse, assignmentId: string | null): Promise<Omit<Found, 'key' | 'error'>> {
  const [{ forms }, assignment] = await Promise.all([
    api.getClassForms(classId),
    assignmentId ? api.getAssignment(assignmentId) : Promise.resolve(null),
  ]);
  if (assignment && assignment.class_id !== classId) throw new ApiError(404, 'This assignment is in another of your classes.', '');
  const form = forms.find((f) => (assignmentId ? f.assignment_id === assignmentId : f.use === use));
  if (form) return { formId: form.id, starts: NO_STARTS, assignment };
  const { starts } = await api.getFormStarts(classId, use);
  return { formId: null, starts, assignment };
}

/** The class's one form of a use, or an assignment's form; and while there is none, what one can start from. */
export function useFormEntry(classId: string | null, use: FormUse, assignmentId: string | null): FormEntry {
  const [attempt, setAttempt] = useState(0);
  const [found, setFound] = useState<Found | null>(null);
  const [making, setMaking] = useState<{ key: string; error: string | null } | null>(null);
  const key = `${classId}/${use}/${assignmentId}/${attempt}`;

  useEffect(() => {
    if (!classId) return undefined;
    let current = true;
    find(classId, use, assignmentId).then(
      (answer) => current && setFound({ ...answer, key, error: null }),
      (err: unknown) => current && setFound({ key, formId: null, starts: NO_STARTS, assignment: null, error: reasonOf(err) }),
    );
    return () => {
      current = false;
    };
  }, [classId, use, assignmentId, key]);

  const reload = useCallback(() => setAttempt((n) => n + 1), []);
  const change = (patch: Partial<Found>) => setFound((f) => (f && f.key === key ? { ...f, ...patch } : f));
  const create = async (start: CreateFormInput['start'], title?: string) => {
    if (!classId) return;
    setMaking({ key, error: null });
    try {
      const form = await api.createForm(classId, {
        use, start, title, ...(assignmentId ? { assignment_id: assignmentId } : {}),
      });
      change({ formId: form.id });
      setMaking(null);
    } catch (err) {
      // Another tab made it first: that one is the form.
      if (err instanceof ApiError && err.status === 409) {
        setMaking(null);
        reload();
        return;
      }
      setMaking({ key, error: reasonOf(err) });
    }
  };

  const mine = found?.key === key ? found : null;
  const trying = making?.key === key ? making : null;
  return {
    loading: Boolean(classId) && !mine,
    error: mine?.error ?? null,
    formId: mine?.formId ?? null,
    starts: mine?.starts ?? NO_STARTS,
    assignment: mine?.assignment ?? null,
    creating: trying !== null && trying.error === null,
    createError: trying?.error ?? null,
    create,
    setAssignmentPublished: () => {
      if (mine?.assignment) change({ assignment: { ...mine.assignment, status: 'publish' } });
    },
    reload,
  };
}
