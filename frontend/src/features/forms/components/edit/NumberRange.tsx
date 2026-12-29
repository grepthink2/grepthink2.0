import { useState } from 'react';
import { Input } from '@components/Input/Input';
import { Select } from '@components/Select/Select';
import { range } from '../../model/blocks';
import { LIMITS } from '../../model/limits';
import type { QuestionBlock } from '../../model/types';
import { FieldError } from '../read/FieldError';

/** The furthest a range may reach: the server refuses a draft past it. */
const FURTHEST = 1_000_000;
const TOO_FAR = 'Between -1,000,000 and 1,000,000';

function read(text: string): number | null {
  const n = Number(text.trim().replace(',', '.'));
  return text.trim() && Number.isFinite(n) && Math.abs(n) <= FURTHEST ? n : null;
}

/** A number as it is typed ("-", "1."), given on once it reads as one and as null until then. */
function NumberInput({ label, value, onChange }: { label: string; value: number | null | undefined; onChange: (n: number | null) => void }) {
  const [typed, setTyped] = useState('');
  // The text stands while it says what the block holds; a change from elsewhere replaces it.
  const text = read(typed) === (value ?? null) ? typed : String(value ?? '');
  const far = Math.abs(Number(text.trim().replace(',', '.'))) > FURTHEST;
  return (
    <Input
      label={label}
      value={text}
      error={far ? TOO_FAR : undefined}
      onChange={(e) => {
        setTyped(e.target.value);
        onChange(read(e.target.value));
      }}
    />
  );
}

export interface NumberRangeProps {
  block: QuestionBlock;
  onChange: (patch: Partial<Pick<QuestionBlock, 'min' | 'max' | 'step' | 'unit'>>) => void;
  error?: string;
}

/** A Number's range, steps and unit, and how they read. */
export function NumberRange({ block, onChange, error }: NumberRangeProps) {
  return (
    <div>
      <div className="fb-range">
        <NumberInput label="Lowest" value={block.min} onChange={(min) => onChange({ min })} />
        <NumberInput label="Highest" value={block.max} onChange={(max) => onChange({ max })} />
        <Select
          label="In steps of"
          value={String(block.step)}
          options={LIMITS.steps.map((n) => ({ value: String(n), label: String(n) }))}
          onChange={(e) => onChange({ step: LIMITS.steps.find((n) => String(n) === e.target.value) })}
        />
        <Input label="Unit" optional value={block.unit ?? ''} maxLength={LIMITS.unit} placeholder="h, %" onChange={(e) => onChange({ unit: e.target.value })} />
      </div>
      {error ? <FieldError>{error}</FieldError> : <p className="fb-hint">Reads as “{range(block)}”.</p>}
    </div>
  );
}
