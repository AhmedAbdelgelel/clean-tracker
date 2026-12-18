import { createClient } from '@supabase/supabase-js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { auth, expectSchema, liveContext, requireEnv, type LiveContext } from './helpers.js';
import { dashboard, errorBody } from './contracts.js';

let ctx: LiveContext;
beforeAll(async () => {
  ctx = await liveContext();
});
afterAll(async () => {
  await ctx.app.close();
});

/** supabase-js client acting as a real signed-in user (what a malicious client could do directly). */
async function userClient(email: string, password: string) {
  const client = createClient(requireEnv('SUPABASE_URL'), requireEnv('SUPABASE_ANON_KEY'), { auth: { persistSession: false, autoRefreshToken: false } });
  const { error } = await client.auth.signInWithPassword({ email, password });
  if (error) throw new Error(`direct sign-in failed for ${email}`);
  return client;
}

describe('auth and roles', () => {
  it('login returns the session + profile matching the dashboard contract', async () => {
    const res = await ctx.app.inject({ method: 'POST', url: '/auth/login', payload: { email: requireEnv('TEST_STAFF_EMAIL'), password: requireEnv('TEST_STAFF_PASSWORD') } });
    expect(res.statusCode).toBe(200);
    expectSchema(dashboard.loginResponse, res.json(), 'POST /auth/login');
  });

  it('rejects wrong credentials in both languages', async () => {
    const payload = { email: requireEnv('TEST_STAFF_EMAIL'), password: 'definitely-wrong' };
    const en = await ctx.app.inject({ method: 'POST', url: '/auth/login', payload });
    expect(en.statusCode).toBe(401);
    expectSchema(errorBody, en.json(), 'error body');
    const ar = await ctx.app.inject({ method: 'POST', url: '/auth/login', headers: { 'accept-language': 'ar' }, payload });
    expect(ar.json().message).toBe('البريد الإلكتروني أو كلمة المرور غير صحيحة');
  });

  it('GET /auth/me returns the right role per account (role comes from the JWT claim)', async () => {
    const staff = await ctx.app.inject({ method: 'GET', url: '/auth/me', headers: auth(ctx.staff) });
    expect(staff.json()).toMatchObject({ role: 'staff', id: ctx.staff.id });
    const admin = await ctx.app.inject({ method: 'GET', url: '/auth/me', headers: auth(ctx.admin) });
    expect(admin.json()).toMatchObject({ role: 'admin', id: ctx.admin.id });
    expect(ctx.staff.role).toBe('staff');
    expect(ctx.admin.role).toBe('admin');
  });

  it('enforces roles on the real API', async () => {
    expect((await ctx.app.inject({ method: 'GET', url: '/rooms', headers: auth(ctx.staff) })).statusCode).toBe(403);
    expect((await ctx.app.inject({ method: 'GET', url: '/audit/verify', headers: auth(ctx.staff) })).statusCode).toBe(403);
    expect((await ctx.app.inject({ method: 'GET', url: '/rooms/my', headers: auth(ctx.admin) })).statusCode).toBe(403);
    expect((await ctx.app.inject({ method: 'GET', url: '/rooms/my', headers: { authorization: 'Bearer garbage' } })).statusCode).toBe(401);
  });

  it('staff never receive QR tokens from /rooms/my (qr_hash only)', async () => {
    const res = await ctx.app.inject({ method: 'GET', url: '/rooms/my', headers: auth(ctx.staff) });
    expect(res.statusCode).toBe(200);
    expect(res.body).not.toContain('qr_token');
    expect(res.body).not.toContain(ctx.room.qr_token);
  });
});

describe('row level security (direct database access with each user\'s JWT)', () => {
  it('staff cannot read rooms, schedules or the audit log (0 rows)', async () => {
    const staff = await userClient(requireEnv('TEST_STAFF_EMAIL'), requireEnv('TEST_STAFF_PASSWORD'));
    for (const table of ['rooms', 'cleaning_schedules', 'audit_log']) {
      const { data, error } = await staff.from(table).select('*');
      expect(error, table).toBeNull();
      expect(data, table).toEqual([]);
    }
  });

  it('staff see only their own profile and scans', async () => {
    const staff = await userClient(requireEnv('TEST_STAFF_EMAIL'), requireEnv('TEST_STAFF_PASSWORD'));
    const profiles = await staff.from('profiles').select('id');
    expect(profiles.data).toEqual([{ id: ctx.staff.id }]);
    const scans = await staff.from('scans').select('user_id');
    expect(scans.error).toBeNull();
    expect((scans.data ?? []).every((s) => s.user_id === ctx.staff.id)).toBe(true);
  });

  it('staff writes are denied: scans, rooms, role escalation, audit log, RPC for admins', async () => {
    const staff = await userClient(requireEnv('TEST_STAFF_EMAIL'), requireEnv('TEST_STAFF_PASSWORD'));
    const insertScan = await staff.from('scans').insert({ id: crypto.randomUUID(), room_id: ctx.room.id, user_id: ctx.staff.id, scanned_at: new Date().toISOString() });
    expect(insertScan.error).not.toBeNull();
    const insertRoom = await staff.from('rooms').insert({ name: 'hack', floor: 1 });
    expect(insertRoom.error).not.toBeNull();
    const escalate = await staff.from('profiles').update({ role: 'admin' }).eq('id', ctx.staff.id);
    expect(escalate.error).not.toBeNull();
    const audit = await staff.from('audit_log').delete().neq('id', 0);
    expect(audit.error).not.toBeNull();
    const verify = await staff.rpc('verify_audit_chain');
    expect(verify.error).not.toBeNull();
    // role is unchanged
    const me = await ctx.app.inject({ method: 'GET', url: '/auth/me', headers: auth(ctx.staff) });
    expect(me.json().role).toBe('staff');
  });

  it('anonymous (no user) access to tables is denied', async () => {
    const anon = createClient(requireEnv('SUPABASE_URL'), requireEnv('SUPABASE_ANON_KEY'), { auth: { persistSession: false } });
    for (const table of ['rooms', 'scans', 'profiles', 'audit_log', 'cleaning_schedules']) {
      const { data, error } = await anon.from(table).select('*');
      expect(error !== null || (data ?? []).length === 0, table).toBe(true);
    }
  });

  it('admin can read rooms (with QR tokens) and the audit log directly', async () => {
    const admin = await userClient(requireEnv('TEST_ADMIN_EMAIL'), requireEnv('TEST_ADMIN_PASSWORD'));
    const rooms = await admin.from('rooms').select('id,qr_token');
    expect((rooms.data ?? []).length).toBeGreaterThan(0);
    const audit = await admin.from('audit_log').select('id').limit(1);
    expect((audit.data ?? []).length).toBe(1);
  });
});
