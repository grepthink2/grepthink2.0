import React, { useCallback, useEffect, useEffectEvent, useRef, useState } from 'react';
import { ChevronDown, X } from 'lucide-react';
import { Popover } from '@components/Popover/Popover';
import { useHeld, usePresence } from '@components/hooks/usePresence';
import { useKeptItems } from '@features/app/hooks/useKeptItems';
import type { MockStudent } from './interestTypes';

interface MultiSelectDropdownProps {
  placeholder: string;
  options: MockStudent[];
  selected: MockStudent[];
  maxItems?: number;
  onSelect: (student: MockStudent) => void;
  onRemove: (studentId: string) => void;
}

interface PillProps {
  student: MockStudent;
  open: boolean;
  /** It joined pills that were already there. */
  added: boolean;
  onLeft: () => void;
  onRemove: () => void;
}

/** One picked classmate: it fades in and out, and its neighbours take their new places at once. */
function Pill({ student, open, added, onLeft, onRemove }: PillProps) {
  const ref = useRef<HTMLSpanElement>(null);
  const { mounted, leaving } = usePresence(open, ref);
  const left = useEffectEvent(onLeft);
  useEffect(() => {
    if (!mounted) left();
  }, [mounted]);
  if (!mounted) return null;
  return (
    <span ref={ref} className={`if-pill${leaving ? ' if-pill--leaving' : added ? ' if-pill--added' : ''}`}>
      {student.name}
      <button type="button" className="if-pill__remove" onClick={onRemove} aria-label={`Remove ${student.name}`}>
        <X size={12} />
      </button>
    </span>
  );
}

const idOf = (student: MockStudent) => student.id;

const MultiSelectDropdown: React.FC<MultiSelectDropdownProps> = ({
  placeholder,
  options,
  selected,
  maxItems,
  onSelect,
  onRemove,
}) => {
  const [query, setQuery] = useState('');
  const [open, setOpen]   = useState(false);

  const close = useCallback(() => {
    setOpen(false);
    setQuery('');
  }, []);

  const selectedIds = new Set(selected.map((s) => s.id));
  const filtered    = options
    .filter((s) => !selectedIds.has(s.id))
    .filter((s) => s.name.toLowerCase().includes(query.toLowerCase()));
  const isAtMax = maxItems !== undefined && selected.length >= maxItems;

  const { kept, drop } = useKeptItems(selected, idOf);

  const isListed = open && !isAtMax;
  const list = filtered.length === 0 ? (
    <div className="if-dropdown-list__empty">No students found</div>
  ) : (
    filtered.map((s) => (
      <button
        key={s.id}
        type="button"
        className="if-dropdown-list__item"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => {
          onSelect(s);
          close();
        }}
      >
        <span className="if-dropdown-list__name">{s.name}</span>
        {s.email && <span className="if-dropdown-list__sub">{s.email}</span>}
      </button>
    ))
  );
  // The list leaves with what it showed: a pick empties the search, and takes its classmate off the list.
  const listed = useHeld(isListed ? list : null);

  return (
    <div className="if-multiselect">
      {kept.length > 0 && (
        <div className="if-pills">
          {kept.map(({ id, item, open: isOn, added }) => (
            <Pill key={id} student={item} open={isOn} added={added} onLeft={() => drop(id)} onRemove={() => onRemove(id)} />
          ))}
        </div>
      )}

      <div className="if-picker">
        <Popover
          open={isListed}
          onClose={close}
          padded={false}
          className="if-dropdown-list"
          anchor={(
            <div
              className={`if-slot__trigger${isAtMax ? ' if-slot__trigger--disabled' : ''}`}
              onClick={() => { if (!isAtMax) setOpen(true); }}
            >
              <input
                type="text"
                className="if-slot__search"
                placeholder={isAtMax ? `Max ${maxItems} selected` : placeholder}
                value={query}
                disabled={isAtMax}
                onChange={(e) => { setQuery(e.target.value); setOpen(true); }}
                onFocus={() => { if (!isAtMax) setOpen(true); }}
              />
              <ChevronDown size={15} className={`if-chevron${isListed ? ' if-chevron--open' : ''}`} />
            </div>
          )}
        >
          {listed}
        </Popover>
      </div>
    </div>
  );
};

export default MultiSelectDropdown;
