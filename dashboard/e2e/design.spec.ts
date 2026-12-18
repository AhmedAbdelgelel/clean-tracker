import { mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import { ADMIN, apiLogin, prepare, settled, type Lang, type Theme } from './helpers'

const SHOTS = process.env.E2E_SHOTS_DIR ?? path.join(tmpdir(), 'cleantrack-dashboard-shots')
const PAGES = [
  { name: 'login', path: '/login', auth: false },
  { name: 'dashboard', path: '/', auth: true },
  { name: 'rooms', path: '/rooms', auth: true },
  { name: 'proof', path: '/proof', auth: true },
] as const
const THEMES: Theme[] = ['light', 'dark']
const LANGS: Lang[] = ['en', 'ar']

async function load(page: Page, p: (typeof PAGES)[number], theme: Theme, lang: Lang) {
  const login = p.auth ? await apiLogin(ADMIN) : null
  await prepare(page, { theme, lang, login })
  await page.goto(p.path)
  if (p.auth) await settled(page)
  await expect(page.locator('html')).toHaveAttribute('dir', lang === 'ar' ? 'rtl' : 'ltr')
  await page.evaluate(() => document.fonts.ready)
  await page.waitForTimeout(400) // let entry animations and the segmented indicator settle
}

for (const p of PAGES) {
  for (const theme of THEMES) {
    for (const lang of LANGS) {
      test(`${p.name} ${theme} ${lang}: no horizontal overflow, no axe violations, screenshot`, async ({ page }, testInfo) => {
        await load(page, p, theme, lang)

        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
        expect(overflow, 'page overflows horizontally').toBeLessThanOrEqual(0)

        // tables must fit their card on desktop (they may scroll inside it on tablet)
        if ((page.viewportSize()?.width ?? 0) >= 1280) {
          const clipped = await page.evaluate(() =>
            [...document.querySelectorAll<HTMLElement>('.overflow-x-auto')].filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => e.scrollWidth + '>' + e.clientWidth),
          )
          expect(clipped, 'table wider than its card').toEqual([])
        }

        const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()
        const bad = results.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')
        expect(
          bad.map((v) => `${v.id} (${v.impact}): ${v.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(' | ')}`),
        ).toEqual([])

        const dir = path.join(SHOTS, testInfo.project.name)
        mkdirSync(dir, { recursive: true })
        await page.screenshot({ path: path.join(dir, `${p.name}-${theme}-${lang}.png`), fullPage: true })
      })
    }
  }
}

test('modals pass axe too (room form, rotate confirm)', async ({ page }) => {
  await load(page, PAGES[2], 'light', 'en')
  await page.getByRole('main').getByRole('button', { name: 'New Room' }).click()
  await page.getByRole('dialog').waitFor()
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze()
  expect(r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => v.id)).toEqual([])
})
