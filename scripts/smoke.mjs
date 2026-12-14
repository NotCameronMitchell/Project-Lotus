#!/usr/bin/env node
/**
 * Mobile smoke test (Playwright + Chromium, phone emulation 390x844, touch).
 *
 *   npm run build && npm run smoke
 *
 * Serves the built app (dist/) with `vite preview` on a free port, then plays it
 * through real taps: Settings (fast animations) → New run → 14 Sowing picks →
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
 * Fails on any console error / page error. Screenshots go to screenshots/smoke/.
 *
 * Env: SMOKE_HEADFUL=1 (show the browser), SMOKE_SLOW=1 (keep normal animation
 * speed), SMOKE_KEEP_SHOTS=1 (don't clear old screenshots), SMOKE_VIEWPORT=360x640
 * (another phone size; default 390x844).
 */
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'dist');
const SHOTS = path.join(ROOT, 'screenshots', 'smoke');
const VITE_BIN = path.join(ROOT, 'node_modules', 'vite', 'bin', 'vite.js');

const TOTAL_TIMEOUT_MS = 30 * 60_000;
const DUEL_TIMEOUT_MS = 8 * 60_000;
/** Duels played through the UI before fast-forwarding (plus a reward and a duel after it). */
const UI_DUELS = 2;
const MAX_UI_DUELS = 10;
const MAX_RUNS = 5;
/** Whole runs fast-forwarded (after the UI run) to afford a Lotus Tree upgrade. */
const MAX_EXTRA_RUNS = 6;

const require = createRequire(import.meta.url);
let chromium;
let playwright;
try {
  playwright = require('playwright');
  ({ chromium } = playwright);
} catch {
  console.error('[smoke] Playwright is not installed. Install it (npm i -D playwright && npx playwright install chromium) and retry.');
  process.exit(2);
}

// ---------------------------------------------------------------------------
// Small utilities
// ---------------------------------------------------------------------------

const t0 = Date.now();
const log = (...args) => console.log(`[smoke ${((Date.now() - t0) / 1000).toFixed(1).padStart(6)}s]`, ...args);

class SmokeError extends Error {}
const fail = (msg) => {
  throw new SmokeError(msg);
};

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

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

async function main() {
  if (!fs.existsSync(path.join(DIST, 'index.html'))) fail('dist/ not found: run "npm run build" first.');
  if (!process.env.SMOKE_KEEP_SHOTS) fs.rmSync(SHOTS, { recursive: true, force: true });
  fs.mkdirSync(SHOTS, { recursive: true });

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

  const url = `http://127.0.0.1:${port}/`;
  let browser;
  try {
    await waitForHttp(url, 20_000);
    log(`vite preview on ${url}`);
    browser = await chromium.launch({ headless: !process.env.SMOKE_HEADFUL });
    const [vw, vh] = (process.env.SMOKE_VIEWPORT ?? '390x844').split('x').map(Number);
    if (!(vw > 0 && vh > 0)) fail(`bad SMOKE_VIEWPORT "${process.env.SMOKE_VIEWPORT}" (use e.g. 360x640)`);
    log(`phone viewport ${vw}x${vh}`);
    const context = await browser.newContext({
      viewport: { width: vw, height: vh },
      deviceScaleFactor: 2,
      isMobile: true,
      hasTouch: true,
      userAgent:
        'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36',
    });
    const page = await context.newPage();
    page.setDefaultTimeout(20_000);
    const smoke = new Smoke(page, url);
    await Promise.race([
      smoke.run().catch(async (err) => {
        await smoke.failureReport();
        throw err;
      }),
      new Promise((_, reject) => setTimeout(() => reject(new SmokeError('smoke test timed out')), TOTAL_TIMEOUT_MS).unref()),
    ]);
    log(`${smoke.dragPlays} cards played by drag (${smoke.dragMisses} drags fell back to tap + Play)`);
    await webkitHaptics(url);
    log(`PASS · ${smoke.shotCount} screenshots in ${path.relative(ROOT, SHOTS)}/`);
  } finally {
    if (browser) await browser.close().catch(() => {});
    cleanup();
  }
}

// ---------------------------------------------------------------------------
// The ?sfx sound board
// ---------------------------------------------------------------------------

const PRERENDER_BUDGET_MS = 150;
const BUFFER_BUDGET_BYTES = 3 * 1024 * 1024;

/**
 * SH-06 in WebKit, where Playwright's WebKit is installed: on an iPhone profile
 * the haptic row must take the iOS path and toggle the hidden switch inside the
 * tap (one toggle per pattern, a second one 60 ms later for success).
 */
async function webkitHaptics(url) {
  if (process.env.SMOKE_WEBKIT === '0') return;
  let browser;
  try {
    browser = await playwright.webkit.launch();
  } catch {
    log('WebKit is not installed here: the iOS haptic check is skipped (Chromium covered the rest)');
    return;
  }
  try {
    const device = playwright.devices['iPhone 15'] ?? playwright.devices['iPhone 13'];
    const context = await browser.newContext({ ...device });
    const page = await context.newPage();
    const errors = [];
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(`${url}?sfx`, { waitUntil: 'load' });
    await page.getByTestId('sfx-board').waitFor();
    const hasSwitch = await page.evaluate(() => 'switch' in HTMLInputElement.prototype);
    const pathName = await page.getByTestId('sfx-haptics').getAttribute('data-path');
    if (!hasSwitch) {
      log(`WebKit build has no <input switch>: path "${pathName}", iOS tick check skipped`);
    } else {
      if (pathName !== 'ios') fail(`WebKit iPhone: expected the iOS haptic path, got "${pathName}"`);
      // Read the switch inside the same task as the tap's click: it must already have toggled.
      const toggled = await page.evaluate(() => {
        const btn = document.querySelector('[data-testid="haptic-light"]');
        const before = document.getElementById('lotus-haptic-switch')?.checked ?? false;
        btn.click();
        const after = document.getElementById('lotus-haptic-switch')?.checked;
        return { before, after };
      });
      if (toggled.after === toggled.before) fail(`WebKit iPhone: the switch did not toggle inside the tap (${JSON.stringify(toggled)})`);
      await page.getByTestId('haptic-success').tap();
      const first = await page.evaluate(() => document.getElementById('lotus-haptic-switch').checked);
      await page.waitForTimeout(150);
      const second = await page.evaluate(() => document.getElementById('lotus-haptic-switch').checked);
      if (first === second) fail('WebKit iPhone: success did not tick twice');
      log('WebKit iPhone: the iOS switch path toggles inside the tap');
    }
    if (errors.length) fail(`WebKit browser errors:\n  ${errors.join('\n  ')}`);
  } finally {
    await browser.close().catch(() => {});
  }
}

// ---------------------------------------------------------------------------
// The scripted session
// ---------------------------------------------------------------------------

const MAIN_PHASES = new Set(['main1', 'main2']);

class Smoke {
  constructor(page, url) {
    this.page = page;
    this.url = url;
    this.errors = [];
    this.shotCount = 0;
    this.uiDuels = 0;
    this.lostDuels = 0;
    this.rewards = 0;
    this.duelsAfterReward = 0;
    this.runs = 0;
    this.reloadTested = false;
    /** Screens where calm motion's frozen loops were checked (Home, ladder, duel). */
    this.calmChecked = new Set();
    this.shotOnce = new Set();
    /** Plays this duel (any way) and plays by drag (all duels / this duel). */
    this.duelPlays = 0;
    this.duelDragPlays = 0;
    this.dragPlays = 0;
    this.dragTries = 0;
    this.dragMisses = 0;
    this.cdp = null;

    page.on('console', (msg) => {
      if (msg.type() === 'error') this.errors.push(`console.error: ${msg.text()}`);
    });
    page.on('pageerror', (err) => this.errors.push(`pageerror: ${err.message}`));
  }

