/** A dropdown whose list can be searched: the viewer's Team, TSR and Member menus. */
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { ChevronDown, Search } from 'lucide-react';
import { Popover } from '@/components/Popover/Popover';
import { touchScreen } from '@/lib/touchScreen';
import './SearchDropdown.scss';

export interface DropdownOption {
  id: string;
  name: string;
  /** A second line, searched too. */
  sub?: string;
}

interface SearchDropdownProps {
  /** Names the menu; the trigger reads "Team: Atlas". */
  label: string;
  options: readonly DropdownOption[];
  value: string;
  onChange: (id: string) => void;
  /** The chosen name when it may not be among `options` (a filter can leave it out). */
  valueName?: string;
  /** In the trigger while nothing is chosen. */
  placeholder?: string;
  disabled?: boolean;
  /** Leaves the search field out, for a short list. The arrow keys work as with it. */
  searchable?: boolean;
  /** Between the search field and the list: a filter chip. */
  filter?: ReactNode;
  /** Above the list: that something is still loading, or failed. */
  message?: ReactNode;
  /** In place of the list when there are no options at all. @default "No results" */
  emptyText?: string;
  onOpen?: () => void;
}

export function SearchDropdown({
  label, options, value, onChange, valueName, placeholder = '', disabled = false, searchable = true, filter, message,
  emptyText = 'No results', onOpen,
}: SearchDropdownProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [highlighted, setHighlighted] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const listId = useId();
  const optionId = (index: number) => `${listId}-${index}`;

  const name = valueName ?? options.find((o) => o.id === value)?.name;
  const results = useMemo(() => {
    const wanted = query.trim().toLowerCase();
    if (!wanted) return options;
    return options.filter((o) => o.name.toLowerCase().includes(wanted) || (o.sub ?? '').toLowerCase().includes(wanted));
  }, [options, query]);

  // Keep the highlight on a row that exists when the results shrink.
  const last = Math.max(results.length - 1, 0);
  if (highlighted > last) setHighlighted(last);

  useEffect(() => {
    if (!open) return;
    listRef.current?.querySelector(`[data-index="${highlighted}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [highlighted, open]);

  // The keys belong to the search field, or to the list where there is none, and on a touch screen, where the search
  // would bring up the keyboard over the options.
  useEffect(() => {
    if (open) ((touchScreen() ? null : searchRef.current) ?? listRef.current)?.focus();
  }, [open]);

  const toggle = () => {
    if (open) {
      setOpen(false);
      return;
    }
    setOpen(true);
    setQuery('');
    setHighlighted(Math.max(options.findIndex((o) => o.id === value), 0));
    onOpen?.();
  };
  /** The focus goes back to where it came from. After a press outside, the browser then moves it to what was pressed. */
  const close = () => {
    setOpen(false);
    triggerRef.current?.focus({ preventScroll: true });
  };
  const choose = (id: string) => {
    close();
    if (id !== value) onChange(id);
  };

  const move = (by: number) => setHighlighted((at) => (at + by + results.length) % Math.max(results.length, 1));
  const listKeys = (e: KeyboardEvent) => {
    if (e.nativeEvent.isComposing) return;
    if (e.key === 'ArrowDown') move(1);
    else if (e.key === 'ArrowUp') move(-1);
    else if (e.key === 'Enter') {
      if (results[highlighted]) choose(results[highlighted].id);
    } else return;
    e.preventDefault();
  };

  return (
    <div
      ref={rootRef}
      className={['tsrv-dd', open ? 'tsrv-dd--open' : '', disabled ? 'tsrv-dd--disabled' : ''].filter(Boolean).join(' ')}
      onBlur={(e) => {
        // Tabbing out closes it. A press outside, and Esc, are the Popover's.
        if (e.relatedTarget && !rootRef.current?.contains(e.relatedTarget)) setOpen(false);
      }}
    >
      <Popover
        open={open}
        onClose={close}
        size="sm"
        padded={false}
        className="tsrv-dd__popover"
        anchor={
          <button
            ref={triggerRef}
            type="button"
            className="tsrv-dd__trigger"
            onClick={toggle}
            disabled={disabled}
            aria-label={`${label}: ${name ?? placeholder}`}
            aria-haspopup="listbox"
            aria-expanded={open}
          >
            <span className={`tsrv-dd__value${name === undefined ? ' tsrv-dd__value--none' : ''}`}>{name ?? placeholder}</span>
            <ChevronDown size={15} className="tsrv-dd__chevron" aria-hidden="true" />
          </button>
        }
      >
        {searchable && (
          <div className="tsrv-dd__search-row">
            <Search size={14} className="tsrv-dd__search-icon" aria-hidden="true" />
            <input
              ref={searchRef}
              type="text"
              className="tsrv-dd__search"
              placeholder="Search…"
              aria-label={`Search ${label}`}
              role="combobox"
              aria-expanded="true"
              aria-autocomplete="list"
              aria-controls={listId}
              aria-activedescendant={results.length > 0 ? optionId(highlighted) : undefined}
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setHighlighted(0);
              }}
              onKeyDown={listKeys}
            />
          </div>
        )}
        {filter && <div className="tsrv-dd__filter">{filter}</div>}
        {message && <div className="tsrv-dd__message">{message}</div>}
        {results.length === 0 && (
          <p className="tsrv-dd__empty" role="status">{options.length === 0 ? emptyText : 'No results'}</p>
        )}
        <ul
          ref={listRef}
          id={listId}
          className="tsrv-dd__list"
          role="listbox"
          aria-label={label}
          tabIndex={-1}
          hidden={results.length === 0}
          aria-activedescendant={results.length > 0 ? optionId(highlighted) : undefined}
          onKeyDown={listKeys}
        >
          {results.map((o, index) => (
            <li
              key={o.id}
              id={optionId(index)}
              data-index={index}
              role="option"
              aria-selected={o.id === value}
              className={[
                'tsrv-dd__item',
                o.id === value ? 'tsrv-dd__item--active' : '',
                index === highlighted ? 'tsrv-dd__item--highlighted' : '',
              ].filter(Boolean).join(' ')}
              onClick={() => choose(o.id)}
              onMouseEnter={() => setHighlighted(index)}
            >
              <span className="tsrv-dd__item-name">{o.name}</span>
              {/* The space keeps the two lines apart in the option's name. */}
              {o.sub && <> <span className="tsrv-dd__item-sub">{o.sub}</span></>}
            </li>
          ))}
        </ul>
      </Popover>
    </div>
  );
}
