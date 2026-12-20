import { randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { bearer, ID, installFakeSupabase, makeApp, QR, TOKENS, type FakeState } from '../helpers/fakeSupabase.js';

let app: FastifyInstance;
let state: FakeState;
beforeAll(async () => {
  state = await installFakeSupabase();
  app = await makeApp();
});
afterAll(async () => {
  await app.close();
});

const staff = bearer(TOKENS.staff);
const input = (over: Record<string, unknown> = {}) => ({ scan_id: randomUUID(), qr_token: QR, scanned_at: new Date().toISOString(), ...over });
const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(64, 1)]);
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(64, 1)]);

function multipart(parts: { name: string; filename: string; type: string; data: Buffer }[]): { payload: Buffer; headers: Record<string, string> } {
  const boundary = '----testboundary';
  const chunks: Buffer[] = [];
  for (const p of parts) {
    chunks.push(Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="${p.name}"; filename="${p.filename}"\r\nContent-Type: ${p.type}\r\n\r\n`), p.data, Buffer.from('\r\n'));
  }
  chunks.push(Buffer.from(`--${boundary}--\r\n`));
  return { payload: Buffer.concat(chunks), headers: { 'content-type': `multipart/form-data; boundary=${boundary}` } };
}

describe('POST /scans', () => {
  it('creates a scan (201) then treats a retry as a duplicate (200, same row)', async () => {
    const body = input({ checklist: [{ label: 'Mop', done: true }] });
    const first = await app.inject({ method: 'POST', url: '/scans', headers: staff, payload: body });
    expect(first.statusCode).toBe(201);
    expect(first.json().duplicate).toBe(false);
    expect(first.json().scan).toMatchObject({
      id: body.scan_id, room: { id: ID.room, name: 'Main Lobby', floor: 1 }, user: { id: ID.staff, name: 'Ahmed Hassan' },
      checklist: [{ label: 'Mop', done: true }], photo_signed_url: null, audit_hash: null,
    });
    const retry = await app.inject({ method: 'POST', url: '/scans', headers: staff, payload: body });
    expect(retry.statusCode).toBe(200);
    expect(retry.json().duplicate).toBe(true);
    expect(retry.json().scan.id).toBe(body.scan_id);
    expect([...state.scans.keys()].filter((k) => k === body.scan_id)).toHaveLength(1);
  });

  it('maps scan rule errors to HTTP codes with localized messages', async () => {
    const unknown = await app.inject({ method: 'POST', url: '/scans', headers: staff, payload: input({ qr_token: 'UNKNOWN' }) });
    expect(unknown.statusCode).toBe(404);
    expect(unknown.json()).toEqual({ statusCode: 404, error: 'Not Found', message: 'Room not found for this QR code' });
    const ar = await app.inject({ method: 'POST', url: '/scans', headers: { ...staff, 'accept-language': 'ar' }, payload: input({ qr_token: 'UNKNOWN' }) });
    expect(ar.json().message).toBe('لم يتم العثور على غرفة لرمز QR هذا');
    const future = await app.inject({ method: 'POST', url: '/scans', headers: staff, payload: input({ qr_token: 'FUTURE' }) });
    expect(future.statusCode).toBe(422);
    expect(future.json().message).toBe('The scan time is in the future');
  });

  it('never leaks database internals on unexpected failures', async () => {
    const res = await app.inject({ method: 'POST', url: '/scans', headers: staff, payload: input({ qr_token: 'BOOM' }) });
    expect(res.statusCode).toBe(500);
    expect(res.json()).toEqual({ statusCode: 500, error: 'Internal Server Error', message: 'Internal server error' });
    expect(res.body).not.toContain('secret');
  });
});

describe('POST /scans/sync', () => {
  it('returns one result per scan: created, duplicate and error', async () => {
    const a = input();
    const b = input();
    await app.inject({ method: 'POST', url: '/scans', headers: staff, payload: a });
    const res = await app.inject({
      method: 'POST', url: '/scans/sync', headers: staff,
      payload: { scans: [a, b, input({ qr_token: 'UNKNOWN' })] },
    });
    expect(res.statusCode).toBe(200);
    const { results } = res.json();
    expect(results.map((r: { status: string }) => r.status)).toEqual(['duplicate', 'created', 'error']);
    expect(results[0].scan.id).toBe(a.scan_id);
    expect(results[2].error).toBe('Room not found for this QR code');
    expect(results[2].code).toBe('scanRoomNotFound');
    expect(results[2].status_code).toBe(404);
    expect(results[2].retryable).toBe(false);
    expect(results[2].scan).toBeUndefined();
  });

  it('marks 500 sync errors as retryable and CS008 as non-retryable', async () => {
    const res = await app.inject({
      method: 'POST', url: '/scans/sync', headers: staff,
      payload: { scans: [input({ qr_token: 'OUTSIDE' }), input({ qr_token: 'BOOM' })] },
    });
    expect(res.statusCode).toBe(200);
    const { results } = res.json();
    expect(results[0]).toMatchObject({ status: 'error', code: 'scanOutsideSchedule', status_code: 422, retryable: false });
    expect(results[1]).toMatchObject({ status: 'error', code: 'internal', status_code: 500, retryable: true });
  });

  it('localizes per-item errors', async () => {
    const res = await app.inject({ method: 'POST', url: '/scans/sync', headers: { ...staff, 'accept-language': 'ar' }, payload: { scans: [input({ qr_token: 'UNKNOWN' })] } });
    expect(res.json().results[0].error).toBe('لم يتم العثور على غرفة لرمز QR هذا');
  });
});

describe('POST /scans/:id/photo', () => {
  async function newScan() {
    const body = input();
    await app.inject({ method: 'POST', url: '/scans', headers: staff, payload: body });
    return body.scan_id;
  }

  it('uploads a JPEG to {user}/{scan}.jpg and returns a signed URL', async () => {
    const id = await newScan();
    const m = multipart([{ name: 'file', filename: 'p.jpg', type: 'image/jpeg', data: JPEG }]);
    const res = await app.inject({ method: 'POST', url: `/scans/${id}/photo`, headers: { ...staff, ...m.headers }, payload: m.payload });
    expect(res.statusCode).toBe(200);
    expect(res.json().scan.id).toBe(id);
    expect(res.json().scan.photo_signed_url).toMatch(new RegExp(`^https://offline\\.invalid/storage/v1/object/sign/scan-photos/${ID.staff}/${id}\\.jpg\\?token=`));
    expect(res.json().scan.photo_url).toBeUndefined();
    expect(state.photos.at(-1)).toBe(`${ID.staff}/${id}.jpg`);
  });

  it('accepts PNG and stores it with a .png extension', async () => {
    const id = await newScan();
    const m = multipart([{ name: 'file', filename: 'p.png', type: 'image/png', data: PNG }]);
    const res = await app.inject({ method: 'POST', url: `/scans/${id}/photo`, headers: { ...staff, ...m.headers }, payload: m.payload });
    expect(res.statusCode).toBe(200);
    expect(state.photos.at(-1)).toBe(`${ID.staff}/${id}.png`);
  });

  it('rejects replacing an already attached photo with 409 instead of returning 200', async () => {
    const id = await newScan();
    const first = multipart([{ name: 'file', filename: 'first.jpg', type: 'image/jpeg', data: JPEG }]);
    const r1 = await app.inject({ method: 'POST', url: `/scans/${id}/photo`, headers: { ...staff, ...first.headers }, payload: first.payload });
    expect(r1.statusCode).toBe(200);

    const second = multipart([{ name: 'file', filename: 'second.jpg', type: 'image/jpeg', data: JPEG }]);
    const r2 = await app.inject({ method: 'POST', url: `/scans/${id}/photo`, headers: { ...staff, ...second.headers }, payload: second.payload });
    expect(r2.statusCode).toBe(409);
    expect(r2.json().message).toBe('A proof photo is already attached to this scan');
  });

  it('rejects other types (415), mismatched content (400), oversize (413) and missing scans (404), localized', async () => {
    const id = await newScan();
    const txt = multipart([{ name: 'file', filename: 'a.txt', type: 'text/plain', data: Buffer.from('hi') }]);
    const t = await app.inject({ method: 'POST', url: `/scans/${id}/photo`, headers: { ...staff, ...txt.headers }, payload: txt.payload });
    expect(t.statusCode).toBe(415);
    expect(t.json().message).toBe('Only image/jpeg or image/png files are accepted');

    const fake = multipart([{ name: 'file', filename: 'a.jpg', type: 'image/jpeg', data: Buffer.from('not an image at all') }]);
    const f = await app.inject({ method: 'POST', url: `/scans/${id}/photo`, headers: { ...staff, ...fake.headers }, payload: fake.payload });
    expect(f.statusCode).toBe(400);

    const big = multipart([{ name: 'file', filename: 'b.jpg', type: 'image/jpeg', data: Buffer.concat([JPEG, Buffer.alloc(4 * 1024 * 1024 + 10, 1)]) }]);
    const b = await app.inject({ method: 'POST', url: `/scans/${id}/photo`, headers: { ...staff, ...big.headers }, payload: big.payload });
    expect(b.statusCode).toBe(413);
    expect(b.json().statusCode).toBe(413);

    const ok = multipart([{ name: 'file', filename: 'p.jpg', type: 'image/jpeg', data: JPEG }]);
    const missing = await app.inject({ method: 'POST', url: `/scans/${ID.unknown}/photo`, headers: { ...staff, ...ok.headers, 'accept-language': 'ar' }, payload: ok.payload });
    expect(missing.statusCode).toBe(404);
    expect(missing.json().message).toBe('عملية المسح غير موجودة');

    const wrongField = multipart([{ name: 'photo', filename: 'p.jpg', type: 'image/jpeg', data: JPEG }]);
    const w = await app.inject({ method: 'POST', url: `/scans/${id}/photo`, headers: { ...staff, ...wrongField.headers }, payload: wrongField.payload });
    expect(w.statusCode).toBe(400);
  });

  it('requires a file', async () => {
    const id = await newScan();
    const res = await app.inject({ method: 'POST', url: `/scans/${id}/photo`, headers: { ...staff, 'content-type': 'application/json' }, payload: {} });
    expect(res.statusCode).toBeGreaterThanOrEqual(400);
    expect(Object.keys(res.json()).sort()).toEqual(['error', 'message', 'statusCode']);
  });
});

