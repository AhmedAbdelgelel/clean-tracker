import AsyncStorage from '@react-native-async-storage/async-storage';
import type { ChecklistItem } from '../api/types';
import { secureStorage } from '../storage';

const KEY = 'cleantrack.offline-queue.v1';
const qrKey = (scanId: string) => `cleantrack.qr.${scanId}`;

export interface QueuedScan {
  scan_id: string;
  qr_token: string;
  /** time of the QR scan (not of the sync) */
  scanned_at: string;
  checklist: ChecklistItem[];
  photoUri?: string;
  // display metadata + ownership
  user_id: string;
  room_id: string;
  room_name: string;
  floor: number;
  /** server already has the scan (created/duplicate); only the photo is outstanding */
  scanSynced?: boolean;
  lastError?: string;
  errorCode?: string;
  /** true when the server permanently rejected the scan (never retried automatically) */
  permanentError?: boolean;
}

type StoredQueuedScan = Omit<QueuedScan, 'qr_token'> & { qr_token?: string };

// All mutations are serialized so a sync run and a new enqueue never overwrite each other.
let chain: Promise<unknown> = Promise.resolve();
function exclusive<T>(fn: () => Promise<T>): Promise<T> {
  const run = chain.then(fn, fn);
  chain = run.catch(() => undefined);
  return run;
}

async function read(): Promise<QueuedScan[]> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const out: QueuedScan[] = [];
    for (const entry of parsed as StoredQueuedScan[]) {
      const secret = (await secureStorage.get(qrKey(entry.scan_id))) ?? entry.qr_token ?? '';
      out.push({ ...entry, qr_token: secret });
    }
    return out;
  } catch {
    return [];
  }
}

async function write(items: QueuedScan[]): Promise<void> {
  const metadata: StoredQueuedScan[] = items.map(({ qr_token: _secret, ...rest }) => rest);
  await AsyncStorage.setItem(KEY, JSON.stringify(metadata));
}

export const queue = {
  all: (): Promise<QueuedScan[]> => exclusive(read),

  enqueue: (item: QueuedScan): Promise<QueuedScan[]> =>
    exclusive(async () => {
      await secureStorage.set(qrKey(item.scan_id), item.qr_token);
      const items = (await read()).filter((i) => i.scan_id !== item.scan_id);
      items.push(item);
      await write(items);
      return items;
    }),

  /** Apply a patch (or remove with null) to one entry, atomically against the stored list. */
  update: (scanId: string, patch: Partial<QueuedScan> | null): Promise<QueuedScan[]> =>
    exclusive(async () => {
      const items = await read();
      if (patch === null) {
        await secureStorage.remove(qrKey(scanId)).catch(() => undefined);
      } else if (typeof patch.qr_token === 'string' && patch.qr_token.length > 0) {
        await secureStorage.set(qrKey(scanId), patch.qr_token);
      }
      const next = items.flatMap((i) => {
        if (i.scan_id !== scanId) return [i];
        return patch === null ? [] : [{ ...i, ...patch }];
      });
      await write(next);
      return next;
    }),

  /** Remove all queued scans (and their stored QR secrets) belonging to a user (used on logout). */
  clearForUser: (userId: string): Promise<QueuedScan[]> =>
    exclusive(async () => {
      const items = await read();
      const removing = items.filter((i) => i.user_id === userId);
      const keeping = items.filter((i) => i.user_id !== userId);
      await Promise.all(removing.map((i) => secureStorage.remove(qrKey(i.scan_id)).catch(() => undefined)));
      await write(keeping);
      return keeping;
    }),
};
