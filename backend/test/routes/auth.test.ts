import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { bearer, ID, installFakeSupabase, makeApp, TOKENS, type FakeState } from '../helpers/fakeSupabase.js';

let app: FastifyInstance;
let state: FakeState;
beforeAll(async () => {
  state = await installFakeSupabase();
  app = await makeApp();
});
afterAll(async () => {
  await app.close();
});

describe('POST /auth/login', () => {
  it('returns the session and profile', async () => {
    const res = await app.inject({ method: 'POST', url: '/auth/login', payload: { email: 'staff@cleanplan.test', password: 'Staff123!' } });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({
      session: { access_token: TOKENS.staff, refresh_token: 'r', expires_at: 2_000_000_000 },
      user: { id: ID.staff, email: 'staff@cleanplan.test', name: 'Ahmed Hassan', role: 'staff' },
    });
  });

  it('answers wrong credentials with 401 in English and Arabic', async () => {
    const payload = { email: 'staff@cleanplan.test', password: 'wrong-password' };
    const en = await app.inject({ method: 'POST', url: '/auth/login', payload });
    expect(en.statusCode).toBe(401);
    expect(en.json()).toEqual({ statusCode: 401, error: 'Unauthorized', message: 'Invalid email or password' });
    const ar = await app.inject({ method: 'POST', url: '/auth/login', headers: { 'accept-language': 'ar' }, payload });
    expect(ar.json().message).toBe('البريد الإلكتروني أو كلمة المرور غير صحيحة');
    expect(ar.json().error).toBe('Unauthorized');
  });
});

describe('POST /auth/register', () => {
  it('creates a staff account (201, session null when email confirmation is on)', async () => {
    const res = await app.inject({ method: 'POST', url: '/auth/register', payload: { name: 'New Person', email: 'new@cleanplan.test', password: 'Passw0rd!x' } });
    expect(res.statusCode).toBe(201);
    expect(res.json()).toEqual({ user: { id: ID.staff, email: 'new@cleanplan.test', name: 'New Person', role: 'staff' }, session: null });
  });

  it('ignores a role sent by the client', async () => {
    const res = await app.inject({ method: 'POST', url: '/auth/register', payload: { name: 'Eve', email: 'eve@cleanplan.test', password: 'Passw0rd!x', role: 'admin' } });
    expect(res.json().user.role).toBe('staff');
  });

  it('answers a duplicate email with 409, localized', async () => {
    const payload = { name: 'Dup', email: 'taken@cleanplan.test', password: 'Passw0rd!x' };
    const en = await app.inject({ method: 'POST', url: '/auth/register', payload });
    expect(en.statusCode).toBe(409);
    expect(en.json().message).toBe('An account with this email already exists');
    const ar = await app.inject({ method: 'POST', url: '/auth/register', headers: { 'accept-language': 'ar' }, payload });
    expect(ar.json()).toMatchObject({ statusCode: 409, error: 'Conflict', message: 'يوجد حساب مسجل بهذا البريد الإلكتروني بالفعل' });
  });
});

describe('POST /auth/forgot-password', () => {
  it('always returns the same generic message', async () => {
    const known = await app.inject({ method: 'POST', url: '/auth/forgot-password', payload: { email: 'staff@cleanplan.test' } });
    const unknown = await app.inject({ method: 'POST', url: '/auth/forgot-password', payload: { email: 'nobody@cleanplan.test' } });
    expect(known.statusCode).toBe(200);
    expect(known.json()).toEqual(unknown.json());
    expect(known.json().message).toBe('If an account exists for this email, a reset link has been sent.');
  });

  it('is localized', async () => {
    const res = await app.inject({ method: 'POST', url: '/auth/forgot-password', headers: { 'accept-language': 'ar' }, payload: { email: 'a@b.co' } });
    expect(res.json().message).toBe('إذا كان هناك حساب بهذا البريد الإلكتروني، فقد تم إرسال رابط إعادة التعيين.');
  });
});

describe('POST /auth/reset-password', () => {
  it('updates password with a valid recovery token and rejects invalid ones', async () => {
    const ok = await app.inject({
      method: 'POST',
      url: '/auth/reset-password',
      payload: { access_token: 'valid-reset-token-12345', password: 'NewPassword1!' },
    });
    expect(ok.statusCode).toBe(200);
    expect(ok.json().message).toBe('Password updated successfully.');

    const bad = await app.inject({
      method: 'POST',
      url: '/auth/reset-password',
      payload: { access_token: 'invalid-reset-token-000', password: 'NewPassword1!' },
    });
    expect(bad.statusCode).toBe(401);
  });
});

describe('rate limiting', () => {
  it('returns 429 with Retry-After once the login threshold is exceeded', async () => {
    const prev = process.env['DISABLE_RATE_LIMIT'];
    delete process.env['DISABLE_RATE_LIMIT'];
    try {
      let last = 200;
      let retryAfter: string | undefined;
      for (let i = 0; i < 16; i++) {
        const res = await app.inject({
          method: 'POST',
          url: '/auth/login',
          payload: { email: 'staff@cleanplan.test', password: 'wrong-password' },
        });
        last = res.statusCode;
        retryAfter = res.headers['retry-after'] as string | undefined;
      }
      expect(last).toBe(429);
      expect(Number(retryAfter)).toBeGreaterThan(0);
    } finally {
      if (prev !== undefined) process.env['DISABLE_RATE_LIMIT'] = prev;
    }
  });
});

describe('GET /auth/me', () => {
  it('returns the profile for staff and admin', async () => {
    const staff = await app.inject({ method: 'GET', url: '/auth/me', headers: bearer(TOKENS.staff) });
    expect(staff.json()).toEqual({ id: ID.staff, email: 'staff@cleanplan.test', name: 'Ahmed Hassan', role: 'staff' });
    const admin = await app.inject({ method: 'GET', url: '/auth/me', headers: bearer(TOKENS.admin) });
    expect(admin.json()).toMatchObject({ id: ID.admin, role: 'admin' });
  });
});

describe('PUT /auth/me/push-token', () => {
  it('stores the token through the security-definer RPC', async () => {
    const res = await app.inject({ method: 'PUT', url: '/auth/me/push-token', headers: bearer(TOKENS.staff), payload: { token: ' ExponentPushToken[abc] ' } });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ message: 'Push token saved' });
    expect(state.rpcCalls.at(-1)).toEqual({ fn: 'set_my_push_token', body: { p_token: 'ExponentPushToken[abc]' } });
    const ar = await app.inject({ method: 'PUT', url: '/auth/me/push-token', headers: { ...bearer(TOKENS.staff), 'accept-language': 'ar' }, payload: { token: 'x' } });
    expect(ar.json().message).toBe('تم حفظ رمز الإشعارات');
  });
});
