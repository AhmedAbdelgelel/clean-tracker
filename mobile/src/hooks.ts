import { useCallback, useEffect, useRef, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import { api, errorMessage } from './api/client';
import type { MyRoom, ScanView } from './api/types';
import { useAuth } from './auth/AuthContext';
import { useSync } from './offline/SyncProvider';
import { roomsCache } from './offline/roomsCache';
import { isNetworkError } from './api/client';

export type Load<T> =
  | { state: 'loading' }
  | { state: 'error'; message: string }
  | { state: 'ready'; data: T };

export function useMyRooms(): {
  load: Load<MyRoom[]>;
  refreshing: boolean;
  refresh: () => void;
  retry: () => void;
} {
  const { dataVersion } = useSync();
  const { user } = useAuth();
  const userId = user?.id ?? null;
  const [load, setLoad] = useState<Load<MyRoom[]>>({ state: 'loading' });
  const [refreshing, setRefreshing] = useState(false);
  const seq = useRef(0);

  const fetchRooms = useCallback(async (mode: 'initial' | 'refresh' | 'silent') => {
    const id = ++seq.current;
    if (mode === 'initial') setLoad({ state: 'loading' });
    if (mode === 'refresh') setRefreshing(true);
    try {
      const data = await api.myRooms();
      if (id === seq.current) setLoad({ state: 'ready', data });
      if (userId) void roomsCache.set(userId, data);
    } catch (e) {
      if (isNetworkError(e) && userId) {
        const cached = await roomsCache.get(userId);
        if (cached && id === seq.current) {
          setLoad({ state: 'ready', data: cached });
          return;
        }
      }
      // keep stale data on silent/refresh failures when we already have some
      if (id === seq.current) {
        setLoad((prev) =>
          mode !== 'initial' && prev.state === 'ready' ? prev : { state: 'error', message: errorMessage(e) },
        );
      }
    } finally {
      if (id === seq.current) setRefreshing(false);
    }
  }, [userId]);

  useEffect(() => {
    void fetchRooms('initial');
  }, [fetchRooms]);

  // refetch when sync/submit changed server data, and when the tab regains focus
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    void fetchRooms('silent');
  }, [dataVersion, fetchRooms]);
  useFocusEffect(
    useCallback(() => {
      if (!first.current) void fetchRooms('silent');
    }, [fetchRooms]),
  );

  return {
    load,
    refreshing,
    refresh: () => void fetchRooms('refresh'),
    retry: () => void fetchRooms('initial'),
  };
}

const PAGE_SIZE = 20;

export function useMyScans() {
  const { dataVersion } = useSync();
  const [items, setItems] = useState<ScanView[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(0);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [moreError, setMoreError] = useState<string | null>(null);
  const seq = useRef(0);

  const loadFirst = useCallback(async (mode: 'initial' | 'refresh' | 'silent') => {
    const id = ++seq.current;
    if (mode === 'initial') setStatus('loading');
    if (mode === 'refresh') setRefreshing(true);
    try {
      const res = await api.myScans(1, PAGE_SIZE);
      if (id !== seq.current) return;
      setItems(res.items);
      setTotal(res.total);
      setPage(1);
      setMoreError(null);
      setStatus('ready');
    } catch (e) {
      if (id !== seq.current) return;
      if (mode === 'initial' || status !== 'ready') {
        setError(errorMessage(e));
        setStatus('error');
      }
    } finally {
      if (id === seq.current) setRefreshing(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const loadMore = useCallback(async () => {
    if (loadingMore || status !== 'ready' || items.length >= total) return;
    setLoadingMore(true);
    setMoreError(null);
    const id = seq.current;
    try {
      const res = await api.myScans(page + 1, PAGE_SIZE);
      if (id !== seq.current) return;
      setItems((prev) => {
        const seen = new Set(prev.map((p) => p.id));
        return [...prev, ...res.items.filter((i) => !seen.has(i.id))];
      });
      setTotal(res.total);
      setPage(page + 1);
    } catch (e) {
      setMoreError(errorMessage(e));
    } finally {
      setLoadingMore(false);
    }
  }, [loadingMore, status, items.length, total, page]);

  useEffect(() => {
    void loadFirst('initial');
  }, [loadFirst]);

  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    void loadFirst('silent');
  }, [dataVersion, loadFirst]);
  useFocusEffect(
    useCallback(() => {
      if (!first.current) void loadFirst('silent');
    }, [loadFirst]),
  );

  return {
    items,
    total,
    status,
    error,
    refreshing,
    loadingMore,
    moreError,
    hasMore: items.length < total,
    refresh: () => void loadFirst('refresh'),
    retry: () => void loadFirst('initial'),
    loadMore: () => void loadMore(),
  };
}
