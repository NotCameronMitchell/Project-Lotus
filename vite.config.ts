import { defineConfig } from 'vite';
import preact from '@preact/preset-vite';

// base './' so the build works from any sub-path (e.g. GitHub Pages).
export default defineConfig({
  base: './',
  plugins: [preact()],
  build: {
    target: 'es2022',
    sourcemap: true,
    // `.vite/manifest.json` lists every chunk, stylesheet, worker and asset of the build;
    // public/sw.js precaches from it, so lazy chunks and the AI worker work offline (plan 7.2).
    manifest: true,
  },
  // The AI worker (PF-01, WP-15) is a module worker: `new Worker(new URL(…, import.meta.url), { type: 'module' })`.
  worker: { format: 'es' },
  test: {
    include: ['src/**/*.test.ts', 'src/**/*.test.tsx'],
    environment: 'node',
  },
});
