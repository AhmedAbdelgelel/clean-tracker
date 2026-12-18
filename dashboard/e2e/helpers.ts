import { expect, request, type APIRequestContext, type Locator, type Page } from '@playwright/test'

export const API = process.env.E2E_API_URL ?? 'http://localhost:3000'
export const ADMIN = {
  email: process.env.E2E_ADMIN_EMAIL ?? 'admin@cleanplan.test',
  password: process.env.E2E_ADMIN_PASSWORD ?? 'Admin123!',
}
export const STAFF = {
  email: process.env.E2E_STAFF_EMAIL ?? 'staff@cleanplan.test',
  password: process.env.E2E_STAFF_PASSWORD ?? 'Staff123!',
}

export interface Login {
  session: { access_token: string; refresh_token: string; expires_at: number }
  user: { id: string; email: string; name: string; role: 'admin' | 'staff' }
}
export interface RoomDto {
  id: string
  name: string
  floor: number
  qr_token: string
  is_active: boolean
  schedules: Array<{ id: string; assigned_to: string; is_active: boolean }>
}
export interface ScanDto {
  id: string
  room: { id: string; name: string }
  user: { id: string; name: string }
}

const cache = new Map<string, Promise<Login>>()

/** Logs in through the real API once per worker and memoises the result. */
export function apiLogin(creds: { email: string; password: string }): Promise<Login> {
  const key = creds.email
  let p = cache.get(key)
  if (!p) {
    p = (async () => {
      const ctx = await request.newContext({ baseURL: API })
      try {
        // the dev API restarts on file changes: retry connection errors briefly
        for (let attempt = 1; ; attempt++) {
          try {
            const res = await ctx.post('/auth/login', { data: creds })
            if (!res.ok()) throw new Error(`API login failed for ${creds.email}: ${res.status()} ${await res.text()}`)
            return (await res.json()) as Login
          } catch (e) {
            if (attempt >= 5 || !String(e).includes('ECONNREFUSED')) throw e
            await new Promise((r) => setTimeout(r, 2000))
          }
        }
      } finally {
        await ctx.dispose()
      }
    })()
    cache.set(key, p)
    p.catch(() => cache.delete(key))
  }
  return p
}

export async function authed(login: Login): Promise<APIRequestContext> {
  return request.newContext({ baseURL: API, extraHTTPHeaders: { Authorization: `Bearer ${login.session.access_token}` } })
}

export type Theme = 'light' | 'dark'
export type Lang = 'en' | 'ar'

/** Pre-seeds language, theme and (optionally) an authenticated session before the app boots. */
export async function prepare(page: Page, opts: { lang?: Lang; theme?: Theme; login?: Login | null } = {}): Promise<void> {
  const { lang = 'en', theme = 'light', login = null } = opts
  await page.addInitScript(
    ([l, t, s]) => {
      localStorage.setItem('ct-lang', l as string)
      localStorage.setItem('ct-theme', t as string)
      if (s) sessionStorage.setItem('ct-session', s as string)
      ;(window as unknown as { __printed: number }).__printed = 0
      window.print = () => {
        ;(window as unknown as { __printed: number }).__printed++
      }
    },
    [lang, theme, login ? JSON.stringify({ session: login.session, user: login.user }) : null],
  )
}

export async function openAs(page: Page, path: string, opts: { lang?: Lang; theme?: Theme } = {}): Promise<Login> {
  const login = await apiLogin(ADMIN)
  await prepare(page, { ...opts, login })
  await page.goto(path)
  return login
}

export const toast = (page: Page, text: string | RegExp): Locator => page.locator('[data-sonner-toast]', { hasText: text })

export async function settled(page: Page): Promise<void> {
  await expect(page.locator('.skeleton')).toHaveCount(0, { timeout: 20_000 })
}

export const todayCairo = (): string => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' }).format(new Date())
export function daysAgo(n: number): string {
  const d = new Date(`${todayCairo()}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() - n)
  return d.toISOString().slice(0, 10)
}

import { en, type Key } from '../src/i18n/en'
/** English UI copy, read from the app's dictionary so tests follow copy changes. */
export const t = (key: Key): string => en[key]
