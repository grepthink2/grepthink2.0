/** What every CSV export built in the browser shares: one cell's text, and the download. */

const FORMULA_START = /^[=+\-@\t\r]/;

/**
 * One cell, quoted as RFC 4180 asks. Names are chosen by students, so a string that a spreadsheet would
 * run as a formula (one starting with =, +, -, @, a tab or a carriage return) gets a leading apostrophe;
 * numbers stay numeric.
 */
export function csvCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  const text = String(value);
  const s = typeof value === 'string' && FORMULA_START.test(text) ? `'${text}` : text;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function downloadCsv(filename: string, csv: string): void {
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename.endsWith('.csv') ? filename : `${filename}.csv`;
  anchor.click();
  URL.revokeObjectURL(url);
}
