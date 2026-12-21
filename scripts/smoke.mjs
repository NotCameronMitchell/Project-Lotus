#!/usr/bin/env node
/**
 * Mobile smoke test (Playwright + Chromium, phone emulation 390x844, touch).
 *
 *   npm run build && npm run smoke
 *
 * Serves the built app (dist/) with `vite preview` on a free port, then plays it
 * through real taps: Settings (fast animations) → New run → 23 Sowing picks →
 * The Moonpath → duels played by a simple tap-bot (shrine, affordable casts with
 * targets, attack with everything, no blocks, end turn) → Continue → Harvest
 * (card, relic if offered, continue) → another duel. A reload mid-duel must
 * restore the duel screen. The meta screens must carry 0b's labels (Sowing,
 * The Moonpath, Harvest, Herbarium, Replant).
 *
 * Windows and choices (v0.3): whenever the player holds the say (`priority`) or
 * must answer a choice (`choices[0].player`), both bots tap the duel's pinned
 * primary button (`main-action`, reading `Unfurl` or `Continue`): the simple bot
 * always, the AI-guided bot when the AI answers `pass` or a choice.
 *
 * Hand cards are played with real drag gestures (pointer down → move up onto the
 * board or onto a glowing target → up), sent as touch events through CDP
 * (Input.dispatchTouchEvent) and sometimes with the mouse; every other play uses
 * tap → Play instead. Each UI duel must play at least one card by dragging.
 *
 * The simple bot loses often, so once it has lost a duel, later UI duels use an
 * "AI-guided" tap-bot: it asks the game AI (window.__lotus.ai) for the move and
 * performs it with taps (selective attacks, block assignments, targets). If a
 * run ends before a reward, a new run is started through the UI.
 *
 * The rest of the run is fast-forwarded through the debug hook (AI on both
 * seats), then RunEnd → Home → Lotus Tree → Herbarium. If no upgrade is affordable,
 * extra runs are fast-forwarded until one is, and it is bought with a tap.
 *
 * It also visits the `?sfx` sound board (plan 6.9): every cue renders inside
 * the budget (≤ 150 ms, ≤ 3 MB), "Play every cue" plays them all, and each
 * haptic pattern fires on tap. Where Playwright's WebKit is installed, a second
 * short visit with an iPhone profile checks that the iOS switch path toggles
 * inside the tap (SH-06); without WebKit that check is skipped with a note.
 *
 * Calm motion (6.8): on Home, the ladder and the first duel, "On" (and "System"
 * with the OS asking for reduced motion) must leave no looping animation; in
 * that duel the JS timer factor must follow the same calm state as the CSS.
 *
 * v0.3 (plan 5.12): every duel moment checks the duel bars for overflow
 * (`scrollWidth > clientWidth`) and 44 px tap targets; the bots drive the real
 * controls (Unfurl / To arms / To blows / To dawn, `Attack ×N`, End turn with its
 * "End turn?" arming, Slip in), and the run prints the AI-proxy wake count (plan 4.5:
 * the fast-forwarded duels play the player seat with real Light-sleep stops). The
 * production bundle (dist/) must contain no `__lotusDev`.
 *
 * Then the duel scenes (scripts/smoke/scenes.mjs) run at 390x844 and 360x640 on a
 * smoke build (`vite build --mode smoke --outDir dist-smoke`, made here), which adds
 * the dev-only `window.__lotusDev` fixture hooks: the Bud scene (cast, enemy Nip
 * through `enemyAction`, Unfurl), Slip in on the enemy's turn, a Spur with a
 * target, Till dawn, Light sleep, the auto-end ring and the decision-beat scene.
 *
 * PF-01 (WP-15): a throttled perf trace (`SMOKE_SCENES=perf` alone): the same AI-vs-AI duel
 * with the AI in the worker and in-thread, then a run's first duel at 4× CPU throttle for 10
 * turns with no long task over 100 ms and the AI's decision times logged (scenes.mjs).
 * P9-PROD-01: a boss duel's entry from the Ladder, full-speed animations, at 4×, three times at
 * each scene viewport on fresh pages, with no long task over 100 ms (`SMOKE_SCENES=ladderEntry`).
 *
 * Layout: this runner; scripts/smoke/common.mjs (paths, server, page helpers),
 * run.mjs (the meta screens), duel.mjs (the duel bots), scenes.mjs (the scenes).
 *
 * Fails on any console error / page error. Screenshots go to screenshots/smoke/.
 *
 * Env: SMOKE_HEADFUL=1 (show the browser), SMOKE_SLOW=1 (keep normal animation
 * speed), SMOKE_KEEP_SHOTS=1 (don't clear old screenshots), SMOKE_VIEWPORT=360x640
 * (another phone size for the meta session; default 390x844), SMOKE_ONLY=run or
 * SMOKE_ONLY=scenes (one part only), SMOKE_SCENE_VIEWPORTS=390x844,360x640.
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {
  DIST,
  ROOT,
  SHOTS,
  SMOKE_DIST,
  SmokeError,
  TOTAL_TIMEOUT_MS,
  VITE_BIN,
  chromium,
  fail,
  freePort,
  log,
  startPreview,
  stopPreview,
  waitForHttp,
} from './smoke/common.mjs';
import { Smoke, webkitHaptics } from './smoke/run.mjs';
import { IOS_TICKS, Scenes } from './smoke/scenes.mjs';

const ONLY = process.env.SMOKE_ONLY ?? '';

function parseViewport(text) {
  const [w, h] = String(text).split('x').map(Number);
  if (!(w > 0 && h > 0)) fail(`bad viewport "${text}" (use e.g. 360x640)`);
  return [w, h];
}

/** A phone context (touch, mobile, DPR 2). */
function phoneContext(browser, [vw, vh]) {
  return browser.newContext({
    viewport: { width: vw, height: vh },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    userAgent:
      'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36',
  });
}

