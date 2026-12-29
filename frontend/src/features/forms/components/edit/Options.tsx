import { useLayoutEffect, useRef } from 'react';
import { Plus, X } from 'lucide-react';
import { Button } from '@components/Button/Button';
import { IconButton } from '@components/IconButton/IconButton';
import { Input } from '@components/Input/Input';
import { OrderControls } from '@components/OrderControls/OrderControls';
import { SegmentedControl } from '@components/SegmentedControl/SegmentedControl';
import { newId } from '../../model/blocks';
import { LIMITS } from '../../model/limits';
import type { Option } from '../../model/types';
import { optionErrors } from '../../model/validate';
import { FieldError } from '../read/FieldError';

export interface OptionsProps {
  options: Option[];
  multiple: boolean;
  onChange: (patch: { options?: Option[]; multiple?: boolean }) => void;
  showErrors: boolean;
}

/** A Choice's options: their words, their order, and whether one or several may be picked. */
export function Options({ options, multiple, onChange, showErrors }: OptionsProps) {
  const root = useRef<HTMLDivElement>(null);
  // What takes focus once the change is on the page: an option just added, a button that moved with its row.
  const next = useRef<string | null>(null);
  useLayoutEffect(() => {
    if (!next.current) return;
    root.current?.querySelector<HTMLElement>(next.current)?.focus();
    next.current = null;
  });
  const wrong = showErrors ? optionErrors(options) : null;
  const full = options.length >= LIMITS.optionsMax;

  const add = (at: number) => {
    const option = { id: newId(), label: '' };
    next.current = `[data-option-id="${option.id}"] input`;
    onChange({ options: [...options.slice(0, at), option, ...options.slice(at)] });
  };
  const remove = (at: number) => {
    const beside = options[at + 1] ?? options[at - 1];
    next.current = beside ? `[data-option-id="${beside.id}"] input` : '[data-add-option]';
    onChange({ options: options.filter((_, i) => i !== at) });
  };
  const move = (at: number, direction: 'up' | 'down') => {
    const to = at + (direction === 'up' ? -1 : 1);
    const moved = [...options];
    [moved[at], moved[to]] = [moved[to], moved[at]];
    next.current = `[data-option-id="${options[at].id}"] [data-direction="${direction}"]`;
    onChange({ options: moved });
  };

  return (
    <div ref={root} className="fb-options">
      <div className="fb-options__head">
        <span className="fb-label">Options</span>
        <SegmentedControl
          size="sm"
          ariaLabel="How many may be picked"
          value={multiple ? 'several' : 'one'}
          onChange={(v) => onChange({ multiple: v === 'several' })}
          options={[{ value: 'one', label: 'Pick one' }, { value: 'several', label: 'Pick several' }]}
        />
      </div>
      <ol>
        {options.map((o, i) => {
          const name = o.label.trim() || `option ${i + 1}`;
          return (
            <li key={o.id} data-option-id={o.id}>
              <OrderControls inline name={name} first={i === 0} last={i === options.length - 1} onMove={(d) => move(i, d)} />
              <Input
                label={`Option ${i + 1}`}
                hideLabel
                value={o.label}
                maxLength={LIMITS.option}
                placeholder={`Option ${i + 1}`}
                error={wrong?.at === o.id ? wrong.message : undefined}
                onChange={(e) => onChange({ options: options.map((x) => (x.id === o.id ? { ...x, label: e.target.value } : x)) })}
                onKeyDown={(e) => {
                  if (e.key !== 'Enter' || e.nativeEvent.isComposing) return;
                  e.preventDefault();
                  if (!full) add(i + 1);
                }}
              />
              <IconButton size="sm" ariaLabel={`Remove ${name}`} tooltip="Remove" onClick={() => remove(i)}><X size={14} aria-hidden="true" /></IconButton>
            </li>
          );
        })}
      </ol>
      {wrong && !wrong.at ? <FieldError>{wrong.message}</FieldError> : null}
      <Button data-add-option size="sm" variant="ghost" iconLeft={<Plus size={14} aria-hidden="true" />} disabled={full} onClick={() => add(options.length)}>
        {full ? `${LIMITS.optionsMax} options is the most` : 'Add an option'}
      </Button>
    </div>
  );
}
