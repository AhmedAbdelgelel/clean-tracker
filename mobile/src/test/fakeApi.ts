import type { MyRoom, ScanView, SyncResultItem } from '../api/types';
import { createHash } from 'node:crypto';

export const sha = (text: string): string => createHash('sha256').update(text).digest('hex');

export const STAFF = { id: 'staff-1', email: 'staff@cleanplan.test', name: 'Ahmed Hassan', role: 'staff' as const };

export function session(expiresInSec = 3600) {
  return { access_token: 'jwt-token', refresh_token: 'refresh', expires_at: Math.floor(Date.now() / 1000) + expiresInSec };
}

export function room(over: Partial<MyRoom> & { name: string }): MyRoom {
  return {
    schedule_id: `sch-${over.name}`,
    room_id: `room-${over.name}`,
    floor: 1,
    window_start: '07:30',
    window_end: '08:30',
    frequency: 'daily',
    status: 'due',
    last_scan_at: null,
    qr_hash: sha(`CT-${over.name}`),
    ...over,
  };
}

export const ROOMS: MyRoom[] = [
  room({ name: 'Main Lobby', floor: 1, status: 'done', window_start: '07:30', window_end: '08:30' }),
  room({ name: 'Reception Desk', floor: 1, status: 'overdue', window_start: '08:00', window_end: '09:00' }),
  room({ name: 'Executive Suite', floor: 2, status: 'due', window_start: '09:30', window_end: '10:30' }),
];
export const tokenOf = (name: string): string => `CT-${name}`;

export function scanView(i: number): ScanView {
  return {
    id: `scan-${i}`,
    room: { id: 'r', name: `Cleaned Room ${i}`, floor: 1 },
    user: { id: STAFF.id, name: STAFF.name },
    scanned_at: new Date(2026, 11, 17, 9, i % 60).toISOString(),
    synced_at: new Date(2026, 11, 17, 9, i % 60).toISOString(),
    checklist: [{ label: 'a', done: true }],
    photo_signed_url: null,
    audit_hash: null,
  };
}

export interface Call {
  method: string;
  path: string;
  query: URLSearchParams;
  body: unknown;
  headers: Headers;
}

type Handler = (call: Call) => Response | Promise<Response>;

export const json = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

export const apiError = (statusCode: number, message: string): Response =>
  json({ statusCode, error: 'Error', message }, statusCode);

/** Typed in-memory API: routes keyed "METHOD /path". Unknown routes fail the test loudly. */
export class FakeApi {
  calls: Call[] = [];
  routes = new Map<string, Handler>();
  offline = false;
  /** scans the "server" has stored, by scan_id */
  serverScans = new Map<string, true>();

  on(route: string, handler: Handler): this {
    this.routes.set(route, handler);
    return this;
  }

  install(): void {
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      if (this.offline) throw new TypeError('Network request failed');
      const url = new URL(String(input));
      const method = init?.method ?? 'GET';
      let body: unknown;
      if (typeof init?.body === 'string') body = JSON.parse(init.body);
      else if (init?.body) body = init.body;
      const call: Call = { method, path: url.pathname, query: url.searchParams, body, headers: new Headers(init?.headers) };
      this.calls.push(call);
      const handler = this.routes.get(`${method} ${url.pathname}`) ?? this.match(method, url.pathname);
      if (!handler) return apiError(404, `unmocked ${method} ${url.pathname}`);
      return handler(call);
    }) as typeof fetch;
  }

  private match(method: string, path: string): Handler | undefined {
    if (method === 'POST' && /^\/scans\/[^/]+\/photo$/.test(path)) return this.routes.get('POST /scans/:id/photo');
    return undefined;
  }

  count(route: string): number {
    return this.calls.filter((c) => `${c.method} ${c.path}` === route).length;
  }

  /** Default idempotent scan endpoints. */
  withScans(): this {
    this.on('POST /scans', (c) => {
      const b = c.body as { scan_id: string };
      const dup = this.serverScans.has(b.scan_id);
      this.serverScans.set(b.scan_id, true);
      return json({ scan: { id: b.scan_id }, duplicate: dup }, dup ? 200 : 201);
    });
    this.on('POST /scans/sync', (c) => {
      const b = c.body as { scans: { scan_id: string }[] };
      const results: SyncResultItem[] = b.scans.map((s) => {
        const dup = this.serverScans.has(s.scan_id);
        this.serverScans.set(s.scan_id, true);
        return { scan_id: s.scan_id, status: dup ? 'duplicate' : 'created' };
      });
      return json({ results });
    });
    this.on('POST /scans/:id/photo', () => json({ scan: { id: 'x' } }));
    return this;
  }
}
