import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, Platform } from 'react-native';
import NetInfo, { type NetInfoState } from '@react-native-community/netinfo';
import { api, ApiError, errorMessage, isNetworkError } from '../api/client';
import type { ScanInput } from '../api/types';
import { useAuth } from '../auth/AuthContext';
import { queue, type QueuedScan } from './queue';

export type SubmitOutcome = 'saved' | 'queued' | 'photo-pending';

interface SyncValue {
  online: boolean;
  /** this user's queued scans (pending sync) */
  pending: QueuedScan[];
  syncing: boolean;
  /** bumped whenever server data may have changed (sync / submit) — screens refetch on change */
  dataVersion: number;
  syncNow: () => Promise<void>;
  submitScan: (entry: QueuedScan) => Promise<SubmitOutcome>;
  dismissItem: (scanId: string) => Promise<void>;
}

const SyncContext = createContext<SyncValue | null>(null);

function isOnline(s: NetInfoState): boolean {
  // the web reachability probe is unreliable inside iframes/sandboxes, so web trusts isConnected only
  if (Platform.OS === 'web') return s.isConnected !== false;
  return s.isConnected !== false && s.isInternetReachable !== false;
}

function toInput(q: QueuedScan): ScanInput {
  return { scan_id: q.scan_id, qr_token: q.qr_token, scanned_at: q.scanned_at, checklist: q.checklist };
}

function serverError(e: string | { message?: string } | undefined): string {
  if (!e) return 'Rejected by server';
  return typeof e === 'string' ? e : (e.message ?? 'Rejected by server');
}

/** A 4xx (other than auth / timeout / throttle) will never succeed on retry. */
function isPermanent(e: unknown): boolean {
  return (
    e instanceof ApiError &&
    e.statusCode >= 400 &&
    e.statusCode < 500 &&
    ![401, 408, 429].includes(e.statusCode)
  );
}

export function SyncProvider({ children }: { children: React.ReactNode }): React.JSX.Element {
  const { status, user } = useAuth();
  const userId = user?.id ?? null;
  const [online, setOnline] = useState(true);
  const [all, setAll] = useState<QueuedScan[]>([]);
  const [syncing, setSyncing] = useState(false);
  const [dataVersion, setDataVersion] = useState(0);
  const running = useRef(false);
  const currentUser = useRef(userId);
  currentUser.current = userId;
  const onlineRef = useRef(true);

  const pending = useMemo(() => all.filter((q) => q.user_id === userId), [all, userId]);
  const bump = useCallback(() => setDataVersion((v) => v + 1), []);

  useEffect(() => {
    queue.all().then(setAll).catch(() => undefined);
  }, [status]);

  const syncNow = useCallback(async () => {
    if (running.current || !userId) return;
    running.current = true;
    setSyncing(true);
    let changed = false;
    try {
      const mine = (await queue.all()).filter((q) => q.user_id === userId);

      // 1) scans the server has not seen — batched POST /scans/sync (idempotent by scan_id)
      // Permanently rejected items are never retried automatically; the user must dismiss them.
      const unsent = mine.filter((q) => !q.scanSynced && !q.permanentError);
      for (let i = 0; i < unsent.length; i += 100) {
        if (currentUser.current !== userId) return;
        const batch = unsent.slice(i, i + 100);
        const res = await api.syncScans(batch.map(toInput));
        for (const r of res.results) {
          if (r.status === 'created' || r.status === 'duplicate') {
            const item = batch.find((b) => b.scan_id === r.scan_id);
            // remove only after the server confirmed; keep the photo upload outstanding
            await queue.update(
              r.scan_id,
              item?.photoUri ? { scanSynced: true, lastError: undefined, errorCode: undefined, permanentError: false } : null,
            );
            changed = true;
          } else {
            const permanent =
              r.retryable === false ||
              (typeof r.status_code === 'number' &&
                r.status_code >= 400 &&
                r.status_code < 500 &&
                ![401, 408, 429].includes(r.status_code));
            await queue.update(r.scan_id, {
              lastError: serverError(r.error),
              errorCode: r.code,
              permanentError: permanent,
            });
          }
        }
      }

      // 2) photos of scans the server now has
      const withPhotos = (await queue.all()).filter(
        (q) => q.user_id === userId && q.scanSynced && q.photoUri,
      );
      for (const q of withPhotos) {
        if (currentUser.current !== userId) return;
        try {
          await api.uploadPhoto(q.scan_id, q.photoUri as string);
          await queue.update(q.scan_id, null);
          changed = true;
        } catch (e) {
          if (isNetworkError(e)) throw e;
          if (isPermanent(e)) {
            // the scan itself is saved; an unacceptable photo must not block the queue forever
            await queue.update(q.scan_id, null);
            changed = true;
          } else {
            await queue.update(q.scan_id, { lastError: errorMessage(e) });
          }
        }
      }
    } catch (e) {
      // network drop mid-sync: everything stays queued and is retried later
      if (!isNetworkError(e)) {
        // surfaced per-entry via lastError on the next pass
      }
    } finally {
      // Even when a later batch or photo upload fails, the confirmed records
      // from earlier in this pass must be reflected in room/history screens.
      if (changed && currentUser.current === userId) bump();
      try {
        setAll(await queue.all());
      } finally {
        running.current = false;
        setSyncing(false);
      }
    }
  }, [userId, bump]);

  // connectivity → auto-sync when back online
  useEffect(() => {
    const unsub = NetInfo.addEventListener((s) => {
      const nowOnline = isOnline(s);
      const was = onlineRef.current;
      onlineRef.current = nowOnline;
      setOnline(nowOnline);
      if (nowOnline && !was) void syncNow();
    });
    return unsub;
  }, [syncNow]);

  // sync on sign-in and whenever the app returns to the foreground
  useEffect(() => {
    if (status !== 'signedIn') return undefined;
    void syncNow();
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') void syncNow();
    });
    return () => sub.remove();
  }, [status, syncNow]);

  const submitScan = useCallback(
    async (entry: QueuedScan): Promise<SubmitOutcome> => {
      const enqueue = async (e: QueuedScan) => setAll(await queue.enqueue(e));
      if (!onlineRef.current) {
        await enqueue(entry);
        return 'queued';
      }
      try {
        await api.createScan(toInput(entry));
      } catch (e) {
        if (isNetworkError(e)) {
          await enqueue(entry);
          return 'queued';
        }
        throw e;
      }
      bump();
      if (entry.photoUri) {
        try {
          await api.uploadPhoto(entry.scan_id, entry.photoUri);
        } catch (e) {
          if (isPermanent(e)) return 'saved';
          await enqueue({ ...entry, scanSynced: true });
          return 'photo-pending';
        }
      }
      return 'saved';
    },
    [bump],
  );

  const dismissItem = useCallback(async (scanId: string) => {
    setAll(await queue.update(scanId, null));
  }, []);

  const value = useMemo<SyncValue>(
    () => ({ online, pending, syncing, dataVersion, syncNow, submitScan, dismissItem }),
    [online, pending, syncing, dataVersion, syncNow, submitScan, dismissItem],
  );
  return <SyncContext.Provider value={value}>{children}</SyncContext.Provider>;
}

export function useSync(): SyncValue {
  const v = useContext(SyncContext);
  if (!v) throw new Error('useSync outside SyncProvider');
  return v;
}
