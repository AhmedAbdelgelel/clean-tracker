/** Minimal RFC 4180 CSV writer with spreadsheet-formula-injection protection. */

export type CsvCell = string | number | boolean | null | undefined;
export type CsvRow = readonly CsvCell[];

export function escapeCell(value: CsvCell): string {
  if (value === null || value === undefined) return '';
  let s = String(value);
  // Neutralize formulas when opened in Excel/Sheets. Only text cells: numbers (e.g. -5) stay numbers.
  if (typeof value === 'string' && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  if (/[",\r\n]/.test(s)) s = `"${s.replace(/"/g, '""')}"`;
  return s;
}

/** Rows may have different lengths (report blocks); an empty row is a blank line. */
export function toCsv(rows: readonly CsvRow[]): string {
  // BOM so Excel detects UTF-8 (room/staff names may be Arabic); CRLF per RFC 4180.
  return '\uFEFF' + rows.map((r) => r.map(escapeCell).join(',')).join('\r\n') + '\r\n';
}
