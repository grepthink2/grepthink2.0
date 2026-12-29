/** What stops a form from being published. The server refuses the same things in the same words. */
import { isQuestion } from './blocks';
import { LIMITS } from './limits';
import messages from './messages.json';
import type { Block, Option } from './types';

export type ErrorField =
  | 'title' | 'question' | 'range' | 'options' | 'body_md' | 'guidelines_md' | 'team_note_md' | 'intro_md';

export interface PublishError {
  /** Null for the form as a whole. */
  block_id: string | null;
  field: ErrorField | 'form';
  message: string;
}

/** Whether a Markdown link leads anywhere but to an http(s) address. */
export const badLink = (md: string): boolean =>
  [...md.matchAll(/\[[^\]]*\]\(([^)]*)\)/g)].some((m) => !/^https?:\/\//i.test(m[1].trim()));

/** What is wrong with a Choice's options; `at` is the option that repeats another. */
export function optionErrors(options: Option[]): { message: string; at?: string } | null {
  const seen = options.map((o) => o.label.trim().toLowerCase());
  if (seen.filter(Boolean).length < LIMITS.optionsMin) return { message: messages.options_few };
  const same = seen.findIndex((label, i) => label && seen.indexOf(label) !== i);
  return same >= 0 ? { message: messages.options_same, at: options[same].id } : null;
}

export function errorsOf(b: Block): Partial<Record<ErrorField, string>> {
  const errors: Partial<Record<ErrorField, string>> = {};
  const markdown = (field: 'body_md' | 'guidelines_md' | 'team_note_md' | 'intro_md', md = '') => {
    if (badLink(md)) errors[field] = messages.link;
    else if (md.length > LIMITS.markdown) errors[field] = messages.markdown_long;
  };
  if (b.kind === 'section') {
    if (!b.title.trim()) errors.title = messages.title_empty;
    markdown('intro_md', b.intro_md);
  } else if (b.kind === 'text') {
    if (!b.body_md.trim()) errors.body_md = messages.text_empty;
    markdown('body_md', b.body_md);
  } else if (isQuestion(b)) {
    if (!b.question.trim()) errors.question = messages.question_empty;
    else if (b.question.length > LIMITS.question) errors.question = messages.question_long;
    // An emptied side is null, which Number() would read as 0.
    if (b.kind === 'number' && (b.min === null || b.max === null || !(Number(b.min) < Number(b.max)))) errors.range = messages.range;
    if (b.kind === 'choice') {
      const wrong = optionErrors(b.options ?? []);
      if (wrong) errors.options = wrong.message;
    }
    markdown('guidelines_md', b.guidelines_md);
    markdown('team_note_md', b.team_note_md);
  }
  return errors;
}

export const firstError = (b: Block): string | undefined => Object.values(errorsOf(b))[0];

/** Everything that stops a publish, in the form's order. */
export function publishErrors(blocks: Block[]): PublishError[] {
  const errors: PublishError[] = blocks.flatMap((b) =>
    (Object.entries(errorsOf(b)) as [ErrorField, string][]).map(([field, message]) => ({ block_id: b.id, field, message })));
  if (!blocks.some(isQuestion)) errors.push({ block_id: null, field: 'form', message: messages.no_question });
  return errors;
}