  /** On failure: a screenshot and a short state dump, to see what the bot was looking at. */
  async failureReport() {
    try {
      await this.page.screenshot({ path: path.join(SHOTS, 'zz-failure.png') });
      const state = await this.page.evaluate(() => {
        const d = window.__lotus?.store.getState().run?.duel;
        return {
          duel: d && { turn: d.turn, phase: d.phase, active: d.active, actor: window.__lotus.engine.whoMustAct(d), hand: d.players.player.hand.length },
          classes: document.querySelector('.duel-screen')?.className ?? null,
          overlay: !!document.querySelector('.overlay'),
          ghost: !!document.querySelector('[data-testid="drag-ghost"]'),
          toast: document.querySelector('.toast')?.textContent ?? null,
        };
      });
      log(`failure state: ${JSON.stringify(state)} (screenshot zz-failure.png)`);
    } catch {
      /* the page may be gone */
    }
  }

  checkErrors() {
    if (this.errors.length) fail(`browser errors:\n  ${this.errors.join('\n  ')}`);
  }

  // ---- helpers ---------------------------------------------------------------

  async shot(name, { settle = 300 } = {}) {
    this.shotCount += 1;
    const file = path.join(SHOTS, `${String(this.shotCount).padStart(2, '0')}-${name}.png`);
    if (settle) await this.page.waitForTimeout(settle); // let enter animations finish
    await this.page.screenshot({ path: file });
    return file;
  }

  /** Screenshot only the first time `name` is seen. */
  async shotFirst(name) {
    if (this.shotOnce.has(name)) return;
    this.shotOnce.add(name);
    await this.shot(name);
  }

  byTestId(id) {
    return this.page.getByTestId(id);
  }

  async tap(locator, opts = {}) {
    await locator.tap({ timeout: 15_000, ...opts });
  }

  /** Tap a card near its top-middle (the art), away from the ⓘ button in its corner. */
  async tapCard(locator) {
    const box = await locator.boundingBox();
    if (!box) fail('card not on screen');
    await this.tap(locator, { position: { x: box.width / 2, y: Math.min(40, box.height / 3) } });
  }

  async visible(locator) {
    try {
      return await locator.first().isVisible();
    } catch {
      return false;
    }
  }

  /** Small summary of the store (observation only). */
  async info() {
    return this.page.evaluate(() => {
      const L = window.__lotus;
      const s = L.store.getState();
      const run = s.run;
      const d = run?.duel ?? null;
      return {
        screen: s.screen,
        stage: run?.stage ?? null,
        petals: s.meta.petals,
        upgrades: s.meta.upgrades,
        position: run?.position ?? null,
        picksLeft: run?.draft?.picksLeft ?? null,
        rebirths: run?.rebirths ?? null,
        duel: d && {
          turn: d.turn,
          phase: d.phase,
          active: d.active,
          actor: L.engine.whoMustAct(d),
          winner: d.winner,
          priority: d.priority ?? null,
          choice: d.choices?.[0] ? { player: d.choices[0].player, kind: d.choices[0].kind } : null,
          choices: d.choices?.length ?? 0,
          bud: d.bud?.length ?? 0,
          hand: d.players.player.hand.map((c) => c.uid),
          playerLife: d.players.player.life,
          enemyLife: d.players.enemy.life,
          spirits: d.players.player.spirits.length + d.players.enemy.spirits.length,
        },
      };
    });
  }

  async waitUntil(fn, arg, timeout = 30_000) {
    await this.page.waitForFunction(fn, arg, { timeout, polling: 100 });
  }

  /** Wait until the player must act in the duel, the duel is over, or there is no duel. */
  async waitForPlayer(timeout = 90_000) {
    await this.waitUntil(
      () => {
        const L = window.__lotus;
        const d = L.store.getState().run?.duel;
        return !d || !!d.winner || L.engine.whoMustAct(d) === 'player';
      },
      null,
      timeout,
    );
  }

  /**
   * Wait until the duel state moved on from `sig` (turn/phase/actor/hand, and the say,
   * the Bud and the open choices, so a pass or an answer counts as a change).
   */
  async waitDuelChange(prev, timeout = 15_000) {
    await this.waitUntil(
      (p) => {
        const L = window.__lotus;
        const d = L.store.getState().run?.duel;
        if (!d || d.winner) return true;
        const sig =
          `${d.turn}|${d.phase}|${L.engine.whoMustAct(d)}|${d.players.player.hand.length}` +
          `|${d.priority ?? null}|${d.bud?.length ?? 0}|${d.choices?.length ?? 0}`;
        return sig !== p;
      },
      prev,
      timeout,
    );
  }

  duelSig(d) {
    return `${d.turn}|${d.phase}|${d.actor}|${d.hand.length}|${d.priority}|${d.bud}|${d.choices}`;
  }

  /** The player holds the say (a window or the Bud) or must answer a choice. */
  sayOrChoice(d) {
    return d.priority === 'player' || d.choice?.player === 'player';
  }

  /**
   * With the say or a choice open: tap the pinned primary (`main-action`), which reads
   * `Unfurl` (pass) or `Continue` (the choice's suggested answer).
   */
  async unfurlOrContinue(duel) {
    const main = this.byTestId('main-action');
    await main.waitFor();
    const label = (await main.innerText()).trim();
    const what = duel.choice ? `a ${duel.choice.kind} choice` : `the say (Bud ${duel.bud})`;
    if (!/unfurl|continue/i.test(label)) fail(`expected Unfurl or Continue with ${what} open, found "${label}"`);
    if (await main.isDisabled()) fail(`"${label}" is disabled with ${what} open`);
    await this.shotFirst(duel.choice ? 'duel-choice' : 'duel-say');
    await this.tap(main);
    await this.waitDuelChange(this.duelSig(duel));
  }

  /** The screen's top-bar title must match `re` (0b's meta labels, FC-28). */
  async expectTitle(screenTestId, re) {
    const title = this.page.locator(`[data-testid="${screenTestId}"] .topbar-title`).first();
    await title.waitFor();
    const text = (await title.innerText()).trim();
    if (!re.test(text)) fail(`${screenTestId}: title "${text}" does not match ${re}`);
  }

  // ---- flow ------------------------------------------------------------------

