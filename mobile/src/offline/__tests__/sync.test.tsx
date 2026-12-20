import React from 'react';
import { AppState } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, screen, waitFor } from '@testing-library/react-native';
import { HistoryScreen } from '../../screens/HistoryScreen';
import { RoomsScreen } from '../../screens/RoomsScreen';
import { en } from '../../i18n/en';
import { FakeApi, ROOMS, STAFF, apiError, json } from '../../test/fakeApi';
import { renderApp, renderScreen, resetWorld, setOnline, storeSession } from '../../test/harness';
import { queue, type QueuedScan } from '../queue';
import { useSync } from '../SyncProvider';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const QUEUE_KEY = 'cleantrack.offline-queue.v1';

let api: FakeApi;
let sync: ReturnType<typeof useSync>;

function Probe(): React.JSX.Element | null {
  sync = useSync();
  return null;
}

let n = 0;
const entry = (over: Partial<QueuedScan> = {}): QueuedScan => ({
  scan_id: `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`,
  qr_token: 'CT-Main Lobby',
  scanned_at: '2026-12-18T08:00:00.000Z',
  checklist: [{ label: 'Floor vacuumed & mopped', done: true }],
  user_id: STAFF.id,
  room_id: 'room-Main Lobby',
  room_name: 'Main Lobby',
  floor: 1,
  ...over,
});

const stored = async (): Promise<QueuedScan[]> => JSON.parse((await AsyncStorage.getItem(QUEUE_KEY)) ?? '[]') as QueuedScan[];
const mountProbe = async () => {
  renderApp(<Probe />);
  await waitFor(() => expect(sync).toBeDefined());
  await waitFor(() => expect(sync.online).toBe(true));
};
/** let the provider's mount-time sync settle */
const settle = () => act(async () => new Promise((r) => setTimeout(r, 30)));

beforeEach(async () => {
  api = await resetWorld();
  storeSession();
  api.withScans();
  api.on('GET /rooms/my', () => json(ROOMS)).on('GET /scans/my', () => json({ items: [], page: 1, page_size: 20, total: 0 }));
  api.on('GET /photo.jpg', () => new Response('x'));
});

describe('queueing while offline', () => {
  it('queues the scan with a UUID scan_id, the scan time and the checklist, and sends nothing', async () => {
    await mountProbe();
    act(() => setOnline(false));
    await waitFor(() => expect(sync.online).toBe(false));
    const before = new Date().toISOString();
    let outcome = '';
    await act(async () => {
      outcome = await sync.submitScan(entry({ scan_id: crypto.randomUUID(), scanned_at: new Date().toISOString() }));
    });
    expect(outcome).toBe('queued');
    const items = await stored();
    expect(items).toHaveLength(1);
    expect(items[0]?.scan_id).toMatch(UUID);
    expect(items[0]?.scanned_at >= before).toBe(true);
    expect(items[0]?.checklist).toEqual([{ label: 'Floor vacuumed & mopped', done: true }]);
    expect(api.count('POST /scans')).toBe(0);
    expect(sync.pending).toHaveLength(1);
  });

  it('queues (never loses) a scan when the request fails with a network error while "online"', async () => {
    await mountProbe();
    api.offline = true;
    const e = entry();
    let outcome = '';
    await act(async () => {
      outcome = await sync.submitScan(e);
    });
    expect(outcome).toBe('queued');
    expect((await stored()).map((i) => i.scan_id)).toEqual([e.scan_id]);
  });

  it('does not queue when the server rejects the scan (the user sees the error instead)', async () => {
    api.on('POST /scans', () => apiError(403, 'Room is not assigned to you'));
    await mountProbe();
    await act(async () => {
      await expect(sync.submitScan(entry())).rejects.toThrow('Room is not assigned to you');
    });
    expect(await stored()).toHaveLength(0);
  });

  it('shows "Pending Sync" badges on Rooms and History, and the offline banner', async () => {
    await queue.enqueue(entry({ room_id: 'room-Reception Desk', room_name: 'Reception Desk' }));
    api.on('POST /scans/sync', () => new Promise<Response>(() => undefined)); // keep it queued
    renderScreen(RoomsScreen);
    await screen.findByText('Reception Desk');
    expect(screen.getAllByText(en.status.pending).length).toBeGreaterThan(0);
    act(() => setOnline(false));
    expect(await screen.findByText(en.offline.banner)).toBeTruthy();
    expect(screen.getByText(en.offline.queuedCount(1))).toBeTruthy();
  });

  it('lists queued scans on top of History', async () => {
    api.on('POST /scans/sync', () => new Promise<Response>(() => undefined));
    await queue.enqueue(entry({ room_name: 'Conference Room A' }));
    renderScreen(HistoryScreen);
    expect(await screen.findByText(en.history.queued)).toBeTruthy();
    expect(screen.getByText('Conference Room A')).toBeTruthy();
    expect(screen.getByText(en.status.pending)).toBeTruthy();
  });
});

