import bidiModule from 'bidi-js';

// The package ships a CJS main with ESM-style typings: under NodeNext the default import is the factory itself.
const bidiFactory = bidiModule as unknown as typeof import('bidi-js').default;

const bidi = bidiFactory();

export interface BidiRun {
  text: string;
  /** true = right-to-left run (draw the logical string; the font shaper reverses/joins it). */
  rtl: boolean;
}

const ISOLATE_CONTROLS = /[\u2066-\u2069]/;

/** Wraps a value (date, time, range, number) so it always reads left to right, even inside Arabic text. */
export const ltr = (value: string): string => `\u2066${value}\u2069`;

export const hasArabic = (s: string): boolean => /[\u0590-\u08FF\uFB1D-\uFEFC]/.test(s);

/**
 * Splits a logical string into direction runs ordered for display, left to right
 * (Unicode bidi algorithm). `baseRtl` forces the paragraph direction; undefined = from first strong char.
 */
export function visualRuns(text: string, baseRtl?: boolean): BidiRun[] {
  if (text.length === 0) return [];
  const { levels } = bidi.getEmbeddingLevels(text, baseRtl === undefined ? undefined : baseRtl ? 'rtl' : 'ltr');

  // Brackets inside right-to-left runs are drawn mirrored, e.g. "(x)" must not become ")x(".
  const mirrored = bidi.getMirroredCharactersMap(text, levels);
  const runs: { text: string; level: number }[] = [];
  for (let i = 0; i < text.length; i++) {
    const level = levels[i] ?? 0;
    const raw = text[i] ?? '';
    if (ISOLATE_CONTROLS.test(raw)) continue; // LRI/PDI only steer the algorithm; they are never drawn
    const ch = (level % 2 === 1 ? mirrored.get(i) : undefined) ?? raw;
    const last = runs[runs.length - 1];
    if (last && last.level === level) last.text += ch;
    else runs.push({ text: ch, level });
  }

  // Reorder runs: for each level from the highest down to the lowest odd level, reverse runs at that level or above.
  const max = Math.max(...runs.map((r) => r.level));
  const lowestOdd = Math.min(...runs.filter((r) => r.level % 2 === 1).map((r) => r.level), Infinity);
  for (let lvl = max; lvl >= lowestOdd && lvl > 0; lvl--) {
    for (let i = 0; i < runs.length; ) {
      if (runs[i]!.level < lvl) {
        i++;
        continue;
      }
      let j = i;
      while (j < runs.length && runs[j]!.level >= lvl) j++;
      const reversed = runs.slice(i, j).reverse();
      runs.splice(i, j - i, ...reversed);
      i = j;
    }
  }
  return runs.map((r) => ({ text: r.text, rtl: r.level % 2 === 1 }));
}

export interface Piece {
  text: string;
  /** a word-space gap (drawn as blank advance) */
  space: boolean;
}

/**
 * Left-to-right drawing pieces for a line. Right-to-left runs are split into single words in reverse order
 * (the shaper then only ever sees one word, so letters join and the logical word order is kept when read
 * from the right), separated by explicit space pieces.
 */
export function visualPieces(text: string, baseRtl?: boolean): Piece[] {
  return visualRuns(text, baseRtl).flatMap((run): Piece[] => {
    if (!run.rtl) return [{ text: run.text, space: false }];
    const words = run.text.split(' ');
    const out: Piece[] = [];
    for (let i = words.length - 1; i >= 0; i--) {
      out.push({ text: words[i] ?? '', space: false });
      if (i > 0) out.push({ text: ' ', space: true });
    }
    return out;
  });
}
