import { defineConfig } from 'vitest/config';

export default defineConfig({
  define: { __PLATFORM__: '"local"', __DEV_TOOLS__: 'true' },
  test: {
    include: ['tests/unit/**/*.test.ts', 'tests/sim/**/*.test.ts'],
    environment: 'node',
    testTimeout: 120_000,
    hookTimeout: 60_000,
  },
});
