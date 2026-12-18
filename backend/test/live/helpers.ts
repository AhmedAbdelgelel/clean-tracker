import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import type { FastifyInstance } from 'fastify';
import type { z } from 'zod';

// Load backend/.env (gitignored) for the Supabase URL/key and the TEST_* seed credentials.
if (existsSync('.env')) process.loadEnvFile('.env');
process.env['LOG_LEVEL'] = 'silent';

export function requireEnv(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Missing env var ${name} (see .env.example)`);
  return v;
}

export interface Account {
  token: string;
  id: string;
  role: 'staff' | 'admin';
}

export interface LiveContext {
  app: FastifyInstance;
  admin: Account;
  staff: Account;
  /** A room whose active schedule is assigned to the staff test account, with its QR token (never printed). */
  room: { id: string; name: string; floor: number; qr_token: string };
  auth: (a: Account, lang?: string) => Record<string, string>;
}

export const auth = (a: Account, lang?: string): Record<string, string> => ({
  authorization: `Bearer ${a.token}`,
  ...(lang ? { 'accept-language': lang } : {}),
});

async function login(app: FastifyInstance, email: string, password: string): Promise<Account> {
  const res = await app.inject({ method: 'POST', url: '/auth/login', payload: { email, password } });
  if (res.statusCode !== 200) throw new Error(`login failed for ${email}: HTTP ${res.statusCode}`);
  const body = res.json() as { session: { access_token: string }; user: { id: string; role: 'staff' | 'admin' } };
  return { token: body.session.access_token, id: body.user.id, role: body.user.role };
}

export async function liveContext(): Promise<LiveContext> {
  const { buildApp } = await import('../../src/app.js');
  const app = buildApp();
  await app.ready();
  const admin = await login(app, requireEnv('TEST_ADMIN_EMAIL'), requireEnv('TEST_ADMIN_PASSWORD'));
  const staff = await login(app, requireEnv('TEST_STAFF_EMAIL'), requireEnv('TEST_STAFF_PASSWORD'));

  const res = await app.inject({ method: 'GET', url: '/rooms?active=true', headers: auth(admin) });
  const rooms = res.json() as { id: string; name: string; floor: number; qr_token: string; schedules: { assigned_to: string; is_active: boolean }[] }[];
  const room = rooms.find((r) => r.schedules.some((s) => s.is_active && s.assigned_to === staff.id));
  if (!room) throw new Error('No active room assigned to the staff test account (run supabase/seed.sql)');
  return { app, admin, staff, room: { id: room.id, name: room.name, floor: room.floor, qr_token: room.qr_token }, auth };
}

/** Fails with the schema issues only (never echoes the data, which may contain tokens). */
export function expectSchema<T extends z.ZodType>(schema: T, data: unknown, label: string): z.infer<T> {
  const parsed = schema.safeParse(data);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `${i.path.join('.') || '(root)'}: ${i.message}`).join('; ');
    throw new Error(`${label} does not match the client contract: ${issues}`);
  }
  return parsed.data;
}

export const newScan = (qr: string, over: Record<string, unknown> = {}): { scan_id: string; qr_token: string; scanned_at: string; checklist?: unknown } => ({
  scan_id: randomUUID(),
  qr_token: qr,
  scanned_at: new Date().toISOString(),
  ...over,
});

/** Minimal valid JPEG-like payload (magic bytes + filler); the API validates type and magic bytes only. */
export const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00]), Buffer.alloc(512, 7), Buffer.from([0xff, 0xd9])]);

export function multipartFile(data: Buffer, filename = 'proof.jpg', type = 'image/jpeg') {
  const boundary = '----livetest';
  const payload = Buffer.concat([
    Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${filename}"\r\nContent-Type: ${type}\r\n\r\n`),
    data,
    Buffer.from(`\r\n--${boundary}--\r\n`),
  ]);
  return { payload, headers: { 'content-type': `multipart/form-data; boundary=${boundary}` } };
}

/** Parses the label/value rows of the report CSV (header + summary blocks). */
export function csvValue(csv: string, label: string): string | undefined {
  const line = csv.replace(/^\uFEFF/, '').split('\r\n').find((l) => l.startsWith(`${label},`));
  return line?.slice(label.length + 1);
}
