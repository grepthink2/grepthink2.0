import { useEffect, useId, useRef, type HTMLAttributes, type KeyboardEvent, type ReactNode } from 'react';
import { Check } from 'lucide-react';
import './Menu.scss';

const ITEMS = [
  '[role="menuitem"]:not(:disabled)',
  '[role="menuitemcheckbox"]:not(:disabled)',
  '[role="menuitemradio"]:not(:disabled)',
].join(', ');

export interface MenuProps extends Omit<HTMLAttributes<HTMLDivElement>, 'autoFocus'> {
  /**
   * Not called by the menu. Esc belongs to the Popover around it, which takes the key first and
   * calls its own `onClose`; give that one whatever closing the menu should do.
   */
  onClose?: () => void;
  ariaLabel: string;
  /**
   * Focus the first item on mount: right for a menu opened from a button. `'checked'` focuses
   * the checked row instead (the first item when none is): a single-choice menu opens on the
   * current choice. The design took `'checked'`, like `checked` below, from the codebase.
   */
  autoFocus?: boolean | 'checked';
}

/**
 * Action list inside a Popover, ported from design/components/feedback/Menu.jsx. Dense
 * 32px rows (44 on phones), arrow-key navigation, Enter activates; Esc closes the Popover.
 */
export function Menu({ children, onClose: _onClose, ariaLabel, autoFocus = false, className = '', ...rest }: MenuProps) {
  // `onClose` is kept out of `rest` so it never lands on the div as a DOM `close` listener.
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!autoFocus || !ref.current) return;
    const items = Array.from(ref.current.querySelectorAll<HTMLElement>(ITEMS));
    const checked = autoFocus === 'checked'
      ? items.find((el) => el.getAttribute('aria-checked') === 'true')
      : undefined;
    (checked ?? items[0])?.focus();
  }, [autoFocus]);

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (!ref.current) return;
    const items = Array.from(ref.current.querySelectorAll<HTMLElement>(ITEMS));
    if (!items.length) return;
    const i = items.indexOf(document.activeElement as HTMLElement);
    if (e.key === 'ArrowDown') { e.preventDefault(); (items[i + 1] ?? items[0]).focus(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); (items[i - 1] ?? items[items.length - 1]).focus(); }
    else if (e.key === 'Home') { e.preventDefault(); items[0].focus(); }
    else if (e.key === 'End') { e.preventDefault(); items[items.length - 1].focus(); }
  };

  return (
    <div
      ref={ref}
      role="menu"
      aria-label={ariaLabel}
      className={['gt-menu', className].filter(Boolean).join(' ')}
      onKeyDown={onKeyDown}
      {...rest}
    >
      {children}
    </div>
  );
}

export interface MenuItemProps extends Omit<HTMLAttributes<HTMLButtonElement>, 'onSelect'> {
  icon?: ReactNode;
  /** A second line under the label, in the secondary text colour. It describes the row and is not part of its name. */
  description?: string;
  shortcut?: string;
  /**
   * A slot at the row's end for a marker (the profile menu's "New" Badge on "What's new"). Pass it
   * `aria-hidden` and describe the row with `aria-describedby` when the words live elsewhere, so the
   * row's name stays its label.
   */
  trailing?: ReactNode;
  destructive?: boolean;
  disabled?: boolean;
  /**
   * Makes the row a `menuitemcheckbox` for multi-select lists (labels). Without an `icon`, the
   * row shows a 16px check slot, so its state is not colour alone. The design took this from
   * the codebase.
   */
  checked?: boolean;
  /**
   * With `checked`, makes the row a `menuitemradio` instead: one choice in the menu (the
   * scrum board's sprint picker). Also taken by the design from the codebase.
   */
  radio?: boolean;
  onSelect?: () => void;
}

/** Single row: an action, or with `checked` a checkbox or radio row. */
export function MenuItem({
  icon, children, description, shortcut, trailing, destructive = false, disabled = false, checked, radio = false, onSelect,
  className = '', 'aria-describedby': describedByProp, ...rest
}: MenuItemProps) {
  const descriptionId = useId();
  const checkable = checked !== undefined;
  const checkableRole = radio ? 'menuitemradio' : 'menuitemcheckbox';
  return (
    <button
      type="button"
      role={checkable ? checkableRole : 'menuitem'}
      aria-checked={checkable ? checked : undefined}
      className={[
        'gt-menu__item',
        destructive ? 'gt-menu__item--destructive' : '',
        checkable && checked ? 'gt-menu__item--checked' : '',
        description ? 'gt-menu__item--described' : '',
        className,
      ].filter(Boolean).join(' ')}
      disabled={disabled}
      onClick={onSelect}
      aria-describedby={[describedByProp, description ? descriptionId : ''].filter(Boolean).join(' ') || undefined}
      {...rest}
    >
      {icon ? (
        <span className="gt-menu__icon">{icon}</span>
      ) : (
        checkable && <span className="gt-menu__check">{checked ? <Check size={14} strokeWidth={2.4} aria-hidden="true" /> : null}</span>
      )}
      {description ? (
        <span className="gt-menu__text">
          <span className="gt-menu__label">{children}</span>
          {/* Hidden, it stays out of the row's name; aria-describedby still reads it. */}
          <span className="gt-menu__description" id={descriptionId} aria-hidden="true">{description}</span>
        </span>
      ) : <span className="gt-menu__label">{children}</span>}
      {trailing && <span className="gt-menu__trailing">{trailing}</span>}
      {shortcut && <span className="gt-menu__shortcut">{shortcut}</span>}
    </button>
  );
}

export interface MenuGroupProps {
  /** The caps label over the rows ("School"); it names the `role="group"`. */
  label: ReactNode;
  children: ReactNode;
  className?: string;
}

/**
 * A labelled run of rows: `role="group"` named by a caps label ("School" over the profile menu's
 * radio rows). The label is not a row, so the arrow keys skip it.
 */
export function MenuGroup({ label, children, className = '' }: MenuGroupProps) {
  const id = useId();
  const headingId = `${id}-heading`;
  return (
    <div role="group" aria-labelledby={headingId} className={['gt-menu__group', className].filter(Boolean).join(' ')}>
      <div id={headingId} className="gt-menu__heading" role="presentation">{label}</div>
      {children}
    </div>
  );
}

/** Thin rule between item groups. */
export function MenuSeparator() {
  return <div className="gt-menu__sep" role="separator" />;
}