describe('syncing', () => {
  it('auto-syncs when connectivity returns and empties the queue', async () => {
    const e = entry();
    await queue.enqueue(e);
    api.offline = true; // the sync run at sign-in cannot reach the server
    await mountProbe();
    await settle();
    expect(await stored()).toHaveLength(1);

    api.offline = false;
    act(() => setOnline(false));
    await waitFor(() => expect(sync.online).toBe(false));
    act(() => setOnline(true));
    await waitFor(async () => expect(await stored()).toHaveLength(0));
    const call = api.calls.filter((c) => c.path === '/scans/sync').pop();
    expect((call?.body as { scans: { scan_id: string }[] }).scans.map((s) => s.scan_id)).toEqual([e.scan_id]);
    expect(sync.pending).toHaveLength(0);
  });

  it('removes both "created" and "duplicate" results from the queue', async () => {
    const a = entry();
    const b = entry();
    api.serverScans.set(b.scan_id, true); // server already has b
    await queue.enqueue(a);
    await queue.enqueue(b);
    await mountProbe();
    await waitFor(async () => expect(await stored()).toHaveLength(0));
  });

  it('keeps entries whose result is an error and records why', async () => {
    const bad = entry();
    const good = entry();
    api.on('POST /scans/sync', (c) => {
      const b = c.body as { scans: { scan_id: string }[] };
      return json({
        results: b.scans.map((s) =>
          s.scan_id === bad.scan_id ? { scan_id: s.scan_id, status: 'error', error: 'scanned_at too old' } : { scan_id: s.scan_id, status: 'created' },
        ),
      });
    });
    await queue.enqueue(bad);
    await queue.enqueue(good);
    await mountProbe();
    await waitFor(async () => expect((await stored()).map((i) => i.scan_id)).toEqual([bad.scan_id]));
    expect((await stored())[0]?.lastError).toBe('scanned_at too old');
  });

  it('never retries permanently rejected scans automatically and stores qr_token outside AsyncStorage', async () => {
    const bad = entry({ qr_token: 'SECRET-QR-TOKEN-123' });
    await queue.enqueue(bad);
    const rawAsync = (await AsyncStorage.getItem(QUEUE_KEY)) ?? '';
    expect(rawAsync).not.toContain('SECRET-QR-TOKEN-123');

    api.on('POST /scans/sync', (c) => {
      const b = c.body as { scans: { scan_id: string }[] };
      return json({
        results: b.scans.map((s) => ({
          scan_id: s.scan_id,
          status: 'error',
          error: 'Room not found for this QR code',
          code: 'scanRoomNotFound',
          status_code: 404,
          retryable: false,
        })),
      });
    });

    await mountProbe();
    await waitFor(async () => expect((await stored())[0]?.permanentError).toBe(true));
    const countAfterFirst = api.count('POST /scans/sync');
    await act(async () => sync.syncNow());
    expect(api.count('POST /scans/sync')).toBe(countAfterFirst);

    await act(async () => sync.dismissItem(bad.scan_id));
    expect(await stored()).toHaveLength(0);
  });

  it('keeps everything on a network failure and retries later with the SAME scan_id (no duplicates)', async () => {
    const e = entry();
    await queue.enqueue(e);
    api.offline = true;
    await mountProbe();
    await settle();
    await act(async () => sync.syncNow());
    expect((await stored()).map((i) => i.scan_id)).toEqual([e.scan_id]);

    api.offline = false;
    await act(async () => sync.syncNow());
    await waitFor(async () => expect(await stored()).toHaveLength(0));
    // retry again after success: nothing left to send, server still holds exactly one scan
    await act(async () => sync.syncNow());
    expect([...api.serverScans.keys()]).toEqual([e.scan_id]);
    const sentIds = api.calls.filter((c) => c.path === '/scans/sync').flatMap((c) => (c.body as { scans: { scan_id: string }[] }).scans.map((s) => s.scan_id));
    expect(new Set(sentIds)).toEqual(new Set([e.scan_id]));
  });

  it('a lost response (server stored it, client saw a failure) is resolved as "duplicate" on retry', async () => {
    const e = entry();
    await queue.enqueue(e);
    // server stores the scan but the client never receives the answer
    api.on('POST /scans/sync', (c) => {
      for (const s of (c.body as { scans: { scan_id: string }[] }).scans) api.serverScans.set(s.scan_id, true);
      throw new TypeError('Network request failed');
    });
    await mountProbe();
    await settle();
    expect(await stored()).toHaveLength(1);
    api.withScans(); // connection recovers
    await act(async () => sync.syncNow());
    await waitFor(async () => expect(await stored()).toHaveLength(0));
    expect(api.serverScans.size).toBe(1);
  });

  it('uploads queued photos after the scan is synced and then removes the entry', async () => {
    const e = entry({ photoUri: 'file:///photo.jpg' });
    await queue.enqueue(e);
    await mountProbe();
    await waitFor(async () => expect(await stored()).toHaveLength(0));
    const order = api.calls.map((c) => `${c.method} ${c.path}`).filter((p) => p.includes('/scans'));
    expect(order.indexOf('POST /scans/sync')).toBeGreaterThanOrEqual(0);
    expect(order.indexOf(`POST /scans/${e.scan_id}/photo`)).toBeGreaterThan(order.indexOf('POST /scans/sync'));
  });

  it('keeps only the photo outstanding when its upload fails, without re-sending the scan', async () => {
    const e = entry({ photoUri: 'file:///photo.jpg' });
    await queue.enqueue(e);
    let failPhoto = true;
    api.on('POST /scans/:id/photo', () => {
      if (failPhoto) throw new TypeError('Network request failed');
      return json({ scan: { id: e.scan_id } });
    });
    await mountProbe();
    await settle();
    let items = await stored();
    expect(items).toHaveLength(1);
    expect(items[0]?.scanSynced).toBe(true);
    const syncCalls = api.count('POST /scans/sync');

    failPhoto = false;
    await act(async () => sync.syncNow());
    await waitFor(async () => expect(await stored()).toHaveLength(0));
    expect(api.count('POST /scans/sync')).toBe(syncCalls); // scan was not sent again
    items = await stored();
    expect(items).toHaveLength(0);
  });

  it('drops only the photo (the scan is saved) when the server permanently rejects it', async () => {
    const e = entry({ photoUri: 'file:///photo.jpg' });
    await queue.enqueue(e);
    api.on('POST /scans/:id/photo', () => apiError(415, 'Unsupported file type'));
    await mountProbe();
    await waitFor(async () => expect(await stored()).toHaveLength(0));
    expect(api.serverScans.has(e.scan_id)).toBe(true);
  });

  it('never touches another user’s queued scans', async () => {
    const mine = entry();
    const theirs = entry({ user_id: 'someone-else' });
    await queue.enqueue(mine);
    await queue.enqueue(theirs);
    await mountProbe();
    await waitFor(async () => expect((await stored()).map((i) => i.scan_id)).toEqual([theirs.scan_id]));
  });

  it('syncs when the app returns to the foreground', async () => {
    const handlers: ((state: string) => void)[] = [];
    jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, handler) => {
      handlers.push(handler as (state: string) => void);
      return { remove: () => undefined };
    });
    await mountProbe();
    await settle();
    const e = entry();
    await queue.enqueue(e);
    expect(api.serverScans.has(e.scan_id)).toBe(false);
    await act(async () => {
      handlers.forEach((h) => h('active'));
    });
    await waitFor(() => expect(api.serverScans.has(e.scan_id)).toBe(true));
    await waitFor(async () => expect(await stored()).toHaveLength(0));
    jest.restoreAllMocks();
  });
});

