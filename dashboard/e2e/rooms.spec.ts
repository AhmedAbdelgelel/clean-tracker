import { expect, test } from '@playwright/test'
import { openAs, settled, toast } from './helpers'

test.describe('rooms & schedules', () => {
  test('create, edit, schedule, deactivate schedule, rotate QR, print, deactivate room', async ({ page }, testInfo) => {
    const name = `E2E Room ${Date.now()}${testInfo.workerIndex}`
    const renamed = `${name} edited`
    await openAs(page, '/rooms')
    await settled(page)

    // create
    await page.getByRole('main').getByRole('button', { name: 'New Room' }).click()
    await page.getByRole('dialog').getByLabel('Room name').fill(name)
    await page.getByRole('dialog').getByLabel('Floor').fill('2')
    await page.getByRole('button', { name: 'Create room' }).click()
    await expect(toast(page, 'Room created')).toBeVisible()
    const row = (n: string) => page.locator('tbody tr', { hasText: n })
    await expect(row(name)).toBeVisible()
    await expect(row(name)).toContainText('Floor 2')
    await expect(page.getByRole('heading', { name: `Schedules · ${name}` })).toBeVisible()

    // edit
    await page.getByRole('button', { name: `Edit ${name}` }).click()
    await page.getByRole('dialog').getByLabel('Room name').fill(renamed)
    await page.getByRole('button', { name: 'Save changes' }).click()
    await expect(toast(page, 'Room updated')).toBeVisible()
    await expect(row(renamed)).toBeVisible()

    // add schedule with staff assignment
    await row(renamed).click()
    await page.getByRole('button', { name: 'Add', exact: true }).click()
    const staffSelect = page.getByRole('dialog').getByLabel('Assigned staff')
    await expect(staffSelect.locator('option')).not.toHaveCount(1)
    await staffSelect.selectOption({ index: 1 })
    const staffName = (await staffSelect.locator('option:checked').textContent()) ?? ''
    await page.getByRole('dialog').getByLabel('Frequency').selectOption('weekdays')
    await page.getByRole('dialog').getByLabel('Window start').fill('09:00')
    await page.getByRole('dialog').getByLabel('Window end').fill('10:30')
    await page.getByRole('button', { name: 'Add schedule' }).click()
    await expect(toast(page, 'Schedule added')).toBeVisible()
    await expect(row(renamed)).toContainText('Weekdays')
    await expect(row(renamed)).toContainText(staffName)

    // deactivate schedule
    await page.getByRole('switch', { name: 'Schedule active' }).click()
    await expect(toast(page, 'Schedule deactivated')).toBeVisible()
    await expect(page.getByRole('switch', { name: 'Schedule active' })).toHaveAttribute('aria-checked', 'false')

    // rotate QR (confirm dialog)
    const code = page.locator('p.font-mono', { hasText: /^CT-F2-/ })
    const before = await code.first().textContent()
    await page.getByRole('button', { name: 'Rotate', exact: true }).click()
    await expect(page.getByRole('dialog')).toContainText('old printed QR will stop working')
    await page.getByRole('dialog').getByRole('button', { name: 'Rotate QR' }).click()
    await expect(toast(page, `New QR generated for ${renamed}`)).toBeVisible()
    await expect(code.first()).not.toHaveText(before ?? '')

    // print preview (window.print stubbed)
    await expect(page.locator('#print-plaque')).toContainText(renamed)
    await page.getByRole('button', { name: 'Print QR' }).click()
    expect(await page.evaluate(() => (window as unknown as { __printed: number }).__printed)).toBe(1)

    // deactivate room
    await page.getByRole('switch', { name: `${renamed} active` }).click()
    await expect(toast(page, `${renamed} deactivated`)).toBeVisible()
    await expect(page.getByRole('switch', { name: `${renamed} active` })).toHaveAttribute('aria-checked', 'false')
  })

  test('floor tabs filter the table', async ({ page }) => {
    await openAs(page, '/rooms')
    await settled(page)
    await page.getByRole('tab', { name: 'Floor 1' }).click()
    const rows = page.locator('tbody tr')
    await expect(rows.first()).toBeVisible()
    for (const text of await rows.allTextContents()) expect(text).toContain('Floor 1')
    await page.getByRole('tab', { name: /^All/ }).click()
    expect(await rows.count()).toBeGreaterThan(0)
  })

  test('room form validation blocks submit', async ({ page }) => {
    await openAs(page, '/rooms')
    await settled(page)
    await page.getByRole('main').getByRole('button', { name: 'New Room' }).click()
    await page.getByRole('button', { name: 'Create room' }).click()
    await expect(page.getByText('Name is required')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog')).toHaveCount(0)
  })
})
