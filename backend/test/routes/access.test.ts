import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { bearer, ID, installFakeSupabase, makeApp, QR, TOKENS } from '../helpers/fakeSupabase.js';

type Route = [method: 'GET' | 'POST' | 'PATCH' | 'PUT', url: string, payload?: unknown];

const scanBody = { scan_id: ID.scan, qr_token: QR, scanned_at: new Date().toISOString() };
const proofUrl = `/reports/proof?room_id=${ID.room}&from=2026-12-01&to=2026-12-18&format=csv`;

const ADMIN_ROUTES: Route[] = [
  ['GET', '/rooms'],
  ['POST', '/rooms', { name: 'A', floor: 1 }],
  ['PATCH', `/rooms/${ID.room}`, { name: 'B' }],
  ['POST', `/rooms/${ID.room}/schedules`, { assigned_to: ID.staff, frequency: 'daily', window_start: '08:00', window_end: '09:00' }],
  ['PATCH', `/schedules/${ID.schedule}`, { is_active: false }],
  ['GET', '/staff'],
  ['GET', '/scans'],
  ['GET', '/reports/overdue'],
  ['GET', proofUrl],
  ['GET', '/audit/verify'],
];
const STAFF_ROUTES: Route[] = [
  ['GET', '/rooms/my'],
  ['POST', '/scans', scanBody],
  ['POST', '/scans/sync', { scans: [scanBody] }],
  ['POST', `/scans/${ID.scan}/photo`],
  ['GET', '/scans/my'],
  ['PUT', '/auth/me/push-token', { token: 'ExponentPushToken[x]' }],
];
const ANY_ROLE_ROUTES: Route[] = [['GET', '/auth/me']];
const PROTECTED = [...ADMIN_ROUTES, ...STAFF_ROUTES, ...ANY_ROLE_ROUTES];

let app: FastifyInstance;
beforeAll(async () => {
  await installFakeSupabase();
  app = await makeApp();
});
afterAll(async () => {
  await app.close();
});

const call = (r: Route, headers: Record<string, string> = {}) =>
  app.inject({ method: r[0], url: r[1], headers, ...(r[2] === undefined ? {} : { payload: r[2] as object }) });

const expectErrorShape = (body: unknown, status: number) => {
  expect(Object.keys(body as object).sort()).toEqual(['error', 'message', 'statusCode']);
  expect((body as { statusCode: number }).statusCode).toBe(status);
};

describe('authentication (401)', () => {
  it.each(PROTECTED)('%s %s without a token', async (...route) => {
    const res = await call(route as Route);
    expect(res.statusCode).toBe(401);
    expectErrorShape(res.json(), 401);
    expect(res.json().error).toBe('Unauthorized');
  });

  it.each(PROTECTED)('%s %s with an invalid token', async (...route) => {
    const res = await call(route as Route, bearer('not-a-real-token'));
    expect(res.statusCode).toBe(401);
    expect(res.json().message).toBe('Invalid or expired token');
  });

  it('rejects an anon-key token (role claim is not "authenticated")', async () => {
    expect((await call(['GET', '/auth/me'], bearer('anon-token'))).statusCode).toBe(401);
  });

  it('rejects a malformed Authorization header', async () => {
    const res = await call(['GET', '/auth/me'], { authorization: 'Basic abc' });
    expect(res.statusCode).toBe(401);
    expect(res.json().message).toBe('Missing Bearer token');
  });

  it('answers in Arabic when asked', async () => {
    const res = await call(['GET', '/auth/me'], { 'accept-language': 'ar' });
    expect(res.json()).toMatchObject({ statusCode: 401, error: 'Unauthorized', message: 'رمز الدخول مفقود' });
  });
});

