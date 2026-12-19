#!/usr/bin/env node
/**
 * Card art raster bench (plan WP-11, AU-07 and 2.5's "Art raster" budget; Playwright).
 *
 *   npm run build && node scripts/art-bench.mjs
 *
 * Serves the built app (dist/) with `vite preview` on a free port, then:
 *
 * 1. Raster timing. Opens `?gallery=art&raster=0` in Chromium at 390x844, DPR 2,
 *    normal CPU, loads the art-subjects chunk, and draws every card's SVG into a
 *    canvas at the art window's device size: md 260 x 140 and lg 600 x 320 (the
 *    sizes of the art spike, 7.1). The time is drawImage plus a one-pixel read
 *    (which forces the raster), averaged over every card and `ART_BENCH_REPS`
 *    passes; decoding the SVG (parsing) is timed apart. Budget: lg ≤ 15 ms and
 *    md ≤ 5 ms on average. The p95, the slowest card and the drawn subjects are
 *    reported beside it.
 * 2. Raster cache. Opens `?gallery=md` (one element's cards, real md faces) in a
 *    fresh profile, waits until every art window shows a raster and the rasters
 *    are stored, then reloads: the second visit must paint every art window from
 *    IndexedDB, rasterizing nothing (the cache hits after the first paint, keyed
 *    by card id and art version).
 * 3. WebKit pipeline check (7.4). If Playwright's WebKit launches here, it repeats
 *    1 (a sample of cards) and 2 there and reports them, without a budget: WebKit
 *    has no Apple font in this sandbox, so it checks the pipeline, not the look.
 *    If WebKit is not installed, the check is skipped and says so.
 * 4. Slow chunk (WP-13, 7.2: "the integration-pass emoji shows until it arrives").
 *    Opens `?gallery=md&ids=…` (drawn subjects, a mythic and a rite) with the
 *    art-subjects chunk held back by `ART_BENCH_HOLD_MS`. While it is held, every
 *    art window must show the live SVG with its emoji (no raster of the stand-in,
 *    nothing blank). Once it arrives, every art window must change, and the drawn
 *    subjects' SVG must have no emoji left.
 * 5. Dark subjects (WP-20). Opens `?gallery=art` and, for every drawn subject,
 *    draws its card art twice: as it is, and with the subject hidden (its halo,
 *    a radial gradient that fades to nothing, stays as part of what is behind
 *    it). A subject pixel is sunk when it is dark (L* < 32) and within 12 L* of
 *    the scene behind it. Above the feet (the lowest 12% of the subject, where
 *    the scene's grass stands in front), at most 15% of a subject may be sunk,
 *    so no dark figure melts into a night scene.
 *
 * Env: ART_BENCH_REPS=2, ART_BENCH_CPU=1 (CPU throttle rate for the timing),
 * ART_BENCH_EL=ember (the element of the cache pass), ART_BENCH_WEBKIT=0 (skip 3),
 * ART_BENCH_HOLD_MS=3000 (how long 4 holds the chunk back),
 * ART_BENCH_SUNK=0.15 (part 5's limit),
 * ART_BENCH_OUT=<file> (write the report as JSON).
 */
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'dist');
const VITE_BIN = path.join(ROOT, 'node_modules', 'vite', 'bin', 'vite.js');

const BUDGET = { lg: 15, md: 5 };
const SIZES = { md: [260, 140], lg: [600, 320] };
const REPS = Math.max(1, Number(process.env.ART_BENCH_REPS ?? 2));
const CPU = Math.max(1, Number(process.env.ART_BENCH_CPU ?? 1));
const CACHE_EL = process.env.ART_BENCH_EL ?? 'ember';
const WEBKIT = process.env.ART_BENCH_WEBKIT !== '0';
const HOLD_MS = Math.max(500, Number(process.env.ART_BENCH_HOLD_MS ?? 3000));
/** Part 4's cards: drawn spirits, a mythic talisman, a Spur and a rite (motif only). */
const SLOW_IDS = ['sh_hushwing_owl', 'pr_gardenmother_peacock', 'pr_everspring_peach', 'bd_the_wick_trimmer', 'pr_second_moonrise', 'ec_bl_grandmother_neverfell'];
const VIEWPORT = { width: 390, height: 844 };
/** Part 5: the most of a drawn subject that may sink into its scene (dark and close to what is behind it). */
const SUNK_MAX = Number(process.env.ART_BENCH_SUNK ?? 0.15);

