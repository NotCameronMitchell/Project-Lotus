import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { defineConfig } from 'vite';
import type { Plugin } from 'vite';
import preact from '@preact/preset-vite';

/**
 * Where the build writes Vite's manifest, relative to the output folder. Not the default
 * `.vite/manifest.json`: some static hosts and upload steps leave out dot-folders, and
 * public/sw.js precaches from this file (it must be reachable wherever the app is served).
 */
export const PRECACHE_MANIFEST = 'precache-manifest.json';

/** The line of public/sw.js the build rewrites (see `stampServiceWorker`). */
export const SW_BUILD_LINE = /const BUILD = '[^']*';/;

/** public/sw.js with its BUILD constant set to `build` (throws if the line went missing). */
export function stampServiceWorkerSource(source: string, build: string): string {
  if (!SW_BUILD_LINE.test(source)) throw new Error("sw.js: no `const BUILD = '…';` line to stamp");
  return source.replace(SW_BUILD_LINE, `const BUILD = '${build}';`);
}

/** A short hash of what a build serves: its manifest (every hashed file name) and index.html. */
export function buildStamp(manifestText: string, indexHtml: string): string {
  return createHash('sha256').update(manifestText).update('\0').update(indexHtml).digest('hex').slice(0, 12);
}

/**
 * After the build, stamp dist/sw.js with a hash of the build, so every deploy
 * that changes a file also changes the worker script: the browser then installs
 * the new worker, which precaches the new build's chunks and shows the update
 * toast (FC-08), with no manual VERSION bump.
 */
function stampServiceWorker(): Plugin {
  let outDir = 'dist';
  return {
    name: 'lotus-stamp-sw',
    apply: 'build',
    configResolved(config) {
      outDir = path.resolve(config.root, config.build.outDir);
    },
    closeBundle() {
      const sw = path.join(outDir, 'sw.js');
      const manifest = path.join(outDir, PRECACHE_MANIFEST);
      const index = path.join(outDir, 'index.html');
      if (!existsSync(sw) || !existsSync(manifest) || !existsSync(index)) return;
      const stamp = buildStamp(readFileSync(manifest, 'utf8'), readFileSync(index, 'utf8'));
      writeFileSync(sw, stampServiceWorkerSource(readFileSync(sw, 'utf8'), stamp));
    },
  };
}

// base './' so the build works from any sub-path (e.g. GitHub Pages).
export default defineConfig({
  base: './',
  plugins: [preact(), stampServiceWorker()],
  build: {
    target: 'es2022',
    sourcemap: true,
    // Vite's manifest lists every chunk, stylesheet, worker and asset of the build;
    // public/sw.js precaches from it, so lazy chunks and the AI worker work offline (plan 7.2).
    manifest: PRECACHE_MANIFEST,
  },
  // The AI worker (PF-01, WP-15) is a module worker: `new Worker(new URL(…, import.meta.url), { type: 'module' })`.
  worker: { format: 'es' },
  test: {
    include: ['src/**/*.test.ts', 'src/**/*.test.tsx'],
    environment: 'node',
  },
});
