/** A team's review form being filled in: what the server has, what is typed over it, and sending the difference. */
import { useEffect, useState } from 'react';
import { api, type ApiEarlierAnswer, type ApiReviewForm, type SaveReviewAnswersInput } from '@/lib/api';
import { ApiError } from '@/lib/api/client';
import { answerInWords, isEmpty, keyOf, missingRequired, toMap } from '../model/answers';
import { isQuestion, nameOf } from '../model/blocks';
import type { Answer, AnswerKey, AnswerMap, AnswerValue, Block, Person, QuestionBlock, Role } from '../model/types';

export type FormRole = Role;

/** Something typed that the form no longer has a place for: its question, and the answer in words, to copy. */
export interface Dropped {
  name: string;
  words: string;
}

export interface Stale {
  /** The form or the team changed since the page was opened: nothing more can be saved until `reload()`. */
  needsReload: boolean;
  /** What the last reload could not put back. */
  dropped: Dropped[];
}

export interface ReviewFormState {
  /** `none`: the class has no published form. */
  status: 'loading' | 'none' | 'ready' | 'error';
  form: ApiReviewForm['form'];
  viewerRole: FormRole | 'ta';
  /** The role the viewer types as; null for a TA who only reads. */
  as: FormRole | null;
  setAs: (role: FormRole) => void;
  /** Some question names `as`. */
  canAnswer: boolean;
  /** The answers of `as`, by `keyOf()`, as they are on screen. */
  values: AnswerMap;
  /** The other roles' answers, as they are saved. */
  others: Answer[];
  earlier: ApiEarlierAnswer[];
  /** The team's members now. */
  people: Person[];
  /** Names a member, and someone who has left whom an answer is about. */
  nameOf: (userId: string) => string;
  setValue: (key: AnswerKey, value: AnswerValue) => void;
  /** Something typed, as any role, is not saved. */
  dirty: boolean;
  /** Typed as an answer to a Number, and not one. */
  invalid: AnswerKey[];
  /** The required answers of `as` still empty. They hold nothing back. */
  missing: AnswerKey[];
  /** Sends what changed. It rejects with the reason, and then all that did not land is still typed. */
  save: () => Promise<void>;
  stale: Stale | null;
  /** Reads the form again and puts back what was typed, where it still fits. */
  reload: () => Promise<void>;
  /** A reload is on its way: nothing may be typed or saved until it is there. */
  reloading: boolean;
  dismissDropped: () => void;
  /** Loads again after a failure. */
  retry: () => void;
}

interface Typed {
  key: AnswerKey;
  value: AnswerValue;
}

interface Held {
  projectId: string;
  /** Null when it could not be read. */
  data: ApiReviewForm | null;
  /** What was typed since it was read, for every role, by `keyOf()`. */
  typed: Record<string, Typed>;
  as: FormRole | null;
  stale: Stale | null;
  /** Sent, with no word on whether it was saved, by `keyOf()`: `data` may no longer be what the server has. */
  unsure: string[];
  reloading: boolean;
}

export const FIX_FIRST = 'Fix the marked answers first';

/** The most answers one request takes. */
const MOST = 200;

const NOTHING: Block[] = [];
const NO_ANSWERS: Answer[] = [];
const NO_EARLIER: ApiEarlierAnswer[] = [];

/** Whom a viewer may answer as. */
const MAY_ANSWER_AS: Record<FormRole | 'ta', FormRole[]> = {
  instructor: ['instructor', 'review_ta', 'meeting_ta'],
  review_ta: ['review_ta'],
  meeting_ta: ['meeting_ta'],
  ta: [],
};

const asks = (blocks: Block[], role: FormRole) => blocks.some((b) => isQuestion(b) && b.answered_by?.includes(role));

/** The first role with something to answer; the viewer's own when there is none. */
function firstRole({ form, viewer_role }: ApiReviewForm): FormRole | null {
  const roles = MAY_ANSWER_AS[viewer_role];
  return roles.find((role) => asks(form?.blocks ?? NOTHING, role)) ?? roles[0] ?? null;
}

/** Whether two values would be saved the same. */
function same(a: AnswerValue | undefined, b: AnswerValue | undefined): boolean {
  if (isEmpty(a) && isEmpty(b)) return true;
  if (typeof a === 'string' && typeof b === 'string') return a.trim() === b.trim();
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((id) => b.includes(id));
  return a === b;
}

/** What was typed that differs from what was loaded, or may differ from what the server has. */
function changesIn({ data, typed, unsure }: Held): Typed[] {
  const loaded = toMap(data?.answers ?? NO_ANSWERS);
  return Object.values(typed).filter(({ key, value }) => unsure.includes(keyOf(key)) || !same(value, loaded[keyOf(key)]));
}