describe('scan history', () => {
  it('GET /scans/my is paginated', async () => {
    const res = await app.inject({ method: 'GET', url: '/scans/my?page=1&page_size=5', headers: staff });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(Object.keys(body).sort()).toEqual(['items', 'page', 'page_size', 'total']);
    expect(body.page).toBe(1);
    expect(body.page_size).toBe(5);
    expect(body.total).toBe(state.scans.size);
    expect(body.items[0]).toMatchObject({ room: { name: 'Main Lobby' }, user: { name: 'Ahmed Hassan' }, audit_hash: null });
    expect(body.items[0].photo_url).toBeUndefined();
    const defaults = await app.inject({ method: 'GET', url: '/scans/my', headers: staff });
    expect(defaults.json()).toMatchObject({ page: 1, page_size: 20 });
  });

  it('GET /scans (admin) lists all scans with the audit hash', async () => {
    const res = await app.inject({ method: 'GET', url: `/scans?room_id=${ID.room}&from=2026-12-01&to=2026-12-31&page_size=100`, headers: bearer(TOKENS.admin) });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ page: 1, page_size: 100 });
    expect(res.json().items.length).toBeGreaterThan(0);
    expect(res.json().items[0].audit_hash).toBe('h'.repeat(64));
    expect(typeof res.json().total).toBe('number');
  });
});