const require = createRequire(import.meta.url);
let playwright;
try {
  playwright = require('playwright');
} catch {
  console.error('[art-bench] Playwright is not installed. Install it (npm i -D playwright && npx playwright install chromium) and retry.');
  process.exit(2);
}

const log = (...args) => console.log('[art-bench]', ...args);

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
    child.kill('SIGTERM');
  }
}

/** Raster timing in the page: every card (or `limit`), md and lg, `reps` passes. */
async function timeRasters(page, { reps, limit }) {
  return page.evaluate(
    async ({ reps, limit, sizes }) => {
      const art = window.__galleryArt;
      const drawn = await art.subjects();
      const ids = art.ids.slice(0, limit ?? art.ids.length);
      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d', { willReadFrequently: false });
      const per = {};
      let decode = 0;
      let decodes = 0;
      for (let rep = 0; rep < reps; rep++) {
        for (const id of ids) {
          const base = art.url(id, 'full');
          for (const sz of ['md', 'lg']) {
            // a unique URL per pass and size, so no decoded image is reused
            const img = new Image();
            img.src = `${base}%3C!--${sz}${rep}--%3E`;
            const t0 = performance.now();
            await img.decode();
            decode += performance.now() - t0;
            decodes++;
            const [w, h] = sizes[sz];
            canvas.width = w;
            canvas.height = h;
            const t1 = performance.now();
            ctx.drawImage(img, 0, 0, w, h);
            ctx.getImageData(0, 0, 1, 1);
            const ms = performance.now() - t1;
            (per[id] ??= { md: 0, lg: 0 })[sz] += ms / reps;
          }
        }
      }
      return { drawn, ids, per, decodeMs: decode / Math.max(1, decodes) };
    },
    { reps, limit, sizes: SIZES },
  );
}

function summarize(t, drawnIds) {
  const rows = Object.entries(t.per);
  const stat = (sz, filter = () => true) => {
    const v = rows.filter(([id]) => filter(id)).map(([, r]) => r[sz]).sort((a, b) => a - b);
    if (!v.length) return null;
    const avg = v.reduce((a, b) => a + b, 0) / v.length;
    return { n: v.length, avg: +avg.toFixed(2), p95: +v[Math.min(v.length - 1, Math.floor(v.length * 0.95))].toFixed(2), max: +v[v.length - 1].toFixed(2) };
  };
  const worst = (sz) => rows.slice().sort((a, b) => b[1][sz] - a[1][sz])[0]?.[0];
  return {
    cards: rows.length,
    subjectsLoaded: t.drawn,
    md: stat('md'),
    lg: stat('lg'),
    worst: { md: worst('md'), lg: worst('lg') },
    drawn: { md: stat('md', (id) => drawnIds.includes(id)), lg: stat('lg', (id) => drawnIds.includes(id)) },
    decodeMs: +t.decodeMs.toFixed(2),
  };
}

/** Wait until the art windows on the page show rasters and the queue is empty. */
async function settleRasters(page, timeoutMs) {
  await page.waitForFunction(
    () => {
      const s = window.__lotusArt?.stats();
      if (!s) return false;
      const imgs = [...document.querySelectorAll('img.card-art-img')];
      return s.pending === 0 && imgs.length > 0 && imgs.every((i) => i.dataset.art === 'raster' || i.dataset.art === 'svg');
    },
    null,
    { timeout: timeoutMs, polling: 250 },
  );
  // let the IndexedDB writes land (stored stops growing)
  let last = -1;
  for (let i = 0; i < 40; i++) {
    const stored = await page.evaluate(() => window.__lotusArt.stats().stored);
    if (stored === last) break;
    last = stored;
    await page.waitForTimeout(400);
  }
  return page.evaluate(() => {
    const imgs = [...document.querySelectorAll('img.card-art-img')];
    const count = (k) => imgs.filter((i) => i.dataset.art === k).length;
    const s = window.__lotusArt.stats();
    return { images: imgs.length, raster: count('raster'), svg: count('svg'), wait: count('wait'), stats: { ...s, jobMs: undefined, avgJobMs: s.jobMs.length ? +(s.jobMs.reduce((a, b) => a + b, 0) / s.jobMs.length).toFixed(1) : 0 } };
  });
}

