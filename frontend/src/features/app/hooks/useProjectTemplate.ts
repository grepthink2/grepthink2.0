import { useCallback, useEffect, useState } from 'react';
import { api, type ApiProjectTemplate } from '@/lib/api';
import type { Block } from '@features/forms/model/types';

export interface ProjectTemplate {
  status: 'loading' | 'ready' | 'error';
  /** What the class asks of a project's description. */
  blocks: Block[];
  retry: () => void;
}

const NONE: Block[] = [];

/** The template as the forms components take it: they draw a question that says how often it is asked. */
const blocksOf = ({ blocks }: ApiProjectTemplate): Block[] =>
  blocks.map((b) => (b.kind === 'section' || b.kind === 'text' ? b : { ...b, asked: 'once' }));

/**
 * What Create Project asks in a class. It is read once for each class while the page is open: a template published
 * meanwhile must not change the prompts under someone who is typing.
 */
export function useProjectTemplate(classId: string | undefined): ProjectTemplate {
  /** By class; null for one that could not be read. */
  const [found, setFound] = useState<Record<string, Block[] | null>>({});
  const mine = classId === undefined ? undefined : found[classId];
  const wanted = mine === undefined ? classId : undefined;

  useEffect(() => {
    if (wanted === undefined) return undefined;
    let current = true;
    const keep = (blocks: Block[] | null) => {
      if (current) setFound((f) => ({ ...f, [wanted]: blocks }));
    };
    api.getProjectTemplate(wanted).then(({ template }) => keep(blocksOf(template))).catch(() => keep(null));
    return () => {
      current = false;
    };
  }, [wanted]);

  const retry = useCallback(() => {
    if (classId !== undefined) setFound(({ [classId]: _, ...rest }) => rest);
  }, [classId]);
  return { status: mine === undefined ? 'loading' : mine ? 'ready' : 'error', blocks: mine ?? NONE, retry };
}