describe('role checks (403)', () => {
  it.each(ADMIN_ROUTES)('staff cannot call admin route %s %s', async (...route) => {
    const res = await call(route as Route, bearer(TOKENS.staff));
    expect(res.statusCode).toBe(403);
    expectErrorShape(res.json(), 403);
  });

  it.each(STAFF_ROUTES)('admin cannot call staff route %s %s', async (...route) => {
    const res = await call(route as Route, bearer(TOKENS.admin));
    expect(res.statusCode).toBe(403);
    expectErrorShape(res.json(), 403);
  });

  it('localizes the role names in Arabic', async () => {
    const admin = await call(['GET', '/rooms'], { ...bearer(TOKENS.staff), 'accept-language': 'ar' });
    expect(admin.json().message).toBe('هذه الخدمة تتطلب صلاحية المشرف');
    const staff = await call(['GET', '/rooms/my'], { ...bearer(TOKENS.admin), 'accept-language': 'ar-EG' });
    expect(staff.json().message).toBe('هذه الخدمة تتطلب صلاحية عامل النظافة');
    const en = await call(['GET', '/rooms'], bearer(TOKENS.staff));
    expect(en.json().message).toBe('This endpoint requires the admin role');
  });
});

describe('input validation (400, Zod)', () => {
  const room = `/rooms/${ID.room}`;
  const cases: [string, Route, string][] = [
    ['login without a valid email', ['POST', '/auth/login', { email: 'bad', password: '' }], ''],
    ['register without fields', ['POST', '/auth/register', {}], ''],
    ['register with a short password', ['POST', '/auth/register', { name: 'A', email: 'a@b.co', password: '123' }], TOKENS.staff],
    ['forgot-password with a bad email', ['POST', '/auth/forgot-password', { email: 'x' }], ''],
    ['room list with non-numeric floor', ['GET', '/rooms?floor=x'], TOKENS.admin],
    ['room create with empty name', ['POST', '/rooms', { name: '', floor: 1 }], TOKENS.admin],
    ['room create with absurd floor', ['POST', '/rooms', { name: 'A', floor: 999 }], TOKENS.admin],
    ['room patch with bad id', ['PATCH', '/rooms/bad', { name: 'A' }], TOKENS.admin],
    ['room patch with empty body', ['PATCH', room, {}], TOKENS.admin],
    ['room patch regenerate_qr=false', ['PATCH', room, { regenerate_qr: false }], TOKENS.admin],
    ['schedule with end before start', ['POST', `${room}/schedules`, { assigned_to: ID.staff, frequency: 'daily', window_start: '10:00', window_end: '09:00' }], TOKENS.admin],
    ['schedule with bad frequency', ['POST', `${room}/schedules`, { assigned_to: ID.staff, frequency: 'monthly', window_start: '08:00', window_end: '09:00' }], TOKENS.admin],
    ['schedule with bad time format', ['POST', `${room}/schedules`, { assigned_to: ID.staff, frequency: 'daily', window_start: '8am', window_end: '9am' }], TOKENS.admin],
    ['schedule patch with empty body', ['PATCH', `/schedules/${ID.schedule}`, {}], TOKENS.admin],
    ['scan with a bad uuid', ['POST', '/scans', { ...scanBody, scan_id: 'bad' }], TOKENS.staff],
    ['scan with a non-ISO time', ['POST', '/scans', { ...scanBody, scanned_at: 'yesterday' }], TOKENS.staff],
    ['sync with an empty list', ['POST', '/scans/sync', { scans: [] }], TOKENS.staff],
    ['sync with 101 scans', ['POST', '/scans/sync', { scans: Array.from({ length: 101 }, () => scanBody) }], TOKENS.staff],
    ['photo with a bad scan id', ['POST', '/scans/bad/photo'], TOKENS.staff],
    ['my scans with page_size 101', ['GET', '/scans/my?page_size=101'], TOKENS.staff],
    ['my scans with page 0', ['GET', '/scans/my?page=0'], TOKENS.staff],
    ['admin scans with a bad room id', ['GET', '/scans?room_id=bad'], TOKENS.admin],
    ['overdue with a bad date', ['GET', '/reports/overdue?from=bad'], TOKENS.admin],
    ['overdue range over 92 days', ['GET', '/reports/overdue?from=1900-01-01'], TOKENS.admin],
    ['proof without room', ['GET', '/reports/proof?from=2026-12-01&to=2026-12-02&format=csv'], TOKENS.admin],
    ['proof with an unknown format', ['GET', `/reports/proof?room_id=${ID.room}&from=2026-12-01&to=2026-12-02&format=xls`], TOKENS.admin],
    ['push token empty', ['PUT', '/auth/me/push-token', { token: '' }], TOKENS.staff],
  ];

  it.each(cases)('%s', async (_name, route, token) => {
    const res = await call(route, token ? bearer(token) : {});
    // the "short password" case uses a staff token on a public route, which must simply be ignored
    expect(res.statusCode).toBe(400);
    expectErrorShape(res.json(), 400);
    expect(res.json().error).toBe('Bad Request');
  });

  it('lists the offending fields in English and Arabic', async () => {
    const en = await app.inject({ method: 'POST', url: '/auth/login', payload: { email: 'bad' } });
    expect(en.json().message).toBe('Invalid request: email, password');
    const ar = await app.inject({ method: 'POST', url: '/auth/login', headers: { 'accept-language': 'ar' }, payload: { email: 'bad' } });
    expect(ar.json()).toMatchObject({ statusCode: 400, error: 'Bad Request', message: 'طلب غير صالح: email, password' });
  });

  it('localizes custom rules (window order, empty patch, range)', async () => {
    const sched = { assigned_to: ID.staff, frequency: 'daily', window_start: '10:00', window_end: '09:00' };
    const en = await app.inject({ method: 'POST', url: `/rooms/${ID.room}/schedules`, headers: bearer(TOKENS.admin), payload: sched });
    expect(en.json().message).toBe('window_end must be after window_start');
    const ar = await app.inject({ method: 'POST', url: `/rooms/${ID.room}/schedules`, headers: { ...bearer(TOKENS.admin), 'accept-language': 'ar' }, payload: sched });
    expect(ar.json().message).toBe('يجب أن يكون وقت النهاية بعد وقت البداية');
    const empty = await app.inject({ method: 'PATCH', url: `/rooms/${ID.room}`, headers: { ...bearer(TOKENS.admin), 'accept-language': 'ar' }, payload: {} });
    expect(empty.json().message).toBe('يجب إرسال حقل واحد على الأقل للتحديث');
  });

  it('answers malformed JSON with a 400 in the standard format', async () => {
    const res = await app.inject({ method: 'POST', url: '/auth/login', headers: { 'content-type': 'application/json' }, payload: '{bad json' });
    expect(res.statusCode).toBe(400);
    expectErrorShape(res.json(), 400);
  });
});

