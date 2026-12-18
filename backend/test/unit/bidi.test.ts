import { describe, expect, it } from 'vitest';
import { hasArabic, ltr, visualPieces, visualRuns } from '../../src/lib/bidi.js';

describe('visualRuns', () => {
  it('keeps Latin text as one left-to-right run', () => {
    expect(visualRuns('Ahmed Hassan')).toEqual([{ text: 'Ahmed Hassan', rtl: false }]);
    expect(visualRuns('')).toEqual([]);
  });

  it('marks Arabic as a right-to-left run', () => {
    expect(visualRuns('أحمد حسن')).toEqual([{ text: 'أحمد حسن', rtl: true }]);
  });

  it('orders mixed text for display in a right-to-left paragraph', () => {
    const runs = visualRuns('CleanTrack — تقرير', true);
    expect(runs[0]).toMatchObject({ rtl: true }); // Arabic ends up leftmost
    expect(runs[runs.length - 1]).toEqual({ text: 'CleanTrack', rtl: false }); // Latin rightmost
  });

  it('detects Arabic characters', () => {
    expect(hasArabic('غرفة A')).toBe(true);
    expect(hasArabic('Room A')).toBe(false);
  });
});

describe('visualPieces (left-to-right drawing order)', () => {
  const texts = (s: string, rtl?: boolean) => visualPieces(s, rtl).filter((p) => !p.space && p.text !== '').map((p) => p.text);

  it('keeps the logical word order of Arabic names when read from the right', () => {
    // drawn left to right: second word first, so the first word ends up rightmost
    expect(texts('أحمد حسن', true)).toEqual(['حسن', 'أحمد']);
    expect(texts('أحمد حسن')).toEqual(['حسن', 'أحمد']);
  });

  it('orders mixed Arabic/Latin cells: Latin on the left of the Arabic words in a right-to-left paragraph', () => {
    expect(texts('غرفة الاجتماعات A', true)).toEqual(['A', 'الاجتماعات', 'غرفة']);
  });

  it('leaves Latin names untouched and keeps spaces as gaps', () => {
    expect(texts('Ahmed Hassan')).toEqual(['Ahmed Hassan']);
    expect(visualPieces('أحمد حسن').map((p) => p.space)).toEqual([false, true, false]);
  });

  it('mirrors brackets inside right-to-left runs', () => {
    expect(texts('الفترة (شاملة)', true).join('')).toContain('(');
    const joined = visualRuns('(شاملة)', true).map((r) => r.text).join('');
    expect(joined).toBe(')شاملة(');
  });
});

describe('LTR isolates for dates and numbers', () => {
  it('keeps a date range as one left-to-right piece inside an Arabic line', () => {
    const range = '2026-12-12 – 2026-12-18';
    const pieces = visualPieces(`الفترة: ${ltr(range)}`, true).filter((p) => !p.space && p.text !== '');
    expect(pieces.map((p) => p.text)).toContain(range);
    // visually the range sits to the left of the Arabic label (label starts on the right)
    expect(pieces[0]?.text).toBe(range);
    expect(pieces.at(-1)?.text).toBe('الفترة:');
  });

  it('never draws the isolate control characters and keeps timestamps intact', () => {
    const all = visualPieces(`وقت الإنشاء: ${ltr('2026-12-18 19:27:58')}`, true).map((p) => p.text).join('');
    expect(all).not.toMatch(/[\u2066-\u2069]/);
    expect(visualPieces(ltr('2026-12-18 19:27:58'), true).map((p) => p.text).join('')).toBe('2026-12-18 19:27:58');
  });
});
