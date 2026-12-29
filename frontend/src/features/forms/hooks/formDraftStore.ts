/** One form being edited: what is on screen, what the server has, and the saves between them. */
import { api, type ApiForm, type ApiFormPublishError } from '@/lib/api';
import { ApiError } from '@/lib/api/client';
import type { Block } from '../model/types';

/** `stale`: the draft was saved somewhere else since. Nothing more is saved from here until it is loaded again. */
export type Saving = 'idle' | 'saving' | 'saved' | 'failed' | 'stale';
export type FilledInBy = 'each_student' | 'team';
export type PublishResult = { ok: true } | { ok: false; errors: ApiFormPublishError[] };

/** How long after the last change the draft saves by itself. */
export const SAVE_DELAY_MS = 800;

export interface DraftState {
  form: ApiForm | null;
  loading: boolean;
  loadError: string | null;
  blocks: Block[];
  title: string;
  filledInBy: FilledInBy | null;
  saving: Saving;
  saveError: string | null;
  /** Something on screen is not on the server yet. */
  dirty: boolean;
}

export const NO_DRAFT: DraftState = {
  form: null, loading: false, loadError: null, blocks: [], title: '', filledInBy: null, saving: 'idle', saveError: null, dirty: false,
};

/** Whether what the server holds is what was sent to it. It adds the settings a block may leave out. */
function holds(stored: unknown, sent: unknown): boolean {
  if (Array.isArray(sent)) return Array.isArray(stored) && stored.length === sent.length && sent.every((x, i) => holds(stored[i], x));
  if (sent === null || typeof sent !== 'object') return stored === sent;
  if (stored === null || typeof stored !== 'object') return false;
  const kept = stored as Record<string, unknown>;
  return Object.entries(sent).every(([key, value]) => value === undefined || holds(kept[key], value));
}

/** Whether a write may have reached the server, though its answer did not say so. */
const isUnanswered = (err: unknown) => !(err instanceof ApiError) || err.status >= 500;

const isStale = (err: unknown) => err instanceof ApiError && err.code === 'FORM_DRAFT_STALE';

/** The draft could not be saved, so nothing was published. Its message says why. */
class NotSavedError extends Error {}

/** The server's words, or that it could not be asked. */
export const reasonOf = (err: unknown): string =>
  err instanceof ApiError || err instanceof NotSavedError ? err.message : 'GrepThink could not be reached. Check your connection.';

/** The `detail` of a refused publish: a list of errors, one for each thing to fix. */
function publishErrorsOf(err: unknown): ApiFormPublishError[] | null {
  if (!(err instanceof ApiError) || err.status !== 422 || !Array.isArray(err.detail)) return null;
  const errors = err.detail as ApiFormPublishError[];
  return errors.length && errors.every((e) => typeof e?.message === 'string' && 'block_id' in e) ? errors : null;
}

/**
 * Holds the draft outside React, so that a save always sends the latest blocks and every write that moves the
 * server's `rev` (a save, a publish, a discard) waits for the one before it.
 */
export class FormDraftStore {
  private state: DraftState = { ...NO_DRAFT, loading: true };
  private readonly listeners = new Set<() => void>();
  private rev = 0;
  /** Counts the changes made here, and how many of them the server has. */
  private changes = 0;
  private savedChanges = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;
  /** The write going on. It never rejects. */
  private writing: Promise<unknown> | null = null;
  /** A save came due while another write was going on. */
  private due = false;
  private reading = false;
  /** Drafts sent since the last save that landed, and never answered: the server may have any of them. */
  private unanswered: Pick<DraftState, 'title' | 'blocks'>[] = [];
  private teamPageAsks = 0;
  private readonly id: string;

  constructor(id: string) {
    this.id = id;
  }

  readonly subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  readonly getState = () => this.state;

  readonly getBlocks = () => this.state.blocks;

  private set(patch: Partial<DraftState>) {
    this.state = { ...this.state, ...patch };
    this.listeners.forEach((listener) => listener());
  }

  /** Reads the form, once. */
  readonly open = () => {
    if (!this.state.form && !this.reading) void this.load();
  };

  /** Reads the form again; what is on screen and not saved is replaced. */
  readonly load = async () => {
    this.reading = true;
    clearTimeout(this.timer);
    this.set({ loading: true, loadError: null });
    try {
      while (this.writing) await this.writing;
      const form = await api.getForm(this.id);
      this.adopt(form);
      this.set({ loading: false, saving: 'idle', saveError: null });
    } catch (err) {
      this.set({ loading: false, loadError: reasonOf(err) });
    } finally {
      this.reading = false;
    }
  };

  /** Leaving: a change still waiting for its save is sent on the way out. */
  readonly close = () => {
    if (this.state.form) void this.flush();
  };

  private adopt(form: ApiForm) {
    this.rev = form.rev;
    this.changes = 0;
    this.savedChanges = 0;
    this.due = false;
    this.unanswered = [];
    clearTimeout(this.timer);
    this.set({ form, blocks: form.blocks, title: form.title, filledInBy: form.filled_in_by, dirty: false });
  }

  readonly change = (patch: Partial<Pick<DraftState, 'blocks' | 'title' | 'filledInBy'>>) => {
    this.changes += 1;
    // "Not saved" stands until a save lands, and a stale draft until it is loaded again.
    const { saving } = this.state;
    this.set({ ...patch, dirty: true, saving: saving === 'failed' || saving === 'stale' ? saving : 'saving' });
    clearTimeout(this.timer);
    if (saving !== 'stale') this.timer = setTimeout(this.saveSoon, SAVE_DELAY_MS);
  };

