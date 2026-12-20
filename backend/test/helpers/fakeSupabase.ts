import { vi } from 'vitest';
import type { FastifyInstance } from 'fastify';

/** Stable ids used by the fixtures. */
export const ID = {
  staff: 'a0000000-0000-4000-8000-000000000002',
  admin: 'a0000000-0000-4000-8000-000000000001',
  room: 'b0000000-0000-4000-8000-000000000001',
  schedule: 'c0000000-0000-4000-8000-000000000001',
  scan: 'd0000000-0000-4000-8000-000000000001',
  unknown: 'ffffffff-ffff-4fff-8fff-ffffffffffff',
} as const;

export const TOKENS = { staff: 'staff-token', admin: 'admin-token' } as const;
export const QR = 'CT-F1-ABCD-EFGH-JKMN';

type Row = Record<string, unknown>;

export interface FakeState {
  scans: Map<string, Row>;
  photos: string[];
  rpcCalls: { fn: string; body: Row }[];
  schedules: Row[];
}

const NOW_ISO = () => new Date().toISOString();

const staffProfile = { id: ID.staff, name: 'Ahmed Hassan', email: 'staff@cleanplan.test', role: 'staff' };
const adminProfile = { id: ID.admin, name: 'Nadia Mansour', email: 'admin@cleanplan.test', role: 'admin' };

const roomRow = (): Row => ({
  id: ID.room,
  name: 'Main Lobby',
  floor: 1,
  qr_token: QR,
  is_active: true,
  created_at: '2026-12-01T00:00:00+00:00',
  cleaning_schedules: [scheduleRow()],
});

const scheduleRow = (): Row => ({
  id: ID.schedule,
  room_id: ID.room,
  assigned_to: ID.staff,
  frequency: 'daily',
  window_start: '09:00:00',
  window_end: '10:00:00',
  is_active: true,
  created_at: '2026-11-01T00:00:00+00:00',
  assignee: { id: ID.staff, name: 'Ahmed Hassan' },
  room: { id: ID.room, name: 'Main Lobby', floor: 1 },
  staff: { id: ID.staff, name: 'Ahmed Hassan' },
});

const scanView = (id: string, scannedAt: string, extra: Row = {}): Row => ({
  id,
  room: { id: ID.room, name: 'Main Lobby', floor: 1 },
  user: { id: ID.staff, name: 'Ahmed Hassan' },
  scanned_at: scannedAt,
  synced_at: NOW_ISO(),
  checklist: null,
  photo_url: null,
  ...extra,
});

const json = (data: unknown, status = 200, headers: Record<string, string> = {}): Response =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json', ...headers } });

const pgError = (code: string, message: string, status = 400): Response => json({ code, message, details: null, hint: null }, status);

/** PostgREST `eq.` filters from the query string, applied to fixture rows. */
function filterEq(rows: Row[], params: URLSearchParams): Row[] {
  return rows.filter((r) => {
    for (const [k, v] of params) {
      if (v.startsWith('eq.') && k in r && String(r[k]) !== v.slice(3)) return false;
    }
    return true;
  });
}

/**
 * Replaces the Supabase boundary: global fetch (PostgREST / Storage) and the anon client's Auth methods.
 * Nothing leaves the process.
 */
