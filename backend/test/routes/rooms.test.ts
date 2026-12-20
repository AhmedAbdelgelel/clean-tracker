import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { bearer, ID, installFakeSupabase, makeApp, TOKENS } from '../helpers/fakeSupabase.js';

let app: FastifyInstance;
beforeAll(async () => {
  await installFakeSupabase();
  app = await makeApp();
});
afterAll(async () => {
  await app.close();
});

const admin = bearer(TOKENS.admin);

describe('GET /rooms/my (staff)', () => {
  it('returns MyRoom[] with qr_hash and never the QR token', async () => {
    const res = await app.inject({ method: 'GET', url: '/rooms/my', headers: bearer(TOKENS.staff) });
    expect(res.statusCode).toBe(200);
    const [room] = res.json();
    expect(room).toEqual({
      schedule_id: ID.schedule, room_id: ID.room, name: 'Main Lobby', floor: 1,
      window_start: '09:00', window_end: '10:00', frequency: 'daily', status: 'due',
      last_scan_at: null, qr_hash: 'a'.repeat(64),
    });
    expect(JSON.stringify(res.json())).not.toContain('qr_token');
  });
});

describe('admin rooms and schedules', () => {
  it('GET /rooms returns paginated rooms with qr_token and schedules[] (assignee, HH:MM times)', async () => {
    const res = await app.inject({ method: 'GET', url: '/rooms?q=lobby&floor=1&active=true&page=1&page_size=20', headers: admin });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ page: 1, page_size: 20, total: 1 });
    const [room] = res.json().items;
    expect(room).toMatchObject({ id: ID.room, name: 'Main Lobby', floor: 1, is_active: true, qr_token: 'CT-F1-ABCD-EFGH-JKMN' });
    expect(room.schedules).toHaveLength(1);
    expect(room.schedules[0]).toMatchObject({
      id: ID.schedule, assigned_to: ID.staff, assignee: { id: ID.staff, name: 'Ahmed Hassan' },
      frequency: 'daily', window_start: '09:00', window_end: '10:00', is_active: true,
    });
    expect(room.cleaning_schedules).toBeUndefined();
  });

  it('POST /rooms returns 201 with the generated token', async () => {
    const res = await app.inject({ method: 'POST', url: '/rooms', headers: admin, payload: { name: 'Server Room', floor: 2 } });
    expect(res.statusCode).toBe(201);
    expect(res.json()).toMatchObject({ name: 'Server Room', floor: 2, schedules: [] });
    expect(res.json().qr_token).toMatch(/^CT-F2-/);
  });

  it('PATCH /rooms/:id updates fields and regenerates the QR in the CT-F format', async () => {
    const res = await app.inject({ method: 'PATCH', url: `/rooms/${ID.room}`, headers: admin, payload: { name: 'Lobby (renamed)', is_active: false, regenerate_qr: true } });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ id: ID.room, name: 'Lobby (renamed)', is_active: false });
    expect(res.json().qr_token).toMatch(/^CT-F1-[0-9A-HJKMNP-TV-Z]{4}-[0-9A-HJKMNP-TV-Z]{4}-[0-9A-HJKMNP-TV-Z]{4}$/);
    expect(res.json().qr_token).not.toBe('CT-F1-ABCD-EFGH-JKMN');
  });

  it('PATCH /rooms/:id answers 404 for an unknown room, localized', async () => {
    const en = await app.inject({ method: 'PATCH', url: `/rooms/${ID.unknown}`, headers: admin, payload: { name: 'x' } });
    expect(en.statusCode).toBe(404);
    expect(en.json()).toEqual({ statusCode: 404, error: 'Not Found', message: 'Room not found' });
    const ar = await app.inject({ method: 'PATCH', url: `/rooms/${ID.unknown}`, headers: { ...admin, 'accept-language': 'ar' }, payload: { name: 'x' } });
    expect(ar.json().message).toBe('الغرفة غير موجودة');
  });

  it('POST /rooms/:id/schedules returns 201 with the schedule', async () => {
    const res = await app.inject({
      method: 'POST', url: `/rooms/${ID.room}/schedules`, headers: admin,
      payload: { assigned_to: ID.staff, frequency: 'weekdays', window_start: '08:00', window_end: '09:30' },
    });
    expect(res.statusCode).toBe(201);
    expect(res.json()).toMatchObject({ room_id: ID.room, assigned_to: ID.staff, frequency: 'weekdays', window_start: '08:00', window_end: '09:30', is_active: true });
  });

  it('rejects assigning a schedule to a non-staff user or an unknown room', async () => {
    const payload = { assigned_to: ID.admin, frequency: 'daily', window_start: '08:00', window_end: '09:00' };
    const notStaff = await app.inject({ method: 'POST', url: `/rooms/${ID.room}/schedules`, headers: admin, payload });
    expect(notStaff.statusCode).toBe(400);
    expect(notStaff.json().message).toBe('assigned_to must be an existing staff member');
    const noRoom = await app.inject({ method: 'POST', url: `/rooms/${ID.unknown}/schedules`, headers: admin, payload: { ...payload, assigned_to: ID.staff } });
    expect(noRoom.statusCode).toBe(404);
  });

  it('PATCH /schedules/:id versions timing/frequency changes instead of rewriting history', async () => {
    const versioned = await app.inject({
      method: 'PATCH',
      url: `/schedules/${ID.schedule}`,
      headers: admin,
      payload: { window_start: '10:00', window_end: '11:00' },
    });
    expect(versioned.statusCode).toBe(200);
    expect(versioned.json().id).not.toBe(ID.schedule);
    expect(versioned.json()).toMatchObject({ window_start: '10:00', window_end: '11:00', is_active: true });
    expect(typeof versioned.json().created_at).toBe('string');
  });

  it('PATCH /schedules/:id deactivates a schedule; unknown id is 404', async () => {
    const ok = await app.inject({ method: 'PATCH', url: `/schedules/${ID.schedule}`, headers: admin, payload: { is_active: false } });
    expect(ok.statusCode).toBe(200);
    expect(ok.json()).toMatchObject({ id: ID.schedule, is_active: false, window_start: '09:00' });
    const missing = await app.inject({ method: 'PATCH', url: `/schedules/${ID.unknown}`, headers: admin, payload: { is_active: false } });
    expect(missing.statusCode).toBe(404);
    expect(missing.json().message).toBe('Schedule not found');
  });

  it('GET /staff returns paginated staff members only', async () => {
    const res = await app.inject({ method: 'GET', url: '/staff?page=1&page_size=25', headers: admin });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({
      items: [{ id: ID.staff, email: 'staff@cleanplan.test', name: 'Ahmed Hassan', role: 'staff' }],
      page: 1,
      page_size: 25,
      total: 1,
    });
  });
});