  readonly setBlocks = (next: Block[] | ((blocks: Block[]) => Block[])) => {
    const blocks = typeof next === 'function' ? next(this.state.blocks) : next;
    if (blocks !== this.state.blocks) this.change({ blocks });
  };

  private readonly saveSoon = () => {
    if (this.writing) this.due = true;
    else void this.save();
  };

  /** Runs a write once no other is going on. Saves that come due meanwhile follow it, as one. */
  private write<T>(work: () => Promise<T>): Promise<T> {
    const running = work();
    const over = () => {
      this.writing = null;
      if (!this.due) return;
      this.due = false;
      if (this.state.dirty && this.state.saving !== 'stale') void this.save();
    };
    this.writing = running.then(over, over);
    return running;
  }

  /** One save of what is on screen now. */
  private save(): Promise<boolean> {
    clearTimeout(this.timer);
    return this.write(async () => {
      const sent = this.changes;
      const { form, blocks, title, filledInBy } = this.state;
      // Who fills it in is settled by the first publish.
      const settles = form?.use === 'assignment' && form.status === 'draft' && filledInBy;
      try {
        const send = () => api.saveFormDraft(this.id, {
          rev: this.rev, title, blocks, ...(settles ? { filled_in_by: filledInBy } : {}),
        });
        const { rev, saved_at } = await send().catch(async (err: unknown) => {
          if (isStale(err) && (await this.landed())) return send();
          throw err;
        });
        this.rev = rev;
        this.unanswered = [];
        this.savedChanges = sent;
        const dirty = this.changes > sent;
        this.set({
          form: this.state.form && { ...this.state.form, title, filled_in_by: filledInBy, rev, saved_at }, dirty, saveError: null, saving: dirty ? 'saving' : 'saved',
        });
        return true;
      } catch (err) {
        if (isUnanswered(err)) this.unanswered.push({ title, blocks });
        this.fail(err);
        return false;
      }
    });
  }

  /**
   * After a refusal as stale: whether what moved the draft on was a save from here whose answer was lost. What is on
   * screen is built on that one, so nobody's work is under it and it may go on from the server's `rev`.
   */
  private async landed(): Promise<boolean> {
    if (!this.unanswered.length) return false;
    const { rev, title, blocks } = await api.getForm(this.id);
    if (!this.unanswered.some((sent) => holds({ title, blocks }, sent))) return false;
    this.rev = rev;
    return true;
  }

  private fail(err: unknown) {
    if (isStale(err)) {
      clearTimeout(this.timer);
      this.due = false;
    }
    this.set({ saving: isStale(err) ? 'stale' : 'failed', saveError: reasonOf(err) });
  }

  readonly retry = () => {
    if (this.state.saving !== 'failed') return;
    this.set({ saving: 'saving' });
    void this.flush();
  };

  /** Saves now what has been changed so far; false when it could not. */
  readonly flush = async (): Promise<boolean> => {
    const wanted = this.changes;
    clearTimeout(this.timer);
    while (this.savedChanges < wanted) {
      if (this.state.saving === 'stale') return false;
      if (this.writing) await this.writing;
      else if (!(await this.save())) return false;
    }
    return true;
  };

  /** Runs a write that answers the whole form, which `keep` may then change. It rejects with what to say. */
  private async rewrite(send: () => Promise<ApiForm>, keep: (was: DraftState, typed: boolean) => void): Promise<void> {
    while (this.writing) await this.writing;
    if (this.state.saving === 'stale') throw new NotSavedError(this.state.saveError ?? '');
    // What the server has. A change made while a save was waited for is not part of it.
    const seen = this.savedChanges;
    await this.write(async () => {
      try {
        const form = await send();
        const was = this.state;
        const typed = this.changes > seen;
        this.adopt(form);
        this.set({ saving: 'saved', saveError: null });
        keep(was, typed);
      } catch (err) {
        if (isStale(err)) this.fail(err);
        throw err;
      }
    });
  }

  readonly publish = async (): Promise<PublishResult> => {
    if (!(await this.flush())) throw new NotSavedError(this.state.saveError ?? '');
    try {
      await this.rewrite(() => api.publishForm(this.id, this.rev), ({ blocks, title, filledInBy }, typed) => {
        // What was typed while it ran is a change to what came back.
        if (typed) this.change({ blocks, title, filledInBy });
      });
      return { ok: true };
    } catch (err) {
      const errors = publishErrorsOf(err);
      if (errors) return { ok: false, errors };
      throw err;
    }
  };

  readonly discard = async (): Promise<void> => {
    // What waits to be saved is about to go.
    clearTimeout(this.timer);
    this.due = false;
    try {
      await this.rewrite(() => api.discardFormChanges(this.id, this.rev), ({ title }) => {
        // The title is not part of what was published: it stays as it is here.
        if (title !== this.state.title) this.change({ title });
      });
    } catch (err) {
      // Nothing went, so what waited is saved after all.
      if (this.state.dirty && this.state.saving !== 'stale') this.saveSoon();
      throw err;
    }
  };

  /** Acts at once, on a published form too. It is not part of the draft. */
  readonly setTeamPage = async (on: boolean): Promise<void> => {
    this.teamPageAsks += 1;
    const ask = this.teamPageAsks;
    const show = (team_page_on: boolean) => {
      if (this.state.form && ask === this.teamPageAsks) this.set({ form: { ...this.state.form, team_page_on } });
    };
    show(on);
    try {
      show((await api.patchForm(this.id, { team_page_on: on })).team_page_on);
    } catch (err) {
      show(!on);
      throw err;
    }
  };
}
