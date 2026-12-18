import AsyncStorage from '@react-native-async-storage/async-storage';
import type { ChecklistItem } from '../api/types';

const KEY = 'cleantrack.offline-queue.v1';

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
}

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
    return Array.isArray(parsed) ? (parsed as QueuedScan[]) : [];
  } catch {
    return [];
  }
}

async function write(items: QueuedScan[]): Promise<void> {
  await AsyncStorage.setItem(KEY, JSON.stringify(items));
}

export const queue = {
  all: (): Promise<QueuedScan[]> => exclusive(read),

  enqueue: (item: QueuedScan): Promise<QueuedScan[]> =>
    exclusive(async () => {
      const items = (await read()).filter((i) => i.scan_id !== item.scan_id);
      items.push(item);
      await write(items);
      return items;
    }),

  /** Apply a patch (or remove with null) to one entry, atomically against the stored list. */
  update: (scanId: string, patch: Partial<QueuedScan> | null): Promise<QueuedScan[]> =>
    exclusive(async () => {
      const items = await read();
      const next = items.flatMap((i) => {
        if (i.scan_id !== scanId) return [i];
        return patch === null ? [] : [{ ...i, ...patch }];
      });
      await write(next);
      return next;
    }),
};
