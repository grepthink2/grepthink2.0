import * as React from 'react';

export interface EditorColumn {
  /** The saved column's id. A column without one is new. */
  id?: string;
  /** A stable client key (the id, or one made by `withKeys`). Errors and focus are tracked by it. */
  key: string;
  label: string;
  /** Tasks in the column across every sprint, the backlog and archived stories. Board settings only. */
  taskCount?: number;
}

export interface ColumnEditorProps {
  /** In order: the first is where tasks start, the last is the only one that counts as done. */
  columns: EditorColumn[];
  onChange: (columns: EditorColumn[]) => void;
  /** Errors by column key (`validateColumns`). Pass them only once the list has been refused. */
  errors?: Record<string, string>;
  /** @default { min: 4, max: 8, labelMax: 24 } */
  limits?: { min: number; max: number; labelMax: number };
  /** 'settings' also shows each column's task count and keeps a column that holds tasks. @default 'setup' */
  mode?: 'setup' | 'settings';
  /** Staff: the columns as text, no controls. */
  readOnly?: boolean;
  /** Every control off (a preview, or a save in flight). */
  disabled?: boolean;
  /** The row of column headers under the list. @default true */
  showPreview?: boolean;
}

export function ColumnEditor(props: ColumnEditorProps): React.JSX.Element;
export const COLUMN_LIMITS: { min: number; max: number; labelMax: number };
export function withKeys<T extends { id?: string; label: string }>(columns: T[]): Array<T & { key: string }>;
export function toPayload(columns: EditorColumn[]): Array<{ id?: string; label: string }>;
export function validateColumns(columns: EditorColumn[]): Record<string, string>;
