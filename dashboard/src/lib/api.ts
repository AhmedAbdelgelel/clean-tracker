import { ApiError } from './errors'
import { getLang, tStatic } from '@/i18n/core'
import { clearSession, isExpired, loadSession } from './session'
import type {
  AuditVerify,
  Frequency,
  LoginResponse,
  OverdueItem,
  Paginated,
  Profile,
  Room,
  ScanView,
  Schedule,
} from './types'

const BASE = (import.meta.env.VITE_API_URL ?? '').replace(/\/$/, '')

type UnauthorizedHandler = () => void
let onUnauthorized: UnauthorizedHandler = () => undefined
export function setUnauthorizedHandler(fn: UnauthorizedHandler): void {
  onUnauthorized = fn
}

type Query = Record<string, string | number | boolean | undefined | null>

function qs(query?: Query): string {
  if (!query) return ''
  const p = new URLSearchParams()
  for (const [k, v] of Object.entries(query)) {
    if (v !== undefined && v !== null && v !== '') p.set(k, String(v))
  }
  const s = p.toString()
  return s ? `?${s}` : ''
}

function authHeader(): Record<string, string> {
  const s = loadSession()
  if (!s) return {}
  if (isExpired(s)) {
    clearSession()
    onUnauthorized()
    throw new ApiError(401, 'Unauthorized', tStatic('err.expired'))
  }
  return { Authorization: `Bearer ${s.session.access_token}` }
}

async function toError(res: Response): Promise<ApiError> {
  let body: unknown = null
  try {
    body = await res.json()
  } catch {
    /* non-JSON */
  }
  const o = (typeof body === 'object' && body !== null ? body : {}) as Record<string, unknown>
  const message = typeof o.message === 'string' ? o.message : `Request failed (${res.status})`
  const error = typeof o.error === 'string' ? o.error : res.statusText
  return new ApiError(typeof o.statusCode === 'number' ? o.statusCode : res.status, error, message)
}

async function send(path: string, init: RequestInit, auth: boolean): Promise<Response> {
  const headers: Record<string, string> = { 'Accept-Language': getLang(), ...(auth ? authHeader() : {}) }
  if (init.body) headers['Content-Type'] = 'application/json'
  let res: Response
  try {
    res = await fetch(`${BASE}${path}`, { ...init, headers })
  } catch {
    throw new ApiError(0, 'NetworkError', tStatic('err.network'))
  }
  if (!res.ok) {
    const err = await toError(res)
    if (err.statusCode === 401 && auth) {
      clearSession()
      onUnauthorized()
    }
    throw err
  }
  return res
}

async function request<T>(method: string, path: string, opts: { query?: Query; body?: unknown; auth?: boolean } = {}): Promise<T> {
  const res = await send(
    `${path}${qs(opts.query)}`,
    { method, body: opts.body === undefined ? undefined : JSON.stringify(opts.body) },
    opts.auth !== false,
  )
  return (await res.json()) as T
}

interface ScanFilters {
  room_id?: string
  user_id?: string
  from?: string
  to?: string
  page?: number
  page_size?: number
}
interface ProofParams {
  room_id: string
  from?: string
  to?: string
  format: 'csv' | 'pdf'
}
interface ScheduleInput {
  assigned_to: string
  frequency: Frequency
  window_start: string
  window_end: string
}

export const api = {
  login: (email: string, password: string) =>
    request<LoginResponse>('POST', '/auth/login', { body: { email, password }, auth: false }),
  forgotPassword: (email: string) =>
    request<{ message: string }>('POST', '/auth/forgot-password', { body: { email }, auth: false }),
  resetPassword: (access_token: string, password: string) =>
    request<{ message: string }>('POST', '/auth/reset-password', { body: { access_token, password }, auth: false }),
  me: () => request<Profile>('GET', '/auth/me'),
  staff: () =>
    request<Paginated<Profile>>('GET', '/staff', { query: { page: 1, page_size: 100 } }).then((r) => r.items),
  rooms: () =>
    request<Paginated<Room>>('GET', '/rooms', { query: { page: 1, page_size: 100 } }).then((r) => r.items),
  createRoom: (body: { name: string; floor: number }) => request<Room>('POST', '/rooms', { body }),
  updateRoom: (id: string, body: { name?: string; floor?: number; is_active?: boolean; regenerate_qr?: true }) =>
    request<Room>('PATCH', `/rooms/${id}`, { body }),
  createSchedule: (roomId: string, body: ScheduleInput) =>
    request<Schedule>('POST', `/rooms/${roomId}/schedules`, { body }),
  updateSchedule: (id: string, body: Partial<ScheduleInput> & { is_active?: boolean }) =>
    request<Schedule>('PATCH', `/schedules/${id}`, { body }),
  scans: (f: ScanFilters) => request<Paginated<ScanView>>('GET', '/scans', { query: { ...f } }),
  overdue: (f: { from?: string; to?: string; room_id?: string; user_id?: string }) =>
    request<{ items: OverdueItem[] }>('GET', '/reports/overdue', { query: { ...f } }),
  verifyAudit: () => request<AuditVerify>('GET', '/audit/verify'),
  /** Downloads the proof report (fetch + Bearer -> blob). */
  async downloadProof(p: ProofParams): Promise<{ blob: Blob; filename: string }> {
    const res = await send(`/reports/proof${qs({ ...p })}`, { method: 'GET' }, true)
    const blob = await res.blob()
    const cd = res.headers.get('Content-Disposition') ?? ''
    const m = /filename\*?=(?:UTF-8'')?"?([^";]+)"?/i.exec(cd)
    const filename = m?.[1] ? decodeURIComponent(m[1]) : `proof-${p.room_id}.${p.format}`
    return { blob, filename }
  },
}

export function saveBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
