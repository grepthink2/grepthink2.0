import React from 'react';
import { Icon, IconButton } from '@gt/kit';

/**
 * OrderControls — Move up, Move down, then a drag grip, at the start of a row in a list the user
 * orders (the story list's pair, made a kit piece because the column editor uses it too).
 *
 * The buttons are the keyboard and screen-reader path and name what they move ("Move In review up").
 * At an end of the list, and while `busy`, a button stays focusable and is marked `aria-disabled`,
 * so focus is never dropped. The grip is mouse only: `aria-hidden`, out of the tab order, hidden on
 * phones. The list owns the drag (`gripProps` carries its handlers).
 */
export function OrderControls({ name, onMove, first = false, last = false, busy = false, grip = true, gripProps, className = '' }) {
  const move = (dir, off) => () => { if (!off && !busy) onMove?.(dir); };
  return (
    <span className={['gt-order', className].filter(Boolean).join(' ')}>
      <span className="gt-order__buttons">
        <IconButton size="sm" ariaLabel={`Move ${name} up`} tooltip="Move up" tooltipSide="top" aria-disabled={first || busy || undefined} data-direction="up" onClick={move('up', first)}>
          <Icon name="ChevronUp" size={14} aria-hidden="true" />
        </IconButton>
        <IconButton size="sm" ariaLabel={`Move ${name} down`} tooltip="Move down" tooltipSide="bottom" aria-disabled={last || busy || undefined} data-direction="down" onClick={move('down', last)}>
          <Icon name="ChevronDown" size={14} aria-hidden="true" />
        </IconButton>
      </span>
      {grip ? (
        <span className="gt-order__grip" aria-hidden="true" draggable={!busy} aria-disabled={busy || undefined} {...gripProps}>
          <Icon name="GripVertical" size={16} />
        </span>
      ) : null}
    </span>
  );
}
