import { defineConfig } from 'vitest/config';

// Offline unit + route tests (no network): `npm test`.
export default defineConfig({
  test: {
    include: ['test/unit/**/*.test.ts', 'test/routes/**/*.test.ts'],
    setupFiles: ['test/helpers/env.ts'],
    environment: 'node',
    hookTimeout: 30_000,
    testTimeout: 20_000,
  },
});
