import { describe, expect, it } from 'vitest';
import { fromAuthError } from '../../src/lib/authErrors.js';
import { AppError, errorBody, fromSupabase } from '../../src/lib/errors.js';

describe('errorBody', () => {
  it('always has statusCode, English reason phrase and message', () => {
    expect(errorBody(404, 'x')).toEqual({ statusCode: 404, error: 'Not Found', message: 'x' });
    expect(errorBody(422, 'y').error).toBe('Unprocessable Entity');
  });
});

describe('fromSupabase', () => {
  const cases: [string, number, string][] = [
    ['CS001', 404, 'scanRoomNotFound'],
    ['CS002', 403, 'scanNotAssigned'],
    ['CS004', 409, 'scanIdUsed'],
    ['CS005', 404, 'scanNotFound'],
    ['CS006', 401, 'scanNotAuthenticated'],
    ['CS007', 400, 'scanInvalidPayload'],
    ['42501', 403, 'forbidden'],
    ['PGRST116', 404, 'notFound'],
    ['23505', 409, 'conflictExists'],
    ['23503', 400, 'referenceViolation'],
    ['23514', 400, 'checkViolation'],
    ['22P02', 400, 'invalidValueFormat'],
    ['PGRST301', 401, 'invalidToken'],
  ];
  it.each(cases)('maps %s to %i %s', (code, status, key) => {
    const e = fromSupabase({ code, message: 'internal detail' });
    expect(e).toBeInstanceOf(AppError);
    expect([e.statusCode, e.key]).toEqual([status, key]);
  });

  it('splits CS003 into future / too old by the SQL message', () => {
    expect(fromSupabase({ code: 'CS003', message: 'scanned_at is in the future' }).key).toBe('scanInFuture');
    expect(fromSupabase({ code: 'CS003', message: 'scanned_at is older than 7 days' }).key).toBe('scanTooOld');
    expect(fromSupabase({ code: 'CS003', message: 'x' }).statusCode).toBe(422);
  });

  it('uses HTTP status as a fallback and never leaks unknown internals', () => {
    expect(fromSupabase({ status: 404 }).statusCode).toBe(404);
    expect(fromSupabase({ statusCode: '403' }).statusCode).toBe(403);
    const unknown = fromSupabase({ code: 'XX999', message: 'relation "secret" does not exist' });
    expect(unknown.statusCode).toBe(500);
    expect(unknown.message).toBe('Internal server error');
    expect(unknown.message).not.toContain('secret');
  });
});

describe('fromAuthError', () => {
  it.each([
    ['invalid_credentials', 401],
    ['user_already_exists', 409],
    ['email_exists', 409],
    ['weak_password', 400],
    ['email_address_invalid', 400],
    ['email_not_confirmed', 403],
    ['over_request_rate_limit', 429],
    ['signup_disabled', 403],
  ])('maps %s to %i', (code, status) => {
    expect(fromAuthError({ code }).statusCode).toBe(status);
  });

  it('falls back by status and hides server failures', () => {
    expect(fromAuthError({ status: 422 }).statusCode).toBe(400);
    expect(fromAuthError({ status: 429 }).statusCode).toBe(429);
    expect(fromAuthError({ status: 500, message: 'db down' }).message).toBe('Internal server error');
  });
});
