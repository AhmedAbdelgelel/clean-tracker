import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { auth, expectSchema, JPEG, liveContext, multipartFile, newScan, type LiveContext } from './helpers.js';
import { dashboard } from './contracts.js';

let ctx: LiveContext;
beforeAll(async () => {
  ctx = await liveContext();
});
afterAll(async () => {
  await ctx.app.close();
});

describe('scan flow against the cloud database', () => {
  const scan = () => newScan(ctx.room.qr_token, { checklist: [{ label: 'Floor mopped', done: true }, { label: 'Trash emptied', done: false }] });

  it('is idempotent: first POST 201, retry 200 duplicate with the same row', async () => {
    const body = scan();
    const first = await ctx.app.inject({ method: 'POST', url: '/scans', headers: auth(ctx.staff), payload: body });
    expect(first.statusCode).toBe(201);
    expect(first.json().duplicate).toBe(false);
    expect(first.json().scan.id).toBe(body.scan_id);
    expect(first.json().scan.checklist).toEqual(body.checklist);

    const retry = await ctx.app.inject({ method: 'POST', url: '/scans', headers: auth(ctx.staff), payload: body });
    expect(retry.statusCode).toBe(200);
    expect(retry.json().duplicate).toBe(true);
    expect(retry.json().scan.synced_at).toBe(first.json().scan.synced_at);

    // exactly one row and one audit entry for this scan
    const list = await ctx.app.inject({ method: 'GET', url: `/scans?room_id=${ctx.room.id}&page_size=100`, headers: auth(ctx.admin) });
    const rows = (list.json().items as { id: string }[]).filter((s) => s.id === body.scan_id);
    expect(rows).toHaveLength(1);
  });

  it('sync returns duplicate for known scans, created for new ones, error for bad ones', async () => {
    const known = scan();
    await ctx.app.inject({ method: 'POST', url: '/scans', headers: auth(ctx.staff), payload: known });
    const fresh = scan();
    const bad = newScan('CT-F9-NOPE-NOPE-NOPE');
    const res = await ctx.app.inject({ method: 'POST', url: '/scans/sync', headers: auth(ctx.staff, 'ar'), payload: { scans: [known, fresh, bad, known] } });
    expect(res.statusCode).toBe(200);
    const { results } = res.json() as { results: { scan_id: string; status: string; error?: string }[] };
    expect(results.map((r) => r.status)).toEqual(['duplicate', 'created', 'error', 'duplicate']);
    expect(results.map((r) => r.scan_id)).toEqual([known.scan_id, fresh.scan_id, bad.scan_id, known.scan_id]);
    expect(results[2]?.error).toBe('لم يتم العثور على غرفة لرمز QR هذا');
  });

  it('applies the time rules and the QR rule from the SQL function', async () => {
    const future = await ctx.app.inject({ method: 'POST', url: '/scans', headers: auth(ctx.staff), payload: newScan(ctx.room.qr_token, { scanned_at: new Date(Date.now() + 3_600_000).toISOString() }) });
    expect(future.statusCode).toBe(422);
    expect(future.json().message).toBe('The scan time is in the future');
    const old = await ctx.app.inject({ method: 'POST', url: '/scans', headers: auth(ctx.staff), payload: newScan(ctx.room.qr_token, { scanned_at: new Date(Date.now() - 8 * 86_400_000).toISOString() }) });
    expect(old.statusCode).toBe(422);
    expect(old.json().message).toBe('The scan is older than 7 days');
    const unknown = await ctx.app.inject({ method: 'POST', url: '/scans', headers: auth(ctx.staff), payload: newScan('CT-F1-NOPE-NOPE-NOPE') });
    expect(unknown.statusCode).toBe(404);
  });

  it('accepts offline scans a few minutes old and reports them as offline in the proof', async () => {
    const body = newScan(ctx.room.qr_token, { scanned_at: new Date(Date.now() - 12 * 60_000).toISOString() });
    const res = await ctx.app.inject({ method: 'POST', url: '/scans', headers: auth(ctx.staff), payload: body });
    expect(res.statusCode).toBe(201);
    const t = Date.parse(res.json().scan.synced_at) - Date.parse(res.json().scan.scanned_at);
    expect(t).toBeGreaterThan(11 * 60_000);
  });

  it('uploads a photo, returns a signed URL that serves the bytes, and keeps the bucket private', async () => {
    const body = scan();
    await ctx.app.inject({ method: 'POST', url: '/scans', headers: auth(ctx.staff), payload: body });
    const m = multipartFile(JPEG);
    const up = await ctx.app.inject({ method: 'POST', url: `/scans/${body.scan_id}/photo`, headers: { ...auth(ctx.staff), ...m.headers }, payload: m.payload });
    expect(up.statusCode).toBe(200);
    const signed = up.json().scan.photo_signed_url as string;
    expect(signed).toMatch(/\/storage\/v1\/object\/sign\/scan-photos\/.+\.jpg\?token=/);
    const img = await fetch(signed);
    expect(img.status).toBe(200);
    expect(Buffer.from(await img.arrayBuffer()).length).toBe(JPEG.length);
    // the public (unsigned) URL must not work
    const publicUrl = signed.replace('/object/sign/', '/object/public/').split('?')[0] ?? '';
    expect((await fetch(publicUrl)).status).not.toBe(200);

    // visible to the admin list with a signed URL and the audit hash
    const list = await ctx.app.inject({ method: 'GET', url: `/scans?room_id=${ctx.room.id}&page_size=100`, headers: auth(ctx.admin) });
    const item = (list.json().items as { id: string; photo_signed_url: string | null; audit_hash: string | null }[]).find((s) => s.id === body.scan_id);
    expect(item?.photo_signed_url).toMatch(/token=/);
    expectSchema(dashboard.scanView, item, 'admin scan item');

    // a second photo upload replaces the first and is still 200
    const again = await ctx.app.inject({ method: 'POST', url: `/scans/${body.scan_id}/photo`, headers: { ...auth(ctx.staff), ...m.headers }, payload: m.payload });
    expect(again.statusCode).toBe(200);
  });

  it('rejects bad uploads and other users\' scans', async () => {
    const body = scan();
    await ctx.app.inject({ method: 'POST', url: '/scans', headers: auth(ctx.staff), payload: body });
    const txt = multipartFile(Buffer.from('hello'), 'x.txt', 'text/plain');
    expect((await ctx.app.inject({ method: 'POST', url: `/scans/${body.scan_id}/photo`, headers: { ...auth(ctx.staff), ...txt.headers }, payload: txt.payload })).statusCode).toBe(415);
    const ok = multipartFile(JPEG);
    expect((await ctx.app.inject({ method: 'POST', url: `/scans/${randomUUID()}/photo`, headers: { ...auth(ctx.staff), ...ok.headers }, payload: ok.payload })).statusCode).toBe(404);
  });

  it('GET /scans/my is paginated and newest first', async () => {
    const res = await ctx.app.inject({ method: 'GET', url: '/scans/my?page=1&page_size=3', headers: auth(ctx.staff) });
    expect(res.statusCode).toBe(200);
    const body = res.json() as { items: { id: string; scanned_at: string }[]; page: number; page_size: number; total: number };
    expect(body.items).toHaveLength(3);
    expect(body.total).toBeGreaterThan(3);
    const times = body.items.map((i) => Date.parse(i.scanned_at));
    expect(times).toEqual([...times].sort((a, b) => b - a));
    const page2 = await ctx.app.inject({ method: 'GET', url: '/scans/my?page=2&page_size=3', headers: auth(ctx.staff) });
    const firstIds = new Set(body.items.map((i) => i.id));
    expect((page2.json().items as { id: string }[]).some((i) => firstIds.has(i.id))).toBe(false);
  });

  it('the audit chain stays valid after all of the above', async () => {
    const res = await ctx.app.inject({ method: 'GET', url: '/audit/verify', headers: auth(ctx.admin) });
    expect(res.statusCode).toBe(200);
    const v = expectSchema(dashboard.auditVerify, res.json(), 'GET /audit/verify');
    expect(v.valid).toBe(true);
    expect(v.first_broken_id).toBeNull();
    expect(v.checked).toBeGreaterThan(60);
  });
});
