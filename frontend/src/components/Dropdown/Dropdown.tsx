import {
  useCallback, useId, useImperativeHandle, useLayoutEffect, useRef, useState,
  type ButtonHTMLAttributes, type KeyboardEvent, type ReactNode, type Ref,
} from 'react';
import { ChevronDown } from 'lucide-react';
import { Menu, MenuItem } from '@/components/Menu/Menu';
import { Popover } from '@/components/Popover/Popover';
import './Dropdown.scss';

export interface DropdownOption<V extends string = string> {
  value: V;
  label: string;
  disabled?: boolean;
}

export interface DropdownProps<V extends string = string>
  extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'value' | 'onChange' | 'children' | 'type' | 'aria-label'> {
  /** What is chosen ("Rows per page"). Names the menu and, with the current choice, the button. */
  label: string;
  options: DropdownOption<V>[];
  value: V;
  /** Called with the new value; not called when the current choice is picked again. */
  onChange?: (value: V) => void;
  /** A 14 to 16px icon before the current choice. */
  icon?: ReactNode;
  /** 32px instead of 36px (44 on phones). @default false */
  compact?: boolean;
  disabled?: boolean;
  /** Starts open, without taking focus: for a page that shows the menu, as this component's preview does. @default false */
  defaultOpen?: boolean;
  /** Goes on the wrapper; every other native prop reaches the button. */
  className?: string;
  /** Set by the component: the label and the current choice. */
  'aria-label'?: never;
  ref?: Ref<HTMLButtonElement>;
}

/** The gap between the button and its menu, and the least the menu keeps from the window's edges. */
const GAP = 6;
const EDGE = 8;

/**
 * Puts the open menu under the button, or over it when it fits only there (the roomier side when it
 * fits neither, where it scrolls), and moves it sideways to stay inside the window. Written straight
 * to the element, before Menu focuses the current choice: a menu still hanging off the window would
 * scroll the page as it took focus.
 */
function placeMenu(button: HTMLElement, panel: HTMLElement) {
  const box = button.getBoundingClientRect();
  const viewport = document.documentElement.clientWidth;
  panel.style.maxHeight = '';
  const { offsetWidth: width, offsetHeight: height } = panel;
  const under = window.innerHeight - box.bottom - GAP - EDGE;
  const over = box.top - GAP - EDGE;
  const above = height > under && over > under;
  panel.style.top = above ? 'auto' : `calc(100% + ${GAP}px)`;
  panel.style.bottom = above ? `calc(100% + ${GAP}px)` : 'auto';
  // It settles from the button's side (gt-settle), whichever that is.
  panel.style.setProperty('--gt-from-y', above ? '1' : '-1');
  const room = above ? over : under;
  if (height > room) panel.style.maxHeight = `${Math.max(room, 0)}px`;
  const left = Math.max(EDGE, Math.min(box.left, viewport - width - EDGE));
  panel.style.left = `${left - box.left}px`;
}

/**
 * A button that shows the current choice and opens a menu of the others: one choice out of a short
 * list, built from Popover and Menu's radio rows. Where Select is the browser's own control for a form,
 * this one is for a toolbar, a filter or a pager.
 *
 * A click, Enter, Space, ↓ or ↑ opens it on the current choice; the arrow keys, Home and End move
 * (Menu), Enter or Space picks. Picking, Esc (Popover takes it in the capture phase, so a dialog around
 * it stays open) and Tab give focus back to the button, and Tab moves on from there. The menu stays
 * inside the window on every side.
 */
export function Dropdown<V extends string = string>({
  label, options, value, onChange, icon, compact = false, disabled = false, defaultOpen = false, className = '',
  onClick, onKeyDown, ref, ...rest
}: DropdownProps<V>) {
  const [open, setOpen] = useState(defaultOpen);
  // Whoever opens the menu gets focus in it; one that starts open leaves focus where it is.
  const [takesFocus, setTakesFocus] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuId = useId();
  useImperativeHandle(ref, () => buttonRef.current as HTMLButtonElement, []);

  // Closing always hands focus back; an outside press then takes it to what was pressed.
  const close = useCallback(() => {
    setOpen(false);
    buttonRef.current?.focus({ preventScroll: true });
  }, []);

  useLayoutEffect(() => {
    const button = buttonRef.current;
    const panel = button?.parentElement?.querySelector<HTMLElement>('.gt-dropdown__panel');
    if (!open || !button || !panel) return undefined;
    const place = () => placeMenu(button, panel);
    place();
    window.addEventListener('resize', place);
    return () => window.removeEventListener('resize', place);
  }, [open]);

  const current = options.find((o) => o.value === value)?.label ?? '';

  return (
    <span className={['gt-dropdown', compact ? 'gt-dropdown--compact' : '', className].filter(Boolean).join(' ')}>
      <Popover
        open={open}
        onClose={close}
        padded={false}
        size="sm"
        id={menuId}
        className="gt-dropdown__panel"
        onKeyDown={(e: KeyboardEvent) => {
          // Not prevented: the browser moves on from the button, which has focus by then.
          if (e.key === 'Tab') close();
        }}
        anchor={
          <button
            {...rest}
            ref={buttonRef}
            type="button"
            className="gt-dropdown__button"
            aria-label={`${label}: ${current}`}
            aria-haspopup="menu"
            aria-expanded={open}
            aria-controls={open ? menuId : undefined}
            disabled={disabled}
            onClick={(e) => {
              onClick?.(e);
              if (e.defaultPrevented) return;
              if (open) {
                close(); // Safari does not focus a button that is clicked
                return;
              }
              setTakesFocus(true);
              setOpen(true);
            }}
            onKeyDown={(e) => {
              onKeyDown?.(e);
              if (e.defaultPrevented || open || (e.key !== 'ArrowDown' && e.key !== 'ArrowUp')) return;
              e.preventDefault();
              setTakesFocus(true);
              setOpen(true);
            }}
          >
            {icon && <span className="gt-dropdown__icon" aria-hidden="true">{icon}</span>}
            <span className="gt-dropdown__value">{current}</span>
            <ChevronDown className="gt-dropdown__chevron" size={compact ? 14 : 16} aria-hidden="true" />
          </button>
        }
      >
        <Menu ariaLabel={label} autoFocus={takesFocus && 'checked'}>
          {options.map((o) => (
            <MenuItem
              key={o.value}
              radio
              checked={o.value === value}
              disabled={o.disabled}
              onSelect={() => {
                close();
                if (o.value !== value) onChange?.(o.value);
              }}
            >
              {o.label}
            </MenuItem>
          ))}
        </Menu>
      </Popover>
    </span>
  );
}
