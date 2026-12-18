import { expect, test, type Page } from '@playwright/test'
import { ADMIN, apiLogin, authed, daysAgo, openAs, settled, toast, todayCairo, type ScanDto } from './helpers'

interface Paged {
  items: ScanDto[]
  total: number
}

async function listScans(query: string): Promise<Paged> {
  const api = await authed(await apiLogin(ADMIN))
  const res = await api.get(`/scans?${query}&page=1&page_size=20`)
  const body = (await res.json()) as Paged
  await api.dispose()
  return body
}

const totalOf = async (page: Page): Promise<number> => {
  const text = (await page.getByText(/scans$/).last().textContent()) ?? ''
  return Number(/·\s*(\d+) scans/.exec(text)?.[1] ?? '-1')
}

test.describe('proof trail', () => {
  test('audit banner and re-verify', async ({ page }) => {
    await openAs(page, '/proof')
    await settled(page)
    await expect(page.getByRole('status')).toContainText(/audit records verified|Tampering detected/)
    await page.getByRole('button', { name: 'Re-verify' }).click()
    await expect(toast(page, /audit records verified|Chain broken/)).toBeVisible()
  })

  test('room, staff and period filters change the results', async ({ page }) => {
    const t = todayCairo()
    const week = await listScans(`from=${daysAgo(6)}&to=${t}`)
    test.skip(week.total === 0, 'seed has no scans in the last 7 days')
    const sample = week.items[0]!

    await openAs(page, '/proof')
    await settled(page)
    expect(await totalOf(page)).toBe(week.total)

    // room filter
    const byRoom = await listScans(`room_id=${sample.room.id}&from=${daysAgo(6)}&to=${t}`)
    await page.getByLabel('Room filter').selectOption({ label: sample.room.name })
    await expect.poll(() => totalOf(page)).toBe(byRoom.total)
    for (const cell of await page.locator('tbody tr td:nth-child(2)').allTextContents()) expect(cell).toContain(sample.room.name)

    // staff filter
    await page.getByLabel('Room filter').selectOption({ label: 'All Rooms' })
    const byStaff = await listScans(`user_id=${sample.user.id}&from=${daysAgo(6)}&to=${t}`)
    await page.getByLabel('Staff filter').selectOption({ label: sample.user.name })
    await expect.poll(() => totalOf(page)).toBe(byStaff.total)
    for (const cell of await page.locator('tbody tr td:nth-child(3)').allTextContents()) expect(cell).toContain(sample.user.name)

    // period filter
    await page.getByLabel('Staff filter').selectOption({ label: 'All Staff' })
    const month = await listScans(`from=${daysAgo(29)}&to=${t}`)
    await page.getByLabel('Period filter').selectOption({ label: 'Last 30 days' })
    await expect.poll(() => totalOf(page)).toBe(month.total)
    const today = await listScans(`from=${t}&to=${t}`)
    await page.getByLabel('Period filter').selectOption({ label: 'Today' })
    if (today.total === 0) await expect(page.getByText('No scans match these filters')).toBeVisible()
    else await expect.poll(() => totalOf(page)).toBe(today.total)
  })

  test('overdue / missed view lists missed cleanings', async ({ page }) => {
    const api = await authed(await apiLogin(ADMIN))
    const res = await api.get(`/reports/overdue?from=${daysAgo(29)}&to=${todayCairo()}`)
    const { items } = (await res.json()) as { items: Array<{ status: string }> }
    await api.dispose()

    await openAs(page, '/proof')
    await settled(page)
    await page.getByLabel('Period filter').selectOption({ label: 'Last 30 days' })
    await page.getByRole('tab', { name: /Overdue \/ Missed/ }).click()
    if (items.length === 0) {
      await expect(page.getByText('No missed or overdue cleanings')).toBeVisible()
      return
    }
    await expect(page.locator('tbody tr')).toHaveCount(items.length)
    await expect(page.locator('tbody tr').first()).toContainText(/Missed|Overdue/)
  })

  test('CSV and PDF export downloads succeed', async ({ page }) => {
    const rooms = (await (await (await authed(await apiLogin(ADMIN))).get('/rooms')).json()) as Array<{ name: string }>
    const roomName = rooms[0]!.name
    await openAs(page, '/proof')
    await settled(page)
    await page.getByLabel('Room filter').selectOption({ label: roomName })

    for (const [button, ext, label] of [['CSV', 'csv', 'CSV'], ['Export PDF', 'pdf', 'PDF']] as const) {
      const download = page.waitForEvent('download')
      await page.getByRole('button', { name: button }).click()
      await expect(toast(page, `${label} proof report downloaded`)).toBeVisible()
      const d = await download
      expect(d.suggestedFilename()).toMatch(new RegExp(`\\.${ext}$`))
      expect(await d.failure()).toBeNull()
    }
  })

  test('export without a room filter asks for a room', async ({ page }) => {
    await openAs(page, '/proof')
    await settled(page)
    await page.getByRole('button', { name: 'CSV' }).click()
    const dialog = page.getByRole('dialog')
    await expect(dialog).toContainText('Choose a room to export')
    await expect(dialog.getByRole('button', { name: /Download/ })).toBeDisabled()
    const options = dialog.locator('select option')
    await dialog.locator('select').selectOption({ index: 1 })
    expect(await options.count()).toBeGreaterThan(1)
    const download = page.waitForEvent('download')
    await dialog.getByRole('button', { name: /Download/ }).click()
    expect((await download).suggestedFilename()).toMatch(/\.csv$/)
  })

  test('pagination and photo viewer', async ({ page }) => {
    await openAs(page, '/proof')
    await settled(page)
    await page.getByLabel('Period filter').selectOption({ label: 'Last 30 days' })
    await settled(page)
    const next = page.getByRole('button', { name: 'Next page' })
    if (await next.isEnabled()) {
      await next.click()
      await expect(page.getByText(/Page 2 of/)).toBeVisible()
    }
    const photo = page.getByRole('button', { name: 'View Photo' }).and(page.locator(':enabled')).first()
    if (await photo.count()) {
      await photo.click()
      await expect(page.getByRole('dialog')).toBeVisible()
      await page.keyboard.press('Escape')
    }
  })
})
