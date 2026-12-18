import { defineConfig } from 'vitest/config';

// Live integration tests against the cloud Supabase project: `npm run test:live`.
export default defineConfig({
  test: {
    include: ['test/live/**/*.test.ts'],
    environment: 'node',
    testTimeout: 30_000,
    hookTimeout: 60_000,
    fileParallelism: false,
    sequence: { concurrent: false },
  },
});