const byKey = (typed: Typed[]) => Object.fromEntries(typed.map((t) => [keyOf(t.key), t]));

const questionIn = (blocks: Block[], id: string): QuestionBlock | undefined => blocks.filter(isQuestion).find((b) => b.id === id);

const findName = (data: ApiReviewForm | null, userId: string | null) =>
  data?.people.find((p) => p.user_id === userId)?.name || 'A former member';

/** `sent` is on the server, which now holds `answers`. What was not changed here shows them; what was stays as typed. */
function landed(held: Held, sent: Typed[], answers: ApiReviewForm['answers']): Held {
  if (!held.data) return held;
  const went = byKey(sent);
  const left = changesIn(held).filter(({ key, value }) => !(keyOf(key) in went) || !same(value, went[keyOf(key)].value));
  // An answer given again takes the place of the one from before.
  const earlier = held.data.earlier.filter((a) => !(keyOf(a) in went));
  return {
    ...held,
    data: { ...held.data, answers, earlier },
    typed: byKey(left),
    unsure: held.unsure.filter((key) => !(key in went)),
    // The server took it, so this is the form and the team it has.
    stale: held.stale?.dropped.length ? { ...held.stale, needsReload: false } : null,
  };
}

/** A typed value as an answer to the question as it is asked now; undefined when it is none. */
function refit(value: AnswerValue, was: QuestionBlock, now: QuestionBlock): AnswerValue | undefined {
  if (was.kind !== now.kind || was.asked !== now.asked) return undefined;
  if (isEmpty(value)) return value;
  // A 4 out of 5 is not a 4 out of 100.
  if (now.kind === 'number') return was.min === now.min && was.max === now.max && was.step === now.step ? value : undefined;
  if (now.kind !== 'choice') return value;
  if (Array.isArray(value) !== Boolean(now.multiple)) return undefined;
  const label = (b: QuestionBlock, id: string) => b.options?.find((o) => o.id === id)?.label;
  // The same option under other words is another answer.
  return [value].flat().every((id) => label(now, String(id)) !== undefined && label(now, String(id)) === label(was, String(id)))
    ? value : undefined;
}

/** What was typed, over a fresh read of the form. */
function reloaded(held: Held, data: ApiReviewForm): Held {
  const before = held.data?.form?.blocks ?? NOTHING;
  const after = data.form?.blocks ?? NOTHING;
  const roles = MAY_ANSWER_AS[data.viewer_role];
  const [loaded, fresh] = [held.data?.answers ?? NO_ANSWERS, data.answers].map(toMap);
  const kept: Typed[] = [];
  const dropped: Dropped[] = [];
  changesIn(held).forEach(({ key, value }) => {
    const was = questionIn(before, key.block_id);
    if (!was || !key.role) return;
    // What was cleared here is not what a colleague has written there since.
    const at = keyOf(key);
    if (isEmpty(value) && !held.unsure.includes(at) && !same(fresh[at], loaded[at])) return;
    const now = questionIn(after, key.block_id);
    const there = key.subject_id === null || data.people.some((p) => p.on_team && p.user_id === key.subject_id);
    const fits = now?.answered_by?.includes(key.role) && roles.includes(key.role) && there ? refit(value, was, now) : undefined;
    if (fits !== undefined) kept.push({ key, value: fits });
    else if (!isEmpty(value)) {
      const about = key.subject_id ? `, ${findName(held.data, key.subject_id)}` : '';
      dropped.push({ name: `${nameOf(was)}${about}`, words: answerInWords(was, value) });
    }
  });
  const lost = [...(held.stale?.dropped ?? []), ...dropped];
  return {
    ...held,
    data,
    typed: byKey(kept),
    unsure: [],
    reloading: false,
    as: held.as && roles.includes(held.as) ? held.as : firstRole(data),
    stale: lost.length ? { needsReload: false, dropped: lost } : null,
  };
}

/** Whether a refused save was refused because the form, or the team, is no longer the one on screen. */
async function isOutdated(err: unknown, projectId: string, changes: Typed[]): Promise<boolean> {
  if (!(err instanceof ApiError)) return false;
  if (err.code === 'FORM_VERSION_CHANGED') return true;
  // An answer about someone who has left the team is refused like any other mistake, with every answer sent beside it.
  const about = new Set(changes.flatMap(({ key }) => (key.subject_id ? [key.subject_id] : [])));
  if (err.status !== 400 || !about.size) return false;
  try {
    const { people } = await api.getReviewForm(projectId);
    return [...about].some((id) => !people.some((p) => p.on_team && p.user_id === id));
  } catch {
    return false;
  }
}

