import { randomBytes } from 'node:crypto';

const CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'; // 32 chars, no I L O U

/** `CT-F{floor}-XXXX-XXXX-XXXX` with 12 CSPRNG Crockford base32 characters (256 % 32 === 0: unbiased). */
export function generateQrToken(floor: number): string {
  const bytes = randomBytes(12);
  let chars = '';
  for (const b of bytes) chars += CROCKFORD[b % 32];
  return `CT-F${floor}-${chars.slice(0, 4)}-${chars.slice(4, 8)}-${chars.slice(8, 12)}`;
}