describe('platform behaviour', () => {
  it('GET /health is public', async () => {
    const res = await app.inject({ method: 'GET', url: '/health' });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ status: 'ok' });
  });

  it('unknown routes return the standard 404 body, localized', async () => {
    const en = await app.inject({ method: 'GET', url: '/nope?x=1' });
    expect(en.json()).toEqual({ statusCode: 404, error: 'Not Found', message: 'Route GET /nope not found' });
    const ar = await app.inject({ method: 'GET', url: '/nope', headers: { 'accept-language': 'ar' } });
    expect(ar.json().message).toBe('المسار GET /nope غير موجود');
  });

  it('CORS allows Accept-Language and exposes Content-Disposition for the dashboard origin', async () => {
    const res = await app.inject({
      method: 'OPTIONS',
      url: '/rooms',
      headers: { origin: 'http://localhost:5173', 'access-control-request-method': 'GET', 'access-control-request-headers': 'authorization,accept-language' },
    });
    expect(res.statusCode).toBe(204);
    expect(res.headers['access-control-allow-origin']).toBe('http://localhost:5173');
    expect(String(res.headers['access-control-allow-headers']).toLowerCase()).toContain('accept-language');
    const real = await app.inject({ method: 'GET', url: '/health', headers: { origin: 'http://localhost:5173' } });
    expect(String(real.headers['access-control-expose-headers'])).toContain('Content-Disposition');
  });

  it('does not allow other origins', async () => {
    const res = await app.inject({ method: 'GET', url: '/health', headers: { origin: 'https://evil.example' } });
    expect(res.headers['access-control-allow-origin']).toBeUndefined();
  });
});
