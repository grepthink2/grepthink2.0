import { useId } from 'react';
import { Checkbox } from '@components/Checkbox/Checkbox';
import { Input } from '@components/Input/Input';
import { RadioGroup } from '@components/RadioGroup/RadioGroup';
import { Textarea } from '@components/Textarea/Textarea';
import { range } from '../../model/blocks';
import { LIMITS } from '../../model/limits';
import type { QuestionBlock } from '../../model/types';
import { FieldError } from './FieldError';
import './read.scss';

export interface OneInputProps {
  block: QuestionBlock;
  /** The input's name. */
  label: string;
  /** Keeps the label for screen readers. @default false */
  hideLabel?: boolean;
  /** For a table's cell or a person's row. @default false */
  compact?: boolean;
  /** The text typed (a Number's too), the id of the option picked, or the ids of several. */
  value?: string | string[];
  /** Without it the input is inert: the editor draws a block at rest with it. */
  onChange?: (value: string | string[]) => void;
  disabled?: boolean;
  /** The text may be of any length: it is not stored as an answer. @default false */
  anyLength?: boolean;
  /** Marks the input; a string says why. */
  invalid?: boolean | string;
}

/** One input of the block's kind. A draft's block may have no options yet, or a value of another kind. */
export function OneInput({
  block, label, hideLabel = false, compact = false, value, onChange, disabled = false, anyLength = false, invalid = false,
}: OneInputProps) {
  const errorId = useId();
  const text = typeof value === 'string' ? value : '';
  const why = typeof invalid === 'string' ? invalid : undefined;
  const error = why ?? (invalid ? 'Check this answer' : undefined);
  const field = {
    label, hideLabel, disabled, error, value: text, 'aria-required': block.required || undefined,
    onChange: (e: { target: { value: string } }) => onChange?.(e.target.value),
  };

  let input;
  if (block.kind === 'short_answer') {
    input = <Input {...field} compact={compact} placeholder={block.placeholder} maxLength={anyLength ? undefined : LIMITS.short} />;
  } else if (block.kind === 'long_answer') {
    input = (
      <Textarea
        {...field}
        rows={compact ? 2 : 3}
        placeholder={block.placeholder}
        maxLength={anyLength ? undefined : LIMITS.long}
        showCount={!anyLength && text.length >= LIMITS.long * 0.8}
      />
    );
  } else if (block.kind === 'number') {
    input = (
      <Input
        {...field}
        compact={compact}
        className="fb-number"
        // A phone's decimal keypad has no minus sign.
        inputMode={(block.min ?? 0) < 0 ? undefined : 'decimal'}
        autoComplete="off"
        suffix={block.unit || undefined}
        placeholder={compact ? undefined : range({ ...block, unit: '' })}
      />
    );
  } else {
    const options = block.options ?? [];
    const describedBy = error ? errorId : undefined;
    if (block.multiple) {
      const picked = Array.isArray(value) ? value : [];
      const toggle = (id: string) => onChange?.(picked.includes(id) ? picked.filter((x) => x !== id) : [...picked, id]);
      input = (
        <div role="group" aria-label={label} aria-describedby={describedBy} className="fb-checks">
          {hideLabel ? null : <span className="fb-label" aria-hidden="true">{label}</span>}
          {options.map((o) => (
            <Checkbox
              key={o.id}
              label={o.label || 'Empty option'}
              checked={picked.includes(o.id)}
              disabled={disabled}
              onChange={() => toggle(o.id)}
            />
          ))}
        </div>
      );
    } else {
      input = (
        <RadioGroup
          legend={hideLabel ? undefined : label}
          ariaLabel={label}
          aria-describedby={describedBy}
          options={options.map((o) => ({ value: o.id, label: o.label || 'Empty option' }))}
          value={text}
          disabled={disabled}
          onChange={onChange}
        />
      );
    }
    input = <>{input}{error ? <FieldError id={errorId}>{error}</FieldError> : null}</>;
  }
  return <div className="fb-input" inert={!onChange}>{input}</div>;
}
