import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { dashboard, errorBody, mobile, paginated } from './contracts.js';
import { auth, expectSchema, liveContext, newScan, type LiveContext } from './helpers.js';

let ctx: LiveContext;
beforeAll(async () => {
  ctx = await liveContext();
});
afterAll(async () => {
  await ctx.app.close();
});

const get = (url: string, who: 'admin' | 'staff', lang?: string) =>
  ctx.app.inject({ method: 'GET', url, headers: auth(ctx[who], lang) });

describe('dashboard contract (dashboard/src/lib/types.ts)', () => {
  it('GET /rooms -> Room[] with schedules and assignee', async () => {
    const res = await get('/rooms', 'admin');
    expect(res.statusCode).toBe(200);
    const rooms = res.json() as unknown[];
    expect(rooms.length).toBeGreaterThanOrEqual(12);
    rooms.forEach((r) => expectSchema(dashboard.room, r, 'Room'));
  });

  it('GET /staff -> Profile[] (staff only)', async () => {
    const res = await get('/staff', 'admin');
    const list = res.json() as { role: string }[];
    expect(list.length).toBeGreaterThanOrEqual(3);
    list.forEach((p) => {
      expectSchema(dashboard.loginResponse.shape.user, p, 'Profile');
      expect(p.role).toBe('staff');
    });
  });

  it('GET /scans -> Paginated<ScanView> with audit_hash', async () => {
    const res = await get('/scans?page=1&page_size=20', 'admin');
    expect(res.statusCode).toBe(200);
    const page = expectSchema(paginated(dashboard.scanView), res.json(), 'Paginated<ScanView>');
    expect(page.items.length).toBeGreaterThan(0);
    expect(page.items.every((s) => s.audit_hash !== null)).toBe(true);
  });

  it('GET /reports/overdue -> { items: OverdueItem[] }', async () => {
    const res = await get('/reports/overdue', 'admin');
    expect(res.statusCode).toBe(200);
    const body = res.json() as { items: unknown[] };
    body.items.forEach((i) => expectSchema(dashboard.overdueItem, i, 'OverdueItem'));
  });

  it('GET /audit/verify -> AuditVerify', async () => {
    expectSchema(dashboard.auditVerify, (await get('/audit/verify', 'admin')).json(), 'AuditVerify');
  });

  it('GET /auth/me -> Profile', async () => {
    expectSchema(dashboard.loginResponse.shape.user, (await get('/auth/me', 'admin')).json(), 'Profile');
  });
});

describe('mobile contract (mobile/src/api/types.ts)', () => {
  it('POST /auth/login -> AuthResult', async () => {
    const res = await ctx.app.inject({ method: 'POST', url: '/auth/login', payload: { email: process.env['TEST_STAFF_EMAIL'], password: process.env['TEST_STAFF_PASSWORD'] } });
    expectSchema(mobile.authResult, res.json(), 'AuthResult');
  });

  it('GET /rooms/my -> MyRoom[] (sha256 qr_hash, never a QR token)', async () => {
    const res = await get('/rooms/my', 'staff');
    expect(res.statusCode).toBe(200);
    const rooms = res.json() as unknown[];
    expect(rooms.length).toBeGreaterThan(0);
    rooms.forEach((r) => expectSchema(mobile.myRoom, r, 'MyRoom'));
    expect(res.body).not.toMatch(/CT-F-?\d+-/);
  });

  it('qr_hash equals sha256(qr_token) so the offline app can identify rooms from a scanned QR', async () => {
    const { createHash } = await import('node:crypto');
    const mine = (await get('/rooms/my', 'staff')).json() as { room_id: string; qr_hash: string }[];
    const rooms = (await get('/rooms', 'admin')).json() as { id: string; qr_token: string }[];
    for (const m of mine) {
      const room = rooms.find((r) => r.id === m.room_id);
      expect(room).toBeDefined();
      expect(m.qr_hash).toBe(createHash('sha256').update(room?.qr_token ?? '').digest('hex'));
    }
  });

  it('GET /scans/my -> Paginated<ScanView>', async () => {
    const res = await get('/scans/my?page=1&page_size=20', 'staff');
    expect(res.statusCode).toBe(200);
    expectSchema(paginated(mobile.scanView), res.json(), 'Paginated<ScanView>');
  });

  it('POST /scans and /scans/sync return the scan shape the app reads', async () => {
    const a = newScan(ctx.room.qr_token);
    const created = await ctx.app.inject({ method: 'POST', url: '/scans', headers: auth(ctx.staff), payload: a });
    expectSchema(mobile.createScanResult(mobile.createdScan), created.json(), 'CreateScanResult');
    const sync = await ctx.app.inject({ method: 'POST', url: '/scans/sync', headers: auth(ctx.staff), payload: { scans: [a, newScan(ctx.room.qr_token), newScan('CT-F9-NOPE-NOPE-NOPE')] } });
    expectSchema(mobile.syncResponse(mobile.createdScan), sync.json(), 'SyncResponse');
  });
});

describe('error contract', () => {
  it.each([
    ['GET', '/rooms/my', undefined, 401],
    ['GET', '/rooms', 'staff', 403],
    ['GET', '/scans/my?page_size=101', 'staff', 400],
    ['GET', '/nope', undefined, 404],
  ] as const)('%s %s -> {statusCode,error,message} in English and Arabic', async (method, url, who, status) => {
    for (const lang of ['en', 'ar']) {
      const res = await ctx.app.inject({ method, url, headers: who ? auth(ctx[who], lang) : { 'accept-language': lang } });
      expect(res.statusCode).toBe(status);
      const body = expectSchema(errorBody, res.json(), 'error body');
      expect(body.statusCode).toBe(status);
      if (lang === 'ar') expect(body.message).toMatch(/[\u0600-\u06FF]/);
      else expect(body.message).not.toMatch(/[\u0600-\u06FF]/);
    }
  });
});
