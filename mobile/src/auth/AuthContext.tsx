import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { api, configureClient } from '../api/client';
import type { Profile, Session } from '../api/types';
import { secureStorage } from '../storage';
import { queue } from '../offline/queue';
import { roomsCache } from '../offline/roomsCache';

const KEY = 'cleantrack.session.v1';

interface Stored {
  user: Profile;
  session: Session;
}

type Status = 'loading' | 'signedOut' | 'signedIn';

interface AuthValue {
  status: Status;
  user: Profile | null;
  /** set when the session ended on its own (expiry / 401) so Login can say why */
  notice: 'expired' | null;
  clearNotice: () => void;
  signIn: (email: string, password: string) => Promise<void>;
  /** returns true when signed in straight away, false when email confirmation is pending */
  register: (name: string, email: string, password: string) => Promise<boolean>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthValue | null>(null);

function isExpired(s: Session): boolean {
  return s.expires_at * 1000 <= Date.now();
}

// setTimeout overflows past ~24.8 days
const MAX_TIMEOUT = 2_000_000_000;

export function AuthProvider({ children }: { children: React.ReactNode }): React.JSX.Element {
  const [status, setStatus] = useState<Status>('loading');
  const [stored, setStored] = useState<Stored | null>(null);
  const [notice, setNotice] = useState<'expired' | null>(null);
  const tokenRef = useRef<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const endSession = useCallback(async (reason: 'expired' | null) => {
    if (timer.current) clearTimeout(timer.current);
    tokenRef.current = null;
    setStored(null);
    setStatus('signedOut');
    if (reason) setNotice(reason);
    await secureStorage.remove(KEY);
  }, []);

  const begin = useCallback(async (s: Stored) => {
    tokenRef.current = s.session.access_token;
    setStored(s);
    setStatus('signedIn');
    setNotice(null);
    await secureStorage.set(KEY, JSON.stringify(s));
  }, []);

  // Wire the API client: token source + auto-logout on any 401.
  useEffect(() => {
    configureClient({
      getToken: () => tokenRef.current,
      onUnauthorized: () => {
        if (tokenRef.current) void endSession('expired');
      },
    });
  }, [endSession]);

  // Restore session on launch.
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const raw = await secureStorage.get(KEY);
        if (raw) {
          const parsed = JSON.parse(raw) as Stored;
          if (!isExpired(parsed.session)) {
            if (alive) await begin(parsed);
            return;
          }
          await secureStorage.remove(KEY);
        }
      } catch {
        await secureStorage.remove(KEY);
      }
      if (alive) setStatus('signedOut');
    })();
    return () => {
      alive = false;
    };
  }, [begin]);

  // Auto-logout timer at expires_at, re-checked whenever the app returns to the foreground.
  const expiresAt = stored?.session.expires_at ?? null;
  useEffect(() => {
    if (expiresAt === null) return undefined;
    const arm = () => {
      if (timer.current) clearTimeout(timer.current);
      const ms = expiresAt * 1000 - Date.now();
      if (ms <= 0) {
        void endSession('expired');
        return;
      }
      timer.current = setTimeout(arm, Math.min(ms, MAX_TIMEOUT));
    };
    arm();
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') arm();
    });
    return () => {
      sub.remove();
      if (timer.current) clearTimeout(timer.current);
    };
  }, [expiresAt, endSession]);

  const signIn = useCallback(
    async (email: string, password: string) => {
      const res = await api.login(email.trim(), password);
      await begin({ user: res.user, session: res.session });
    },
    [begin],
  );

  const register = useCallback(
    async (name: string, email: string, password: string) => {
      const res = await api.register(name.trim(), email.trim(), password);
      if (res.session) {
        await begin({ user: res.user, session: res.session });
        return true;
      }
      return false;
    },
    [begin],
  );

  const signOut = useCallback(async () => {
    const uid = stored?.user.id;
    await endSession(null);
    if (uid) {
      await Promise.all([queue.clearForUser(uid), roomsCache.clear(uid)]);
    }
  }, [stored, endSession]);
  const clearNotice = useCallback(() => setNotice(null), []);

  const value = useMemo<AuthValue>(
    () => ({ status, user: stored?.user ?? null, notice, clearNotice, signIn, register, signOut }),
    [status, stored, notice, clearNotice, signIn, register, signOut],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthValue {
  const v = useContext(AuthContext);
  if (!v) throw new Error('useAuth outside AuthProvider');
  return v;
}
