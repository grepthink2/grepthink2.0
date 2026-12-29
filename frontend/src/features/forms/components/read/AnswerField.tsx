import { useState } from 'react';
import { isEmpty, keyOf, numberProblem, parseNumber } from '../../model/answers';
import type { AnswerErrors, AnswerKey, AnswerMap, AnswerValue, QuestionBlock } from '../../model/types';
import { OneInput } from './OneInput';

export type OnAnswer = (key: AnswerKey, value: AnswerValue) => void;

interface AnswerFieldProps {
  block: QuestionBlock;
  answerKey: AnswerKey;
  label: string;
  hideLabel?: boolean;
  compact?: boolean;
  values: AnswerMap;
  onChange?: OnAnswer;
  disabled?: boolean;
  anyLength?: boolean;
  errors: AnswerErrors;
}

/**
 * The input of one answer. It reports a Number as a number once its text reads as one, and as the text until
 * then; an emptied input is null.
 */
export function AnswerField({
  block, answerKey, label, hideLabel, compact, values, onChange, disabled, anyLength, errors,
}: AnswerFieldProps) {
  const key = keyOf(answerKey);
  const value = values[key] ?? null;
  // "4." and "4.0" are both 4 to whoever holds the answer: what was typed is kept here, or "4.3" could not be typed.
  const [typed, setTyped] = useState('');
  const isNumber = block.kind === 'number';
  let shown = typeof value === 'number' ? String(value) : value ?? '';
  if (isNumber && typeof value === 'number' && parseNumber(typed, block) === value) shown = typed;

  const report = (next: string | string[]) => {
    if (!isNumber || Array.isArray(next)) {
      onChange?.(answerKey, next.length ? next : null);
      return;
    }
    setTyped(next);
    onChange?.(answerKey, isEmpty(next) ? null : parseNumber(next, block) ?? next);
  };
  const unread = isNumber && typeof shown === 'string' ? numberProblem(shown, block) : null;
  return (
    <OneInput
      block={block}
      label={label}
      hideLabel={hideLabel}
      compact={compact}
      value={shown}
      onChange={onChange ? report : undefined}
      disabled={disabled}
      anyLength={anyLength}
      invalid={unread ?? errors[key]}
    />
  );
}