/** First visit rasterizes and stores; the reload must paint from IndexedDB. */
async function cachePass(browserType, base, errors, label) {
  const browser = await browserType.launch();
  try {
    const context = await browser.newContext({ viewport: VIEWPORT, deviceScaleFactor: 2, serviceWorkers: 'block' });
    const page = await context.newPage();
    page.on('pageerror', (e) => errors.push(`${label}: ${e.message}`));
    page.on('console', (m) => m.type() === 'error' && errors.push(`${label}: ${m.text()}`));
    const url = `${base}/?gallery=md&el=${encodeURIComponent(CACHE_EL)}`;
    await page.goto(url);
    await page.waitForSelector('.gallery-cell img.card-art-img', { timeout: 30_000 });
    const first = await settleRasters(page, 120_000);
    await page.reload();
    await page.waitForSelector('.gallery-cell img.card-art-img', { timeout: 30_000 });
    const second = await settleRasters(page, 60_000);
    return { url, first, second };
  } finally {
    await browser.close();
  }
}

async function timingPass(browserType, base, errors, label, opts) {
  const browser = await browserType.launch();
  try {
    const context = await browser.newContext({ viewport: VIEWPORT, deviceScaleFactor: 2, serviceWorkers: 'block' });
    const page = await context.newPage();
    page.on('pageerror', (e) => errors.push(`${label}: ${e.message}`));
    page.on('console', (m) => m.type() === 'error' && errors.push(`${label}: ${m.text()}`));
    await page.goto(`${base}/?gallery=art&raster=0`);
    await page.waitForFunction(() => !!window.__galleryArt, null, { timeout: 30_000 });
    if (opts.cpu > 1 && browserType === playwright.chromium) {
      const cdp = await context.newCDPSession(page);
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: opts.cpu });
    }
    return await timeRasters(page, opts);
  } finally {
    await browser.close();
  }
}

/** What every art window of the md gallery shows now: its state and, for an SVG, whether it has emoji text. */
function artWindows(page) {
  return page.evaluate(() =>
    [...document.querySelectorAll('.gallery-cell')].map((cell) => {
      const img = cell.querySelector('img.card-art-img');
      const src = img?.getAttribute('src') ?? '';
      const svg = src.startsWith('data:image/svg+xml') ? decodeURIComponent(src.slice(src.indexOf(',') + 1)) : '';
      return { id: cell.getAttribute('data-card-id') ?? '', state: img?.getAttribute('data-art') ?? 'none', src, emoji: svg.includes('<text') };
    }),
  );
}

/**
 * The art-subjects chunk held back: the emoji stand-in shows meanwhile (as SVG, never
 * rasterized), then every window changes to the drawn subject or the rite's motif.
 */
async function slowChunkPass(base, errors, drawnIds) {
  const browser = await playwright.chromium.launch();
  try {
    const context = await browser.newContext({ viewport: VIEWPORT, deviceScaleFactor: 2, serviceWorkers: 'block' });
    let held = 0;
    let release;
    const gate = new Promise((r) => (release = r));
    await context.route(/\/assets\/art-subjects-[^/]*\.js$/, async (route) => {
      held += 1;
      await gate;
      await route.continue();
    });
    const page = await context.newPage();
    page.on('pageerror', (e) => errors.push(`slow chunk: ${e.message}`));
    page.on('console', (m) => m.type() === 'error' && errors.push(`slow chunk: ${m.text()}`));
    const url = `${base}/?gallery=md&ids=${SLOW_IDS.join(',')}`;
    const t0 = Date.now();
    await page.goto(url);
    await page.waitForSelector('.gallery-cell img.card-art-img', { timeout: 30_000 });
    // every window answered (no 'wait'), still before the chunk
    await page.waitForFunction(() => [...document.querySelectorAll('img.card-art-img')].every((i) => i.getAttribute('data-art') !== 'wait'), null, { timeout: 10_000 });
    const before = await artWindows(page);
    const heldFor = Date.now() - t0;
    const waitMore = Math.max(0, HOLD_MS - heldFor);
    if (waitMore) await page.waitForTimeout(waitMore);
    const still = await artWindows(page);
    release();
    // every window changes once the chunk is in
    const srcs = Object.fromEntries(before.map((w) => [w.id, w.src]));
    await page.waitForFunction(
      (old) => [...document.querySelectorAll('.gallery-cell')].every((c) => {
        const img = c.querySelector('img.card-art-img');
        const s = img?.getAttribute('src') ?? '';
        return !!s && s !== old[c.getAttribute('data-card-id') ?? ''] && img?.getAttribute('data-art') !== 'wait';
      }),
      srcs,
      { timeout: 30_000 },
    );
    const after = await artWindows(page);
    const drawnSvg = await page.evaluate(
      (ids) => ids.map((id) => {
        const u = window.__galleryArt.url(id, 'full');
        return { id, emoji: decodeURIComponent(u.slice(u.indexOf(',') + 1)).includes('<text') };
      }),
      SLOW_IDS.filter((id) => drawnIds.includes(id)),
    );
    return { url, held, holdMs: HOLD_MS, before, still, after, drawnSvg };
  } finally {
    await browser.close();
  }
}

