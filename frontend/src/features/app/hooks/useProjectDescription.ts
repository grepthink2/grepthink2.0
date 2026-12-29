import { useState } from 'react';
import { describe, missing, missingIn, readBack } from '@features/forms/model/describe';
import type { AnswerMap, Block } from '@features/forms/model/types';
import { useProjectTemplate, type ProjectTemplate } from './useProjectTemplate';

export type DescriptionMode = 'template' | 'markdown';

interface Written {
  /** The class whose template `blocks` are; the answers are to them. */
  classId: string | null;
  blocks: Block[];
  mode: DescriptionMode;
  values: AnswerMap;
  markdown: string;
  /** What the answers were when the Markdown was made from them: while it is not edited, they are still that. */
  madeFrom: { markdown: string; values: AnswerMap } | null;
  /** Markdown mode was not chosen: the template could not be read. */
  fellBack: boolean;
  /** Another class was picked, whose prompts do not hold what was typed for the last one. */
  carriedOver: boolean;
}

const EMPTY: Written = {
  classId: null, blocks: [], mode: 'template', values: {}, markdown: '', madeFrom: null, fellBack: false, carriedOver: false,
};

/** The template of the class picked has come. What was typed goes into its prompts, or stays whole as Markdown. */
function withTemplate(w: Written, classId: string, blocks: Block[]): Written {
  const next = { ...w, classId, blocks, madeFrom: null, fellBack: false, carriedOver: false };
  if (w.mode === 'markdown' && !w.fellBack) return next;
  const text = w.mode === 'markdown' ? w.markdown : describe(w.blocks, w.values);
  const { values, fits } = readBack(blocks, text);
  if (fits) return { ...next, mode: 'template', values };
  return { ...next, mode: 'markdown', markdown: text, values: {}, carriedOver: w.mode === 'template' };
}

/** No template to ask: what was typed goes on as Markdown. */
const withoutTemplate = (w: Written): Written =>
  ({ ...w, mode: 'markdown', markdown: describe(w.blocks, w.values), madeFrom: null, fellBack: true });

export interface ProjectDescription extends Pick<Written, 'blocks' | 'mode' | 'values' | 'markdown' | 'carriedOver'> {
  status: ProjectTemplate['status'];
  retry: () => void;
  /** The description to show and to save. */
  text: string;
  /** The ids of the required prompts without an answer; in Markdown mode, without one under their heading. */
  missing: string[];
  /** Whether Template mode would hold all of the Markdown. */
  fits: () => boolean;
  setMode: (mode: DescriptionMode) => void;
  setValues: (values: AnswerMap) => void;
  setMarkdown: (markdown: string) => void;
  clear: () => void;
}

/** A project's description being written in Create Project: as answers to the class's template, or as Markdown. */
export function useProjectDescription(classId: string | undefined): ProjectDescription {
  const template = useProjectTemplate(classId);
  const [written, setWritten] = useState(EMPTY);
  const { blocks, mode, values, markdown } = written;
  const change = (patch: Partial<Written>) => setWritten((w) => ({ ...w, ...patch }));

  if (classId !== undefined && template.status === 'ready' && written.classId !== classId) {
    setWritten(withTemplate(written, classId, template.blocks));
  } else if (template.status === 'error' && mode === 'template') {
    setWritten(withoutTemplate(written));
  }

  /** The answers the Markdown was made from, while nobody has edited it. */
  const unedited = mode === 'markdown' && written.madeFrom?.markdown === markdown ? written.madeFrom.values : null;

  const setMode = (next: DescriptionMode) => {
    if (next === mode) return;
    const rest = { mode: next, fellBack: false, carriedOver: false };
    if (next === 'markdown') {
      const text = describe(blocks, values);
      change({ ...rest, markdown: text, madeFrom: { markdown: text, values } });
    } else {
      change({ ...rest, values: unedited ?? readBack(blocks, markdown).values });
    }
  };

  const notAnswered = () => {
    if (template.status !== 'ready') return [];
    if (mode === 'markdown' && !unedited) return missingIn(blocks, markdown);
    return missing(blocks, unedited ?? values);
  };

  return {
    status: template.status,
    retry: template.retry,
    blocks, mode, values, markdown,
    carriedOver: written.carriedOver,
    text: mode === 'markdown' ? markdown.trim() : describe(blocks, values),
    missing: notAnswered(),
    fits: () => readBack(blocks, markdown).fits,
    setMode,
    setValues: (next) => change({ values: next }),
    setMarkdown: (next) => change({ markdown: next }),
    clear: () => change({ values: {}, markdown: '', madeFrom: null, carriedOver: false }),
  };
}
