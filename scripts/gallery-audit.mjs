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
 * Frames (WP-17), on the same pages: every Windsown card (Windsown rites and spirits with
 * the keyword) and every Handsown rite wears its timing frame, and no Windsown frame looks
 * like a Handsown one at any size (AU-02); every Spur line renders as a cost chip (no raw
 * "Spur" line is left); no card face shows an emoji the icon set draws (AU-03); names stay
 * at 12 px or more on md and lg faces (11 px on compact faces, LR-12); a full-art picture
 * reaches its art window's bottom (LR-11); a drawn spirit's head is never under the cost pips
 * on md and lg faces (P9-ART-02), and neither is a drawn rite's main read, compact faces
 * included (R2-ART-01). It also reports the art window's height range per
 * size (the art-window sizes WP-11 and WP-13 read) and how many faces took the full-art
 * frame (LR-11).
 *
 * Compact summaries (P5-PROD-05, WP-20), on md pages where faces turn compact: no summary box
 * spills (its lines fit the plate, no word runs past its width), its text is 11 px or more, at
 * most 5% of them are cut (`data-cut`), and a cut one ends at a word with "…" (never a CSS
 * ellipsis or a clipped word).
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
      return page.evaluate((before) => {
        // P10-ART-01: the drawn faces of each Herbarium row share one summary plate line.
        let rows = 0;
        const bad = [];
        for (const row of document.querySelectorAll('.codex-row')) {
          const tops = [...row.querySelectorAll('.card-summary')].map((g) => g.getBoundingClientRect().top);
          if (tops.length < 2) continue;
          rows++;
          if (Math.max(...tops) - Math.min(...tops) > 1) bad.push([...row.querySelectorAll('[data-testid="codex-card"]')].map((c) => c.dataset.cardId).join('+'));
        }
        return {
          tasks: window.__auditTasks.slice(),
          faces: document.querySelectorAll('[data-testid="codex-card"]').length,
          measured: window.__lotus.ui.fitStats().measured - before,
          rows,
          bad,
        };
      }, before);
    };
    const first = await open();
    await page.getByTestId('topbar-back').tap();
    await page.getByTestId('home-screen').waitFor();
    await page.waitForTimeout(500);
    const again = await open();
    const fmt = (r) => `longest task ${Math.max(0, ...r.tasks)} ms (${r.tasks.length} over 50 ms), ${r.measured} of ${r.faces} faces measured`;
    log(`${where}: first open ${fmt(first)}; again ${fmt(again)}`);
    if (first.bad.length) failures.push(`${where}: Herbarium rows whose summary plates do not line up: ${first.bad.slice(0, 5).join(', ')}`);
    log(`${where}: ${first.rows} drawn Herbarium rows, each with one plate line`);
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

/** The emoji the icon set draws (components/icons/glyphs.ts): none may show on a card face. */
const ICON_EMOJI = [...'🌬✴🤏🍂✋🌙☀💤💧🎯🌵🔁🕯🌸🌊🌑🔥🪨❤✨🥀🪷⛩◈✦⏳📜☰⚔🛡🎴🏡🔍🩸🌀📖⚙🌱🏆🎲🎁✂🔒🔓👑🃏↶'];

/**
 * The frames checks of WP-17 on one gallery page (see the header). Returns the problems and
 * a summary line.
 */