export async function installFakeSupabase(): Promise<FakeState> {
  const state: FakeState = { scans: new Map(), photos: [], rpcCalls: [], schedules: [scheduleRow()] };

  vi.stubGlobal('fetch', async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
    const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url);
    const method = init?.method ?? 'GET';
    const body: Row = typeof init?.body === 'string' ? (JSON.parse(init.body) as Row) : {};
    const wantsObject = (new Headers(init?.headers).get('accept') ?? '').includes('pgrst.object');
    const p = url.pathname;
    const countHeader = (n: number) => ({ 'content-range': n === 0 ? '*/0' : `0-${n - 1}/${n}` });

    if (p.includes('/auth/v1/user') && method === 'PUT') {
      const authHeader = new Headers(init?.headers).get('authorization') ?? '';
      if (authHeader === 'Bearer valid-reset-token-12345') {
        return json({ id: ID.staff });
      }
      return json({ error_code: 'bad_jwt', msg: 'Invalid token' }, 401);
    }

    // ---- storage
    if (p.includes('/storage/v1/object/sign/')) {
      const paths = (body['paths'] as string[]) ?? [];
      return json(paths.map((path) => ({ path, signedURL: `/object/sign/scan-photos/${path}?token=t`, error: null })));
    }
    if (p.includes('/storage/v1/object/scan-photos/')) {
      const key = decodeURIComponent(p.split('/scan-photos/')[1] ?? '');
      if (state.photos.includes(key)) {
        return json({ statusCode: '409', error: 'Duplicate', message: 'The resource already exists' }, 409);
      }
      state.photos.push(key);
      return json({ Key: 'scan-photos/x', Id: 'x' });
    }

    // ---- rpc
    if (p.includes('/rest/v1/rpc/')) {
      const fn = p.split('/rpc/')[1] ?? '';
      state.rpcCalls.push({ fn, body });
      switch (fn) {
        case 'my_rooms_today':
          return json([
            { schedule_id: ID.schedule, room_id: ID.room, name: 'Main Lobby', floor: 1, window_start: '09:00:00', window_end: '10:00:00', frequency: 'daily', status: 'due', last_scan_at: null, qr_hash: 'a'.repeat(64) },
          ]);
        case 'confirm_scan': {
          if (body['p_qr_token'] === 'UNKNOWN') return pgError('CS001', 'room not found', 404);
          if (body['p_qr_token'] === 'FUTURE') return pgError('CS003', 'scanned_at is in the future', 422);
          if (body['p_qr_token'] === 'OUTSIDE') return pgError('CS008', 'scan outside scheduled day or window', 422);
          if (body['p_qr_token'] === 'BOOM') return pgError('XX000', 'secret internal detail', 500);
          const id = String(body['p_id']);
          const existing = state.scans.get(id);
          if (existing) return json({ duplicate: true, scan: existing });
          const row = scanView(id, String(body['p_scanned_at']), { checklist: body['p_checklist'] ?? null });
          state.scans.set(id, row);
          return json({ duplicate: false, scan: row });
        }
        case 'attach_scan_photo': {
          const row = state.scans.get(String(body['p_scan_id']));
          if (!row) return pgError('CS005', 'scan not found', 404);
          if (row['photo_url']) return pgError('CS009', 'photo already attached', 409);
          row['photo_url'] = body['p_path'];
          return json(row);
        }
        case 'my_scans': {
          const items = [...state.scans.values()];
          return json({ items, total: items.length });
        }
        case 'verify_audit_chain':
          return json({ valid: true, checked: state.scans.size, first_broken_id: null });
        case 'set_my_push_token':
          return json(null);
        default:
          return pgError('PGRST202', `unknown function ${fn}`, 404);
      }
    }

    // ---- tables
    const table = p.split('/rest/v1/')[1] ?? '';
    const single = (row: Row | undefined): Response =>
      row ? json(row) : json({ code: 'PGRST116', message: 'no rows', details: null, hint: null }, 406);
    const list = (rows: Row[]): Response => json(rows, 200, countHeader(rows.length));

    switch (table) {
      case 'profiles':
        return list(filterEq([staffProfile, adminProfile], url.searchParams));
      case 'rooms': {
        if (method === 'POST') return json({ ...roomRow(), ...body, id: 'e0000000-0000-4000-8000-000000000009', qr_token: 'CT-F2-NEWW-TOKN-0001', cleaning_schedules: [] });
        const rows = filterEq([roomRow()], url.searchParams);
        if (method === 'PATCH') return single(rows[0] ? { ...rows[0], ...body } : undefined);
        return list(rows);
      }
      case 'cleaning_schedules': {
        if (method === 'POST') {
          const created = { ...scheduleRow(), ...body, id: 'c0000000-0000-4000-8000-000000000009' };
          state.schedules.push(created);
          return json(created);
        }
        const rows = filterEq(state.schedules, url.searchParams);
        if (method === 'PATCH') {
          if (rows[0]) Object.assign(rows[0], body);
          return wantsObject || rows.length === 0 ? single(rows[0]) : json([rows[0]]);
        }
        if (wantsObject) return single(rows[0]);
        return list(rows);
      }
      case 'scans': {
        const rows = filterEq([...state.scans.values()], url.searchParams);
        return list(rows);
      }
      case 'audit_log':
        return list([...state.scans.keys()].map((id, i) => ({ id: i + 1, scan_id: id, action: 'scan_confirmed', created_at: NOW_ISO(), prev_hash: 'p'.repeat(64), hash: 'h'.repeat(64) })));
      default:
        return json({ code: 'PGRST205', message: `unmocked table ${table}` }, 404);
    }
  });

  const { getAnonClient } = await import('../../src/lib/supabase.js');
  const auth = getAnonClient().auth;
  const claimsFor = (token: string): Record<string, unknown> | null => {
    if (token === TOKENS.staff) return { sub: ID.staff, email: staffProfile.email, role: 'authenticated', app_metadata: { role: 'staff' } };
    if (token === TOKENS.admin) return { sub: ID.admin, email: adminProfile.email, role: 'authenticated', app_metadata: { role: 'admin' } };
    if (token === 'anon-token') return { sub: ID.staff, role: 'anon', app_metadata: {} };
    return null;
  };
  vi.spyOn(auth, 'getClaims').mockImplementation(async (token?: string) => {
    const claims = claimsFor(token ?? '');
    return (claims
      ? { data: { claims, header: {}, signature: new Uint8Array() }, error: null }
      : { data: null, error: new Error('invalid jwt') }) as never;
  });
  vi.spyOn(auth, 'getUser').mockImplementation(async () => ({ data: { user: null }, error: new Error('invalid') }) as never);
  vi.spyOn(auth, 'signInWithPassword').mockImplementation((async (c: { email: string; password: string }) => {
    const ok = c.email === staffProfile.email && c.password === 'Staff123!';
    return ok
      ? { data: { user: { id: ID.staff, email: c.email }, session: { access_token: TOKENS.staff, refresh_token: 'r', expires_in: 3600, expires_at: 2_000_000_000 } }, error: null }
      : { data: { user: null, session: null }, error: Object.assign(new Error('Invalid login credentials'), { code: 'invalid_credentials', status: 400 }) };
  }) as never);
  vi.spyOn(auth, 'signUp').mockImplementation((async (c: { email: string }) =>
    c.email === 'taken@cleanplan.test'
      ? { data: { user: null, session: null }, error: Object.assign(new Error('User already registered'), { code: 'user_already_exists', status: 422 }) }
      : { data: { user: { id: ID.staff, email: c.email }, session: null }, error: null }) as never);
  vi.spyOn(auth, 'resetPasswordForEmail').mockImplementation((async () => ({ data: {}, error: null })) as never);

  return state;
}

export async function makeApp(): Promise<FastifyInstance> {
  const { buildApp } = await import('../../src/app.js');
  const app = buildApp();
  await app.ready();
  return app;
}

export const bearer = (token: string): Record<string, string> => ({ authorization: `Bearer ${token}` });