/**
 * Part 5: how much of each drawn subject sinks into its scene. Draws the card art as
 * it is, with the subject hidden (halos kept: they are what the subject stands
 * against) and the subject alone (its coverage), at 480 x 360.
 */
async function darkPass(base, errors, drawnIds) {
  const browser = await playwright.chromium.launch();
  try {
    const page = await browser.newPage({ viewport: VIEWPORT, deviceScaleFactor: 1 });
    page.on('pageerror', (e) => errors.push(`dark subjects: ${e.message}`));
    await page.goto(`${base}/?gallery=art&raster=0`);
    await page.waitForFunction(() => !!window.__galleryArt, null, { timeout: 30_000 });
    return await page.evaluate(
      async ({ ids }) => {
        const art = window.__galleryArt;
        if (!(await art.subjects())) return { loaded: false, rows: [] };
        const W = 480;
        const H = 360;
        const lin = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
        const lstar = (d, i) => {
          const y = 0.2126 * lin(d[i] / 255) + 0.7152 * lin(d[i + 1] / 255) + 0.0722 * lin(d[i + 2] / 255);
          return y > 0.008856 ? 116 * Math.cbrt(y) - 16 : 903.3 * y;
        };
        const canvas = document.createElement('canvas');
        canvas.width = W;
        canvas.height = H;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        const draw = async (doc) => {
          const img = new Image();
          img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(doc));
          await img.decode();
          ctx.clearRect(0, 0, W, H);
          ctx.drawImage(img, 0, 0, W, H);
          return ctx.getImageData(0, 0, W, H).data;
        };
        // the drawn subject's group: scene.ts drawSubject's translate + scale group, the last
        // full copy (a cast shadow or reflection reuses the same markup earlier on)
        const SUBJECT = /^translate\([-\d.]+ [-\d.]+\) scale\(-?[\d.]+ [\d.]+\)$/;
        const rows = [];
        for (const id of ids) {
          if (!art.ids.includes(id)) continue;
          const url = art.url(id, 'full');
          const doc = new DOMParser().parseFromString(decodeURIComponent(url.slice(url.indexOf(',') + 1)), 'image/svg+xml');
          const groups = [...doc.querySelectorAll('g[transform]')].filter((g) => SUBJECT.test(g.getAttribute('transform') ?? '') && !g.closest('defs'));
          if (!groups.length) {
            rows.push({ id, sunk: null });
            continue;
          }
          const longest = Math.max(...groups.map((g) => g.innerHTML.length));
          const subj = groups.filter((g) => g.innerHTML.length >= 0.9 * longest).pop();
          const full = await draw(doc);
          // behind: the scene without the subject, its halos kept
          const halos = [...subj.children].filter((e) => {
            const m = /url\(#([^)]+)\)/.exec(e.getAttribute('fill') ?? '');
            const grad = m ? doc.getElementById(m[1]) : null;
            const stops = grad?.tagName === 'radialGradient' ? [...grad.querySelectorAll('stop')] : [];
            return e.tagName === 'ellipse' && stops.length > 0 && stops[stops.length - 1].getAttribute('stop-opacity') === '0';
          });
          subj.setAttribute('visibility', 'hidden');
          for (const h of halos) h.setAttribute('visibility', 'visible');
          const behind = await draw(doc);
          // coverage: the subject alone
          for (const h of halos) h.removeAttribute('visibility');
          for (const ch of doc.documentElement.children) if (ch.tagName !== 'defs') ch.setAttribute('visibility', 'hidden');
          subj.setAttribute('visibility', 'visible');
          const cover = await draw(doc);
          let top = H;
          let bottom = 0;
          for (let i = 0; i < W * H; i++) {
            if (cover[i * 4 + 3] < 200) continue;
            const y = (i / W) | 0;
            if (y < top) top = y;
            if (y > bottom) bottom = y;
          }
          const feet = bottom - (bottom - top) * 0.12;
          let area = 0;
          let sunk = 0;
          for (let i = 0; i < W * H; i++) {
            if (cover[i * 4 + 3] < 200 || ((i / W) | 0) > feet) continue;
            area++;
            const l = lstar(full, i * 4);
            if (l < 32 && Math.abs(l - lstar(behind, i * 4)) < 12) sunk++;
          }
          rows.push({ id, sunk: area ? +(sunk / area).toFixed(3) : null });
        }
        return { loaded: true, rows };
      },
      { ids: drawnIds },
    );
  } finally {
    await browser.close();
  }
}

