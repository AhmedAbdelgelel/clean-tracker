import { defineConfig } from '@playwright/test';

const port = Number(process.env.E2E_PORT ?? 8081);

export default defineConfig({
  testDir: './e2e',
  timeout: 120_000,
  workers: 1,
  reporter: [['list']],
  use: {
    baseURL: `http://localhost:${port}`,
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    locale: 'en-US',
    colorScheme: 'light',
    // use the installed Edge/Chrome so no browser download is needed
    channel: process.env.E2E_BROWSER ?? 'msedge',
    launchOptions: { args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] },
    permissions: ['camera'],
  },
  webServer: {
    command: 'node e2e/serve.mjs',
    url: `http://localhost:${port}`,
    reuseExistingServer: true,
  },
});
