/** A custom assignment's form as a student fills it in: their places, what is typed over each, and submitting one. */
import { useEffect, useRef, useState } from 'react';
import {
  api, type ApiAssignmentForm, type ApiFormMissingAnswer, type ApiFormPlace, type ApiPublishedForm, type SubmitAssignmentFormInput,
} from '@/lib/api';
import { ApiError } from '@/lib/api/client';
import { answerInWords, isEmpty, keyOf, missingRequired, questionIn, refit, sameAnswer, toMap } from '../model/answers';
import { isQuestion, nameOf } from '../model/blocks';
import { LIMITS } from '../model/limits';
import type { AnswerKey, AnswerMap, AnswerValue, Block, Person } from '../model/types';
import { reasonOf } from './formDraftStore';
import type { Dropped, Stale } from './useReviewForm';

export interface FormFillState {
  status: 'loading' | 'ready' | 'error';
  /** Why it could not be read. */
  error: string | null;
  /** Loads again after a failure. */
  retry: () => void;
  form: ApiPublishedForm | null;
  window: ApiAssignmentForm['window'] | null;
  /** A student of the class, whatever the time. */
  canSubmit: boolean;
  places: ApiFormPlace[];
  place: ApiFormPlace | null;
  /** Goes to another place. What was typed in this one is let go of. */
  choose: (projectId: string | null) => void;
  /** The place's answers as they are on screen, by `keyOf()`. */
  values: AnswerMap;
  setValue: (key: AnswerKey, value: AnswerValue) => void;
  /** Something typed is not submitted. */
  dirty: boolean;
  /** Typed, and not an answer: a Number that does not read, a text that is too long. */
  invalid: AnswerKey[];
  /** Required answers still empty, once a submit has asked for them. */
  missing: AnswerKey[];
  /** Counts the submits held back by a marked answer. */
  heldBack: number;
  /** Sends every answer of the place. True once it is submitted. */
  submit: () => Promise<boolean>;
  submitting: boolean;
  /** Why the last submit was refused. */
  failure: string | null;
  stale: Stale | null;
  /** It is stale because someone else on the team has submitted it since it was read. */
  overtaken: boolean;
  /** Reads the form again and puts back what was typed, where it still fits. It rejects when it cannot be read. */
  reload: () => Promise<void>;
  reloading: boolean;
  dismissDropped: () => void;
}

interface Typed {
  key: AnswerKey;
  value: AnswerValue;
}

interface Held {
  assignmentId: string;
  data: ApiAssignmentForm | null;
  error: string | null;
  /** The place's team. */
  projectId: string | null;
  /** What was typed in the place since it was read, by `keyOf()`. */
  typed: Record<string, Typed>;
  /** A submit has asked for the required answers. */
  asked: boolean;
  /** Answers the server says are missing, until they are changed. */
  refused: AnswerKey[];
  heldBack: number;
  submitting: boolean;
  failure: string | null;
  stale: Stale | null;
  overtaken: boolean;
  reloading: boolean;
}

const NOTHING: Block[] = [];
const NO_PLACES: ApiFormPlace[] = [];
const NOBODY: Person[] = [];

const placeIn = (data: ApiAssignmentForm | null, projectId: string | null) =>
  data?.places.find((p) => p.project_id === projectId) ?? null;

/** When the place was last submitted. The API writes one instant in more than one way, so it is compared as a number. */
const instantOf = (place: ApiFormPlace) => (place.updated_at ? Date.parse(place.updated_at) : null);

/** The place the row was for, else the first that is not submitted, else the first. */
function firstPlace({ places }: ApiAssignmentForm, wanted?: string): string | null {
  const place = places.find((p) => p.project_id === wanted) ?? places.find((p) => !p.submitted_at) ?? places[0];
  return place?.project_id ?? null;
}

const start = (assignmentId: string, data: ApiAssignmentForm | null, error: string | null, wanted?: string): Held => ({
  assignmentId, data, error, projectId: data && firstPlace(data, wanted), typed: {}, asked: false, refused: [], heldBack: 0,
  submitting: false, failure: null, stale: null, overtaken: false, reloading: false,
});

/** What a reload could not put back stays on screen, to copy, until the reader dismisses it. */
const stillDropped = ({ stale }: Held): Stale | null => (stale?.dropped.length ? { needsReload: false, dropped: stale.dropped } : null);

/** What was typed that differs from what the place holds. */
function changesIn({ data, projectId, typed }: Held): Typed[] {
  const saved = toMap(placeIn(data, projectId)?.answers ?? []);
  return Object.values(typed).filter(({ key, value }) => !sameAnswer(value, saved[keyOf(key)]));
}

