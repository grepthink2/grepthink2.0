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