async function auditFrames(page, size) {
  return page.evaluate(
    ([size, icons]) => {
      const problems = [];
      const timingOf = (def) => {
        if (!def) return null;
        if (def.type === 'rite') return def.speed === 'windsown' ? 'windsown' : 'handsown';
        if (def.type === 'spirit' && (def.keywords ?? []).includes('windsown')) return 'windsown';
        return null;
      };
      const sigs = { windsown: new Set(), handsown: new Set() };
      const count = { windsown: 0, handsown: 0 };
      let chips = 0;
      let full = 0;
      let minName = Infinity;
      const heads = { spirit: 0, rite: 0 };
      const art = [];
      const gists = { shown: 0, cut: 0, three: 0, trimmed: 0 };
      const rows = new Map();
      for (const cell of document.querySelectorAll('.gallery-cell')) {
        const card = cell.querySelector('.card');
        const id = cell.dataset.cardId ?? '';
        if (!card) continue;
        const def = window.__lotus.engine.getCardDef(id);
        const want = timingOf(def);
        const cw = card.getBoundingClientRect().width;
        // AU-02: the timing frame. A compact face (the md grid at phone widths draws its faces at
        // their width, as the game does: P10-ART-01) has no type line: its summary plate carries
        // the timing's edge and its rail the rite's timing icon.
        const compact = card.classList.contains('is-compact');
        const mark = size === 'sm' ? card.querySelector('[data-testid="card-timing-mark"]') : compact ? card.querySelector('.card-summary') : card.querySelector('.card-typeline');
        const got = compact
          ? card.classList.contains('timing-windsown')
            ? 'windsown'
            : card.classList.contains('timing-handsown')
              ? 'handsown'
              : null
          : (mark?.getAttribute('data-timing') ?? null);
        if (want && got !== want) problems.push(`${id}: ${want} card without its ${want} frame (${got ?? 'none'})`);
        if (!want && got) problems.push(`${id}: a ${got} frame on a card without that timing`);
        if (want && got === want) {
          count[want]++;
          const cs = getComputedStyle(mark);
          const iconAt = size === 'sm' ? mark : compact ? card.querySelector(`.card-kw-icon.is-${want}`) : card.querySelector('[data-testid="card-timing"]');
          const icon = iconAt?.querySelector('[data-icon]')?.getAttribute('data-icon') ?? '';
          sigs[want].add([icon, cs.borderRadius, cs.backgroundImage, cs.backgroundColor, compact ? cs.borderLeftColor : ''].join(' | '));
        }
        // Spur lines become cost chips (md, lg).
        chips += card.querySelectorAll('[data-testid="spur-chip"]').length;
        for (const rule of card.querySelectorAll('.card-rule')) {
          if (/^\s*Spur\b/.test(rule.textContent) && !rule.querySelector('[data-testid="spur-chip"]')) problems.push(`${id}: a Spur line without its cost chip`);
        }
        // AU-03: no emoji the icon set draws.
        const text = card.textContent;
        const hit = icons.find((g) => text.includes(g));
        if (hit) problems.push(`${id}: the face shows ${hit} as text (the icon set draws it)`);
        // Names: 12 px, 11 on compact faces.
        const name = card.querySelector('.card-name');
        if (name && size !== 'sm' && getComputedStyle(name).display !== 'none') {
          const px = parseFloat(getComputedStyle(name).fontSize);
          minName = Math.min(minName, px);
          const floor = cw < 139.4 ? 11 : 12;
          if (px < floor - 0.01) problems.push(`${id}: its name is ${px} px (floor ${floor} px)`);
        }
        // P5-PROD-05: the compact summary fits its plate, whole or cut at a word.
        const gist = card.querySelector('.card-summary');
        if (gist && getComputedStyle(gist).display !== 'none') {
          gists.shown++;
          const cs = getComputedStyle(gist);
          const t = gist.textContent.trim();
          if (gist.scrollHeight > gist.clientHeight + 1) problems.push(`${id}: its summary spills past ${cs.webkitLineClamp} lines ("${t}")`);
          if (gist.scrollWidth > gist.clientWidth + 1) problems.push(`${id}: a word of its summary runs past the plate ("${t}")`);
          if (parseFloat(cs.fontSize) < 10.99) problems.push(`${id}: its summary is ${cs.fontSize} (floor 11 px)`);
          if (cs.textOverflow === 'ellipsis') problems.push(`${id}: its summary ends in a CSS ellipsis`);
          if (gist.dataset.cut === 'true') {
            gists.cut++;
            // Its drawbacks stay whole after the cut: ", foe gains 3 life", or a later line's after
            // a " · " ("Arrives: Foe discards… · At dawn: Lose 1 life", Close 2 CONTENT-02/03).
            if (!/[\p{L}\p{N}/+)]…(?:(?:,| ·) [^…]+)?$/u.test(t)) problems.push(`${id}: its cut summary does not end at a word ("${t}")`);
          } else if (t.endsWith('…')) problems.push(`${id}: its summary ends in "…" but is not marked cut`);
          if (gist.closest('.gist-l3')) gists.three++;
          // P10-PROD-02: a gist of the first sentence and its costs only (tiers 3 and 4, uncut).
          if ([3, 4].includes(Number(gist.dataset.tier))) gists.trimmed++;
          // P10-ART-01: the faces of one grid row share one summary plate (rowGistLines), so their
          // art windows end on one line and their P/T shields line up (a name of more lines
          // still starts its window lower).
          const top = Math.round(cell.getBoundingClientRect().top);
          rows.set(top, [...(rows.get(top) ?? []), [id, gist.getBoundingClientRect().top - card.getBoundingClientRect().top]]);
          // P10-ART-01: a full-art picture is at most a quarter under the plate.
          const pic = card.classList.contains('frame-full') ? card.querySelector('.card-art-full')?.getBoundingClientRect() : null;
          if (pic && pic.height > 0) {
            const g = gist.getBoundingClientRect();
            const under = Math.max(0, Math.min(pic.bottom, g.bottom) - Math.max(pic.top, g.top)) * Math.max(0, Math.min(pic.right, g.right) - Math.max(pic.left, g.left));
            const share = under / (pic.width * pic.height);
            if (share > 0.25) problems.push(`${id}: ${Math.round(share * 100)}% of its full-art picture is under the summary plate (at most 25%)`);
          }
          // P10-ART-04: the rarity gem keeps clear of the keyword rail.
          const gem = card.querySelector('.card-gem-art');
          const rail = card.querySelector('.card-kw-icons');
          if (gem && rail && getComputedStyle(gem).display !== 'none' && getComputedStyle(rail).display !== 'none') {
            const a = gem.getBoundingClientRect();
            const b = rail.getBoundingClientRect();
            if (a.right > b.left + 0.5 && a.left < b.right - 0.5 && a.bottom > b.top + 0.5 && a.top < b.bottom - 0.5) problems.push(`${id}: the rarity gem meets the keyword rail`);
          }
        }
        // The art window (reported).
        if (card.classList.contains('frame-full')) {
          full++;
          // LR-11: the full-art picture reaches the art window's bottom (its masked fade aside),
          // also on a face that only CSS turns compact (P8 gate).
          const pic = card.querySelector('.card-art-full')?.getBoundingClientRect();
          const box = card.querySelector('.card-art')?.getBoundingClientRect();
          if (pic && box && box.height > 0 && pic.bottom < box.bottom - 0.1 * box.height) {
            problems.push(`${id}: the full-art picture ends ${Math.round(box.bottom - pic.bottom)} px above the art window's bottom`);
          }
        }
        const win = card.querySelector('.card-art-full') ?? card.querySelector('.card-art');
        if (win && cw > 0) art.push(win.getBoundingClientRect().height / cw);
        // P9-ART-02: a drawn spirit's heads (each box mapped through the cover-fit picture) are
        // never under the cost pips, on md and lg faces; R2-ART-01: nor is a drawn rite's main read.
        const boxes = size !== 'sm' ? window.__galleryArt?.heads(id) : null;
        const img = card.querySelector('.card-art-full .card-art-img') ?? card.querySelector('.card-art .card-art-img');
        const pips = [...card.querySelectorAll('.card-cost .pip')].map((p) => p.getBoundingClientRect());
        if (boxes && img && pips.length) {
          const e = img.getBoundingClientRect();
          const [px, py] = getComputedStyle(img).objectPosition.split(' ').map((v) => (v.endsWith('%') ? parseFloat(v) / 100 : NaN));
          if (Number.isFinite(px) && Number.isFinite(py) && e.width > 0) {
            const k = Math.max(e.width / 320, e.height / 240);
            const ox = e.left + (e.width - 320 * k) * px;
            const oy = e.top + (e.height - 240 * k) * py;
            const [l, t, r, b] = [Math.min(...pips.map((p) => p.left)), Math.min(...pips.map((p) => p.top)), Math.max(...pips.map((p) => p.right)), Math.max(...pips.map((p) => p.bottom))];
            const rite = card.classList.contains('card-type-rite');
            heads[rite ? 'rite' : 'spirit']++;
            for (const head of boxes) {
              const [x0, y0, x1, y1] = [ox + head[0] * k, oy + head[1] * k, ox + head[2] * k, oy + head[3] * k];
              const what = rite ? "the rite's main read" : 'a head';
              if (x1 > l && x0 < r && y1 > t && y0 < b) problems.push(`${id}: ${what} is under the cost pips (${Math.round(Math.min(x1 - l, r - x0, y1 - t, b - y0))} px into the row)`);
            }
          }
        }
      }
      for (const sig of sigs.windsown) {
        if (sigs.handsown.has(sig)) problems.push(`a Windsown frame looks like a Handsown one (${sig.slice(0, 80)})`);
      }
      if (count.windsown === 0 || count.handsown === 0) problems.push(`no ${count.windsown ? 'Handsown' : 'Windsown'} card to compare`);
      if (size !== 'sm' && chips === 0) problems.push('no Spur cost chip rendered');
      if (gists.shown > 0 && gists.cut > gists.shown * 0.05) problems.push(`${gists.cut} of ${gists.shown} compact summaries are cut (at most 5%)`);
      for (const faces of rows.values()) {
        const tops = faces.map(([, t]) => t);
        if (Math.max(...tops) - Math.min(...tops) > 1) problems.push(`a grid row's summary plates do not line up (${faces.map(([id, t]) => `${id} at ${Math.round(t)}`).join(', ')} px)`);
      }
      const pct = (v) => `${Math.round(v * 100)}%`;
      const summary =
        `frames: ${count.windsown} Windsown, ${count.handsown} Handsown; ${chips} Spur chips; ${full} full-art; ` +
        (art.length ? `art window ${pct(Math.min(...art))}–${pct(Math.max(...art))} of the card width` : 'no art window') +
        (Number.isFinite(minName) ? `; smallest name ${minName} px` : '') +
        (size !== 'sm' ? `; ${heads.spirit} drawn spirits with their heads and ${heads.rite} drawn rites with their main read clear of the pips` : '') +
        (gists.shown > 0
          ? `; ${gists.shown} compact summaries, ${gists.cut} cut at a word, ${gists.three} in three lines, ${gists.trimmed} first sentence only; ${rows.size} rows with one plate line`
          : '');
      return { problems, summary };
    },
    [size, ICON_EMOJI],
  );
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
        // the head check needs the drawn subjects (the gallery loads them; wait for it here)
        await page.evaluate(() => window.__galleryArt?.subjects());
        const frames = await auditFrames(page, size);
        log(`${where}: ${frames.summary}`);
        for (const p of frames.problems) failures.push(`${where}: ${p}`);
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
  log('PASS: no card text is cut at', SIZES.join(', '), '· timing frames, Spur chips, icons and name sizes hold', HERBARIUM ? '· the Herbarium measures only faces near the screen, once' : '');
}

main().catch((err) => {
  console.error('[gallery-audit] ERROR', err?.stack ?? err);
  process.exit(1);
});
