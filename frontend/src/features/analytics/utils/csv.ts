/**
 * CSV built in the browser: CRLF rows, a header row from the column labels, and the cells
 * every export shares (`csvCell`).
 */
import { csvCell } from '@/lib/csv';

export interface CsvColumn { key: string; label: string }

export function toCsv(columns: CsvColumn[], rows: Record<string, unknown>[]): string {
  const lines = [columns.map((c) => csvCell(c.label)).join(',')];
  for (const row of rows) lines.push(columns.map((c) => csvCell(row[c.key])).join(','));
  return `${lines.join('\r\n')}\r\n`;
}

/**
 * A label as part of a file name: accents dropped, lower case, every other run of characters one hyphen
 * ("CSE 115A · Fall 2026" → "cse-115a-fall-2026", "Yazılım Mühendisliği" → "yazilim-muhendisligi"); "" when nothing is left.
 */
export function fileSlug(label: string): string {
  return label
    .replace(/ı/g, 'i') // the Turkish dotless i has no decomposition
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export { downloadCsv } from '@/lib/csv';
