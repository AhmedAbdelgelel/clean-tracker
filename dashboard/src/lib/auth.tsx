import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { api, setUnauthorizedHandler } from './api'
import { ApiError } from './errors'
import { clearSession, isExpired, loadSession, saveSession, type StoredSession } from './session'
import { disposeRealtimeClient } from './supabase'
import { tStatic } from '@/i18n/core'

interface AuthCtx {
  auth: StoredSession | null
  login: (email: string, password: string) => Promise<void>
  logout: () => void
}
const Ctx = createContext<AuthCtx | null>(null)


export function AuthProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient()
  const [auth, setAuth] = useState<StoredSession | null>(() => {
    const s = loadSession()
    if (s && !isExpired(s) && s.user.role === 'admin') return s
    if (s) clearSession()
    return null
  })

  const logout = useCallback(() => {
    clearSession()
    setAuth(null)
    qc.clear()
    void disposeRealtimeClient()
  }, [qc])

  useEffect(() => {
    setUnauthorizedHandler(() => {
      toast.error(tStatic('err.sessionExpired'))
      logout()
    })
  }, [logout])

  // Sign out at token expiry.
  useEffect(() => {
    if (!auth) return
    const ms = Math.max(0, auth.session.expires_at * 1000 - Date.now() - 5000)
    const t = setTimeout(() => {
      toast.error(tStatic('err.sessionExpired'))
      logout()
    }, Math.min(ms, 2 ** 31 - 1))
    return () => clearTimeout(t)
  }, [auth, logout])

  const login = useCallback(async (email: string, password: string) => {
    const res = await api.login(email, password)
    if (res.user.role !== 'admin') throw new ApiError(403, 'Forbidden', tStatic('login.notAdmin'))
    const stored = { session: res.session, user: res.user }
    saveSession(stored)
    try {
      const me = await api.me()
      if (me.role !== 'admin') throw new ApiError(403, 'Forbidden', tStatic('login.notAdmin'))
      stored.user = me
    } catch (e) {
      clearSession()
      throw e
    }
    saveSession(stored)
    setAuth(stored)
  }, [])

  const value = useMemo(() => ({ auth, login, logout }), [auth, login, logout])
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useAuth(): AuthCtx {
  const v = useContext(Ctx)
  if (!v) throw new Error('useAuth outside AuthProvider')
  return v
}
