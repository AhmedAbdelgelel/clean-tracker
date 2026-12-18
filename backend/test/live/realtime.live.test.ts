import { createClient, type RealtimeChannel, type SupabaseClient } from '@supabase/supabase-js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { auth, liveContext, newScan, requireEnv, type LiveContext } from './helpers.js';

let ctx: LiveContext;
let admin: SupabaseClient;
let channel: RealtimeChannel | undefined;

beforeAll(async () => {
  ctx = await liveContext();
  admin = createClient(requireEnv('SUPABASE_URL'), requireEnv('SUPABASE_ANON_KEY'), { auth: { persistSession: false, autoRefreshToken: false } });
  const { error } = await admin.auth.signInWithPassword({ email: requireEnv('TEST_ADMIN_EMAIL'), password: requireEnv('TEST_ADMIN_PASSWORD') });
  if (error) throw new Error('admin sign-in failed');
});

afterAll(async () => {
  if (channel) await admin.removeChannel(channel);
  await admin.realtime.disconnect();
  await admin.auth.signOut();
  await ctx.app.close();
});

describe('realtime feed for the dashboard', () => {
  it('delivers a scan INSERT to a subscribed admin within 10 seconds', async () => {
    const scan = newScan(ctx.room.qr_token);

    const received = new Promise<Record<string, unknown>>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('no realtime event within 10s')), 10_000);
      channel = admin
        .channel(`live-test-${Date.now()}`)
        .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'scans' }, (payload) => {
          const row = payload.new as Record<string, unknown>;
          if (row['id'] === scan.scan_id) {
            clearTimeout(timer);
            resolve(row);
          }
        });
    });

    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('realtime channel did not subscribe within 10s')), 10_000);
      channel?.subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          clearTimeout(timer);
          resolve();
        }
        if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          clearTimeout(timer);
          reject(new Error(`realtime subscription failed: ${status}`));
        }
      });
    });

    const res = await ctx.app.inject({ method: 'POST', url: '/scans', headers: auth(ctx.staff), payload: scan });
    expect(res.statusCode).toBe(201);

    const started = Date.now();
    const row = await received;
    expect(Date.now() - started).toBeLessThan(10_000);
    expect(row).toMatchObject({ id: scan.scan_id, room_id: ctx.room.id, user_id: ctx.staff.id });
    expect(Date.parse(String(row['scanned_at']))).toBe(Date.parse(scan.scanned_at));
  });
});
