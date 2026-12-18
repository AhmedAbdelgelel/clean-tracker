import fs from 'node:fs';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { ar } from '../src/i18n/ar';
import { en } from '../src/i18n/en';

const API = process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:3000';
const EMAIL = process.env.E2E_EMAIL ?? '';
const PASSWORD = process.env.E2E_PASSWORD ?? '';
const SHOTS = process.env.SHOTS_DIR ?? path.resolve(__dirname, '../e2e-shots');

interface Room {
  name: string;
  status: 'due' | 'done' | 'overdue';
  floor: number;
}

test.beforeAll(() => {
  expect(EMAIL, 'set E2E_EMAIL (seed staff account)').not.toBe('');
  expect(PASSWORD, 'set E2E_PASSWORD').not.toBe('');
  fs.mkdirSync(SHOTS, { recursive: true });
});

const shot = (page: Page, name: string) => page.screenshot({ path: path.join(SHOTS, `${name}.png`) });
const tab = (page: Page, name: string) => page.getByRole('tab', { name });

async function realRooms(request: import('@playwright/test').APIRequestContext): Promise<Room[]> {
  const login = await request.post(`${API}/auth/login`, { data: { email: EMAIL, password: PASSWORD } });
  expect(login.ok()).toBe(true);
  const { session } = (await login.json()) as { session: { access_token: string } };
  const res = await request.get(`${API}/rooms/my`, { headers: { Authorization: `Bearer ${session.access_token}` } });
  expect(res.ok()).toBe(true);
  return (await res.json()) as Room[];
}

test('staff app: login -> rooms -> history -> profile (dark, Arabic) -> logout', async ({ page, request }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const rooms = await realRooms(request);
  expect(rooms.length).toBeGreaterThan(0);

  /* ---- login (+ validation, language switch) ---- */
  await page.goto('/');
  await expect(page.getByRole('heading', { name: en.auth.welcome })).toBeVisible();
  await shot(page, '01-login-light');
  await page.getByRole('button', { name: en.auth.signIn }).locator('visible=true').click();
  await expect(page.getByText(en.auth.errEmail)).toBeVisible();

  await page.getByRole('button', { name: en.profile.language }).click();
  await expect(page.getByRole('heading', { name: ar.auth.welcome })).toBeVisible();
  await shot(page, '01-login-ar');
  await page.getByRole('button', { name: ar.profile.language }).click();
  await expect(page.getByRole('heading', { name: en.auth.welcome })).toBeVisible();

  await page.getByText(en.auth.createLink, { exact: true }).click();
  await expect(page.getByRole('heading', { name: en.auth.createTitle })).toBeVisible();
  await shot(page, '02-register-light');
  await page.getByRole('link', { name: en.auth.signInLink }).click();
  await page.getByText(en.auth.forgot, { exact: true }).locator('visible=true').click();
  await expect(page.getByRole('heading', { name: en.auth.resetTitle })).toBeVisible();
  await shot(page, '02-reset-light');
  await page.getByRole('link', { name: en.auth.signInLink }).locator('visible=true').click();

  await page.getByLabel(en.auth.email).locator('visible=true').fill(EMAIL);
  await page.getByLabel(en.auth.password).locator('visible=true').fill('definitely-wrong');
  await page.getByRole('button', { name: en.auth.signIn }).locator('visible=true').click();
  await expect(page.getByText(/invalid/i)).toBeVisible();

  await page.getByLabel(en.auth.password).locator('visible=true').fill(PASSWORD);
  await page.getByRole('button', { name: en.auth.signIn }).locator('visible=true').click();

  /* ---- today's rooms: real data ---- */
  await expect(page.getByRole('heading', { name: en.rooms.title })).toBeVisible();
  for (const r of rooms) await expect(page.getByText(r.name, { exact: true })).toBeVisible();
  const done = rooms.filter((r) => r.status === 'done').length;
  await expect(page.getByText(en.rooms.heroTitle(done, rooms.length))).toBeVisible();
  const overdue = rooms.filter((r) => r.status === 'overdue').length;
  if (overdue > 0) await expect(page.getByText(en.rooms.overdueCount(overdue))).toBeVisible();
  for (const status of ['due', 'done', 'overdue'] as const) {
    const n = rooms.filter((r) => r.status === status).length;
    if (n > 0) await expect(page.getByText(en.status[status], { exact: true }).first()).toBeVisible();
  }
  await shot(page, '03-rooms-light');

  // search + floor filter against real data
  await page.getByLabel(en.rooms.search).fill(rooms[0]!.name.slice(0, 4));
  await expect(page.getByText(rooms[0]!.name, { exact: true })).toBeVisible();
  await page.getByLabel(en.rooms.search).fill('');
  const floors = [...new Set(rooms.map((r) => r.floor))].sort();
  if (floors.length > 1) {
    await tab(page, en.rooms.floor(floors[0]!)).click();
    const other = rooms.find((r) => r.floor !== floors[0]);
    if (other) await expect(page.getByText(other.name, { exact: true })).toHaveCount(0);
    await tab(page, en.rooms.allFloors).click();
  }

  /* ---- scan tab (camera; permission is granted with a fake device) ---- */
  await tab(page, en.tabs.scan).click();
  await expect(page.getByRole('heading', { name: en.scan.title })).toBeVisible();
  await shot(page, '04-scan-light');

  /* ---- history ---- */
  await tab(page, en.tabs.history).click();
  await expect(page.getByRole('heading', { name: en.history.title })).toBeVisible();
  await expect(page.getByText(/\d+ Confirmed/)).toBeVisible();
  await shot(page, '07-history-light');

  /* ---- profile: dark, Arabic ---- */
  await tab(page, en.tabs.profile).click();
  await expect(page.getByText('staff@cleanplan.test')).toBeVisible();
  await shot(page, '08-profile-light');

  await tab(page, en.profile.dark).click();
  await page.waitForTimeout(500);
  await shot(page, '08-profile-dark');
  for (const [name, heading] of [
    [en.tabs.rooms, en.rooms.title],
    [en.tabs.scan, en.scan.title],
    [en.tabs.history, en.history.title],
  ] as const) {
    await tab(page, name).click();
    await expect(page.getByRole('heading', { name: heading })).toBeVisible();
    await page.waitForTimeout(400);
    await shot(page, `dark-${name.toLowerCase()}`);
  }
  await tab(page, en.tabs.profile).click();
  await tab(page, en.profile.light).click();

  await tab(page, 'العربية').click();
  await expect(page.getByRole('heading', { name: ar.profile.title })).toBeVisible();
  await page.waitForTimeout(500);
  await shot(page, '08-profile-ar');
  for (const [name, heading] of [
    [ar.tabs.rooms, ar.rooms.title],
    [ar.tabs.scan, ar.scan.title],
    [ar.tabs.history, ar.history.title],
  ] as const) {
    await tab(page, name).click();
    await expect(page.getByRole('heading', { name: heading })).toBeVisible();
    await page.waitForTimeout(400);
    await shot(page, `ar-${name}`);
  }

  /* ---- persistence across reload, then logout ---- */
  await page.reload();
  await expect(page.getByRole('heading', { name: ar.rooms.title })).toBeVisible();
  await tab(page, ar.tabs.profile).click();
  await tab(page, 'English').click();
  await page.getByRole('button', { name: en.profile.signOut }).click();
  await expect(page.getByRole('heading', { name: en.auth.welcome })).toBeVisible();
  expect(errors, `uncaught page errors:\n${errors.join('\n')}`).toEqual([]);
});