/**
 * WP-10 (6.11): an iPhone on iOS 18 as far as the haptics can tell (its user agent and the switch
 * control, `IOS_TICKS`), in Chromium, since WebKit is not installed here.
 */
async function iosContext(browser, [vw, vh]) {
  const context = await browser.newContext({
    viewport: { width: vw, height: vh },
    deviceScaleFactor: 3,
    isMobile: true,
    hasTouch: true,
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1',
  });
  await context.addInitScript(IOS_TICKS);
  return context;
}

/** Plan 8.3 (WP-06): the production bundle holds no `__lotusDev` (the dev hooks are smoke-only). */
function checkNoDevHooks() {
  const hits = [];
  const walk = (dir) => {
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, ent.name);
      if (ent.isDirectory()) walk(p);
      else if (/\.(js|mjs|html|map|json|webmanifest)$/.test(ent.name) && fs.readFileSync(p, 'utf8').includes('__lotusDev')) hits.push(path.relative(ROOT, p));
    }
  };
  walk(DIST);
  if (hits.length) fail(`the production bundle contains __lotusDev: ${hits.join(', ')}`);
  log('production bundle: no __lotusDev');
}

/** The smoke build: the same app plus the dev-only fixture hooks (`--mode smoke`). */
function buildSmoke() {
  log('building the smoke build (vite build --mode smoke --outDir dist-smoke)');
  const res = spawnSync(process.execPath, [VITE_BIN, 'build', '--mode', 'smoke', '--outDir', SMOKE_DIST, '--emptyOutDir', '--logLevel', 'warn'], {
    cwd: ROOT,
    stdio: ['ignore', 'inherit', 'inherit'],
    env: { ...process.env, FORCE_COLOR: '0' },
  });
  if (res.status !== 0) fail(`the smoke build failed (exit ${res.status})`);
  if (!fs.existsSync(path.join(SMOKE_DIST, 'index.html'))) fail('the smoke build wrote no index.html');
}

