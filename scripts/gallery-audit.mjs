#!/usr/bin/env node
/**
 * Card text fit check (plan LR-13, Playwright + Chromium).
 *
 *   npm run build && node scripts/gallery-audit.mjs
 *
 * Serves the built app (dist/) with `vite preview` on a free port and opens the
 * dev gallery in audit mode (`?gallery=<size>&audit`) at sm, md and lg, on two
 * phones (360x640, where md cards are narrowest at ~107 px, and 390x844, the
 * smoke test's phone) and on a desktop (1280x900). The gallery measures every
 * face once CardFace has fitted it (flavour dropped, denser text, shorter art,
 * element dots on the type line) and reports each card whose name, type line or
 * rules box (rules and flavour) is still cut. Any cut card fails the check; the
 * list names the card ids and the parts that overflow.
 *
 * Env: AUDIT_VIEWPORTS=360x640,390x844,1280x900 (comma-separated), AUDIT_SIZES=sm,md,lg,
 * AUDIT_SHOTS=1 (save a full-page screenshot per run to screenshots/gallery-audit/).
 */
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'dist');
const SHOTS = path.join(ROOT, 'screenshots', 'gallery-audit');
const VITE_BIN = path.join(ROOT, 'node_modules', 'vite', 'bin', 'vite.js');

const VIEWPORTS = (process.env.AUDIT_VIEWPORTS ?? '360x640,390x844,1280x900').split(',').map((v) => {
  const [width, height] = v.trim().split('x').map(Number);
  if (!(width > 0 && height > 0)) throw new Error(`bad viewport "${v}" (use e.g. 360x640)`);
  return { width, height };
});
const SIZES = (process.env.AUDIT_SIZES ?? 'sm,md,lg').split(',').map((s) => s.trim());

const require = createRequire(import.meta.url);
let chromium;
try {
  ({ chromium } = require('playwright'));
} catch {
  console.error('[gallery-audit] Playwright is not installed. Install it (npm i -D playwright && npx playwright install chromium) and retry.');
  process.exit(2);
}

const log = (...args) => console.log('[gallery-audit]', ...args);

function freePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const { port } = srv.address();
      srv.close(() => resolve(port));
    });
  });
}

async function waitForHttp(url, ms) {
  const end = Date.now() + ms;
  let lastErr;
  while (Date.now() < end) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
      lastErr = new Error(`HTTP ${res.status}`);
    } catch (err) {
      lastErr = err;
    }
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error(`server at ${url} did not come up: ${lastErr?.message ?? 'timeout'}`);
}

function startPreview(port) {
  const child = spawn(process.execPath, [VITE_BIN, 'preview', '--host', '127.0.0.1', '--port', String(port), '--strictPort', '--bypass-lock'], {
    cwd: ROOT,
    stdio: ['ignore', 'pipe', 'pipe'],
    detached: process.platform !== 'win32',
    env: { ...process.env, FORCE_COLOR: '0' },
  });
  let out = '';
  child.stdout.on('data', (d) => (out += d));
  child.stderr.on('data', (d) => (out += d));
  child.output = () => out;
  return child;
}

function stopPreview(child) {
  if (!child || child.exitCode !== null) return;
  try {
    if (process.platform !== 'win32') process.kill(-child.pid, 'SIGTERM');
    else child.kill('SIGTERM');
  } catch {
    try {
      child.kill('SIGKILL');
    } catch {
      /* already gone */
    }
  }
}

async function main() {
  if (!fs.existsSync(path.join(DIST, 'index.html'))) throw new Error('dist/ not found: run "npm run build" first.');
  if (process.env.AUDIT_SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
  const port = await freePort();
  const server = startPreview(port);
  const cleanup = () => stopPreview(server);
  process.on('exit', cleanup);
  for (const sig of ['SIGINT', 'SIGTERM']) {
    process.on(sig, () => {
      cleanup();
      process.exit(130);
    });
  }

  const base = `http://127.0.0.1:${port}/`;
  try {
    await waitForHttp(base, 20_000);
  } catch (err) {
    throw new Error(`${err.message}\n${server.output()}`);
  }
  const browser = await chromium.launch();
  const failures = [];
  const errors = [];
  try {
    for (const viewport of VIEWPORTS) {
      const page = await browser.newPage({ viewport, deviceScaleFactor: 1 });
      page.on('pageerror', (err) => errors.push(`${viewport.width}x${viewport.height}: ${err.message}`));
      page.on('console', (msg) => {
        if (msg.type() === 'error') errors.push(`${viewport.width}x${viewport.height}: ${msg.text()}`);
      });
      for (const size of SIZES) {
        await page.goto(`${base}?gallery=${size}&audit`);
        await page.waitForFunction(() => !!window.__galleryAudit, null, { timeout: 60_000 });
        const report = await page.evaluate(() => window.__galleryAudit);
        const where = `${size} @ ${viewport.width}x${viewport.height} (${report.cardWidth}px cards)`;
        if (report.cards === 0) failures.push(`${where}: the gallery showed no cards`);
        const cut = report.overflow;
        log(`${where}: ${report.cards} cards, ${cut.length} cut (names ${report.counts.name}, type lines ${report.counts.type}, rules ${report.counts.text})`);
        for (const c of cut) failures.push(`${where}: ${c.id} (${c.parts.join(', ')})`);
        if (process.env.AUDIT_SHOTS) {
          await page.screenshot({ path: path.join(SHOTS, `${size}-${viewport.width}x${viewport.height}.png`), fullPage: true });
        }
      }
      await page.close();
    }
  } finally {
    await browser.close();
    cleanup();
  }

  for (const e of errors) failures.push(`console: ${e}`);
  if (failures.length) {
    console.error(`[gallery-audit] FAIL: ${failures.length} problem(s)`);
    for (const f of failures) console.error(`  - ${f}`);
    process.exit(1);
  }
  log('PASS: no card text is cut at', SIZES.join(', '));
}

main().catch((err) => {
  console.error('[gallery-audit] ERROR', err?.stack ?? err);
  process.exit(1);
});
