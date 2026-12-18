import { describe, expect, it } from 'vitest';
import { generateQrToken } from '../../src/lib/qr.js';

describe('room QR token', () => {
  it('matches CT-F{floor}-XXXX-XXXX-XXXX with Crockford base32 characters', () => {
    const re = /^CT-F2-[0-9A-HJKMNP-TV-Z]{4}-[0-9A-HJKMNP-TV-Z]{4}-[0-9A-HJKMNP-TV-Z]{4}$/;
    for (let i = 0; i < 200; i++) expect(generateQrToken(2)).toMatch(re);
    expect(generateQrToken(0)).toMatch(/^CT-F0-/);
    expect(generateQrToken(-1)).toMatch(/^CT-F-1-/);
  });

  it('never uses the ambiguous letters I, L, O, U', () => {
    const body = Array.from({ length: 300 }, () => generateQrToken(1).slice(6)).join('').replace(/-/g, '');
    expect(body).not.toMatch(/[ILOU]/);
  });

  it('is random: 2000 tokens are all distinct', () => {
    expect(new Set(Array.from({ length: 2000 }, () => generateQrToken(1))).size).toBe(2000);
  });
});
