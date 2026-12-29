/** Answers: what each is to, and what it may hold. */
import { formatNumber, isQuestion, range } from './blocks';
import type { Answer, AnswerKey, AnswerMap, AnswerValue, Block, Person, QuestionBlock, Role } from './types';

export const keyOf = (k: AnswerKey): string => `${k.block_id}|${k.role ?? ''}|${k.subject_id ?? ''}`;

export const toMap = (answers: Answer[]): AnswerMap => Object.fromEntries(answers.map((a) => [keyOf(a), a.value]));

export const isEmpty = (v: AnswerValue | undefined): boolean =>
  v === null || v === undefined || (typeof v === 'string' ? !v.trim() : Array.isArray(v) && !v.length);

type NumberProblem = 'text' | 'range' | 'step';

/** The number a text says, or what keeps it from being an answer. A side the draft has not set does not limit it. */
function readNumber(text: string, b: QuestionBlock): number | NumberProblem {
  const typed = text.trim();
  // Plain digits only: Number() would also read "1e3", "0x10" and "".
  if (!/^-?(?:\d+\.?\d*|\.\d+)$/.test(typed)) return 'text';
  const n = Number(typed);
  if (n < (b.min ?? -Infinity) || n > (b.max ?? Infinity)) return 'range';
  const steps = (n - (b.min ?? 0)) / (b.step ?? 1);
  return Math.abs(steps - Math.round(steps)) < 1e-6 ? n : 'step';
}

/** The number typed, or null when it is not one, is out of range or is off the step. */
export function parseNumber(text: string, b: QuestionBlock): number | null {
  const read = readNumber(text, b);
  return typeof read === 'number' ? read : null;
}

/** What to say about a text that is no answer to a Number; null for one that is, or for none. */
export function numberProblem(text: string, b: QuestionBlock): string | null {
  if (!text.trim()) return null;
  const read = readNumber(text, b);
  if (typeof read === 'number') return null;
  return read === 'step' ? `Use steps of ${b.step ?? 1}` : `Use ${range(b)}`;
}

/** A saved answer in words: "4.3", "12 h", "Yes, Partly". */
export function answerInWords(b: QuestionBlock, value: AnswerValue): string {
  if (typeof value === 'number') return `${formatNumber(value, b.step)}${b.unit ? ` ${b.unit}` : ''}`;
  if (b.kind === 'choice') {
    const picked = Array.isArray(value) ? value : [value];
    return picked.map((id) => b.options?.find((o) => o.id === id)?.label ?? id).filter(Boolean).join(', ');
  }
  return Array.isArray(value) ? value.join(', ') : value ?? '';
}

/** The roles that answer a question: one nobody is named for (an assignment's) is answered by its respondent, null. */
export const answerers = (b: QuestionBlock): (Role | null)[] => (b.answered_by?.length ? b.answered_by : [null]);

/** The same, of those the viewer types as (`roles`); every one when that is not given. */
export const answerersAmong = (b: QuestionBlock, roles: Role[] | null | undefined): (Role | null)[] =>
  answerers(b).filter((r) => !roles || r === null || roles.includes(r));

/** The required answers still empty (or, for a Number, not a number yet), for the roles given (null on an assignment), one for each person where asked so. */
export function missingRequired(blocks: Block[], values: AnswerMap, people: Person[], roles: Role[] | null): AnswerKey[] {
  return blocks.filter(isQuestion).filter((b) => b.required).flatMap((b) => {
    const subjects = b.asked === 'once' ? [null] : people.map((p) => p.user_id);
    const by = roles ? answerersAmong(b, roles) : [null];
    return subjects.flatMap((subject_id) => by.map((role) => ({ block_id: b.id, role, subject_id })))
      .filter((k) => {
        const value = values[keyOf(k)];
        return isEmpty(value) || (b.kind === 'number' && typeof value === 'string' && parseNumber(value, b) === null);
      });
  });
}

/** Whether two values would be saved the same. */
export function sameAnswer(a: AnswerValue | undefined, b: AnswerValue | undefined): boolean {
  if (isEmpty(a) && isEmpty(b)) return true;
  if (typeof a === 'string' && typeof b === 'string') return a.trim() === b.trim();
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((id) => b.includes(id));
  return a === b;
}

export const questionIn = (blocks: Block[], id: string): QuestionBlock | undefined => blocks.filter(isQuestion).find((b) => b.id === id);

/** A typed value as an answer to the question as it is asked now; undefined when it is none. */
export function refit(value: AnswerValue, was: QuestionBlock, now: QuestionBlock): AnswerValue | undefined {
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
