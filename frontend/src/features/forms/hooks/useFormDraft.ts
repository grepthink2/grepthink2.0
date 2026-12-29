import { useEffect, useMemo, useSyncExternalStore } from 'react';
import type { Block } from '../model/types';
import {
  FormDraftStore, NO_DRAFT, type DraftState, type FilledInBy, type PublishResult,
} from './formDraftStore';

export { SAVE_DELAY_MS, type FilledInBy, type PublishResult, type Saving } from './formDraftStore';

export interface FormDraft extends DraftState {
  setBlocks: (next: Block[] | ((blocks: Block[]) => Block[])) => void;
  /** The blocks as they are now, for what runs some edits after it was drawn. */
  getBlocks: () => Block[];
  setTitle: (title: string) => void;
  setFilledInBy: (value: FilledInBy) => void;
  /** What people use now; null before the first publish. */
  published: Block[] | null;
  answersByBlock: Record<string, number>;
  /** Saves again after a failure. */
  retry: () => void;
  /** Loads the form again, in place of what is on screen: the way on from a stale draft. */
  reload: () => void;
  /** Saves now; false when it could not. */
  flush: () => Promise<boolean>;
  /** Saves, then publishes. It rejects when either could not be done, and answers the errors of a form that is not ready. */
  publish: () => Promise<PublishResult>;
  discard: () => Promise<void>;
  setTeamPage: (on: boolean) => Promise<void>;
}

const NO_ANSWERS: Record<string, number> = {};
const noStore = { subscribe: () => () => {}, getState: () => NO_DRAFT };

/** The server's copy of a form and what is being typed over it, saved by itself `SAVE_DELAY_MS` after a change. */
export function useFormDraft(formId: string | null): FormDraft {
  const store = useMemo(() => (formId ? new FormDraftStore(formId) : null), [formId]);
  const { subscribe, getState } = store ?? noStore;
  const state = useSyncExternalStore(subscribe, getState);

  useEffect(() => {
    store?.open();
    return () => store?.close();
  }, [store]);

  const actions = useMemo(() => ({
    setBlocks: (next: Block[] | ((blocks: Block[]) => Block[])) => store?.setBlocks(next),
    getBlocks: () => store?.getBlocks() ?? NO_DRAFT.blocks,
    setTitle: (title: string) => store?.change({ title }),
    setFilledInBy: (filledInBy: FilledInBy) => store?.change({ filledInBy }),
    retry: () => store?.retry(),
    reload: () => void store?.load(),
    flush: async () => (store ? store.flush() : true),
    publish: async (): Promise<PublishResult> => (store ? store.publish() : { ok: false, errors: [] }),
    discard: async () => store?.discard(),
    setTeamPage: async (on: boolean) => store?.setTeamPage(on),
  }), [store]);

  return {
    ...state, ...actions,
    published: state.form?.published_blocks ?? null,
    answersByBlock: state.form?.answers_by_block ?? NO_ANSWERS,
  };
}