  async run() {
    const { page } = this;
    await page.goto(this.url, { waitUntil: 'load' });
    await this.byTestId('home-screen').waitFor();
    await this.page.waitForFunction(() => !!window.__lotus?.store);
    await this.shot('home');
    await this.checkServiceWorker();
    await this.soundBoard();

    // Settings: fast animations (keeps the run short), through the real toggle.
    await this.tap(this.byTestId('nav-settings'));
    await this.byTestId('settings-screen').waitFor();
    await this.shot('settings');
    const fast = (await this.page.evaluate(() => window.__lotus.store.getState().meta.settings.fastAnimations)) === true;
    if (!process.env.SMOKE_SLOW && !fast) {
      await this.tap(this.byTestId('setting-fast'));
      await this.waitUntil(() => window.__lotus.store.getState().meta.settings.fastAnimations === true);
    }
    await this.calmMotion();
    await this.tap(this.byTestId('topbar-back'));
    await this.byTestId('home-screen').waitFor();
    await this.calmLoops('Home', { expectLoops: true });

    await this.newRunFromHome();

    // Duels through the UI: at least two, a reward, and a duel after that reward.
    while (this.uiDuels < UI_DUELS || this.rewards < 1 || this.duelsAfterReward < 1) {
      if (this.uiDuels >= MAX_UI_DUELS) fail(`gave up after ${this.uiDuels} UI duels (${this.rewards} rewards)`);
      const { stage } = await this.info();
      if (stage === 'ladder') await this.ladderToDuel();
      else if (stage === 'duel') await this.playDuelUI();
      else if (stage === 'reward') await this.rewardUI();
      else if (stage === 'victory' || stage === 'defeat') {
        if (this.runs >= MAX_RUNS) fail(`runs kept ending too early (${this.runs} runs)`);
        log(`run ended (${stage}) before the UI part was done: starting another run`);
        await this.byTestId('run-end').waitFor();
        await this.shotFirst('run-end-early');
        await this.tap(this.byTestId('run-finish'));
        await this.byTestId('home-screen').waitFor();
        await this.newRunFromHome();
      } else fail(`unexpected stage ${stage}`);
      this.checkErrors();
    }
    if (!this.reloadTested) fail('reload-resume was never tested');

    await this.fastForward();
    await this.afterRun();
    this.checkErrors();
  }

  /**
   * Calm motion (6.8): with the setting on "System" the OS reduced-motion
   * preference sets the root class; "On" sets it regardless and "Off" clears
   * it. The --t-* tokens are on :root.
   */
  async calmMotion() {
    const { page } = this;
    const calmClass = () => page.evaluate(() => document.documentElement.classList.contains('calm-motion'));
    const mode = await page.evaluate(() => window.__lotus.store.getState().meta.settings.calmMotion);
    if (mode !== 'system') fail(`calm motion should default to "system", got "${mode}"`);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await this.waitUntil(() => document.documentElement.classList.contains('calm-motion'), null, 5_000);
    await this.tap(this.byTestId('setting-calm-off'));
    await this.waitUntil(() => !document.documentElement.classList.contains('calm-motion'), null, 5_000);
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await this.tap(this.byTestId('setting-calm-on'));
    await this.waitUntil(() => document.documentElement.classList.contains('calm-motion'), null, 5_000);
    await this.tap(this.byTestId('setting-calm-system'));
    await this.waitUntil(() => !document.documentElement.classList.contains('calm-motion'), null, 5_000);
    if (await calmClass()) fail('calm-motion class stuck on');
    const base = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--t-base').trim());
    if (!/^\d+ms$/.test(base)) fail(`the --t-* motion tokens are not set on :root (--t-base: "${base}")`);
    log(`calm motion follows the setting and the OS; --t-base ${base}`);
  }

  /** Sets the Calm motion setting and the OS preference, and waits for the root class to follow. */
  async setCalm(calmMotion, reducedMotion) {
    await this.page.emulateMedia({ reducedMotion });
    await this.page.evaluate((v) => window.__lotus.store.actions.setSettings({ calmMotion: v }), calmMotion);
    const calm = calmMotion === 'on' || (calmMotion === 'system' && reducedMotion === 'reduce');
    await this.waitUntil((c) => document.documentElement.classList.contains('calm-motion') === c, calm, 5_000);
  }

  /** The infinite (looping) animations running now, elements and pseudo-elements alike. */
  async loops() {
    return this.page.evaluate(() =>
      document
        .getAnimations()
        .filter((a) => a.effect?.getComputedTiming().iterations === Infinity)
        .map((a) => {
          const fx = a.effect;
          const el = fx.target;
          const where = el ? `${el.tagName.toLowerCase()}.${[...el.classList].join('.')}${fx.pseudoElement ?? ''}` : '?';
          return `${a.animationName ?? 'animation'} ${Math.round(Number(fx.getComputedTiming().duration))}ms on ${where}`;
        }),
    );
  }

  /**
   * Calm motion freezes ambient loops (6.8: no loop, at most 3 flashes a second).
   * With the setting "On" (OS not asking) and with "System" while the OS asks,
   * nothing on the screen may loop: a loop squeezed by --anim 0.01 would flicker
   * every frame. Back on "System" (OS not asking) the loops run again; on Home,
   * where the emblem always breathes, that proves the check isn't vacuous.
   */
  async calmLoops(where, { expectLoops = false } = {}) {
    this.calmChecked.add(where);
    const before = await this.loops();
    for (const [calmMotion, os] of [
      ['on', 'no-preference'],
      ['system', 'reduce'],
    ]) {
      await this.setCalm(calmMotion, os);
      await this.page.waitForTimeout(100);
      const left = await this.loops();
      if (left.length) fail(`calm motion ("${calmMotion}", OS ${os}) still loops on ${where}:\n  ${left.join('\n  ')}`);
    }
    await this.setCalm('system', 'no-preference');
    await this.page.waitForTimeout(100);
    const after = await this.loops();
    if (expectLoops && after.length === 0) fail(`no looping animation on ${where} without calm motion: the calm check proves nothing`);
    log(`calm motion freezes every loop on ${where} (${before.length} before, ${after.length} after)`);
  }