function isInvalid(blocks: Block[], { key, value }: Typed): boolean {
  if (typeof value !== 'string' || isEmpty(value)) return false;
  switch (questionIn(blocks, key.block_id)?.kind) {
    case 'number': // held as its text until that reads as an answer
      return true;
    case 'short_answer':
      return value.length > LIMITS.short;
    case 'long_answer':
      return value.length > LIMITS.long;
    default:
      return false;
  }
}

/** Every answer of the place that says something, in the form's order. */
function answersOf(blocks: Block[], people: Person[], values: AnswerMap): SubmitAssignmentFormInput['answers'] {
  return blocks.filter(isQuestion).flatMap((b) =>
    (b.asked === 'once' ? [null] : people.map((p) => p.user_id)).flatMap((subject_id) => {
      const value = values[keyOf({ block_id: b.id, role: null, subject_id })];
      return isEmpty(value) ? [] : [{ block_id: b.id, subject_id, value: typeof value === 'string' ? value.trim() : value }];
    }));
}

/** What was typed, over a fresh read of the form. */
function reloaded(held: Held, data: ApiAssignmentForm): Held {
  const before = placeIn(held.data, held.projectId);
  // Someone who was on no team has joined one: what they typed is for their new place.
  const after = placeIn(data, held.projectId) ?? (held.projectId === null ? placeIn(data, firstPlace(data)) : null);
  const [loaded, fresh] = [before, after].map((p) => toMap(p?.answers ?? []));
  const kept: Record<string, Typed> = {};
  const dropped: Dropped[] = [];
  changesIn(held).forEach(({ key, value }) => {
    const at = keyOf(key);
    // What was cleared here is not what a teammate has written there since.
    if (isEmpty(value) && !sameAnswer(fresh[at], loaded[at])) return;
    const was = questionIn(held.data?.form.blocks ?? NOTHING, key.block_id);
    const now = questionIn(data.form.blocks, key.block_id);
    if (!was) return;
    const there = after && (key.subject_id === null || after.people.some((p) => p.user_id === key.subject_id));
    const fits = now && there ? refit(value, was, now) : undefined;
    if (fits !== undefined) kept[at] = { key, value: fits };
    else if (!isEmpty(value)) {
      const about = before?.people.find((p) => p.user_id === key.subject_id)?.name;
      dropped.push({ name: [nameOf(was), about].filter(Boolean).join(', '), words: answerInWords(was, value) });
    }
  });
  const lost = [...(held.stale?.dropped ?? []), ...dropped];
  return {
    ...held,
    data,
    projectId: after ? after.project_id : firstPlace(data),
    typed: kept,
    asked: false,
    refused: [],
    failure: null,
    reloading: false,
    overtaken: false,
    stale: lost.length ? { needsReload: false, dropped: lost } : null,
  };
}

const missingFrom = (err: unknown): ApiFormMissingAnswer[] =>
  (err instanceof ApiError && err.status === 422 && Array.isArray(err.detail) ? (err.detail as Partial<ApiFormMissingAnswer>[]) : [])
    .filter((d): d is ApiFormMissingAnswer => typeof d?.block_id === 'string');

/** Whether a submit was refused because the form, or the team, is no longer the one on screen. */
async function isOutdated(err: unknown, assignmentId: string, place: ApiFormPlace): Promise<boolean> {
  if (!(err instanceof ApiError)) return false;
  if (err.code === 'FORM_VERSION_CHANGED') return true;
  if (![400, 403, 422].includes(err.status)) return false;
  // An answer about someone who has left the team, or none about someone who joined, is refused like any other mistake.
  const ids = (p: ApiFormPlace) => p.people.map((person) => person.user_id).sort().join();
  try {
    const now = placeIn(await api.getAssignmentForm(assignmentId), place.project_id);
    return !now || ids(now) !== ids(place);
  } catch {
    return false;
  }
}

