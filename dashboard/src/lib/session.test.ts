import { describe, expect, it } from 'vitest'
import { clearSession, isExpired, loadSession, saveSession, type StoredSession } from './session'

const make = (expiresIn: number): StoredSession => ({
  session: { access_token: 'a', refresh_token: 'r', expires_at: Math.floor(Date.now() / 1000) + expiresIn },
  user: { id: '1', email: 'a@b.c', name: 'A', role: 'admin' },
})

describe('session storage', () => {
  it('round-trips through memory and sessionStorage', () => {
    saveSession(make(3600))
    expect(loadSession()?.user.name).toBe('A')
    expect(sessionStorage.getItem('ct-session')).toContain('"access_token":"a"')
  })
  it('clearSession removes both copies', () => {
    saveSession(make(3600))
    clearSession()
    expect(loadSession()).toBeNull()
    expect(sessionStorage.getItem('ct-session')).toBeNull()
  })
  it('ignores corrupt storage', () => {
    clearSession()
    sessionStorage.setItem('ct-session', '{not json')
    expect(loadSession()).toBeNull()
    sessionStorage.setItem('ct-session', JSON.stringify({ foo: 1 }))
    expect(loadSession()).toBeNull()
  })
  it('isExpired honours the skew window', () => {
    expect(isExpired(make(3600))).toBe(false)
    expect(isExpired(make(-5))).toBe(true)
    expect(isExpired(make(5))).toBe(true) // inside the 10 s skew
    expect(isExpired(make(5), 0)).toBe(false)
  })
})
