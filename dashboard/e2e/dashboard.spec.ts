import { randomUUID } from 'node:crypto'
import { expect, test } from '@playwright/test'
import { STAFF, apiLogin, authed, openAs, settled, toast, todayCairo, ADMIN, type RoomDto } from './helpers'

test.describe('dashboard', () => {
  test('KPI cards reflect the API', async ({ page }) => {
    const admin = await apiLogin(ADMIN)
    const api = await authed(admin)
    const t = todayCairo()
    const overdue = (await (await api.get(`/reports/overdue?from=${t}&to=${t}`)).json()) as { items: unknown[] }

    await openAs(page, '/')
    await settled(page)

    const card = (title: string) => page.locator('section', { has: page.getByRole('heading', { name: title }) })
    await expect(card('Cleanings Today')).toContainText(/\d+\s*\/\s*\d+/)
    await expect(card('Cleanings Today')).toContainText(/\d+% done/)
    await expect(card('Overdue / Missed')).toContainText(String(overdue.items.length))
    await expect(card('Overdue / Missed')).toContainText('Missed or overdue today')
    await expect(card('Staff on Duty')).toContainText(/\d/)
    await expect(card('Audit Integrity')).toContainText(/(100%|\d+%)/)
    await expect(card('Audit Integrity')).toContainText(/records verified|Chain broken/)
    await expect(page.getByRole('heading', { name: 'Live Scan Feed' })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Attention Required' })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Floor Completion' })).toBeVisible()
    await api.dispose()
  })

  test('REALTIME: a scan posted through the API appears in the live feed and toasts', async ({ page, request }) => {
    const admin = await apiLogin(ADMIN)
    const staff = await apiLogin(STAFF)
    const adminApi = await authed(admin)
    const rooms = (await (await adminApi.get('/rooms')).json()) as RoomDto[]
    const room = rooms.find((r) => r.is_active && r.schedules.some((s) => s.is_active && s.assigned_to === staff.user.id))
    test.skip(!room, 'no active room assigned to the seed staff account')
    const target = room!

    await openAs(page, '/')
    await expect(page.getByText('Updating live')).toBeVisible({ timeout: 20_000 })
    await settled(page)

    const res = await request.post(`${process.env.E2E_API_URL ?? 'http://localhost:3000'}/scans`, {
      headers: { Authorization: `Bearer ${staff.session.access_token}` },
      data: { scan_id: randomUUID(), qr_token: target.qr_token, scanned_at: new Date().toISOString(), checklist: [{ label: 'e2e', done: true }] },
    })
    expect([200, 201]).toContain(res.status())

    await expect(toast(page, `${staff.user.name} scanned ${target.name}`)).toBeVisible({ timeout: 10_000 })
    const first = page.locator('tbody tr').first()
    await expect(first).toContainText(target.name, { timeout: 10_000 })
    await expect(first).toContainText(staff.user.name)
    await expect(first).toContainText('Confirmed')
    await adminApi.dispose()
  })
})
