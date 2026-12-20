import * as React from 'react';

export type ColumnStage = 'todo' | 'in_progress' | 'done';

export interface ColumnHeaderProps {
  label: string;
  /** The column's place on the board, from 0. With `total` it decides the pip: first, between, last. */
  index: number;
  /** How many columns the board has (4 to 8; 3 on an existing project). */
  total: number;
  /** Tasks in the column. Omit in a preview. */
  count?: number;
  /** Sum of the column's task estimates, in hours. Omit in a preview. */
  hours?: number;
  className?: string;
}

/** A board column's head: pip, label (one line, Tooltip when cut), task count, hours. */
export function ColumnHeader(props: ColumnHeaderProps): React.JSX.Element;
/** The pip alone. `fraction` (0 to 1) is how far along the board an in-progress column sits. */
export function StagePip(props: { stage?: ColumnStage; fraction?: number }): React.JSX.Element;
/** A column's stage and pip fill from its place. */
export function columnStage(index: number, total: number): { stage: ColumnStage; fraction: number };
