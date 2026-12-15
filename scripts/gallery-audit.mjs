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
 * Then the Herbarium at 4x CPU throttle on both phones: it opens the screen twice and
 * reports the long tasks (> 50 ms) of each open and how many faces were measured. The
 * fit must stay cheap: opening may measure only the faces near the screen (off-screen ones
 * wait until scrolled near), and opening again measures nothing (fits are kept for the
 * session). The long tasks are reported, not judged, unless AUDIT_HERBARIUM_MAX_TASK is
 * set (WP-16's PF-02 budget is 100 ms).
 *
 * Env: AUDIT_VIEWPORTS=360x640,390x844,1280x900 (comma-separated), AUDIT_SIZES=sm,md,lg,
 * AUDIT_SHOTS=1 (save a full-page screenshot per run to screenshots/gallery-audit/),
 * AUDIT_HERBARIUM=0 (skip the Herbarium pass), AUDIT_HERBARIUM_MAX_TASK=<ms> (fail above it).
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
const HERBARIUM = process.env.AUDIT_HERBARIUM !== '0';
const HERBARIUM_VIEWPORTS = [
  { width: 360, height: 640 },
  { width: 390, height: 844 },
];
const HERBARIUM_MAX_TASK = Number(process.env.AUDIT_HERBARIUM_MAX_TASK ?? 0);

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

/**
 * Open the Herbarium twice at 4x CPU throttle; returns the long tasks of each open and the
 * fit measurements it took. Fails (into `failures`) when opening measures more than a
 * quarter of the faces or opening again measures any.
 */
async function auditHerbarium(browser, base, viewport, failures, errors) {
  const where = `Herbarium @ ${viewport.width}x${viewport.height}, 4x throttle`;
  const context = await browser.newContext({ viewport, deviceScaleFactor: 1, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
  const page = await context.newPage();
  page.on('pageerror', (err) => errors.push(`${where}: ${err.message}`));
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(`${where}: ${msg.text()}`);
  });
  try {
    await page.goto(base);
    await page.getByTestId('nav-codex').waitFor({ timeout: 30_000 });
    const cdp = await context.newCDPSession(page);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    await page.waitForTimeout(500);
    const open = async () => {
      await page.evaluate(() => {
        window.__auditTasks = [];
        window.__auditObserver?.disconnect();
        window.__auditObserver = new PerformanceObserver((list) => {
          for (const e of list.getEntries()) window.__auditTasks.push(Math.round(e.duration));
        });
        window.__auditObserver.observe({ type: 'longtask' });
      });
      const before = await page.evaluate(() => window.__lotus.ui.fitStats().measured);
      await page.getByTestId('nav-codex').tap();
      await page.waitForFunction(
        () => {
          const n = Number(/^(\d+) cards/.exec(document.querySelector('[data-testid="codex-screen"] p.tiny')?.textContent ?? '')?.[1] ?? -1);
          return n > 0 && document.querySelectorAll('[data-testid="codex-card"]').length === n;
        },
        null,
        { timeout: 60_000, polling: 100 },
      );
      await page.waitForTimeout(1000);
      return page.evaluate((before) => ({
        tasks: window.__auditTasks.slice(),
        faces: document.querySelectorAll('[data-testid="codex-card"]').length,
        measured: window.__lotus.ui.fitStats().measured - before,
      }), before);
    };
    const first = await open();
    await page.getByTestId('topbar-back').tap();
    await page.getByTestId('home-screen').waitFor();
    await page.waitForTimeout(500);
    const again = await open();
    const fmt = (r) => `longest task ${Math.max(0, ...r.tasks)} ms (${r.tasks.length} over 50 ms), ${r.measured} of ${r.faces} faces measured`;
    log(`${where}: first open ${fmt(first)}; again ${fmt(again)}`);
    if (first.measured > first.faces / 4) failures.push(`${where}: opening measured ${first.measured} of ${first.faces} faces (off-screen faces must wait)`);
    if (again.measured !== 0) failures.push(`${where}: opening again measured ${again.measured} faces (fits are kept for the session)`);
    if (HERBARIUM_MAX_TASK > 0) {
      for (const [label, r] of [['first open', first], ['open again', again]]) {
        const worst = Math.max(0, ...r.tasks);
        if (worst > HERBARIUM_MAX_TASK) failures.push(`${where}: ${label} has a ${worst} ms long task (budget ${HERBARIUM_MAX_TASK} ms)`);
      }
    }
  } finally {
    await context.close();
  }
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
    if (HERBARIUM) for (const viewport of HERBARIUM_VIEWPORTS) await auditHerbarium(browser, base, viewport, failures, errors);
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
  log('PASS: no card text is cut at', SIZES.join(', '), HERBARIUM ? '· the Herbarium measures only faces near the screen, once' : '');
}

main().catch((err) => {
  console.error('[gallery-audit] ERROR', err?.stack ?? err);
  process.exit(1);
});