async function main() {
  if (!fs.existsSync(path.join(DIST, 'index.html'))) {
    console.error('[art-bench] dist/ is missing: run `npm run build` first.');
    process.exit(2);
  }
  // the ids with a drawn subject, from the registry's SUBJECT_VERSIONS
  const drawnIds = [...fs.readFileSync(path.join(ROOT, 'src/ui/art/subjects/registry.ts'), 'utf8').matchAll(/^\s+([a-z0-9_]+): \d+,/gm)].map((m) => m[1]);
  const port = await freePort();
  const preview = startPreview(port);
  const base = `http://127.0.0.1:${port}`;
  const failures = [];
  const errors = [];
  const report = { viewport: `${VIEWPORT.width}x${VIEWPORT.height} @2x`, cpu: CPU, reps: REPS, budget: BUDGET };
  try {
    await waitForHttp(base, 30_000);

    // 1. timing (Chromium)
    const t = await timingPass(playwright.chromium, base, errors, 'chromium timing', { reps: REPS, cpu: CPU });
    const timing = summarize(t, drawnIds);
    report.timing = timing;
    log(`raster (Chromium, ${timing.cards} cards x ${REPS}, CPU x${CPU}): md avg ${timing.md.avg} ms (p95 ${timing.md.p95}, max ${timing.md.max} ${timing.worst.md}) · lg avg ${timing.lg.avg} ms (p95 ${timing.lg.p95}, max ${timing.lg.max} ${timing.worst.lg}) · decode ${timing.decodeMs} ms`);
    if (timing.drawn.md) log(`  drawn subjects (${timing.drawn.md.n}): md avg ${timing.drawn.md.avg} ms · lg avg ${timing.drawn.lg.avg} ms (max ${timing.drawn.lg.max})`);
    if (!timing.subjectsLoaded) failures.push('the art-subjects chunk did not load');
    if (CPU === 1) {
      if (timing.md.avg > BUDGET.md) failures.push(`md raster avg ${timing.md.avg} ms > ${BUDGET.md} ms`);
      if (timing.lg.avg > BUDGET.lg) failures.push(`lg raster avg ${timing.lg.avg} ms > ${BUDGET.lg} ms`);
    }

    // 2. the raster cache (Chromium)
    const cache = await cachePass(playwright.chromium, base, errors, 'chromium cache');
    report.cache = cache;
    const f = cache.first;
    const s = cache.second;
    log(`cache, first visit (${cache.url.replace(base, '')}): ${f.raster}/${f.images} art windows rasterized (avg job ${f.stats.avgJobMs} ms), ${f.stats.stored} stored`);
    log(`cache, reload: ${s.raster}/${s.images} from rasters · ${s.stats.storeHits} IndexedDB hits · ${s.stats.rasterized} rasterized`);
    if (f.raster === 0) failures.push('first visit: no art window shows a raster');
    if (f.stats.stored === 0) failures.push('first visit: nothing was stored in IndexedDB');
    if (s.raster < f.raster) failures.push(`reload: ${f.raster - s.raster} art windows fell back to SVG`);
    if (s.stats.rasterized > 0) failures.push(`reload: ${s.stats.rasterized} rasters were made again (expected IndexedDB hits)`);
    if (s.stats.storeHits < s.raster) failures.push(`reload: only ${s.stats.storeHits} IndexedDB hits for ${s.raster} rasters`);

    // 3. WebKit pipeline check
    if (!WEBKIT) {
      report.webkit = { skipped: 'ART_BENCH_WEBKIT=0' };
      log('WebKit pipeline check: skipped (ART_BENCH_WEBKIT=0)');
    } else {
      let ok = true;
      try {
        const b = await playwright.webkit.launch();
        await b.close();
      } catch (err) {
        ok = false;
        report.webkit = { skipped: `WebKit does not launch here (${String(err.message).split('\n')[0]})` };
        log(`WebKit pipeline check: skipped, ${report.webkit.skipped}. Not a failure (plan 7.4: it runs only where WebKit is available).`);
      }
      if (ok) {
        const wt = await timingPass(playwright.webkit, base, errors, 'webkit timing', { reps: 1, cpu: 1, limit: 60 });
        const wtim = summarize(wt, drawnIds);
        const wc = await cachePass(playwright.webkit, base, errors, 'webkit cache');
        report.webkit = { timing: wtim, cache: wc };
        log(`WebKit (no Apple font): md avg ${wtim.md.avg} ms · lg avg ${wtim.lg.avg} ms over ${wtim.cards} cards; cache ${wc.first.raster}/${wc.first.images} rasters, reload ${wc.second.stats.storeHits} IndexedDB hits`);
        if (wc.first.raster === 0) failures.push('WebKit: the raster path made no rasters');
      }
    }

    // 4. the chunk held back: the emoji shows until it arrives
    const slow = await slowChunkPass(base, errors, drawnIds);
    report.slowChunk = { url: slow.url, held: slow.held, holdMs: slow.holdMs, before: slow.before.map(({ src, ...w }) => w), after: slow.after.map(({ src, ...w }) => w), drawnSvg: slow.drawnSvg };
    const showing = (ws) => ws.filter((w) => w.state === 'svg' && w.emoji).length;
    log(`slow chunk (${slow.url.replace(base, '')}, held ${slow.holdMs} ms): while held ${showing(slow.before)}/${slow.before.length} show the emoji (after ${slow.holdMs} ms: ${showing(slow.still)}); once in, ${slow.after.length} changed, ${slow.after.filter((w) => w.state === 'raster').length} rasters`);
    if (slow.held === 0) failures.push('slow chunk: the art-subjects chunk was never requested');
    if (slow.before.length !== SLOW_IDS.length) failures.push(`slow chunk: ${slow.before.length} art windows for ${SLOW_IDS.length} cards`);
    for (const w of [...slow.before, ...slow.still]) {
      if (w.state !== 'svg' || !w.emoji) failures.push(`slow chunk: ${w.id} shows ${w.state}${w.state === 'svg' ? ' without its emoji' : ''} while the chunk loads`);
    }
    for (const d of slow.drawnSvg) if (d.emoji) failures.push(`slow chunk: ${d.id} still has an emoji after the chunk came`);

    // 5. dark subjects: none sinks into its scene
    const dark = await darkPass(base, errors, drawnIds);
    const measured = dark.rows.filter((r) => r.sunk !== null).sort((a, b) => b.sunk - a.sunk);
    report.dark = { max: SUNK_MAX, rows: dark.rows };
    log(`dark subjects (${measured.length}/${drawnIds.length} measured): most sunk ${measured.slice(0, 4).map((r) => `${r.id} ${Math.round(r.sunk * 100)}%`).join(', ')} (limit ${Math.round(SUNK_MAX * 100)}%)`);
    if (!dark.loaded) failures.push('dark subjects: the art-subjects chunk did not load');
    for (const r of dark.rows) if (r.sunk === null) failures.push(`dark subjects: ${r.id} has no subject group to measure`);
    if (measured.length !== drawnIds.length) failures.push(`dark subjects: ${measured.length} measured of ${drawnIds.length} drawn subjects`);
    for (const r of measured) if (r.sunk > SUNK_MAX) failures.push(`dark subjects: ${Math.round(r.sunk * 100)}% of ${r.id} sinks into its scene (limit ${Math.round(SUNK_MAX * 100)}%)`);
  } catch (err) {
    failures.push(`bench crashed: ${err.stack ?? err}`);
    const out = preview.output();
    if (out) console.error(out);
  } finally {
    stopPreview(preview);
  }

  for (const e of errors) failures.push(`page error: ${e}`);
  report.failures = failures;
  if (process.env.ART_BENCH_OUT) fs.writeFileSync(process.env.ART_BENCH_OUT, JSON.stringify(report, null, 1));
  if (failures.length) {
    console.error(`[art-bench] FAILED:\n  - ${failures.join('\n  - ')}`);
    process.exit(1);
  }
  log(`OK: md ≤ ${BUDGET.md} ms, lg ≤ ${BUDGET.lg} ms, the cache hits after the first paint, the emoji shows until the chunk comes, no drawn subject sinks into its scene.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