  /**
   * The duel's JS timers (useAnimSpeed: when floats, notices and marks are
   * removed, and the enemy's pacing) follow the same calm state as the CSS
   * durations: "Off" keeps full motion even when the OS asks (timers match
   * --anim), and calm motion gives 0.2 (6.8) whatever the OS says.
   */
  async calmTimers() {
    const fast = await this.page.evaluate(() => window.__lotus.store.getState().meta.settings.fastAnimations);
    const normal = fast ? 0.5 : 1;
    const cases = [
      ['off', 'reduce', { calm: false, speed: normal, anim: normal }],
      ['on', 'no-preference', { calm: true, speed: 0.2, anim: 0.01 }],
      ['system', 'reduce', { calm: true, speed: 0.2, anim: 0.01 }],
      ['system', 'no-preference', { calm: false, speed: normal, anim: normal }],
    ];
    for (const [calmMotion, os, want] of cases) {
      await this.setCalm(calmMotion, os);
      const read = (w) => {
        const speed = Number(document.querySelector('[data-testid="duel-screen"]')?.dataset.animSpeed);
        const anim = Number(getComputedStyle(document.documentElement).getPropertyValue('--anim'));
        const calm = document.documentElement.classList.contains('calm-motion');
        return w ? speed === w.speed && anim === w.anim && calm === w.calm : { speed, anim, calm };
      };
      try {
        await this.waitUntil(read, want, 5_000);
      } catch {
        const got = await this.page.evaluate(read, null);
        fail(`duel timers with Calm motion "${calmMotion}" and OS ${os}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
      }
    }
    log(`duel timers follow Calm motion (speed ${normal}, 0.2 when calm; "Off" ignores the OS)`);
  }

  /** `?sfx`: every cue renders inside the budget and plays, each haptic fires; no console errors. */
  async soundBoard() {
    const { page } = this;
    let st;
    // A timing budget on a shared machine: one fresh reload is allowed if the
    // first measurement lands over it (another process can steal the CPU).
    for (let attempt = 1; attempt <= 2; attempt++) {
      await page.goto(`${this.url}?sfx`, { waitUntil: 'load' });
      await this.byTestId('sfx-board').waitFor();
      // The first tap unlocks audio and starts the prerender.
      await this.tap(this.byTestId('cue-ui.tap'));
      await this.waitUntil(() => {
        const d = document.querySelector('[data-testid="sfx-stats"]')?.dataset;
        return d && (d.ready === 'true' || d.supported === 'false');
      }, null, 20_000);
      st = await this.byTestId('sfx-stats').evaluate((el) => ({ ...el.dataset }));
      if (Number(st.prerenderMs) <= PRERENDER_BUDGET_MS) break;
      log(`?sfx: prerender took ${st.prerenderMs} ms on attempt ${attempt}`);
    }
    if (st.supported === 'false') fail('?sfx: Web Audio is not supported in this browser');
    if (st.renderErrors !== '0') fail(`?sfx: ${st.renderErrors} cue renders failed`);
    if (st.rendered !== st.total) fail(`?sfx: rendered ${st.rendered} of ${st.total} cues`);
    if (Number(st.prerenderMs) > PRERENDER_BUDGET_MS) fail(`?sfx: prerender took ${st.prerenderMs} ms (budget ${PRERENDER_BUDGET_MS})`);
    if (Number(st.bufferBytes) > BUFFER_BUDGET_BYTES) fail(`?sfx: buffers are ${st.bufferBytes} bytes (budget ${BUFFER_BUDGET_BYTES})`);
    log(`?sfx: ${st.total} cues rendered in ${st.prerenderMs} ms, ${(Number(st.bufferBytes) / 1024).toFixed(0)} KB of buffers`);
    await this.shot('sfx-board');
    await this.tap(this.byTestId('sfx-play-all'));
    await this.waitUntil(() => !document.querySelector('[data-testid="sfx-play-all"]')?.disabled, null, 60_000);
    const played = Number(await this.byTestId('sfx-stats').getAttribute('data-played'));
    if (!(played >= Number(st.total) - 1)) fail(`?sfx: "Play every cue" played only ${played} of ${st.total}`);
    for (const name of ['light', 'medium', 'heavy', 'success', 'warning', 'alert']) {
      await this.tap(this.byTestId(`haptic-${name}`));
      const last = await this.byTestId('haptic-last').evaluate((el) => ({ ...el.dataset }));
      if (last.name !== name) fail(`?sfx: haptic ${name} did not fire (${JSON.stringify(last)})`);
    }
    const hapticPath = await this.byTestId('sfx-haptics').getAttribute('data-path');
    // Not an iPhone: the iOS switch path is a no-op (no hidden switch is ever made).
    if (hapticPath !== 'ios' && (await page.evaluate(() => !!document.getElementById('lotus-haptic-switch')))) {
      fail('?sfx: the iOS haptic switch was created on a non-iOS browser');
    }
    log(`?sfx: played ${played} cues; haptics path "${hapticPath}"`);
    this.checkErrors();
    await page.goto(this.url, { waitUntil: 'load' });
    await this.byTestId('home-screen').waitFor();
    await this.page.waitForFunction(() => !!window.__lotus?.store);
  }

  async checkServiceWorker() {
    const ok = await this.page.evaluate(async () => {
      if (!('serviceWorker' in navigator)) return 'unsupported';
      const reg = await Promise.race([navigator.serviceWorker.ready, new Promise((r) => setTimeout(() => r(null), 10_000))]);
      return reg ? 'ready' : 'timeout';
    });
    if (ok !== 'ready') fail(`service worker not ready (${ok})`);
    log('service worker ready');
  }

  async newRunFromHome() {
    this.runs += 1;
    await this.tap(this.byTestId('new-run'));
    // Several Thorn levels unlocked → a difficulty sheet; a saved run → a confirm.
    for (let i = 0; i < 20; i++) {
      if (await this.visible(this.byTestId('draft-screen'))) break;
      if (await this.visible(this.byTestId('confirm-ok'))) await this.tap(this.byTestId('confirm-ok'));
      else if (await this.visible(this.byTestId('difficulty-0'))) await this.tap(this.byTestId('difficulty-0'));
      else await this.page.waitForTimeout(150);
    }
    await this.byTestId('draft-screen').waitFor();
    await this.expectTitle('draft-screen', /^Sowing · seed 1 of \d+$/);
    log(`run ${this.runs}: sowing (the draft)`);
    await this.draftUI();
  }

  /** 14 picks: tap a card (efficient spirits in the deck's two main elements), then Take. */
  async draftUI() {
    const total = (await this.info()).picksLeft;
    if (!(total > 0)) fail(`draft has no picks left at the start (${total})`);
    for (let pick = 1; pick <= total; pick++) {
      const { picksLeft, stage } = await this.info();
      if (stage !== 'draft') fail(`draft ended early at pick ${pick} (stage ${stage})`);
      await this.byTestId('offer-card').first().waitFor();
      const choice = await this.page.evaluate(() => {
        const L = window.__lotus;
        const run = L.store.getState().run;
        const offer = run.draft.offer;
        const def = (id) => L.engine.getCardDef(id);
        // The deck's two main elements by pips.
        const pips = {};
        for (const id of run.deck) for (const e of def(id).cost.pips) pips[e] = (pips[e] ?? 0) + 1;
        const top = Object.keys(pips)
          .sort((a, b) => pips[b] - pips[a])
          .slice(0, 2);
        const score = (id) => {
          const d = def(id);
          const cost = d.cost.generic + d.cost.pips.length;
          let s = 1;
          if (d.type === 'spirit') s = 6 + ((d.power ?? 0) + (d.toughness ?? 0)) / (cost + 1) + (d.abilities?.length ?? 0) * 0.5;
          else if (d.type === 'rite') s = 6;
          if (run.deck.length >= 2 && top.length === 2) {
            const off = d.elements.filter((e) => !top.includes(e)).length;
            s += off === 0 ? 3 : -3 * off;
          }
          return s;
        };
        let best = 0;
        offer.forEach((id, i) => {
          if (score(id) > score(offer[best])) best = i;
        });
        return { index: best, id: offer[best] };
      });
      if (pick === 1) await this.shot('draft-pick-1');
      await this.tapCard(this.byTestId('offer-card').nth(choice.index));
      await this.page.locator(`[data-testid="offer-card"][data-selected="true"]`).waitFor();
      if (pick === 1) await this.shot('draft-selected');
      await this.tap(this.byTestId('draft-take'));
      await this.waitUntil(
        (p) => {
          const run = window.__lotus.store.getState().run;
          return !run || run.stage !== 'draft' || run.draft.picksLeft !== p;
        },
        picksLeft,
      );
    }
    const { stage } = await this.info();
    if (stage !== 'ladder') fail(`expected the ladder after the draft, got ${stage}`);
  }

  async ladderToDuel() {
    await this.byTestId('ladder-screen').waitFor();
    await this.expectTitle('ladder-screen', /^The Moonpath$/);
    await this.shotFirst('ladder');
    if (!this.calmChecked.has('the ladder')) await this.calmLoops('the ladder');
    await this.tap(this.byTestId('begin-duel-ladder'));
    await this.byTestId('duel-screen').waitFor();
  }

  async rewardUI() {
    await this.byTestId('reward-screen').waitFor();
    await this.expectTitle('reward-screen', /^Harvest$/);
    await this.shot('reward');
    if ((await this.byTestId('reward-card').count()) > 0) {
      await this.tapCard(this.byTestId('reward-card').first());
      await this.tap(this.byTestId('reward-take'));
      await this.waitUntil(() => window.__lotus.store.getState().run?.reward?.cardOffer === null);
    }
    if ((await this.byTestId('reward-relic').count()) > 0) {
      await this.tap(this.byTestId('reward-relic').first());
      await this.tap(this.byTestId('reward-relic-take'));
      await this.waitUntil(() => window.__lotus.store.getState().run?.reward?.relicOffer === null);
    }
    await this.shot('reward-taken');
    const cont = this.byTestId('reward-continue');
    if (await cont.isDisabled()) fail('reward Continue still disabled after choosing');
    await this.tap(cont);
    await this.waitUntil(() => window.__lotus.store.getState().run?.stage !== 'reward');
    this.rewards += 1;
    log('harvest taken');
  }

  // ---- the duel tap-bots -----------------------------------------------------------

  async playDuelUI() {
    const n = ++this.uiDuels;
    if (this.rewards > 0) this.duelsAfterReward += 1;
    const mode = this.lostDuels > 0 ? 'ai' : 'simple';
    const deadline = Date.now() + DUEL_TIMEOUT_MS;
    await this.byTestId('duel-screen').waitFor();
    log(`UI duel ${n}: start (${mode} tap-bot)`);
    this.duelPlays = 0;
    this.duelDragPlays = 0;

    const begin = this.byTestId('begin-duel');
    if (await begin.isVisible().catch(() => false)) {
      await this.shotFirst('duel-intro');
      await this.tap(begin);
    }
    const keep = this.byTestId('keep-hand');
    const first = await this.info();
    if (first.duel?.phase === 'mulligan') {
      await keep.waitFor();
      const replant = (await this.byTestId('mulligan').innerText()).trim();
      if (!/^Replant/.test(replant)) fail(`the opening hand's redraw button reads "${replant}", expected Replant`);
      await this.shotFirst('duel-mulligan');
      await this.tap(keep);
      await this.waitUntil(() => window.__lotus.store.getState().run?.duel?.phase !== 'mulligan');
    }

    let lastLogged = 0;
    for (;;) {
      if (Date.now() > deadline) fail(`UI duel ${n} timed out`);
      this.checkErrors();
      await this.waitForPlayer();
      const { stage, duel } = await this.info();
      if (stage !== 'duel' || !duel) fail(`duel vanished (stage ${stage})`);
      if (duel.winner) break;

      if (!this.calmChecked.has('the duel') && duel.phase === 'main1') {
        await this.calmLoops('the duel');
        await this.calmTimers();
        continue;
      }
      if (!this.reloadTested && duel.turn >= 4 && duel.phase === 'main1') {
        await this.reloadResume();
        continue;
      }
      if (duel.phase === 'main1' && duel.turn >= lastLogged + 4) {
        lastLogged = duel.turn;
        log(`  T${duel.turn}: life ${duel.playerLife} vs ${duel.enemyLife}, ${duel.spirits} spirits on board`);
      }

      if (duel.phase === 'mulligan') {
        await this.tap(keep);
        await this.waitDuelChange(this.duelSig(duel));
      } else if (mode === 'ai') await this.aiGuidedStep(duel);
      else if (this.sayOrChoice(duel)) await this.unfurlOrContinue(duel);
      else if (MAIN_PHASES.has(duel.phase)) await this.playMainPhase();
      else if (duel.phase === 'declareAttackers') await this.attackWith(null);
      else if (duel.phase === 'declareBlockers') await this.confirmBlocks({});
      else fail(`unexpected phase ${duel.phase} (say ${duel.priority}, choice ${duel.choice?.kind ?? 'none'})`);
    }

    const end = await this.info();
    const won = end.duel.winner === 'player';
    if (!won) this.lostDuels += 1;
    log(
      `UI duel ${n}: ${won ? 'WON' : 'lost'} on turn ${end.duel.turn} (${end.duel.playerLife} vs ${end.duel.enemyLife}), ` +
        `${this.duelPlays} cards played, ${this.duelDragPlays} by drag`,
    );
    if (this.duelPlays > 0 && this.duelDragPlays === 0) fail(`UI duel ${n}: no card could be played by dragging`);
    const cont = this.byTestId('duel-continue');
    await cont.waitFor({ timeout: 20_000 });
    await this.shot(`duel-${n}-${won ? 'won' : 'lost'}`, { settle: 600 });
    await this.tap(cont);
    await this.waitUntil(() => {
      const run = window.__lotus.store.getState().run;
      return !run || run.stage !== 'duel' || !run.duel?.winner;
    });
  }

  /** Simple bot: play a shrine and every castable card (choosing targets), then attack or end the turn. */
  async playMainPhase() {
    const { page } = this;
    const tried = new Set();
    for (let guard = 0; guard < 40; guard++) {
      const { duel } = await this.info();
      if (!duel || duel.winner || duel.actor !== 'player' || !MAIN_PHASES.has(duel.phase) || this.sayOrChoice(duel)) return;

      const playable = await page.$$eval('[data-testid="hand-card"][data-playable="true"]', (els) => els.map((e) => e.dataset.uid));
      const candidates = playable.filter((u) => !tried.has(u));
      if (candidates.length > 0) {
        // Shrines first, then the most expensive card we can pay for.
        const uid = await page.evaluate((uids) => {
          const L = window.__lotus;
          const hand = L.store.getState().run.duel.players.player.hand;
          const rank = (u) => {
            const def = L.engine.getCardDef(hand.find((c) => c.uid === u).defId);
            return def.type === 'shrine' ? 100 : def.cost.generic + def.cost.pips.length;
          };
          return [...uids].sort((a, b) => rank(b) - rank(a))[0];
        }, candidates);
        tried.add(uid);
        await this.playCard(uid, null);
        continue;
      }

      if (duel.phase === 'main1' && (await this.attackButtonShown())) {
        await this.shotFirst('duel-main');
        await this.goToCombat(duel);
      } else await this.endTurn(duel);
      return;
    }
    fail('main phase loop did not finish');
  }

  /** AI-guided bot: ask the game AI for the player's move, then do it with taps. */
  async aiGuidedStep(duel) {
    const action = await this.page.evaluate(() => {
      const L = window.__lotus;
      return L.ai.chooseAiAction(L.store.getState().run.duel, 'player', 'midrange');
    });
    switch (action.type) {
      case 'keepHand':
        await this.tap(this.byTestId('keep-hand'));
        await this.waitDuelChange(this.duelSig(duel));
        return;
      case 'playShrine':
      case 'cast':
        if (!(await this.playCard(action.uid, action.target ?? null))) {
          fail(`the UI refused a legal AI move ${JSON.stringify(action)} (Play button disabled)`);
        }
        return;
      case 'goToCombat':
        if (await this.attackButtonShown()) await this.goToCombat(duel);
        else await this.endTurn(duel);
        return;
      case 'endTurn':
        await this.endTurn(duel);
        return;
      case 'declareAttackers':
        await this.attackWith(action.attackers);
        return;
      case 'declareBlockers':
        await this.confirmBlocks(action.blocks);
        return;
      // The say and choices (v0.3): passing is `Unfurl`; a choice's answer is `Continue`.
      case 'pass':
      case 'orderTriggers':
      case 'aim':
      case 'stake':
        if (!this.sayOrChoice(duel)) fail(`AI answered ${action.type} with no say or choice open`);
        await this.unfurlOrContinue(duel);
        return;
      default:
        fail(`AI suggested an unexpected action ${JSON.stringify(action)}`);
    }
  }

  async attackButtonShown() {
    return /attack/i.test((await this.byTestId('main-action').innerText()).trim());
  }

  async goToCombat(duel) {
    await this.tap(this.byTestId('main-action'));
    await this.waitDuelChange(this.duelSig(duel));
  }

  async endTurn(duel) {
    const main = this.byTestId('main-action');
    const endBtn = (await this.visible(this.byTestId('end-turn'))) ? this.byTestId('end-turn') : main;
    const label = (await endBtn.innerText()).trim();
    if (!/end turn/i.test(label)) fail(`expected an End turn button, found "${label}"`);
    await this.tap(endBtn);
    await this.waitDuelChange(this.duelSig(duel));
  }

  /** A CDP session for raw touch input (created once). */
  async touchSession() {
    if (!this.cdp) this.cdp = await this.page.context().newCDPSession(this.page);
    return this.cdp;
  }

  /**
   * Drag a hand card with a real gesture: press on the card's exposed left edge,
   * move up past the drag threshold, glide onto `target` (or the player's side of
   * the board), release. `via` = 'touch' (CDP touch events) or 'mouse'.
   * Returns 'played' | 'targeting' (dropped away from a target) | 'back' (no drag / snapped back).
   */
  async dragCard(uid, target, via = 'touch') {
    const { page } = this;
    const ghost = page.locator('[data-testid="drag-ghost"]');
    // The previous card's landing animation must finish before the next pick-up.
    await ghost.waitFor({ state: 'detached', timeout: 5_000 }).catch(() => {});
    const slot = page.locator(`[data-testid="hand-card"][data-uid="${uid}"]`);
    await slot.scrollIntoViewIfNeeded().catch(() => {});
    if (!target) {
      // A targeted card with no chosen target: aim at an enemy (as the tap path does), never our own spirits.
      target = await page.evaluate((u) => {
        const L = window.__lotus;
        const d = L.store.getState().run?.duel;
        if (!d) return null;
        const aims = L.engine
          .getLegalActions(d, 'player')
          .filter((a) => a.type === 'cast' && a.uid === u && a.target)
          .map((a) => a.target);
        const enemySpirit = aims.find((t) => t.kind === 'spirit' && d.players.enemy.spirits.some((sp) => sp.uid === t.uid));
        return enemySpirit ?? aims.find((t) => t.kind === 'player' && t.player === 'enemy') ?? null;
      }, uid);
    }
    const pts = await page.evaluate(
      ({ u, t }) => {
        const el = document.querySelector(`[data-testid="hand-card"][data-uid="${u}"]`);
        if (!el) return null;
        const r = el.getBoundingClientRect();
        const y = r.top + r.height / 2;
        let start = null;
        for (const dx of [12, 18, 26, 8, r.width / 2]) {
          const x = r.left + dx;
          if (x < 2 || x > innerWidth - 2) continue;
          const hit = document.elementFromPoint(x, y);
          if (hit && el.contains(hit)) {
            start = { x, y };
            break;
          }
        }
        if (!start) return null;
        const center = (node) => {
          const b = node.getBoundingClientRect();
          const x = b.left + b.width / 2;
          const yy = b.top + b.height / 2;
          return b.width > 0 && x > 4 && x < innerWidth - 4 && yy > 4 && yy < r.top - 8 ? { x, y: yy } : null;
        };
        let end = null;
        if (t?.kind === 'spirit') {
          const node = document.querySelector(`[data-testid="spirit"][data-uid="${t.uid}"]`);
          end = node && center(node);
        } else if (t?.kind === 'player') {
          const node = document.querySelector(`[data-testid="${t.player}-portrait"]`);
          end = node && center(node);
        }
        if (!end) {
          // The player's side of the board, on an empty spot (not on a spirit or a portrait) when possible.
          const field = document.querySelector('[data-testid="field-player"]');
          const b = field ? field.getBoundingClientRect() : { top: r.top - 200, height: 80, bottom: r.top - 120 };
          const ys = [b.top + b.height * 0.25, b.top + 4, b.bottom - 4, b.top + b.height * 0.75];
          const xs = [0.5, 0.12, 0.88, 0.3, 0.7].map((k) => Math.round(innerWidth * k));
          for (const yy of ys) {
            for (const x of xs) {
              if (yy < 40 || yy > r.top - 20) continue;
              const hit = document.elementFromPoint(x, yy);
              if (hit && !hit.closest('[data-testid="spirit"], [data-testid$="-portrait"]')) {
                end = { x, y: yy };
                break;
              }
            }
            if (end) break;
          }
          if (!end) end = { x: Math.round(innerWidth * 0.5), y: Math.max(60, Math.min(r.top - 40, b.top + b.height * 0.25)) };
        }
        return { start, end };
      },
      { u: uid, t: target },
    );
    if (!pts) return 'back';
    const { start, end } = pts;
    // Straight up first (past the threshold, so it reads as a drag and not a scroll), then glide.
    const path = [
      { x: start.x, y: start.y - 6 },
      { x: start.x, y: start.y - 16 },
      { x: start.x, y: start.y - 30 },
    ];
    const from = path[path.length - 1];
    const steps = 10;
    for (let i = 1; i <= steps; i++) {
      const k = i / steps;
      path.push({ x: from.x + (end.x - from.x) * k, y: from.y + (end.y - from.y) * k });
    }
    path.push({ x: end.x + 1, y: end.y }, { x: end.x, y: end.y });
    this.dragTries += 1;
    if (via === 'mouse') {
      await page.mouse.move(start.x, start.y);
      await page.mouse.down();
      for (const p of path) {
        await page.mouse.move(p.x, p.y);
        await page.waitForTimeout(16);
      }
    } else {
      const cdp = await this.touchSession();
      const touch = (type, p) =>
        cdp.send('Input.dispatchTouchEvent', { type, touchPoints: p ? [{ x: p.x, y: p.y, id: 1, radiusX: 4, radiusY: 4, force: 1 }] : [] });
      await touch('touchStart', start);
      for (const p of path) {
        await touch('touchMove', p);
        await page.waitForTimeout(16);
      }
    }
    const lifted = await ghost.isVisible().catch(() => false);
    if (lifted && !this.shotOnce.has('duel-drag')) await this.shotFirst('duel-drag');
    if (via === 'mouse') await page.mouse.up();
    else await (await this.touchSession()).send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    if (!lifted) return 'back';
    await this.waitUntil(
      (u) => {
        const d = window.__lotus.store.getState().run?.duel;
        if (!d || d.winner) return true;
        if (!d.players.player.hand.some((c) => c.uid === u)) return true;
        if (document.querySelector('.duel-screen.is-targeting')) return true;
        return !document.querySelector('[data-testid="drag-ghost"]');
      },
      uid,
      10_000,
    );
    return this.page.evaluate((u) => {
      const d = window.__lotus.store.getState().run?.duel;
      if (!d || d.winner || !d.players.player.hand.some((c) => c.uid === u)) return 'played';
      return document.querySelector('.duel-screen.is-targeting') ? 'targeting' : 'back';
    }, uid);
  }

  /**
   * Play a hand card: the first play of a duel and every other one after it by
   * dragging (touch, every third drag with the mouse), the rest by tapping the
   * card, then Play. Pick a target if asked (`target` = the one to pick, else
   * prefer enemies). Returns false if the card can't be played (Play disabled).
   */
  async playCard(uid, target) {
    const { page } = this;
    if (this.duelPlays % 2 === 0 || this.duelDragPlays === 0) {
      const via = this.dragTries % 3 === 2 ? 'mouse' : 'touch';
      const res = await this.dragCard(uid, target, via);
      if (res === 'played' || res === 'targeting') {
        this.duelPlays += 1;
        this.duelDragPlays += 1;
        this.dragPlays += 1;
        if (res === 'played') return true;
        return this.chooseTarget(uid, target);
      }
      this.dragMisses += 1;
      log(`  drag (${via}) of ${uid} did not play it; using tap + Play`);
      await page.locator('[data-testid="drag-ghost"]').waitFor({ state: 'detached', timeout: 5_000 }).catch(() => {});
      if (await this.visible(page.locator('.overlay'))) {
        await this.tap(this.byTestId('sheet-close')).catch(() => {});
        await page.locator('.overlay').waitFor({ state: 'detached' }).catch(() => {});
      }
    }
    const ok = await this.tapPlay(uid, target);
    if (ok) this.duelPlays += 1;
    return ok;
  }

  /** Tap a hand card, then Play (then choose a target if asked). */
  async tapPlay(uid, target) {
    const { page } = this;
    const slot = page.locator(`[data-testid="hand-card"][data-uid="${uid}"]`);
    // The hand fans out to the right: the left edge of a card is never covered.
    const box = await slot.boundingBox();
    if (!box) fail(`hand card ${uid} not on screen`);
    await this.tap(slot, { position: { x: Math.min(12, box.width / 4), y: box.height / 2 } });
    const play = this.byTestId('play-card');
    await play.waitFor();
    await this.shotFirst('duel-card-sheet');
    if (await play.isDisabled()) {
      await this.tap(this.byTestId('sheet-close'));
      await page.locator('.overlay').waitFor({ state: 'detached' });
      return false;
    }
    await this.tap(play);
    // Either it resolved (card left the hand) or we're choosing a target.
    await this.waitUntil(
      (u) => {
        const d = window.__lotus.store.getState().run?.duel;
        if (!d || d.winner) return true;
        if (!d.players.player.hand.some((c) => c.uid === u)) return true;
        return !!document.querySelector('.duel-screen.is-targeting');
      },
      uid,
    );
    if (!(await this.visible(page.locator('.duel-screen.is-targeting')))) return true;
    return this.chooseTarget(uid, target);
  }

  /** In targeting mode: tap `target` (or the best glowing target) and wait for the card to resolve. */
  async chooseTarget(uid, target) {
    const { page } = this;
    await this.shotFirst('duel-targeting');
    let options;
    if (target?.kind === 'spirit') options = [`[data-testid="spirit"][data-uid="${target.uid}"].is-target`];
    else if (target?.kind === 'player') options = [`[data-testid="${target.player}-portrait"].is-target`];
    else {
      options = [
        '[data-testid="field-enemy"] [data-testid="spirit"].is-target',
        '[data-testid="enemy-portrait"].is-target',
        '[data-testid="spirit"].is-target',
        '[data-testid="player-portrait"].is-target',
      ];
    }
    let tapped = false;
    for (const sel of options) {
      if ((await page.locator(sel).count()) > 0) {
        await this.tap(page.locator(sel).first());
        tapped = true;
        break;
      }
    }
    if (!tapped) fail(`targeting mode without the expected glowing target (${options.join(' | ')})`);
    await this.waitUntil(
      (u) => {
        const d = window.__lotus.store.getState().run?.duel;
        return !d || !!d.winner || !d.players.player.hand.some((c) => c.uid === u);
      },
      uid,
    );
    return true;
  }

  /** Tap attackers (null = every ready spirit), then Confirm attack, or Skip with none. */
  async attackWith(uids) {
    const { page } = this;
    if (uids === null) {
      const sel = page.locator('[data-testid="field-player"] [data-testid="spirit"].is-selectable');
      for (let i = 0; i < 20 && (await sel.count()) > 0; i++) await this.tap(sel.first());
    } else {
      for (const uid of uids) await this.tap(page.locator(`[data-testid="field-player"] [data-testid="spirit"][data-uid="${uid}"]`));
      const chosen = await page.locator('[data-testid="field-player"] [data-testid="spirit"].is-selected').count();
      if (chosen !== uids.length) fail(`selected ${chosen} attackers, expected ${uids.length}`);
    }
    const { duel } = await this.info();
    const main = this.byTestId('main-action');
    if (await main.isDisabled()) await this.tap(this.byTestId('skip-attack'));
    else {
      await this.shotFirst('duel-attack');
      await this.tap(main);
    }
    await this.waitDuelChange(this.duelSig(duel));
  }

  /** Assign blocks by tapping the attacker, then the blocker; then Confirm blocks. */
  async confirmBlocks(blocks) {
    const { page } = this;
    const pairs = Object.entries(blocks);
    for (const [blocker, attacker] of pairs) {
      await this.tap(page.locator(`[data-testid="field-enemy"] [data-testid="spirit"][data-uid="${attacker}"]`));
      await this.tap(page.locator(`[data-testid="field-player"] [data-testid="spirit"][data-uid="${blocker}"]`));
    }
    if (pairs.length > 0) {
      const shown = await page.locator('[data-testid="field-player"] .pair-badge.pair-blocker').count();
      if (shown !== pairs.length) fail(`UI shows ${shown} blocks, expected ${pairs.length}`);
      await this.shotFirst('duel-blocks-assigned');
    } else await this.shotFirst('duel-blocks');
    const { duel } = await this.info();
    const main = this.byTestId('main-action');
    if (!/confirm blocks/i.test(await main.innerText())) fail('expected "Confirm blocks"');
    await this.tap(main);
    await this.waitDuelChange(this.duelSig(duel));
  }

  /** Reload mid-duel: the same duel (same hand, life, turn) must come back on screen. */
  async reloadResume() {
    const before = await this.info();
    log(`  reload mid-duel (turn ${before.duel.turn}, ${before.duel.phase})`);
    await this.shot('duel-before-reload');
    await this.page.reload({ waitUntil: 'load' });
    await this.page.waitForFunction(() => !!window.__lotus?.store);
    await this.byTestId('duel-screen').waitFor({ timeout: 15_000 });
    const after = await this.info();
    const same =
      after.stage === 'duel' &&
      after.duel.turn === before.duel.turn &&
      after.duel.phase === before.duel.phase &&
      after.duel.playerLife === before.duel.playerLife &&
      after.duel.enemyLife === before.duel.enemyLife &&
      after.duel.hand.join() === before.duel.hand.join();
    if (!same) fail(`duel did not restore after reload:\n before ${JSON.stringify(before.duel)}\n after  ${JSON.stringify(after.duel)}`);
    const handCount = await this.byTestId('hand-card').count();
    if (handCount !== before.duel.hand.length) fail(`hand shows ${handCount} cards after reload, expected ${before.duel.hand.length}`);
    await this.shot('duel-after-reload');
    this.reloadTested = true;
  }

  // ---- fast-forward and meta screens -----------------------------------------------

  /** Play the current run to its end through the store (AI on both seats). */
  async fastForwardRun() {
    return this.page.evaluate(() => {
      const L = window.__lotus;
      const A = L.store.actions;
      const counts = { duels: 0, actions: 0 };
      for (let i = 0; i < 100_000; i++) {
        const run = L.store.getState().run;
        if (!run) return { end: 'no run', ...counts };
        switch (run.stage) {
          case 'victory':
          case 'defeat':
            return { end: run.stage, won: run.duelsWon, petals: run.petalsEarned, ...counts };
          case 'draft':
            A.draftPick(run.draft.offer[0]);
            break;
          case 'ladder':
            A.startDuel();
            counts.duels += 1;
            break;
          case 'reward':
            if (run.reward.cardOffer) A.pickRewardCard(run.reward.cardOffer[0]);
            else if (run.reward.relicOffer) A.pickRelic(run.reward.relicOffer[0]);
            else A.leaveReward();
            break;
          case 'duel': {
            const d = run.duel;
            if (d.winner) {
              A.finishDuel();
              break;
            }
            const who = L.engine.whoMustAct(d);
            const style = who === 'enemy' ? L.engine.getOpponentDef(run.gauntlet[run.position].opponentId).aiStyle : 'midrange';
            const action = L.ai.chooseAiAction(d, who, style);
            counts.actions += 1;
            if (!A.duelAction(action)) throw new Error(`illegal AI action ${JSON.stringify(action)}`);
            break;
          }
          default:
            throw new Error(`unknown stage ${run.stage}`);
        }
      }
      throw new Error('fast-forward did not reach the end of the run');
    });
  }

  async fastForward() {
    log('fast-forwarding the rest of the run (AI on both seats)');
    // Leave the run screens first so the duel screen's own AI driver can't race us.
    await this.page.evaluate(() => window.__lotus.store.actions.navigate('home'));
    await this.byTestId('home-screen').waitFor();
    const r = await this.fastForwardRun();
    log(`run over: ${r.end} after ${r.won} duel wins (${r.duels} fast duels, ${r.actions} AI actions)`);
    this.checkErrors();
    await this.page.evaluate(() => window.__lotus.store.actions.continueRun());
  }

  async afterRun() {
    const { page } = this;
    await this.byTestId('run-end').waitFor();
    await this.shot('run-end', { settle: 800 });
    await this.tap(this.byTestId('run-finish'));
    await this.byTestId('home-screen').waitFor();
    await this.shot('home-after-run');

    // Make sure an upgrade is affordable: fast-forward whole extra runs if needed.
    let tree = await this.treeAffordable();
    for (let extra = 1; !tree.any && extra <= MAX_EXTRA_RUNS; extra++) {
      await page.evaluate(() => window.__lotus.store.actions.newRun(0));
      const r = await this.fastForwardRun();
      await page.evaluate(() => window.__lotus.store.actions.finishRun());
      await this.byTestId('home-screen').waitFor();
      tree = await this.treeAffordable();
      log(`extra run ${extra}: ${r.end}, ${r.won} wins, +${r.petals} petals (bank ${tree.petals})`);
    }
    this.checkErrors();

    // Lotus Tree: buy the first affordable upgrade with a tap.
    await this.tap(this.byTestId('nav-tree'));
    await this.byTestId('tree-screen').waitFor();
    await this.shot('tree');
    const buyable = page.locator('[data-testid^="buy-"]:not([disabled])');
    if ((await buyable.count()) === 0) fail('no Lotus Tree upgrade affordable even after extra runs');
    const buy = buyable.first();
    const id = (await buy.getAttribute('data-testid')).slice(4);
    const before = await this.info();
    await buy.scrollIntoViewIfNeeded();
    await this.tap(buy);
    await this.waitUntil(([upId, lvl]) => (window.__lotus.store.getState().meta.upgrades[upId] ?? 0) > lvl, [id, before.upgrades[id] ?? 0]);
    const after = await this.info();
    if (after.petals >= before.petals) fail('buying an upgrade did not spend petals');
    log(`bought upgrade ${id} (${before.petals} → ${after.petals} petals)`);
    await this.shot('tree-bought');
    await this.tap(this.byTestId('topbar-back'));
    await this.byTestId('home-screen').waitFor();

    // The Herbarium (the Codex screen): cards, then relics.
    if (!/Herbarium/.test(await this.byTestId('nav-codex').innerText())) fail('the Home button does not read Herbarium');
    const fitStats = () => this.page.evaluate(() => window.__lotus.ui.fitStats());
    const fit0 = await fitStats();
    await this.tap(this.byTestId('nav-codex'));
    await this.byTestId('codex-screen').waitFor();
    await this.expectTitle('codex-screen', /^Herbarium$/);
    await this.byTestId('codex-card').first().waitFor();
    // Card text fit (plan LR-13) costs layout reads: only faces near the screen are measured
    // when the Herbarium opens (the off-screen ones wait until scrolled near), and a fit is
    // measured once per session, so opening the cards again measures nothing.
    const allCards = async () => {
      await this.waitUntil(() => {
        const n = Number(/^(\d+) cards/.exec(document.querySelector('[data-testid="codex-screen"] p.tiny')?.textContent ?? '')?.[1] ?? -1);
        return n > 0 && document.querySelectorAll('[data-testid="codex-card"]').length === n;
      });
      await this.page.waitForTimeout(300);
      return this.byTestId('codex-card').count();
    };
    const mounted = await allCards();
    const fit1 = await fitStats();
    const firstOpen = fit1.measured - fit0.measured;
    log(`Herbarium: ${mounted} faces mounted, ${firstOpen} fit measurements on opening`);
    if (firstOpen > mounted / 4) fail(`opening the Herbarium measured ${firstOpen} card faces of ${mounted}: off-screen faces must wait`);
    await this.shot('codex-cards');
    await this.tap(this.byTestId('codex-tab-relics'));
    await this.byTestId('codex-relic').first().waitFor();
    await this.tap(this.byTestId('codex-tab-cards'));
    await this.byTestId('codex-card').first().waitFor();
    await allCards();
    const again = (await fitStats()).measured - fit1.measured;
    if (again !== 0) fail(`opening the Herbarium's cards again measured ${again} card faces (fits are kept for the session)`);
    // The new set shows as Small Hours, after Echoes (plan 3.1), as a filter and in the card details.
    const sets = await page.locator('[data-testid^="codex-set-"]').allInnerTexts();
    if (sets.join('|') !== 'All sets|Echoes|Small Hours') fail(`the Herbarium's set filter reads "${sets.join(' · ')}", expected All sets · Echoes · Small Hours`);
    await this.tap(this.byTestId('codex-set-budding'));
    const smallHours = await allCards();
    if (smallHours !== 17) fail(`the Small Hours filter shows ${smallHours} cards, expected 17`);
    await this.tap(this.byTestId('codex-card').first());
    await this.byTestId('codex-set-note').waitFor();
    const setNote = await this.byTestId('codex-set-note').innerText();
    if (!/Set:\s*Small Hours/.test(setNote)) fail(`a Small Hours card's details read "${setNote}"`);
    await this.shot('codex-small-hours');
    await this.tap(this.byTestId('sheet-close'));
    await this.byTestId('codex-set-note').waitFor({ state: 'detached' });
    await this.tap(this.byTestId('codex-set-all'));
    await allCards();
    await this.tap(this.byTestId('codex-tab-relics'));
    await this.byTestId('codex-relic').first().waitFor();
    await this.shot('codex-relics');
    await this.tap(this.byTestId('topbar-back'));
    await this.byTestId('home-screen').waitFor();
    await this.shot('home-final');
  }

  /** Whether any Lotus Tree upgrade is affordable right now (store read). */
  async treeAffordable() {
    return this.page.evaluate(() => {
      const L = window.__lotus;
      const meta = L.store.getState().meta;
      const any = L.run.UPGRADES.some((u) => {
        const cost = L.run.upgradeCost(meta, u.id);
        return cost !== null && meta.petals >= cost;
      });
      return { any, petals: meta.petals };
    });
  }
}

main().then(
  () => process.exit(0),
  (err) => {
    console.error(`[smoke] FAIL: ${err instanceof SmokeError ? err.message : err?.stack ?? err}`);
    process.exit(1);
  },
);
