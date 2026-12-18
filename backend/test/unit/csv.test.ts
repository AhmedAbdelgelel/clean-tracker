import { describe, expect, it } from 'vitest';
import { escapeCell, toCsv } from '../../src/lib/csv.js';

describe('escapeCell', () => {
  it('quotes commas, quotes and line breaks (RFC 4180)', () => {
    expect(escapeCell('a,b')).toBe('"a,b"');
    expect(escapeCell('say "hi"')).toBe('"say ""hi"""');
    expect(escapeCell('line1\nline2')).toBe('"line1\nline2"');
    expect(escapeCell('plain')).toBe('plain');
  });

  it('neutralizes spreadsheet formulas in text cells', () => {
    for (const bad of ['=1+1', '+SUM(A1)', '-2+3', '@cmd', '\tx', '\rx']) {
      expect(escapeCell(bad).startsWith("'") || escapeCell(bad).startsWith('"\'')).toBe(true);
    }
    expect(escapeCell('=HYPERLINK("x")')).toBe(`"'=HYPERLINK(""x"")"`);
  });

  it('never alters numbers, booleans or empty values', () => {
    expect(escapeCell(-5)).toBe('-5');
    expect(escapeCell(0)).toBe('0');
    expect(escapeCell(84.6)).toBe('84.6');
    expect(escapeCell(true)).toBe('true');
    expect(escapeCell(null)).toBe('');
    expect(escapeCell(undefined)).toBe('');
  });

  it('keeps Arabic text and the em dash untouched', () => {
    expect(escapeCell('غرفة الاجتماعات')).toBe('غرفة الاجتماعات');
    expect(escapeCell('—')).toBe('—');
  });
});

describe('toCsv', () => {
  it('writes BOM, CRLF endings, ragged rows and blank lines', () => {
    const csv = toCsv([['Title'], ['a', 1], [], ['x,y', 'z']]);
    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(csv.slice(1)).toBe('Title\r\na,1\r\n\r\n"x,y",z\r\n');
    expect(csv.includes('\n') && !csv.replace(/\r\n/g, '').includes('\n')).toBe(true);
  });
});
