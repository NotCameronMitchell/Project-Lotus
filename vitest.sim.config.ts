import { defineConfig } from 'vitest/config';

// Long-running AI-vs-AI simulations (balance + crash detection). Run with `npm run sim`.
export default defineConfig({
  test: { include: ['src/**/*.sim.ts'], environment: 'node', testTimeout: 600_000 },
});