/** The form of one custom assignment, and what the reader types into it. `wanted` is the team of the row that was opened. */
export function useFormFill(assignmentId: string, wanted?: string): FormFillState {
  const [held, setHeld] = useState<Held | null>(null);
  const [attempt, setAttempt] = useState(0);
  // Two presses in one frame are one submit.
  const sending = useRef(false);

  useEffect(() => {
    let current = true;
    api.getAssignmentForm(assignmentId).then(
      (data) => current && setHeld(start(assignmentId, data, null, wanted)),
      (err: unknown) => current && setHeld(start(assignmentId, null, reasonOf(err))),
    );
    return () => {
      current = false;
    };
  }, [assignmentId, wanted, attempt]);

  const mine = held?.assignmentId === assignmentId ? held : null;
  const data = mine?.data ?? null;
  const place = placeIn(data, mine?.projectId ?? null);
  const people = place?.people ?? NOBODY;
  const blocks = data?.form.blocks ?? NOTHING;
  const changes = mine ? changesIn(mine) : [];
  const values: AnswerMap = {
    ...toMap(place?.answers ?? []),
    ...Object.fromEntries(Object.values(mine?.typed ?? {}).map((t) => [keyOf(t.key), t.value])),
  };
  const invalid = changes.filter((t) => isInvalid(blocks, t)).map((t) => t.key);
  const wrong = new Set(invalid.map(keyOf));
  const empty = missingRequired(blocks, values, people, null).filter((k) => !wrong.has(keyOf(k)));

  /** Changes what is held about this assignment; an answer that comes after the page moved on changes nothing. */
  const patch = (change: (now: Held) => Partial<Held>) =>
    setHeld((now) => (now && now.assignmentId === assignmentId ? { ...now, ...change(now) } : now));

  const submit = async () => {
    if (!data?.can_submit || !place || sending.current) return false;
    if (invalid.length || empty.length) {
      patch((now) => ({ asked: true, failure: null, heldBack: now.heldBack + 1 }));
      return false;
    }
    sending.current = true;
    patch(() => ({ submitting: true, failure: null }));
    try {
      if (data.form.filled_in_by === 'team') {
        // A submit replaces the whole place, so one over a page read earlier would delete what a teammate has written since.
        const now = placeIn(await api.getAssignmentForm(assignmentId), place.project_id);
        if (now && instantOf(now) !== instantOf(place)) {
          patch((h) => ({ submitting: false, overtaken: true, stale: { needsReload: true, dropped: h.stale?.dropped ?? [] } }));
          return false;
        }
      }
      const saved = await api.submitAssignmentForm(assignmentId, {
        project_id: place.project_id, version: data.form.version, answers: answersOf(blocks, people, values),
      });
      patch((now) => ({
        data: now.data && { ...now.data, places: now.data.places.map((p) => (p.project_id === saved.project_id ? saved : p)) },
        typed: {}, asked: false, refused: [], stale: stillDropped(now), submitting: false,
      }));
      return true;
    } catch (err) {
      const refused = missingFrom(err)
        .map(({ block_id, subject_id }): AnswerKey => ({ block_id, role: null, subject_id }))
        .filter((k) => questionIn(blocks, k.block_id) && (k.subject_id === null || people.some((p) => p.user_id === k.subject_id)));
      if (refused.length) {
        patch((now) => ({ submitting: false, refused, heldBack: now.heldBack + 1 }));
      } else if (await isOutdated(err, assignmentId, place)) {
        patch((now) => ({ submitting: false, stale: { needsReload: true, dropped: now.stale?.dropped ?? [] } }));
      } else {
        patch(() => ({ submitting: false, failure: reasonOf(err) }));
      }
      return false;
    } finally {
      sending.current = false;
    }
  };

  const reload = async () => {
    patch(() => ({ reloading: true }));
    try {
      const fresh = await api.getAssignmentForm(assignmentId);
      patch((now) => reloaded(now, fresh));
    } catch (err) {
      patch(() => ({ reloading: false }));
      throw err;
    }
  };

  return {
    status: !mine ? 'loading' : data ? 'ready' : 'error',
    error: mine?.error ?? null,
    retry: () => {
      setHeld(null);
      setAttempt((n) => n + 1);
    },
    form: data?.form ?? null,
    window: data?.window ?? null,
    canSubmit: data?.can_submit ?? false,
    places: data?.places ?? NO_PLACES,
    place,
    choose: (projectId) => patch((now) => ({
      projectId, typed: {}, asked: false, refused: [], failure: null, stale: stillDropped(now), overtaken: false,
    })),
    values,
    setValue: (key, value) => patch((now) => ({
      typed: { ...now.typed, [keyOf(key)]: { key, value } },
      refused: now.refused.filter((k) => keyOf(k) !== keyOf(key)),
    })),
    dirty: changes.length > 0,
    invalid,
    missing: [...(mine?.asked ? empty : []), ...(mine?.refused ?? [])],
    heldBack: mine?.heldBack ?? 0,
    submit,
    submitting: mine?.submitting ?? false,
    failure: mine?.failure ?? null,
    stale: mine?.stale ?? null,
    overtaken: mine?.overtaken ?? false,
    reload,
    reloading: mine?.reloading ?? false,
    dismissDropped: () => patch((now) => ({ stale: now.stale?.needsReload ? { ...now.stale, dropped: [] } : null })),
  };
}
