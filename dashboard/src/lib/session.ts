import type { Profile, Session } from './types'

export interface StoredSession {
  session: Session
  user: Profile
}

const KEY = 'ct-session'
let memory: StoredSession | null = null

function isStored(v: unknown): v is StoredSession {
  if (typeof v !== 'object' || v === null) return false
  const o = v as Record<string, unknown>
  const s = o.session as Record<string, unknown> | undefined
  return !!s && typeof s.access_token === 'string' && typeof s.expires_at === 'number' && Number.isFinite(s.expires_at) && typeof o.user === 'object' && o.user !== null && typeof (o.user as Record<string, unknown>).role === 'string'
}

export function loadSession(): StoredSession | null {
  if (memory) return memory
  try {
    const raw = sessionStorage.getItem(KEY)
    if (!raw) return null
    const parsed: unknown = JSON.parse(raw)
    if (isStored(parsed)) memory = parsed
  } catch {
    /* ignore corrupt storage */
  }
  return memory
}

export function saveSession(s: StoredSession): void {
  memory = s
  try {
    sessionStorage.setItem(KEY, JSON.stringify(s))
  } catch {
    /* storage unavailable: memory only */
  }
}

export function clearSession(): void {
  memory = null
  try {
    sessionStorage.removeItem(KEY)
  } catch {
    /* ignore */
  }
}

export function isExpired(s: StoredSession, skewSeconds = 10): boolean {
  return s.session.expires_at - skewSeconds <= Math.floor(Date.now() / 1000)
}
