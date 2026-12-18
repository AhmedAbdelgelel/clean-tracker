import { expect, test } from '@playwright/test'
import { API, openAs } from './helpers'

test.describe('loading and error states', () => {
  test('skeletons show while the network is slow', async ({ page }) => {
    await page.route(`${API}/**`, async (route) => {
      if (route.request().method() === 'OPTIONS') return route.continue()
      await new Promise((r) => setTimeout(r, 1500))
      return route.continue()
    })
    for (const path of ['/', '/rooms', '/proof']) {
      await openAs(page, path)
      await expect(page.locator('.skeleton').first()).toBeVisible()
      await expect(page.locator('.skeleton')).toHaveCount(0, { timeout: 20_000 })
    }
  })

  test('error state with retry when the API is down', async ({ page }) => {
    let down = true
    await page.route(`${API}/rooms*`, (route) => (down ? route.abort('connectionrefused') : route.continue()))
    await openAs(page, '/rooms')
    await expect(page.getByRole('alert').filter({ hasText: 'Cannot reach the server' })).toBeVisible({ timeout: 20_000 })
    down = false
    await page.getByRole('button', { name: 'Retry' }).click()
    await expect(page.locator('tbody tr').first()).toBeVisible()
  })

  test('proof trail shows an error state when scans fail', async ({ page }) => {
    await page.route(`${API}/scans*`, (route) => route.abort('connectionrefused'))
    await openAs(page, '/proof')
    await expect(page.getByRole('alert').filter({ hasText: 'Cannot reach the server' })).toBeVisible({ timeout: 20_000 })
  })

  test('a 401 from the API signs the admin out', async ({ page }) => {
    await page.route(`${API}/rooms*`, (route) =>
      route.fulfill({ status: 401, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ statusCode: 401, error: 'Unauthorized', message: 'expired' }) }),
    )
    await openAs(page, '/rooms')
    await expect(page).toHaveURL(/\/login$/)
  })
})
