import * as React from 'react';

export interface OrderControlsProps {
  /** What the buttons move, for their names: "Move {name} up". */
  name: string;
  onMove?: (direction: 'up' | 'down') => void;
  /** First of the rows that can move: Move up is off (aria-disabled, still focusable). */
  first?: boolean;
  /** Last of the rows that can move: Move down is off. */
  last?: boolean;
  /** A new order is saving: both buttons and the grip ignore input and dim. */
  busy?: boolean;
  /** Show the drag grip (mouse only). @default true */
  grip?: boolean;
  /** The list's drag handlers for the grip (onDragStart, onDragEnd). */
  gripProps?: React.HTMLAttributes<HTMLSpanElement>;
  className?: string;
}

/** Move up, Move down and a grip, for a row of a list the user orders. */
export function OrderControls(props: OrderControlsProps): React.JSX.Element;
