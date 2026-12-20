import type { DragEvent, HTMLAttributes, Ref } from 'react';
import { ChevronDown, ChevronUp, GripVertical } from 'lucide-react';
import { IconButton } from '@components/IconButton/IconButton';
import './OrderControls.scss';

export interface OrderControlsProps extends Omit<HTMLAttributes<HTMLSpanElement>, 'children'> {
  /** What the buttons move, for their names: "Move {name} up". */
  name: string;
  onMove?: (direction: 'up' | 'down') => void;
  /** First of the rows that can move: Move up is off (aria-disabled, still focusable). */
  first?: boolean;
  /** Last of the rows that can move: Move down is off (aria-disabled, still focusable). */
  last?: boolean;
  /** A new order is saving: both buttons and the grip ignore input and dim. */
  busy?: boolean;
  /** Lay the two buttons side by side in a row instead of stacked. @default false */
  inline?: boolean;
  /** Show the drag grip (mouse only) when drag handlers are supplied. @default true */
  grip?: boolean;
  /** The list's drag handlers for the grip (onDragStart, onDragEnd). */
  gripProps?: HTMLAttributes<HTMLSpanElement>;
  ref?: Ref<HTMLSpanElement>;
}

function hasDragHandlers(props?: HTMLAttributes<HTMLSpanElement>): boolean {
  if (!props) return false;
  return Boolean(props.onDragStart || props.onDragEnd || props.onDrag);
}

/**
 * Move up, Move down and an optional mouse drag grip, at the start of a row in a list the user
 * reorders.
 *
 * The buttons are the keyboard and screen-reader path and name what they move ("Move US-3 up").
 * At either end of the list and while `busy`, a button stays focusable and is marked
 * `aria-disabled` instead of `disabled`, so focus is never dropped when the list puts focus back
 * on the moved row. The grip renders only when the caller passes drag handlers (and `grip` is not
 * false): it is `aria-hidden`, out of the tab order, hidden on phones, and is the only element
 * marked draggable. The caller owns all drag and reorder logic.
 */
export function OrderControls({
  name,
  onMove,
  first = false,
  last = false,
  busy = false,
  inline = false,
  grip = true,
  gripProps,
  className = '',
  ref,
  ...rest
}: OrderControlsProps) {
  const upOff = first || busy;
  const downOff = last || busy;
  const showGrip = grip && hasDragHandlers(gripProps);

  const move = (direction: 'up' | 'down', off: boolean) => () => {
    if (!off) onMove?.(direction);
  };

  const handleGripDragStart = (event: DragEvent<HTMLSpanElement>) => {
    if (busy) {
      event.preventDefault();
      return;
    }
    gripProps?.onDragStart?.(event);
  };

  return (
    <span
      {...rest}
      ref={ref}
      className={['gt-order', inline && 'gt-order--inline', className].filter(Boolean).join(' ')}
    >
      <span className="gt-order__buttons">
        <IconButton
          size="sm"
          ariaLabel={`Move ${name} up`}
          tooltip="Move up"
          tooltipSide="top"
          aria-disabled={upOff || undefined}
          data-direction="up"
          onClick={move('up', upOff)}
        >
          <ChevronUp size={14} aria-hidden="true" />
        </IconButton>
        <IconButton
          size="sm"
          ariaLabel={`Move ${name} down`}
          tooltip="Move down"
          tooltipSide="bottom"
          aria-disabled={downOff || undefined}
          data-direction="down"
          onClick={move('down', downOff)}
        >
          <ChevronDown size={14} aria-hidden="true" />
        </IconButton>
      </span>
      {showGrip && gripProps ? (
        <span
          {...gripProps}
          className={['gt-order__grip', gripProps.className].filter(Boolean).join(' ')}
          aria-hidden="true"
          aria-disabled={busy || undefined}
          draggable={!busy}
          tabIndex={undefined}
          onDragStart={handleGripDragStart}
        >
          <GripVertical size={16} aria-hidden="true" />
        </span>
      ) : null}
    </span>
  );
}
