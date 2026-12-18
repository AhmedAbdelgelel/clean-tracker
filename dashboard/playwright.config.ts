import { defineConfig, devices } from '@playwright/test'

const WEB = process.env.E2E_BASE_URL ?? 'http://localhost:5173'
const API = process.env.E2E_API_URL ?? 'http://localhost:3000'

const viewports = {
  desktop: { width: 1440, height: 900 },
  tablet: { width: 768, height: 1024 },
} as const
const browsers = {
  chromium: devices['Desktop Chrome'],
  firefox: devices['Desktop Firefox'],
  webkit: devices['Desktop Safari'],
} as const

export default defineConfig({
  testDir: 'e2e',
  outputDir: 'test-results',
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: Number(process.env.E2E_WORKERS ?? 3),
  retries: 1,
  reporter: [['list']],
  use: { baseURL: WEB, locale: 'en-US', trace: 'retain-on-failure', screenshot: 'only-on-failure' },
  projects: Object.entries(browsers).flatMap(([browser, device]) =>
    Object.entries(viewports).map(([size, viewport]) => ({
      name: `${browser}-${size}`,
      use: { ...device, viewport, deviceScaleFactor: 1 },
    })),
  ),
  webServer: [
    {
      command: 'npm run dev --prefix ../backend',
      url: `${API}/health`,
      reuseExistingServer: true,
      timeout: 60_000,
    },
    {
      command: 'npx vite --port 5173 --strictPort',
      url: WEB,
      reuseExistingServer: true,
      timeout: 60_000,
    },
  ],
})
