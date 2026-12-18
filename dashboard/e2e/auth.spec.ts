import { expect, test } from '@playwright/test'
import { ADMIN, STAFF, prepare, t, toast } from './helpers'

async function fillLogin(page: import('@playwright/test').Page, email: string, password: string) {
  await page.getByLabel('Admin email').fill(email)
  await page.getByLabel('Password').fill(password)
  await page.getByRole('button', { name: t('login.submit'), exact: true }).click()
}

test.describe('authentication', () => {
  test.beforeEach(async ({ page }) => {
    await prepare(page)
  })

  test('unauthenticated visitors are sent to the login page', async ({ page }) => {
    await page.goto('/rooms')
    await expect(page).toHaveURL(/\/login$/)
    await expect(page.getByRole('heading', { name: t('login.title'), exact: true })).toBeVisible()
  })

  test('staff accounts are rejected with the admin-only message', async ({ page }) => {
    await page.goto('/login')
    await fillLogin(page, STAFF.email, STAFF.password)
    await expect(page.getByRole('alert').filter({ hasText: 'admin accounts only' })).toBeVisible()
    await expect(page).toHaveURL(/\/login$/)
    expect(await page.evaluate(() => sessionStorage.getItem('ct-session'))).toBeNull()
  })

  test('wrong password shows the API error', async ({ page }) => {
    await page.goto('/login')
    await fillLogin(page, ADMIN.email, 'definitely-wrong')
    await expect(page.getByRole('alert').filter({ hasText: /\w/ }).first()).toBeVisible()
    await expect(page).toHaveURL(/\/login$/)
  })

  test('form validation messages', async ({ page }) => {
    await page.goto('/login')
    await page.getByRole('button', { name: t('login.submit'), exact: true }).click()
    await expect(page.getByText('Enter a valid email address')).toBeVisible()
    await expect(page.getByText('Password is required')).toBeVisible()
  })

  test('admin signs in, survives a reload, then signs out', async ({ page }) => {
    await page.goto('/login')
    await fillLogin(page, ADMIN.email, ADMIN.password)
    await expect(toast(page, 'Signed in')).toBeVisible()
    await expect(page.getByRole('heading', { name: t('dash.title'), exact: true })).toBeVisible()

    await page.reload()
    await expect(page.getByRole('heading', { name: t('dash.title'), exact: true })).toBeVisible()
    await expect(page).not.toHaveURL(/login/)

    await page.getByRole('button', { name: 'Sign out' }).click()
    await expect(page).toHaveURL(/\/login$/)
    expect(await page.evaluate(() => sessionStorage.getItem('ct-session'))).toBeNull()
    await page.goto('/')
    await expect(page).toHaveURL(/\/login$/)
  })

  test('an expired session signs out on the next request', async ({ page }) => {
    await page.goto('/login')
    await fillLogin(page, ADMIN.email, ADMIN.password)
    await expect(page.getByRole('heading', { name: t('dash.title'), exact: true })).toBeVisible()
    await page.evaluate(() => {
      const s = JSON.parse(sessionStorage.getItem('ct-session') ?? '{}') as { session: { expires_at: number } }
      s.session.expires_at = 1
      sessionStorage.setItem('ct-session', JSON.stringify(s))
    })
    await page.reload()
    await expect(page).toHaveURL(/\/login$/)
  })
})