async function serve(outDir, servers) {
  const port = await freePort();
  const child = startPreview(port, outDir);
  servers.push(child);
  const url = `http://127.0.0.1:${port}/`;
  await waitForHttp(url, 20_000);
  return url;
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

async function main() {
  if (!fs.existsSync(path.join(DIST, 'index.html'))) fail('dist/ not found: run "npm run build" first.');
  if (!process.env.SMOKE_KEEP_SHOTS) fs.rmSync(SHOTS, { recursive: true, force: true });
  fs.mkdirSync(SHOTS, { recursive: true });
  checkNoDevHooks();
  if (ONLY !== 'run') buildSmoke();

  const servers = [];
  const cleanup = () => servers.forEach(stopPreview);
  process.on('exit', cleanup);
  for (const sig of ['SIGINT', 'SIGTERM']) {
    process.on(sig, () => {
      cleanup();
      process.exit(130);
    });
  }

  let browser;
  const timeout = new Promise((_, reject) => setTimeout(() => reject(new SmokeError('smoke test timed out')), TOTAL_TIMEOUT_MS).unref());
  try {
    browser = await chromium.launch({ headless: !process.env.SMOKE_HEADFUL });
    let url = null;
    if (ONLY !== 'scenes') {
      url = await serve(null, servers);
      log(`vite preview on ${url}`);
      const viewport = parseViewport(process.env.SMOKE_VIEWPORT ?? '390x844');
      log(`phone viewport ${viewport.join('x')}`);
      const context = await phoneContext(browser, viewport);
      const page = await context.newPage();
      page.setDefaultTimeout(20_000);
      const smoke = new Smoke(page, url);
      await Promise.race([
        smoke.run().catch(async (err) => {
          await smoke.failureReport();
          throw err;
        }),
        timeout,
      ]);
      log(`${smoke.dragPlays} cards played by drag (${smoke.dragMisses} drags fell back to tap + Play)`);
      log(`End turn armed first ("End turn?") ${smoke.armedEndTurns}× in the UI duels`);
      log(
        `UI duels: woken ${smoke.uiWakes}× on the enemy's turn over ${smoke.uiRounds} rounds ` +
          `(${(smoke.uiWakes / Math.max(1, smoke.uiRounds)).toFixed(2)} per round)`,
      );
      const p = smoke.proxy;
      if (p) {
        log(
          `AI-proxy wake count (Light sleep, ${p.duels} fast-forwarded duels): ${p.wakes} says over ${p.rounds} rounds = ` +
            `${(p.wakes / Math.max(1, p.rounds)).toFixed(2)} per round (target ≤ 1.0, plan 4.5; ${p.blockWakes} block steps with ` +
            `no legal block among them); ${p.choices} choices`,
        );
      }
      await context.close();
    }
    if (ONLY !== 'run') {
      const sceneUrl = await serve(SMOKE_DIST, servers);
      log(`smoke build on ${sceneUrl}`);
      const viewports = (process.env.SMOKE_SCENE_VIEWPORTS ?? '390x844,360x640').split(',').map(parseViewport);
      for (const viewport of viewports) {
        const context = await phoneContext(browser, viewport);
        const page = await context.newPage();
        page.setDefaultTimeout(20_000);
        const scenes = new Scenes(page, sceneUrl, viewport);
        await Promise.race([
          scenes.run().catch(async (err) => {
            await scenes.failureReport();
            throw err;
          }),
          timeout,
        ]);
        await context.close();
      }
      const only = (process.env.SMOKE_SCENES ?? '').split(',').filter(Boolean);
      if (only.length === 0 || only.includes('perf')) {
        // PF-01 / 2.5: the throttled perf trace, in a fresh page of its own.
        const viewport = [390, 844];
        const context = await phoneContext(browser, viewport);
        const page = await context.newPage();
        page.setDefaultTimeout(30_000);
        const scenes = new Scenes(page, sceneUrl, viewport);
        scenes.tag = 'perf-390x844';
        scenes.shotPrefix = 'perf-';
        await Promise.race([
          scenes.perfTrace().catch(async (err) => {
            await scenes.failureReport();
            throw err;
          }),
          timeout,
        ]);
        await context.close();
      }
      if (only.length === 0 || only.includes('perf') || only.includes('ladderEntry')) {
        // P9-PROD-01: a boss duel's entry from the Ladder, full-speed animations, at 4× throttle,
        // three times at each scene viewport, each on a fresh page: no long task over 100 ms.
        const rate = Number(process.env.SMOKE_PERF_RATE ?? 4) || 4;
        for (const viewport of viewports) {
          const runs = [];
          for (let i = 0; i < 3; i++) {
            const context = await phoneContext(browser, viewport);
            const page = await context.newPage();
            page.setDefaultTimeout(30_000);
            const scenes = new Scenes(page, sceneUrl, viewport);
            scenes.tag = `entry-${viewport.join('x')}`;
            scenes.shotPrefix = 'entry-';
            const res = await Promise.race([
              scenes.ladderEntryOnce(rate).catch(async (err) => {
                await scenes.failureReport();
                throw err;
              }),
              timeout,
            ]);
            scenes.checkErrors();
            runs.push(res);
            await context.close();
          }
          const fmt = (r) => `${r.foe} [${r.tasks.map((t) => `${t.ms}@${t.at}`).join(' ') || 'none'}]`;
          const longest = Math.max(0, ...runs.flatMap((r) => r.tasks.map((t) => t.ms)));
          log(`Ladder → boss duel at ${viewport.join('x')}, ${rate}×, full-speed animations (long tasks > 50 ms, ms@offset from Begin): ${runs.map(fmt).join('; ')}; longest ${longest} ms`);
          const over = runs.flatMap((r) => r.tasks.filter((t) => t.ms > 100).map((t) => `${t.ms} ms at ${t.at} (${r.foe})`));
          if (over.length) fail(`the Ladder → boss duel entry at ${viewport.join('x')} has long tasks over 100 ms at ${rate}× (P9-PROD-01): ${over.join('; ')}`);
        }
      }
      if (only.length === 0 || only.includes('iosTicks')) {
        const viewport = [390, 844];
        const context = await iosContext(browser, viewport);
        const page = await context.newPage();
        page.setDefaultTimeout(20_000);
        const scenes = new Scenes(page, sceneUrl, viewport);
        scenes.tag = 'ios-390x844';
        scenes.shotPrefix = 'scene-ios-';
        await Promise.race([
          scenes.iosChoiceTicks().catch(async (err) => {
            await scenes.failureReport();
            throw err;
          }),
          timeout,
        ]);
        await context.close();
      }
    }
    if (url) await webkitHaptics(url);
    log(`PASS · screenshots in ${path.relative(ROOT, SHOTS)}/`);
  } finally {
    if (browser) await browser.close().catch(() => {});
    cleanup();
  }
}

main().then(
  () => process.exit(0),
  (err) => {
    console.error(`[smoke] FAIL: ${err instanceof SmokeError ? err.message : err?.stack ?? err}`);
    process.exit(1);
  },
);