describe('submitting while online', () => {
  it('posts /scans with the client scan_id and returns "saved"', async () => {
    await mountProbe();
    const e = entry({ scan_id: crypto.randomUUID() });
    let outcome = '';
    await act(async () => {
      outcome = await sync.submitScan(e);
    });
    expect(outcome).toBe('saved');
    expect((api.calls.find((c) => c.path === '/scans')?.body as { scan_id: string }).scan_id).toBe(e.scan_id);
    expect(await stored()).toHaveLength(0);
  });

  it('submitting the same scan_id twice is a duplicate, never a second scan', async () => {
    await mountProbe();
    const e = entry();
    await act(async () => {
      await sync.submitScan(e);
      await sync.submitScan(e);
    });
    expect(api.serverScans.size).toBe(1);
    expect(api.count('POST /scans')).toBe(2);
  });

  it('queues only the photo ("photo-pending") when the scan saved but the photo upload failed', async () => {
    api.on('POST /scans/:id/photo', () => {
      throw new TypeError('Network request failed');
    });
    await mountProbe();
    const e = entry({ photoUri: 'file:///photo.jpg' });
    let outcome = '';
    await act(async () => {
      outcome = await sync.submitScan(e);
    });
    expect(outcome).toBe('photo-pending');
    expect((await stored())[0]?.scanSynced).toBe(true);
  });
});
