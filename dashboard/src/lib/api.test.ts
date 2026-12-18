import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { api, setUnauthorizedHandler } from './api'
import { ApiError } from './errors'
import { loadSession, saveSession } from './session'
import { setStoredLang } from '@/i18n/core'

const json = (status: number, body: unknown, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...headers } })

function login(expiresIn = 3600) {
  saveSession({
    session: { access_token: 'tok', refresh_token: 'r', expires_at: Math.floor(Date.now() / 1000) + expiresIn },
    user: { id: '1', email: 'a@b.c', name: 'A', role: 'admin' },
  })
}

describe('api client', () => {
  const fetchMock = vi.fn<typeof fetch>()
  beforeEach(() => {
    fetchMock.mockReset()
    vi.stubGlobal('fetch', fetchMock)
    setUnauthorizedHandler(() => undefined)
  })
  afterEach(() => vi.unstubAllGlobals())

  it('maps the {statusCode,error,message} body to ApiError', async () => {
    login()
    fetchMock.mockResolvedValue(json(404, { statusCode: 404, error: 'Not Found', message: 'Room missing' }))
    const err = await api.rooms().catch((e: unknown) => e)
    expect(err).toBeInstanceOf(ApiError)
    expect(err).toMatchObject({ statusCode: 404, error: 'Not Found', message: 'Room missing' })
  })
  it('falls back to a generic message for non-JSON errors', async () => {
    login()
    fetchMock.mockResolvedValue(new Response('boom', { status: 502 }))
    await expect(api.rooms()).rejects.toMatchObject({ statusCode: 502, message: 'Request failed (502)' })
  })
  it('reports network failures in the active language', async () => {
    login()
    fetchMock.mockRejectedValue(new TypeError('failed'))
    await expect(api.rooms()).rejects.toMatchObject({ statusCode: 0, error: 'NetworkError', message: expect.stringContaining('Cannot reach') })
    setStoredLang('ar')
    await expect(api.rooms()).rejects.toMatchObject({ message: expect.stringContaining('تعذّر') })
  })
  it('sends Bearer token, Accept-Language and builds the query string', async () => {
    login()
    fetchMock.mockResolvedValue(json(200, { items: [], page: 1, page_size: 20, total: 0 }))
    await api.scans({ room_id: 'r1', user_id: '', from: '2026-12-01', to: '2026-12-07', page: 2, page_size: 20 })
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit]
    expect(url).toContain('/scans?room_id=r1&from=2026-12-01&to=2026-12-07&page=2&page_size=20')
    expect(url).not.toContain('user_id')
    const h = init.headers as Record<string, string>
    expect(h.Authorization).toBe('Bearer tok')
    expect(h['Accept-Language']).toBe('en')
  })
  it('a 401 clears the session and calls the unauthorized handler', async () => {
    login()
    const handler = vi.fn()
    setUnauthorizedHandler(handler)
    fetchMock.mockResolvedValue(json(401, { statusCode: 401, error: 'Unauthorized', message: 'bad token' }))
    await expect(api.rooms()).rejects.toMatchObject({ statusCode: 401 })
    expect(handler).toHaveBeenCalledOnce()
    expect(loadSession()).toBeNull()
  })
  it('an expired token is rejected before any request is made', async () => {
    login(-60)
    const handler = vi.fn()
    setUnauthorizedHandler(handler)
    await expect(api.rooms()).rejects.toMatchObject({ statusCode: 401 })
    expect(fetchMock).not.toHaveBeenCalled()
    expect(handler).toHaveBeenCalled()
  })
  it('login sends no token and a 401 there does not sign out', async () => {
    const handler = vi.fn()
    setUnauthorizedHandler(handler)
    fetchMock.mockResolvedValue(json(401, { statusCode: 401, error: 'Unauthorized', message: 'Invalid credentials' }))
    await expect(api.login('a@b.c', 'x')).rejects.toMatchObject({ message: 'Invalid credentials' })
    expect((fetchMock.mock.calls[0]![1] as RequestInit).headers).not.toHaveProperty('Authorization')
    expect(handler).not.toHaveBeenCalled()
  })
  it('downloadProof reads the filename from Content-Disposition', async () => {
    login()
    fetchMock.mockResolvedValue(new Response('a,b', { status: 200, headers: { 'Content-Disposition': 'attachment; filename="proof-lobby.csv"' } }))
    const r = await api.downloadProof({ room_id: 'r1', format: 'csv', from: '2026-12-01', to: '2026-12-07' })
    expect(r.filename).toBe('proof-lobby.csv')
    expect(r.blob.size).toBe(3)
    expect(fetchMock.mock.calls[0]![0]).toContain('/reports/proof?room_id=r1&format=csv')
  })
  it('downloadProof falls back to a default filename', async () => {
    login()
    fetchMock.mockResolvedValue(new Response('x', { status: 200 }))
    expect((await api.downloadProof({ room_id: 'r1', format: 'pdf' })).filename).toBe('proof-r1.pdf')
  })
})