/** The class's review form for one team, with its answers, and what the viewer types into it. */
export function useReviewForm(projectId: string | undefined): ReviewFormState {
  const [held, setHeld] = useState<Held | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!projectId) return undefined;
    let current = true;
    const start = (data: ApiReviewForm | null) =>
      current && setHeld({ projectId, data, typed: {}, as: data && firstRole(data), stale: null, unsure: [], reloading: false });
    api.getReviewForm(projectId).then(start, () => start(null));
    return () => {
      current = false;
    };
  }, [projectId, attempt]);

  const mine = held?.projectId === projectId ? held : null;
  const data = mine?.data ?? null;
  const form = data?.form ?? null;
  const blocks = form?.blocks ?? NOTHING;
  const as = mine?.as ?? null;
  const people = (data?.people ?? []).filter((p) => p.on_team).map((p) => ({ user_id: p.user_id, name: p.name || 'A student' }));
  const changes = mine ? changesIn(mine) : [];
  const ofRole = <T,>(entries: [AnswerKey, T][]) =>
    Object.fromEntries(entries.filter(([key]) => as && key.role === as).map(([key, value]) => [keyOf(key), value]));
  const values: AnswerMap = {
    ...ofRole((data?.answers ?? []).map((a) => [a, a.value])),
    ...ofRole(Object.values(mine?.typed ?? {}).map((t) => [t.key, t.value])),
  };
  // A Number is held as its text until that reads as an answer.
  const invalid = changes
    .filter(({ key, value }) => typeof value === 'string' && !isEmpty(value) && questionIn(blocks, key.block_id)?.kind === 'number')
    .map(({ key }) => key);

  /** Changes what is held about this team; an answer that comes after the page moved on changes nothing. */
  const patch = (change: (now: Held) => Held) => setHeld((now) => (now && now.projectId === projectId ? change(now) : now));

  const save = async () => {
    if (!projectId || !form || !changes.length) return;
    if (invalid.length) {
      // The mark is on the paper of the role it was typed as.
      if (!invalid.some((key) => key.role === as)) patch((now) => ({ ...now, as: invalid[0].role }));
      throw new Error(FIX_FIRST);
    }
    for (let at = 0; at < changes.length; at += MOST) {
      const sent = changes.slice(at, at + MOST);
      const answers = sent.map(({ key, value }) => ({
        ...key, value: isEmpty(value) ? null : typeof value === 'string' ? value.trim() : value,
      })) as SaveReviewAnswersInput['answers'];
      try {
        const saved = await api.saveReviewAnswers(projectId, { version: form.version, answers });
        patch((now) => landed(now, sent, saved.answers));
      } catch (err) {
        // With no answer, or a failure on the way back, it may have been saved all the same.
        if (!(err instanceof ApiError) || err.status >= 500) {
          patch((now) => ({ ...now, unsure: [...new Set([...now.unsure, ...sent.map(({ key }) => keyOf(key))])] }));
        }
        if (await isOutdated(err, projectId, sent)) {
          patch((now) => ({ ...now, stale: { needsReload: true, dropped: now.stale?.dropped ?? [] } }));
        }
        throw err;
      }
    }
  };

  const reload = async () => {
    if (!projectId) return;
    patch((now) => ({ ...now, reloading: true }));
    try {
      const fresh = await api.getReviewForm(projectId);
      patch((now) => reloaded(now, fresh));
    } catch (err) {
      patch((now) => ({ ...now, reloading: false }));
      throw err;
    }
  };

  let status: ReviewFormState['status'] = 'loading';
  if (mine) status = !data ? 'error' : form ? 'ready' : 'none';
  return {
    status,
    form,
    viewerRole: data?.viewer_role ?? 'ta',
    as,
    setAs: (role) => patch((now) => ({ ...now, as: role })),
    canAnswer: as !== null && asks(blocks, as),
    values,
    others: (data?.answers ?? NO_ANSWERS).filter((a) => a.role !== as),
    earlier: data?.earlier ?? NO_EARLIER,
    people,
    nameOf: (userId) => findName(data, userId),
    setValue: (key, value) => patch((now) => ({ ...now, typed: { ...now.typed, [keyOf(key)]: { key, value } } })),
    dirty: changes.length > 0,
    invalid,
    missing: missingRequired(blocks, values, people, as ? [as] : []),
    save,
    stale: mine?.stale ?? null,
    reload,
    reloading: mine?.reloading ?? false,
    dismissDropped: () => patch((now) => ({ ...now, stale: now.stale?.needsReload ? { ...now.stale, dropped: [] } : null })),
    retry: () => {
      setHeld(null);
      setAttempt((n) => n + 1);
    },
  };
}
