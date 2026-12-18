import { describe, expect, it } from 'vitest';
import { ar } from '../../src/i18n/ar.js';
import { en } from '../../src/i18n/en.js';
import { isMessageKey, langFromHeader, tr } from '../../src/i18n/index.js';
import { hasArabic } from '../../src/lib/bidi.js';

describe('Accept-Language selection', () => {
  it.each([
    [undefined, 'en'],
    ['', 'en'],
    ['en', 'en'],
    ['en-US,en;q=0.9', 'en'],
    ['fr-FR', 'en'],
    ['*', 'en'],
    ['ar', 'ar'],
    ['AR', 'ar'],
    ['ar-EG', 'ar'],
    ['ar-EG,en;q=0.5', 'ar'],
    ['en-US,ar;q=0.8', 'en'],
  ] as const)('%j -> %s', (header, lang) => {
    expect(langFromHeader(header)).toBe(lang);
  });
});

describe('message catalogs', () => {
  it('Arabic defines exactly the English keys with non-empty text', () => {
    expect(Object.keys(ar).sort()).toEqual(Object.keys(en).sort());
    for (const k of Object.keys(en)) {
      expect((en as Record<string, string>)[k]).not.toBe('');
      expect((ar as Record<string, string>)[k]).not.toBe('');
    }
  });

  it('Arabic messages are really Arabic and keep every {placeholder}', () => {
    const symbolOnly = new Set(['rpColNo']);
    for (const [k, v] of Object.entries(ar)) {
      if (!symbolOnly.has(k)) expect(hasArabic(v) || k === 'rpTitle', k).toBe(true);
      const placeholders = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
      expect(placeholders(v), k).toEqual(placeholders((en as Record<string, string>)[k] ?? ''));
    }
  });
});

describe('tr', () => {
  it('substitutes params and leaves unknown placeholders visible', () => {
    expect(tr('en', 'routeNotFound', { method: 'GET', path: '/x' })).toBe('Route GET /x not found');
    expect(tr('ar', 'routeNotFound', { method: 'GET', path: '/x' })).toContain('/x');
    expect(tr('en', 'invalidRequest')).toBe('Invalid request: {fields}');
    expect(tr('en', 'rpPage', { x: 1, y: 3 })).toBe('Page 1 of 3');
  });

  it('knows which strings are catalog keys', () => {
    expect(isMessageKey('windowOrder')).toBe(true);
    expect(isMessageKey('toString')).toBe(false);
    expect(isMessageKey('window_end must be after window_start')).toBe(false);
  });
});
