/**
 * The meta session of the smoke test: Home, Settings (fast animations, calm motion),
 * the ?sfx sound board, the service worker, a new run (Sowing picks by tapping a card
 * twice, the garden planted, The Moonpath), duels through the UI (scripts/smoke/duel.mjs),
 * Harvest (the reveal, tap to skip, once per Harvest; Take with Undo), a reload mid-duel,
 * the fast-forwarded rest of the run, RunEnd (Grow the Lotus Tree), Home (can grow), the
 * Lotus Tree, the Herbarium, and a full Harvest (card → relic → prune, each with Undo).
 *
 * WP-18 (FC-01, plan 5.11): a new save shows the welcome page once (3 pages, saved as seen,
 * gone after a reload); a v0.3.0 save shows "What's new in the Bud" once; the Almanac opens
 * from Home, Settings and the Herbarium, lists every note, and opens offline; notes met in the
 * UI duels are closed as they come. Then the notes tour, on the smoke build: each note of
 * 5.11 fires once in its own scene (Got it), never again, none with Tips off, and each is
 * readable again in the Almanac ("Read more" opens it at that note).
 * `SMOKE_NOTES=only` runs just these checks; `SMOKE_NOTES=0` skips the notes tour.
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {
  MAX_EXTRA_RUNS,
  MAX_RUNS,
  MAX_UI_DUELS,
  ROOT,
  SHOTS,
  SMOKE_DIST,
  SmokeBase,
  UI_DUELS,
  VITE_BIN,
  fail,
  freePort,
  log,
  playwright,
  startPreview,
  stopPreview,
  waitForHttp,
} from './common.mjs';
import { DuelBots } from './duel.mjs';
import { Scenes } from './scenes.mjs';

// ---------------------------------------------------------------------------
// The ?sfx sound board
// ---------------------------------------------------------------------------

const PRERENDER_BUDGET_MS = 150;
/** Fresh fast-forwarded runs for the AI-proxy wake count (plan 4.5). */
const PROXY_RUNS = 3;
const BUFFER_BUDGET_BYTES = 3 * 1024 * 1024;

/**
 * SH-06 in WebKit, where Playwright's WebKit is installed: on an iPhone profile
 * the haptic row must take the iOS path and toggle the hidden switch inside the
 * tap (one toggle per pattern, a second one 60 ms later for success).
 */
export async function webkitHaptics(url) {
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

export class Smoke extends DuelBots(SmokeBase) {

  // ---- flow ------------------------------------------------------------------

  async run() {
    await this.load(this.url);
    await this.byTestId('home-screen').waitFor();
    await this.page.waitForFunction(() => !!window.__lotus?.store);
    await this.welcomeOnce();
    if (process.env.SMOKE_NOTES === 'only') {
      await this.checkServiceWorker();
      await this.almanacChecks();
      await this.welcomeChunkFails();
      await this.whatsNewAndOffline();
      await this.whatsNewMidRun();
      await this.notesTour();
      this.checkErrors();
      return;
    }
    await this.shot('home');
    await this.checkDisplayDigits();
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
    await this.checkMusic();
    await this.tap(this.byTestId('topbar-back'));
    await this.byTestId('home-screen').waitFor();
    await this.calmLoops('Home', { expectLoops: true });
    await this.checkHomeAmbient();
    await this.checkTransitions();

    await this.newRunFromHome();
    await this.watchNotes();

    // Duels through the UI: at least two, a reward, and a duel after that reward.
    while (this.uiDuels < UI_DUELS || this.rewards < 1 || this.duelsAfterReward < 1) {
      if (this.uiDuels >= MAX_UI_DUELS) fail(`gave up after ${this.uiDuels} UI duels (${this.rewards} rewards)`);
      const { stage } = await this.info();
      if (stage === 'ladder') await this.ladderToDuel();
      else if (stage === 'duel') {
        this.harvestMark = await this.cueMark();
        // The run can end in this duel; its Run end then mounts (and plays its moment) at the
        // duel's Continue, before fastForward could take a mark.
        this.lastDuelMark = this.harvestMark;
        await this.playDuelUI();
      } else if (stage === 'reward') await this.rewardUI();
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
    await this.notesMetInPlay();

    await this.fastForward();
    await this.afterRun();
    await this.fullHarvest();
    await this.proxyRuns();
    await this.almanacChecks();
    await this.welcomeChunkFails();
    await this.whatsNewAndOffline();
    await this.whatsNewMidRun();
    await this.notesTour();
    this.checkErrors();
  }

  /**
   * P8-PROD-02: the display face sets a title's digits at their own widths ("Turn 11" has no
   * gap between its ones), and turns them tabular (one width) only where `tabular-nums` is asked
   * for, as every --font-num rule does (P/T, life, cost pips). Also reads a real cost pip.
   */
  async checkDisplayDigits() {
    const r = await this.page.evaluate(async () => {
      await document.fonts.load('700 40px "Lotus Display"');
      const width = (text, numeric) => {
        const s = document.createElement('span');
        s.style.cssText = `position:absolute;left:-9999px;white-space:pre;font:700 40px "Lotus Display";font-variant-numeric:${numeric}`;
        s.textContent = text;
        document.body.appendChild(s);
        const w = s.getBoundingClientRect().width;
        s.remove();
        return w;
      };
      return {
        loaded: document.fonts.check('700 40px "Lotus Display"'),
        ones: width('1111', 'normal'),
        zeros: width('0000', 'normal'),
        tabOnes: width('1111', 'lining-nums tabular-nums'),
        tabZeros: width('0000', 'lining-nums tabular-nums'),
      };
    });
    if (!r.loaded) fail('the display face did not load on Home');
    if (r.ones > r.zeros * 0.85) fail(`the display face's digits are not proportional in titles: "1111" is ${r.ones.toFixed(1)} px, "0000" ${r.zeros.toFixed(1)} px (P8-PROD-02)`);
    if (Math.abs(r.tabOnes - r.tabZeros) > 0.5) fail(`tabular-nums does not make the display face's digits one width: "1111" ${r.tabOnes.toFixed(1)} px, "0000" ${r.tabZeros.toFixed(1)} px`);
    log(`display digits: proportional in titles (1111 ${r.ones.toFixed(0)} px, 0000 ${r.zeros.toFixed(0)} px), tabular for numbers (${r.tabOnes.toFixed(0)} px each)`);
  }

  // ---- screen transitions (AF-11) ------------------------------------------------

  /**
   * AF-11: a forward navigation pushes (the new screen enters from the right), Back pops
   * (it enters from the left), and under calm motion both are a crossfade. Read from the
   * view transition's own animations (Chromium has the API; without it, the CSS fallback's
   * class on the screen host).
   */
  async checkTransitions() {
    const { page } = this;
    const vt = await page.evaluate(() => typeof document.startViewTransition === 'function');
    await page.evaluate((hasVT) => {
      window.__navLog = [];
      const seen = () => {
        if (hasVT) {
          return document
            .getAnimations()
            .filter((a) => (a.effect?.pseudoElement ?? '').startsWith('::view-transition'))
            .map((a) => `${a.animationName}@${a.effect.pseudoElement}`);
        }
        const host = document.querySelector('.screen-host');
        return host ? [...host.classList].filter((c) => c.startsWith('nav-')) : [];
      };
      const watch = (nav) => {
        let frames = 0;
        const tick = () => {
          const anims = seen();
          if (anims.length) window.__navLog.push({ nav, anims });
          else if (++frames < 40) requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      };
      new MutationObserver(() => {
        const nav = document.documentElement.dataset.nav;
        if (nav) watch(nav);
      }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-nav'] });
      if (!hasVT) {
        new MutationObserver(() => {
          const host = document.querySelector('.screen-host');
          const nav = host && [...host.classList].find((c) => c.startsWith('nav-'));
          if (nav) watch(nav.slice(4));
        }).observe(document.querySelector('.app-root'), { childList: true, subtree: false, attributes: true, attributeFilter: ['class'] });
      }
    }, vt);
    const trip = async () => {
      await this.tap(this.byTestId('nav-tree'));
      await this.byTestId('tree-screen').waitFor();
      await page.waitForTimeout(500);
      await this.tap(this.byTestId('topbar-back'));
      await this.byTestId('home-screen').waitFor();
      await page.waitForTimeout(500);
    };
    await trip();
    const calm0 = await page.evaluate(() => window.__lotus.store.getState().meta.settings.calmMotion);
    await page.evaluate(() => window.__lotus.store.actions.setSettings({ calmMotion: 'on' }));
    await trip();
    await page.evaluate((c) => window.__lotus.store.actions.setSettings({ calmMotion: c }), calm0);
    const got = await page.evaluate(() => window.__navLog.map((e) => ({ nav: e.nav, anims: e.anims })));
    const want = vt
      ? [
          ['push', 'nav-enter-right@::view-transition-new(root)'],
          ['pop', 'nav-enter-left@::view-transition-new(root)'],
          ['fade', 'fade-in@::view-transition-new(root)'],
          ['fade', 'fade-in@::view-transition-new(root)'],
        ]
      : [
          ['push', 'nav-push'],
          ['pop', 'nav-pop'],
          ['fade', 'nav-fade'],
          ['fade', 'nav-fade'],
        ];
    const ok = got.length === want.length && want.every(([nav, anim], i) => got[i].nav === nav && got[i].anims.includes(anim));
    if (!ok) fail(`screen transitions: expected ${JSON.stringify(want)}, saw ${JSON.stringify(got)}`);
    // Calm: no travel at all.
    const travel = got.filter((e) => e.nav === 'fade').flatMap((e) => e.anims).filter((a) => /nav-(enter|exit)-/.test(a));
    if (travel.length) fail(`calm motion still slides screens: ${travel.join(', ')}`);
    log(`transitions (${vt ? 'view transitions' : 'CSS fallback'}): Home → Lotus Tree pushes, Back pops; calm motion crossfades both`);
  }

  // ---- music (SH-07) -------------------------------------------------------------

  /**
   * The Music row ships with the bed, off by default (5.10). On, the bed plays notes through
   * the music bus, and a cue ducks the bus 6 dB; off again, it stops. It stays off for the rest
   * of the smoke run (the default).
   */
  async checkMusic() {
    const row = this.byTestId('setting-music');
    if (!(await this.visible(row))) fail('Settings shows no Music row, though the music module ships (SH-07)');
    const st0 = await this.page.evaluate(() => ({ on: window.__lotus.store.getState().meta.settings.music, ...window.__lotus.music.stats() }));
    if (st0.on !== false || st0.enabled || st0.playing || st0.notes !== 0) fail(`music is not off by default: ${JSON.stringify(st0)}`);
    await this.tap(row);
    await this.waitUntil(() => window.__lotus.store.getState().meta.settings.music === true);
    await this.waitUntil(() => {
      const m = window.__lotus.music.stats();
      return m.playing && m.notes > 0;
    }, null, 6_000);
    // A cue ducks the bed (the bus drops to 0.5 under sound effects).
    let low = 1;
    for (let i = 0; i < 4 && !(low < 0.75); i++) {
      low = await this.page.evaluate(async () => {
        window.__lotus.feel.cue('ui.toggle');
        let min = 1;
        const t0 = performance.now();
        while (performance.now() - t0 < 250) {
          await new Promise((r) => requestAnimationFrame(r));
          min = Math.min(min, window.__lotus.music.stats().busGain ?? 1);
        }
        return min;
      });
    }
    if (!(low < 0.75)) fail(`a cue did not duck the music (the bus stayed at ${low})`);
    const st1 = await this.page.evaluate(() => window.__lotus.music.stats());
    await this.tap(row);
    await this.waitUntil(() => window.__lotus.store.getState().meta.settings.music === false && !window.__lotus.music.stats().playing);
    log(`music: off by default; on, ${st1.notes} notes over the ${st1.mood} drone, ducked to ${low.toFixed(2)} under a cue; off again`);
  }

  // ---- page loads ----------------------------------------------------------------

  /**
   * Load `url`. Arriving Home with nothing open, the app's Back support drops its guard
   * entry with history.back() (backNav.ts), and a load started while that traversal is
   * still pending can be aborted by it: wait for the traversal, then try again.
   */
  async load(url) {
    for (let attempt = 1; ; attempt++) {
      try {
        return await this.page.goto(url, { waitUntil: 'load' });
      } catch (err) {
        if (attempt >= 3 || !/ERR_ABORTED|interrupted by another navigation/.test(String(err))) throw err;
        log(`  the load of ${url} was aborted by a history step (try ${attempt}); loading again`);
        await this.page.waitForTimeout(250);
      }
    }
  }

  // ---- meta cues (SH-05) -------------------------------------------------------

  /** A mark in the app's cue trail (`window.__lotus.feel`). */
  async cueMark() {
    return this.page.evaluate(() => window.__lotus.feel.mark());
  }

  /** How often each cue was asked for since `mark`. */
  async cueCounts(mark) {
    return this.page.evaluate((m) => {
      const out = {};
      for (const id of window.__lotus.feel.cuesSince(m)) out[id] = (out[id] ?? 0) + 1;
      return out;
    }, mark);
  }

  /** Wait until `id` was asked for since `mark`. */
  async waitForCue(mark, id, timeout = 5_000) {
    await this.waitUntil(([m, cueId]) => window.__lotus.feel.cuesSince(m).includes(cueId), [mark, id], timeout);
  }

  /** Each cue in `want` was asked for exactly that often since `mark` (after a short settle). */
  async expectCues(where, mark, want, settle = 150) {
    if (settle) await this.page.waitForTimeout(settle);
    const got = await this.cueCounts(mark);
    const bad = Object.entries(want).filter(([id, n]) => (got[id] ?? 0) !== n);
    if (bad.length) {
      const tail = await this.page.evaluate((m) => ({ now: window.__lotus.feel.mark(), last: window.__lotus.feel.cuesSince(0).slice(-8) }), mark);
      fail(`${where}: ${bad.map(([id, n]) => `${id} ×${got[id] ?? 0} (expected ${n})`).join(', ')}; heard ${JSON.stringify(got)} (mark ${mark}, now ${tail.now}, last cues ${tail.last.join(' ')})`);
    }
    return got;
  }

  /** Reseed (SH-05): one `reseed`, no generic tap on top (and a Sowing deals once). False without a reseed left. */
  async checkReseed(testId, where) {
    const left = await this.page.evaluate(() => window.__lotus.store.getState().run?.rerolls ?? 0);
    const btn = this.byTestId(testId);
    if (left <= 0 || (await btn.isDisabled())) return false;
    const mark = await this.cueMark();
    await this.tap(btn);
    await this.waitUntil((n) => (window.__lotus.store.getState().run?.rerolls ?? 0) < n, left);
    await this.expectCues(`${where} Reseed`, mark, { reseed: 1, 'ui.tap': 0, 'draft.deal': where === 'Sowing' ? 1 : 0 });
    log(`${where}: Reseed sounds once`);
    return true;
  }

  /**
   * The AI-proxy wake count's own pass (plan 4.5): fresh runs, the first offer drafted each
   * time, fast-forwarded with the player seat on real Light-sleep stops. The UI run's deck is
   * drafted by the smoke bot (spirit-heavy), so its fast-forwarded duels alone can read low.
   */
  async proxyRuns() {
    const { page } = this;
    const before = { ...(this.proxy ?? { wakes: 0, blockWakes: 0, choices: 0, rounds: 0, duels: 0 }) };
    for (let i = 1; i <= PROXY_RUNS; i++) {
      await page.evaluate(() => window.__lotus.store.actions.newRun(0));
      const r = await this.fastForwardRun();
      this.addProxy(r);
      await page.evaluate(() => window.__lotus.store.actions.finishRun());
    }
    await page.evaluate(() => window.__lotus.store.actions.navigate('home'));
    await this.byTestId('home-screen').waitFor();
    const p = this.proxy;
    log(
      `AI-proxy pass: ${PROXY_RUNS} fresh runs, ${p.duels - before.duels} duels, ${p.wakes - before.wakes} says over ` +
        `${p.rounds - before.rounds} rounds`,
    );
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
      await this.load(`${this.url}?sfx`);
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
    await this.load(this.url);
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
    const mark = await this.cueMark();
    let thorn = 0;
    await this.tap(this.byTestId('new-run'));
    // Several Thorn levels unlocked → a difficulty sheet; a saved run → a confirm.
    for (let i = 0; i < 20; i++) {
      if (await this.visible(this.byTestId('draft-screen'))) break;
      if (await this.visible(this.byTestId('confirm-ok'))) await this.tap(this.byTestId('confirm-ok'));
      else if (await this.visible(this.byTestId('difficulty-0'))) {
        // FC-24: the picker starts on the last Thorn chosen (Begin says which), marked "Last time".
        const pick = await this.page.evaluate(() => ({
          last: localStorage.getItem('lotus.lastThorn'),
          start: document.querySelector('[data-testid="difficulty-start"]')?.textContent ?? '',
          label: document.querySelector('[data-testid="difficulty-start"] .btn-label > span:first-child')?.textContent ?? '',
          marked: [...document.querySelectorAll('[data-testid^="difficulty-"] .difficulty-last')].map((b) => b.closest('[data-testid]').dataset.testid),
        }));
        if (pick.last !== null && !pick.start.includes(pick.last === '0' ? 'Gentle garden' : `Thorn ${pick.last}`)) fail(`the Thorn picker's Begin reads "${pick.start}" though the last Thorn was ${pick.last}`);
        // 0b.5: a button label is at most three words and 12 characters (the Thorn goes in the sub line).
        if (pick.label.length > 12 || pick.label.trim().split(/\s+/).length > 3) fail(`the Thorn picker's button label "${pick.label}" breaks 0b.5 (at most 3 words, 12 characters)`);
        if (pick.last !== null && pick.marked.join() !== `difficulty-${pick.last}`) fail(`"Last time" marks ${JSON.stringify(pick.marked)}, expected difficulty-${pick.last}`);
        await this.tap(this.byTestId('difficulty-0'));
        await this.waitUntil(() => localStorage.getItem('lotus.lastThorn') === '0');
        thorn += 1;
      } else await this.page.waitForTimeout(150);
    }
    this.sowing = { mark, thorn, reseeds: 0 };
    await this.byTestId('draft-screen').waitFor();
    // WP-21: a new run sows 23 seeds (DRAFT_PICKS).
    await this.expectTitle('draft-screen', /^Sowing · seed 1 of 23$/);
    log(`run ${this.runs}: sowing (the draft)`);
    await this.draftUI();
  }

  /**
   * 23 picks (WP-21), each by tapping a card twice (FC-14): the first tap selects it and the
   * large preview shows it, the second takes it into the deck strip. Pick 1 checks the
   * layout (LR-17, LR-12): three compact offers 3-across and a preview at least 150 px
   * wide, with no text under 11 px, above Take. Picks 1 and 23 check the title, the
   * progress bar and the deck strip (`checkSowingTop`). Then the garden planted (FC-22).
   */
  async draftUI() {
    const total = (await this.info()).picksLeft;
    this.openSeeds = await this.page.evaluate(() => window.__lotus.run.OPEN_DRAFT_PICKS);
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
        return { index: best, id: offer[best], deck: run.deck.length };
      });
      if (pick === 1 || pick === total) await this.checkSowingTop(pick, total);
      if (pick <= this.openSeeds + 1) await this.checkSowingLean(pick);
      if (pick === 1) {
        await this.shot('draft-pick-1');
        await this.checkOfferLayout('offer-card');
        // SH-05: the first offer dealt once (and the Thorn, if picked, once).
        await this.waitForCue(this.sowing.mark, 'draft.deal');
        await this.expectCues('Sowing opens', this.sowing.mark, { 'draft.deal': 1, 'thorn.pick': this.sowing.thorn });
        if (await this.checkReseed('draft-reroll', 'Sowing')) {
          this.sowing.reseeds += 1;
          pick -= 1;
          continue;
        }
      }
      const card = this.byTestId('offer-card').nth(choice.index);
      await this.tapCard(card);
      await this.page.locator(`[data-testid="offer-card"][data-selected="true"]`).waitFor();
      await this.page.locator(`[data-testid="offer-preview"][data-card-id="${choice.id}"]`).waitFor();
      if (pick === 1) {
        await this.checkPreview('draft-take');
        await this.shot('draft-selected');
      }
      // The second tap on the selected card takes it.
      const takeMark = await this.cueMark();
      await this.tapCard(card);
      await this.waitUntil(
        (p) => {
          const run = window.__lotus.store.getState().run;
          return !run || run.stage !== 'draft' || run.draft.picksLeft !== p;
        },
        picksLeft,
      );
      if (pick === 1) {
        // SH-05: a take sounds draft.take once, with no generic tap on top, and the next offer deals once.
        await this.waitForCue(takeMark, 'draft.deal');
        await this.expectCues('Sowing take', takeMark, { 'draft.take': 1, 'ui.tap': 0, 'draft.deal': 1 });
      }
      if (pick === 1) {
        const count = await this.byTestId('strip-count').innerText();
        if (!/^1\s*card$/.test(count.trim())) fail(`the deck strip reads "${count}" after the first pick`);
        if ((await this.byTestId('strip-pips').locator('.strip-pip').count()) < 1) fail('the deck strip shows no element pip after the first pick');
      }
    }
    const { stage } = await this.info();
    if (stage !== 'ladder') fail(`expected the ladder after the draft, got ${stage}`);
    // SH-05: one deal per offer (the first, after each take but the last, after each Reseed), one take per seed.
    const { mark, thorn, reseeds } = this.sowing;
    await this.expectCues('Sowing', mark, { 'draft.deal': total + reseeds, 'draft.take': total, reseed: reseeds, 'thorn.pick': thorn });
    log(`sowed ${total} seeds, each by tapping a card twice; each deal and take sounded once`);
    await this.planted();
  }

  /**
   * The Sowing's "leaning" hint (P6b review): the open seeds (`OPEN_DRAFT_PICKS`, 3) deal
   * uniform offers and show no lean; the next seed leans, and the hint shows the elements the
   * offer leans toward (`draftLean`), never the old "from seed 3".
   */
  async checkSowingLean(pick) {
    // The screen has rendered this seed (the store moves first).
    await this.page.waitForFunction(
      (n) => new RegExp(`seed ${n} of`).test(document.querySelector('[data-testid="draft-screen"] .topbar-title')?.textContent ?? ''),
      pick,
      { timeout: 5_000 },
    );
    const r = await this.page.evaluate(() => {
      const L = window.__lotus;
      const run = L.store.getState().run;
      const pickIndex = run.draft.totalPicks - run.draft.picksLeft;
      const el = document.querySelector('.sow-lean');
      return {
        want: L.run.draftLean(run, pickIndex),
        shown: el ? [...el.querySelectorAll('[aria-label]')].map((x) => x.getAttribute('aria-label')) : [],
        has: !!el,
      };
    });
    const open = pick <= this.openSeeds;
    if (open && (r.has || r.want.length)) fail(`seed ${pick} is an open seed (uniform offer) but shows "leaning" ${JSON.stringify(r.shown)} (offer lean ${JSON.stringify(r.want)})`);
    if (!open && !(r.has && r.want.length > 0 && r.shown.length === r.want.length)) fail(`seed ${pick} leans toward ${JSON.stringify(r.want)} but the hint shows ${JSON.stringify(r.shown)}`);
    if (pick === this.openSeeds + 1) log(`Sowing lean: seeds 1-${this.openSeeds} show none (uniform offers), seed ${pick} shows ${r.shown.join(' and ')}`);
  }

  /**
   * The top of the Sowing at seed `pick` of `total` (WP-21): the title counts seeds; the
   * progress bar is inside the screen with one segment per seed, each at least 8 px wide,
   * or one continuous bar; the deck strip's count matches the deck, every element pip and
   * shrine count shows in full (nothing clipped), and its shrine split adds up to the
   * attuned shrines. The last seed takes a screenshot of the screen and of the strip.
   */
  async checkSowingTop(pick, total) {
    await this.expectTitle('draft-screen', new RegExp(`^Sowing · seed ${pick} of ${total}$`));
    await this.settle('[data-testid="deck-strip"]');
    const top = await this.page.evaluate(() => {
      const run = window.__lotus.store.getState().run;
      const box = (el) => el.getBoundingClientRect();
      const bar = document.querySelector('[data-testid="pick-progress"]');
      const segs = [...bar.querySelectorAll('.pick-seg')].map((el) => box(el).width);
      const row = document.querySelector('.deck-strip-row');
      const parts = ['strip-count', 'strip-pips', 'strip-shrines'].map((id) => document.querySelector(`[data-testid="${id}"]`));
      const clipped = parts.filter((el) => el.scrollWidth > el.clientWidth + 1 || box(el).right > box(row).right + 1).map((el) => el.dataset.testid);
      const shrineText = [...document.querySelectorAll('[data-testid="strip-shrines"] .strip-shrine')]
        .filter((el) => !el.textContent.trim().startsWith('+'))
        .reduce((a, el) => a + Number(el.textContent.replace(/\D+/g, '')), 0);
      const shrines = Object.values(run.shrines).reduce((a, n) => a + Math.floor(n), 0);
      return {
        continuous: bar.classList.contains('is-continuous'),
        segs: segs.length,
        thinnest: segs.length ? Math.min(...segs) : null,
        barRight: box(bar).right,
        vw: window.innerWidth,
        rowOverflow: row.scrollWidth - row.clientWidth,
        clipped,
        count: document.querySelector('[data-testid="strip-count"]').innerText.replace(/\s+/g, ' ').trim(),
        deck: run.deck.length,
        shrineText,
        shrines,
      };
    });
    if (top.barRight > top.vw + 0.5) fail(`seed ${pick}: the progress bar runs past the screen (${top.barRight.toFixed(0)} > ${top.vw})`);
    if (!top.continuous) {
      if (top.segs !== total) fail(`seed ${pick}: the progress bar has ${top.segs} segments for ${total} seeds`);
      if (top.thinnest < 8) fail(`seed ${pick}: progress segments are ${top.thinnest.toFixed(1)} px wide (8 px or one continuous bar)`);
    }
    if (top.rowOverflow > 1) fail(`seed ${pick}: the deck strip overflows by ${top.rowOverflow} px`);
    if (top.clipped.length) fail(`seed ${pick}: the deck strip clips ${top.clipped.join(', ')}`);
    if (top.count !== `${top.deck} ${top.deck === 1 ? 'card' : 'cards'}`) fail(`seed ${pick}: the deck strip reads "${top.count}" for ${top.deck} cards`);
    if (top.shrineText !== top.shrines) fail(`seed ${pick}: the strip's shrine split adds to ${top.shrineText}, the deck has ${top.shrines}`);
    if (pick === total) {
      await this.shot(`draft-pick-${pick}`);
      await this.shotOf(this.byTestId('deck-strip'), `deck-strip-${pick}`);
      await this.checkDeckView();
    }
    log(
      `seed ${pick} of ${total}: ${top.continuous ? 'one continuous bar' : `${top.segs} segments, the thinnest ${top.thinnest.toFixed(1)} px`}; ` +
        `the strip reads ${top.count}, ${top.shrines} shrines, nothing clipped`,
    );
  }

  /**
   * The deck view from the strip (WP-21): its total is the drafted cards plus the attuned
   * shrines, the Shrines tab shows the count the deck wants (auto: they match) and the rule
   * with today's floor ("at least 16"), nothing runs past the screen; Done returns to the Sowing.
   */
  async checkDeckView() {
    await this.tap(this.byTestId('draft-view-deck'));
    await this.byTestId('deck-screen').waitFor();
    await this.tap(this.byTestId('deck-tab-shrines'));
    await this.byTestId('attune-total').waitFor();
    await this.settle('[data-testid="deck-screen"]');
    const v = await this.page.evaluate(() => {
      const run = window.__lotus.store.getState().run;
      const text = (sel) => document.querySelector(sel)?.innerText.replace(/\s+/g, ' ').trim() ?? '';
      const body = document.querySelector('[data-testid="deck-screen"] .screen-body');
      return {
        total: Number(text('.deck-total-num')),
        deck: run.deck.length,
        basics: Object.values(run.shrines).reduce((a, n) => a + Math.floor(n), 0),
        attune: text('[data-testid="attune-total"] .attune-total-num'),
        rule: text('[data-testid="attune-rule"]'),
        overflow: body.scrollWidth - body.clientWidth,
      };
    });
    if (v.total !== v.deck + v.basics) fail(`the deck view counts ${v.total} cards for ${v.deck} drafted + ${v.basics} shrines`);
    const m = /^(\d+) \/ (\d+) shrines$/.exec(v.attune);
    if (!m || m[1] !== m[2]) fail(`the deck view's shrines read "${v.attune}" (auto attunement should match)`);
    if (!/\(at least 16\)/.test(v.rule)) fail(`the shrine rule reads "${v.rule}"`);
    if (v.overflow > 1) fail(`the deck view runs ${v.overflow} px past the screen`);
    await this.shot('deck-view-shrines');
    await this.checkDeckCloses();
    log(`deck view: ${v.total} cards (${v.deck} drafted + ${v.basics} shrines), shrines "${v.attune}"`);
  }

  /** Wait for the finite animations in and under `selector` (a deal, a pop-in) to end, so boxes are measured at rest. */
  async settle(selector) {
    await this.page.evaluate(async (sel) => {
      const anims = [...document.querySelectorAll(sel)].flatMap((el) => el.getAnimations({ subtree: true }));
      const finite = anims.filter((a) => a.effect?.getComputedTiming().endTime !== Infinity);
      await Promise.race([Promise.all(finite.map((a) => a.finished.catch(() => {}))), new Promise((r) => setTimeout(r, 3000))]);
    }, selector);
  }

  /**
   * The offered cards (LR-17, LR-12): three compact faces 3-across (one row, inside the
   * screen), each with its name, cost, art, keyword icons and a one-line summary, and no
   * rules box (that is in the preview). Wider Petals' four: a 2x2 grid, or one row of four
   * on a short phone (P5-PROD-02).
   */
  async checkOfferLayout(testId, n = 3) {
    await this.settle(`[data-testid="${testId}"]`);
    const lay = await this.page.evaluate((tid) => {
      const shown = (el) => !!el && getComputedStyle(el).display !== 'none' && el.getBoundingClientRect().height > 0;
      const slots = [...document.querySelectorAll(`[data-testid="${tid}"]`)];
      return {
        vw: window.innerWidth,
        cards: slots.map((s) => {
          const card = s.querySelector('.card');
          const r = card.getBoundingClientRect();
          const sum = card.querySelector('.card-summary');
          return {
            top: Math.round(r.top),
            left: r.left,
            right: r.right,
            w: r.width,
            name: shown(card.querySelector('.card-name')),
            cost: card.classList.contains('card-type-shrine') || shown(card.querySelector('.card-cost')),
            pt: !card.classList.contains('card-type-spirit') || shown(card.querySelector('.card-pt')),
            summary: shown(sum) && sum.scrollHeight <= sum.clientHeight + 1 && parseFloat(getComputedStyle(sum).fontSize) >= 11,
            rules: shown(card.querySelector('.card-text')),
            // the cost discs keep the 11 px floor too (P5-PROD-06): each digit and glyph, and the disc
            pips: [...card.querySelectorAll('.card-cost .pip')].map((pip) => {
              const glyph = pip.querySelector('.pip-glyph');
              return {
                disc: pip.getBoundingClientRect().width,
                text: parseFloat(getComputedStyle(glyph ?? pip).fontSize),
              };
            }),
          };
        }),
      };
    }, testId);
    const c = lay.cards;
    if (c.length !== n) fail(`${testId}: ${c.length} offers, expected ${n}`);
    const rows = new Set(c.map((x) => x.top)).size;
    if (n === 3 ? rows !== 1 : rows !== 1 && rows !== 2) fail(`${testId}: the offers are not in ${n === 3 ? 'one row' : 'one row or a 2x2 grid'} (tops ${c.map((x) => x.top).join(', ')})`);
    if (c.some((x) => x.left < 0 || x.right > lay.vw + 0.5)) fail(`${testId}: an offer is cut by the screen edge`);
    if (c.some((x) => x.w >= 150)) fail(`${testId}: offers are ${c.map((x) => x.w.toFixed(0)).join('/')} px wide, expected compact (< 150)`);
    const bad = c.filter((x) => !x.name || !x.cost || !x.pt || !x.summary || x.rules);
    if (bad.length) fail(`${testId}: compact faces miss a piece: ${JSON.stringify(bad)}`);
    const pips = c.flatMap((x) => x.pips);
    const small = pips.filter((p) => p.text < 11 || p.disc < 16);
    if (small.length) fail(`${testId}: a cost disc is under the floor (text 11 px, disc 16 px): ${JSON.stringify(small)}`);
    const minText = pips.length ? Math.min(...pips.map((p) => p.text)) : 0;
    log(`${testId}: ${n} compact offers in ${rows === 1 ? `one row` : `a ${rows}x${n / rows} grid`} at ${c[0].w.toFixed(0)} px, cost text ${minText.toFixed(1)} px`);
  }

  /** The large preview (LR-12): at least 150 px wide, no text under 11 px, above Take and its footer (P5-PROD-02). */
  async checkPreview(takeId) {
    await this.settle('[data-testid="offer-preview"]');
    const p = await this.page.evaluate((tid) => {
      const card = document.querySelector('[data-testid="offer-preview"] .card');
      const r = card.getBoundingClientRect();
      let min = Infinity;
      const walk = document.createTreeWalker(card, NodeFilter.SHOW_TEXT);
      for (let n = walk.nextNode(); n; n = walk.nextNode()) {
        const el = n.parentElement;
        if (!n.textContent.trim() || !el || el.closest('[aria-hidden="true"]') || getComputedStyle(el).display === 'none') continue;
        if (el.getBoundingClientRect().height === 0) continue;
        min = Math.min(min, parseFloat(getComputedStyle(el).fontSize));
      }
      const takeEl = document.querySelector(`[data-testid="${tid}"]`);
      const take = (takeEl.closest('.screen-footer') ?? takeEl).getBoundingClientRect();
      return { w: r.width, bottom: r.bottom, takeTop: take.top, min };
    }, takeId);
    if (p.w < 149.5) fail(`the preview is ${p.w.toFixed(0)} px wide (at least 150)`);
    if (p.min < 11) fail(`the preview has text at ${p.min} px (11 px floor)`);
    if (p.bottom > p.takeTop + 1) fail(`the preview (bottom ${p.bottom.toFixed(0)}) runs under Take's footer (top ${p.takeTop.toFixed(0)})`);
    log(`preview ${p.w.toFixed(0)} px wide above Take, smallest text ${p.min} px`);
  }

  /** The garden planted (FC-22): the deck fanned by element, the curve, the shrines, the Keepsake; Walk the Moonpath. */
  async planted() {
    await this.byTestId('planted-screen').waitFor();
    const run = await this.page.evaluate(() => {
      const r = window.__lotus.store.getState().run;
      return { deck: r.deck.length, relics: r.relics.length };
    });
    const fanned = await this.byTestId('planted-fans').locator('.card').count();
    if (fanned !== run.deck) fail(`the garden planted fans ${fanned} cards of ${run.deck}`);
    // WP-21: 23 spells stay legible at 360 px: every fanned card (turned) inside the screen, and
    // each card of a fan row keeps at least a 20 px strip in view (long elements fan in rows).
    await this.settle('[data-testid="planted-fans"]');
    const fan = await this.page.evaluate(() => {
      const vw = window.innerWidth;
      const rows = [...document.querySelectorAll('[data-testid="planted-fans"] .planted-fan-cards')];
      let outside = 0;
      let narrowest = Infinity;
      let widest = 0;
      for (const row of rows) {
        const cards = [...row.querySelectorAll('.planted-fan-card')].map((el) => el.getBoundingClientRect());
        widest = Math.max(widest, cards.length);
        outside += cards.filter((b) => b.left < -0.5 || b.right > vw + 0.5).length;
        for (let i = 1; i < cards.length; i++) narrowest = Math.min(narrowest, cards[i].left - cards[i - 1].left);
      }
      return { rows: rows.length, outside, narrowest: Number.isFinite(narrowest) ? narrowest : null, widest };
    });
    if (fan.outside > 0) fail(`the garden planted fans ${fan.outside} cards past the screen's edge`);
    if (fan.narrowest !== null && fan.narrowest < 20) fail(`the garden planted shows only ${fan.narrowest.toFixed(1)} px of a fanned card`);
    if ((await this.byTestId('planted-shrines').count()) !== 1) fail('the garden planted shows no shrine split');
    if (run.relics > 0 && !(await this.visible(this.byTestId('planted-keepsake')))) fail('the Keepsake is not revealed');
    if (run.relics > 0 && this.sowing) {
      // SH-05: the Keepsake rises once, with relic.take.
      await this.waitForCue(this.sowing.mark, 'relic.take');
      await this.expectCues('Garden planted', this.sowing.mark, { 'relic.take': 1 });
    }
    const walk = (await this.byTestId('walk-moonpath').innerText()).replace(/\s+/g, ' ').trim();
    if (!/(^|\s)Walk the Moonpath$/.test(walk)) fail(`the planted button reads "${walk}"`);
    await this.shotFirst('planted');
    await this.tap(this.byTestId('walk-moonpath'));
    await this.byTestId('ladder-screen').waitFor();
    log(
      `garden planted: ${fanned} cards fanned by element in ${fan.rows} rows (at most ${fan.widest} a row, ` +
        `${fan.narrowest === null ? 'no overlap' : `${fan.narrowest.toFixed(0)} px of each card in view`}, all inside the screen)` +
        `${run.relics ? ', the Keepsake' : ''}; walked the Moonpath`,
    );
  }

  async ladderToDuel() {
    if (await this.visible(this.byTestId('planted-screen'))) await this.planted();
    await this.byTestId('ladder-screen').waitFor();
    await this.expectTitle('ladder-screen', /^The Moonpath$/);
    await this.checkLadderVersus();
    await this.shotFirst('ladder');
    if (!this.calmChecked.has('the ladder')) await this.calmLoops('the ladder');
    await this.tap(this.byTestId('begin-duel-ladder'));
    await this.byTestId('duel-screen').waitFor();
  }

  /**
   * The Harvest (FC-15, AF-12): the first visit plays the reveal (petals, face-down
   * cards flipping), a tap skips it, and coming back to the same Harvest doesn't play it
   * again. Then the steps, one at a time, with Undo on the first Harvest.
   */
  async rewardUI() {
    await this.byTestId('reward-screen').waitFor();
    await this.expectTitle('reward-screen', /^Harvest$/);
    if (this.rewards === 0) await this.harvestReveal();
    await this.harvestArrivalCues();
    await this.shot('reward');
    await this.harvestSteps({ undo: this.rewards === 0 });
    this.rewards += 1;
    log('harvest taken');
  }

  /** The reveal plays once per Harvest and a tap skips it. */
  async harvestReveal() {
    const { page } = this;
    const calm = await page.evaluate(() => document.documentElement.classList.contains('calm-motion'));
    // Read the phase and tap in one go: the reveal is short with Fast animations.
    const r = await page.evaluate(async () => {
      const screen = document.querySelector('[data-testid="reward-screen"]');
      const before = screen.dataset.reveal;
      const down = document.querySelectorAll('[data-testid="reward-card"][data-face="down"]').length;
      // AU-11: a face-down card shows the game's own card back (its drawing as the art's image).
      const backs = [...document.querySelectorAll('[data-testid="reward-card"][data-face="down"] [data-testid="card-back"]')].filter((b) =>
        /svg/.test(getComputedStyle(b.querySelector('.card-back-art') ?? b).backgroundImage),
      ).length;
      if (before === 'done') return { before, down, backs };
      const target = document.querySelector('[data-testid="reward-banner"]');
      const at = { bubbles: true, cancelable: true, pointerType: 'touch', isPrimary: true };
      target.dispatchEvent(new PointerEvent('pointerdown', at));
      target.dispatchEvent(new PointerEvent('pointerup', at));
      target.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
      await new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok)));
      return {
        before,
        down,
        backs,
        after: screen.dataset.reveal,
        downAfter: document.querySelectorAll('[data-testid="reward-card"][data-face="down"]').length,
      };
    });
    if (calm) {
      if (r.before !== 'done') fail(`calm motion still plays the Harvest reveal (${r.before})`);
      log('Harvest: no reveal under calm motion');
      return;
    }
    if (r.before === 'done') fail('the Harvest reveal did not play on the first visit');
    if (r.down > 0 && r.backs < r.down) fail(`${r.down} face-down Harvest cards show ${r.backs} card backs (AU-11)`);
    if (r.after !== 'done' || r.downAfter !== 0) fail(`a tap did not skip the Harvest reveal (${JSON.stringify(r)})`);
    // Once per Harvest: Home and back shows it done.
    await this.tap(this.byTestId('topbar-back'));
    await this.byTestId('home-screen').waitFor();
    await this.tap(this.byTestId('continue-run'));
    await this.byTestId('reward-screen').waitFor();
    const again = await page.evaluate(() => ({
      reveal: document.querySelector('[data-testid="reward-screen"]').dataset.reveal,
      down: document.querySelectorAll('[data-testid="reward-card"][data-face="down"]').length,
    }));
    if (again.reveal !== 'done' || again.down !== 0) fail(`the Harvest reveal played again on a second visit (${JSON.stringify(again)})`);
    log(`Harvest reveal: played (${r.before}, ${r.down} face-down), a tap skipped it, not again on a second visit`);
  }

  /**
   * SH-05 on the Harvest's arrival (counted from the mark taken before its duel): the
   * offer deals once, whether the reveal played, was skipped by a tap or (calm motion)
   * showed the cards still; the gift's unlock and the petals at most once each, and each
   * flip at most once per card. A second visit (the reveal check goes Home and back) adds
   * none of them.
   */
  async harvestArrivalCues() {
    if (this.harvestMark === undefined) return;
    const mark = this.harvestMark;
    this.harvestMark = undefined;
    // A reveal still playing finishes (or is skipped later by harvestSteps): wait for it.
    await this.waitUntil(() => document.querySelector('[data-testid="reward-screen"]')?.dataset.reveal === 'done', null, 8_000).catch(() => {});
    const st = await this.page.evaluate(() => {
      const r = window.__lotus.store.getState().run;
      return {
        offer: r?.reward?.cardOffer?.length ?? 0,
        giftOpen: document.querySelector('[data-testid="harvest-gift"]')?.dataset.open === 'true',
      };
    });
    if (st.offer === 0) return;
    const got = await this.cueCounts(mark);
    const deals = got['draft.deal'] ?? 0;
    const flips = (got['reveal.rare'] ?? 0) + (got['reveal.mythic'] ?? 0);
    const bad = [];
    if (deals !== (st.giftOpen ? 0 : 1)) bad.push(`draft.deal ×${deals}`);
    if ((got.unlock ?? 0) > 1) bad.push(`unlock ×${got.unlock}`);
    if ((got['petals.count'] ?? 0) > 1) bad.push(`petals.count ×${got['petals.count']}`);
    if (flips > st.offer) bad.push(`${flips} flips for ${st.offer} cards`);
    if (bad.length) fail(`the Harvest's arrival cues: ${bad.join(', ')}; heard ${JSON.stringify(got)}`);
    log(`Harvest arrival: deal ×${deals}, unlock ×${got.unlock ?? 0}, petals ×${got['petals.count'] ?? 0}, flips ×${flips}`);
  }

  /** The Harvest's store reward (observation only). */
  async rewardState() {
    return this.page.evaluate(() => {
      const r = window.__lotus.store.getState().run;
      const w = r?.reward;
      return { stage: r?.stage ?? null, card: !!w?.cardOffer, relic: !!w?.relicOffer, prune: !!w?.canPrune };
    });
  }

  /** Wait for the 1 s flourish; the store must not have the choice yet. */
  async flourish(step, key) {
    await this.page.locator(`[data-testid="harvest-flourish"][data-step="${step}"]`).waitFor();
    const st = await this.rewardState();
    if (!st[key]) fail(`the Harvest ${step} committed before its Undo timer ended`);
  }

  /** Undo the held choice: the flourish goes, the step is back, nothing reached the store. */
  async undoStep(step, key) {
    await this.tap(this.byTestId('reward-undo'));
    await this.byTestId('harvest-flourish').waitFor({ state: 'detached' });
    const st = await this.rewardState();
    const at = await this.byTestId('reward-screen').getAttribute('data-step');
    if (!st[key] || at !== step) fail(`Undo did not bring the ${step} step back (${JSON.stringify(st)}, step ${at})`);
  }

  /**
   * One Harvest through its steps: card (tap twice), relic (tap twice), prune (pick, then
   * Remove), each committing only when its 1 s Undo ends; with `undo`, each is undone once
   * first. The last step's take, or Keep all, leaves the Harvest (P5-PROD-08). `leave`
   * (card, relic, prune) checks the other commits: at once when the screen unmounts (Home),
   * with the step dots as first seen on coming back (P5-PROD-07), or when the page is
   * hidden, which keeps the summary of every take. Prune keeps all unless `prune`.
   */
  async harvestSteps({ undo = false, prune = undo, leave = false } = {}) {
    const { page } = this;
    const gone = () => {
      const r = window.__lotus.store.getState().run;
      return r?.stage !== 'reward';
    };
    // A reveal still playing: a tap skips it (the tap selects nothing).
    if ((await this.byTestId('reward-screen').getAttribute('data-reveal')) !== 'done') {
      await this.tap(this.byTestId('reward-banner'));
      await this.waitUntil(() => document.querySelector('[data-testid="reward-screen"]')?.dataset.reveal === 'done', null, 5_000);
    }
    const lastStep = (await this.rewardState()).prune ? 'prune' : (await this.rewardState()).relic ? 'relic' : 'card';
    let summary = false;
    // ---- card ----
    if ((await this.rewardState()).card) {
      const take = async (check) => {
        const card = this.byTestId('reward-card').first();
        // After an Undo the card is still selected (its preview still showing).
        if ((await card.getAttribute('data-selected')) !== 'true') {
          await this.tapCard(card);
          await page.locator('[data-testid="offer-preview"][data-card-id]').waitFor();
        }
        if (check) {
          await this.checkPreview('reward-take');
          await this.shot(leave ? 'harvest-elite-selected' : 'harvest-card-selected');
        }
        const mark = await this.cueMark();
        await this.tapCard(card);
        await this.flourish('card', 'card');
        if (check) await this.expectCues('Harvest take', mark, { 'draft.take': 1, 'ui.tap': 0 }, 0);
      };
      if (this.rewards === 0 || leave) {
        await this.checkOfferLayout('reward-card');
      }
      await take(this.rewards === 0 || leave);
      if (undo) {
        await this.undoStep('card', 'card');
        await take(false);
      }
      if (leave) {
        // Leaving the screen commits at once, and the Harvest stays as first seen.
        const before = (await this.byTestId('harvest-steps').innerText()).replace(/\s+/g, ' ').trim();
        await this.tap(this.byTestId('topbar-back'));
        await this.byTestId('home-screen').waitFor();
        if ((await this.rewardState()).card) fail('leaving the Harvest did not commit the held card');
        await this.tap(this.byTestId('continue-run'));
        await this.byTestId('reward-screen').waitFor();
        const after = (await this.byTestId('harvest-steps').innerText()).replace(/\s+/g, ' ').trim();
        if (!/Card.*Relic.*Prune/.test(after) || !/✓/.test(after)) fail(`back on the Harvest, its steps read "${after}" (first "${before}")`);
      } else {
        await page.waitForTimeout(500);
        if ((await this.rewardState()).card) {
          await this.waitUntil(() => !window.__lotus.store.getState().run?.reward?.cardOffer, null, 3_000);
        } else fail('the Harvest card committed within half a second of Take');
        if (lastStep === 'card') {
          await this.waitUntil(gone, null, 5_000);
          log('the Harvest\'s only step, the card, left it once its Undo ended');
        }
      }
    }
    // ---- relic ----
    if ((await this.rewardState()).relic) {
      const take = async () => {
        const relic = this.byTestId('reward-relic').first();
        if ((await relic.getAttribute('aria-pressed')) !== 'true') await this.tap(relic);
        const mark = await this.cueMark();
        await this.tap(relic);
        await this.flourish('relic', 'relic');
        await this.expectCues('Harvest relic', mark, { 'relic.take': 1, 'ui.tap': 0 }, 0);
      };
      await this.byTestId('reward-relic').first().waitFor();
      await this.shotFirst('harvest-relic');
      await take();
      if (undo) {
        await this.undoStep('relic', 'relic');
        await take();
      }
      if (leave) {
        await this.hideAndCommit('relic');
        if (lastStep === 'relic') summary = true;
      } else {
        await this.waitUntil(() => !window.__lotus.store.getState().run?.reward?.relicOffer, null, 3_000);
        if (lastStep === 'relic') await this.waitUntil(gone, null, 5_000);
      }
    }
    // ---- prune (defaults to Keep all, which leaves) ----
    if ((await this.rewardState()).prune) {
      await this.byTestId('reward-keep-all').waitFor();
      await this.shotFirst('harvest-prune');
      const keep = (await this.byTestId('reward-keep-all').innerText()).replace(/\s+/g, ' ').trim();
      if (!/^Keep all & continue$/.test(keep)) fail(`the Prune step's default reads "${keep}"`);
      if (prune) {
        const pick = async () => {
          await this.tap(this.byTestId('prune-card').first());
          const mark = await this.cueMark();
          await this.tap(this.byTestId('reward-prune-confirm'));
          await this.flourish('prune', 'prune');
          await this.expectCues('Harvest prune', mark, { prune: 1, 'ui.tap': 0 }, 0);
        };
        const deckSize = () => page.evaluate(() => window.__lotus.store.getState().run.deck.length);
        const deck = await deckSize();
        await pick();
        if (undo) {
          await this.undoStep('prune', 'prune');
          // Undo keeps the pick (as the card and relic steps do); Cancel clears it.
          await this.byTestId('reward-prune-confirm').waitFor();
          await this.tap(this.byTestId('reward-prune-cancel'));
          await this.byTestId('reward-keep-all').waitFor();
          await pick();
        }
        if (leave) {
          await this.hideAndCommit('prune');
          summary = true;
        } else {
          await this.waitUntil(gone, null, 5_000);
        }
        const after = await deckSize();
        if (after !== deck - 1) fail(`pruning left ${after} cards of ${deck}`);
      } else {
        await this.tap(this.byTestId('reward-keep-all'));
        await this.waitUntil(gone, null, 5_000);
      }
    }
    if (summary) {
      // Committed with the page hidden, the last take keeps the Harvest's summary: every
      // take, the card from before the trip Home too (P5-PROD-07); Continue leaves.
      await this.byTestId('harvest-done').waitFor();
      await this.shotFirst('harvest-done');
      const text = (await this.byTestId('harvest-done').innerText()).replace(/\s+/g, ' ');
      const lines = ['joined your deck', 'joined your relics', ...(prune ? ['left your deck'] : [])];
      const missing = lines.filter((l) => !text.includes(l));
      if (missing.length) fail(`the Harvest summary misses "${missing.join('", "')}": "${text}"`);
      const cont = this.byTestId('reward-continue');
      if (await cont.isDisabled()) fail('reward Continue still disabled after the steps');
      await this.tap(cont);
    }
    await this.waitUntil(gone);
  }

  /** Hide the page while a take waits out its Undo: it commits at once, and the Harvest stays on screen. */
  async hideAndCommit(step) {
    const { page } = this;
    await page.evaluate(() => {
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
      document.dispatchEvent(new Event('visibilitychange'));
    });
    const st = await this.rewardState();
    await page.evaluate(() => {
      delete document.visibilityState;
      document.dispatchEvent(new Event('visibilitychange'));
    });
    const held = step === 'relic' ? st.relic : st.prune;
    if (held) fail(`hiding the page did not commit the held ${step}`);
    if (st.stage !== 'reward') fail(`a ${step} committed with the page hidden left the Harvest (stage ${st.stage})`);
  }

  /**
   * A full Harvest (card → relic → prune) through the UI, with Undo on each step and the
   * commits on leaving and on hiding the page: fresh runs are fast-forwarded through the
   * store (AI on both seats) to the elite Harvest, the one with a relic and a prune.
   */
  async fullHarvest() {
    const { page } = this;
    let found = null;
    for (let attempt = 1; attempt <= 30 && !found; attempt++) {
      found = await page.evaluate(() => {
        const L = window.__lotus;
        const A = L.store.actions;
        if (L.store.getState().run) A.abandonRun();
        A.newRun(0);
        A.navigate('home');
        const def = (id) => L.engine.getCardDef(id);
        const score = (id) => {
          const d = def(id);
          const cost = d.cost.generic + d.cost.pips.length;
          return d.type === 'spirit' ? 6 + ((d.power ?? 0) + (d.toughness ?? 0)) / (cost + 1) : d.type === 'rite' ? 5 : 1;
        };
        for (let i = 0; i < 100_000; i++) {
          const run = L.store.getState().run;
          if (!run) return null;
          switch (run.stage) {
            case 'victory':
            case 'defeat':
              return null;
            case 'draft':
              A.draftPick([...run.draft.offer].sort((a, b) => score(b) - score(a))[0]);
              break;
            case 'ladder':
              A.startDuel();
              break;
            case 'reward':
              if (run.reward.cardOffer && run.reward.relicOffer && run.reward.canPrune) {
                // Home, so the Harvest first opens on "Continue run" (under calm motion, below).
                A.navigate('home');
                return { position: run.position, attempt: 0 };
              }
              if (run.reward.cardOffer) A.pickRewardCard([...run.reward.cardOffer].sort((a, b) => score(b) - score(a))[0]);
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
              if (!A.duelAction(L.ai.chooseAiAction(d, who, style))) throw new Error('illegal AI action');
              break;
            }
            default:
              throw new Error(`unknown stage ${run.stage}`);
          }
        }
        return null;
      });
      if (found) found.attempt = attempt;
    }
    if (!found) fail('no fast-forwarded run reached a Harvest with a card, a relic and a prune');
    log(`full Harvest: run ${found.attempt} reached duel ${found.position + 1}'s Harvest`);
    // Calm motion plays no reveal: the gift is shown still before the offer (P5-PROD-09).
    await this.setCalm('on', 'no-preference');
    await page.evaluate(() => window.__lotus.store.actions.continueRun());
    await this.byTestId('reward-screen').waitFor();
    const steps = await this.byTestId('harvest-steps').innerText();
    if (!/Card[\s\S]*Relic[\s\S]*Prune/.test(steps)) fail(`the Harvest steps read "${steps.replace(/\s+/g, ' ')}"`);
    await this.calmGift();
    await this.setCalm('system', 'no-preference');
    await this.harvestSteps({ undo: true, prune: true, leave: true });
    log('full Harvest walked: card → relic → prune, each undone once; leaving and hiding the page commit at once; back on it, its steps and summary keep every take');
    await page.evaluate(() => window.__lotus.store.actions.abandonRun());
    await this.byTestId('home-screen').waitFor();
    this.checkErrors();
    await this.widerSowing();
    await this.keepsakePlanted();
    await this.legacyAttune();
  }

  /**
   * The gift from the garden under calm motion (P5-PROD-09): with no reveal, the Harvest
   * opens on the gift's full list, every unlock named in full; "See the offer" folds it
   * into a chip in the hint row, and the chip opens it again.
   */
  async calmGift() {
    const { page } = this;
    const gift = await page.evaluate(() => window.__lotus.store.getState().run.newUnlocks.length);
    if (gift === 0) {
      log('calm Harvest: this run brought no gift (nothing to show)');
      return;
    }
    const read = () =>
      page.evaluate(() => {
        const el = document.querySelector('[data-testid="harvest-gift"]');
        const names = [...document.querySelectorAll('[data-testid="harvest-gift-row"] .unlock-name')];
        return {
          open: el?.dataset.open ?? null,
          reveal: document.querySelector('[data-testid="reward-screen"]')?.dataset.reveal ?? null,
          calm: document.documentElement.classList.contains('calm-motion'),
          rows: names.length,
          cut: names.filter((n) => n.scrollWidth > n.clientWidth + 1).map((n) => n.textContent),
          offer: document.querySelectorAll('[data-testid="reward-card"]').length,
        };
      });
    const first = await read();
    if (first.open !== 'true' || first.reveal !== 'done' || first.rows !== gift || first.offer !== 0) fail(`under calm motion the Harvest did not open on its gift (${JSON.stringify(first)}, ${gift} unlocks)`);
    if (first.cut.length) fail(`the gift cuts a name: ${first.cut.join(', ')}`);
    await this.checkUnlockIcons('Harvest gift');
    await this.shotFirst('harvest-gift-calm');
    await this.tap(this.byTestId('harvest-gift-close'));
    await this.byTestId('reward-card').first().waitFor();
    if ((await read()).open !== 'false') fail('"See the offer" did not fold the gift into its chip');
    await this.tap(this.byTestId('harvest-gift'));
    await this.byTestId('harvest-gift-close').waitFor();
    if ((await read()).rows !== gift) fail('the gift chip did not open the full list');
    await this.tap(this.byTestId('harvest-gift-close'));
    await this.byTestId('reward-card').first().waitFor();
    log(`calm Harvest: the gift (${gift}) shown in full before the offer, folded into its chip and opened again`);
  }

  /**
   * Wider Petals (P5-PROD-02): four offers, in a 2x2 grid or (a short phone) one row of
   * four, inside the screen, with the large preview of the selected one above the footer.
   * The upgrade goes into the stored meta for one fresh run, then the meta is put back.
   */
  async widerSowing() {
    const { page } = this;
    // A fresh load reads the stored meta (as the reload-resume check does).
    const reload = async () => {
      await this.load(this.url);
      await this.byTestId('home-screen').waitFor();
      await page.waitForFunction(() => !!window.__lotus?.store);
    };
    const had = await page.evaluate(() => {
      const m = JSON.parse(localStorage.getItem('lotus.meta.v1'));
      const before = m.upgrades?.wider_petals ?? null;
      m.upgrades = { ...(m.upgrades ?? {}), wider_petals: 1 };
      localStorage.setItem('lotus.meta.v1', JSON.stringify(m));
      return before;
    });
    await reload();
    await page.evaluate(() => window.__lotus.store.actions.newRun(0));
    await this.byTestId('draft-screen').waitFor();
    await this.checkOfferLayout('offer-card', 4);
    const card = this.byTestId('offer-card').nth(3);
    await this.tapCard(card);
    await page.locator('[data-testid="offer-preview"][data-card-id]').waitFor();
    await this.checkPreview('draft-take');
    await this.shot('sowing-wider');
    await page.evaluate(() => window.__lotus.store.actions.abandonRun());
    await this.byTestId('home-screen').waitFor();
    // Home drops the Back guard with history.back(): let that land before loading afresh.
    await page.waitForFunction(() => !history.state?.lotusBackGuard);
    await page.evaluate((v) => {
      const m = JSON.parse(localStorage.getItem('lotus.meta.v1'));
      if (v === null) delete m.upgrades.wider_petals;
      else m.upgrades.wider_petals = v;
      localStorage.setItem('lotus.meta.v1', JSON.stringify(m));
    }, had);
    await reload();
    const now = await page.evaluate(() => window.__lotus.store.getState().meta.upgrades?.wider_petals ?? null);
    if (now !== had) fail(`Wider Petals was not put back (${now}, was ${had})`);
    log('Wider Petals Sowing: four offers and the preview above Take; the upgrade put back');
    this.checkErrors();
  }

  /**
   * The Keepsake reveal on "Garden planted" (FC-22, P6b review): its lid and rise are timed
   * from arrival and `relic.take` sounds at 700 ms, so when it sounds the Keepsake's box must
   * already be on screen, with no scrolling: under the top bar, above the footer, inside the
   * viewport. A 23-seed Sowing's fans once pushed it below the fold at 390x844. The upgrade
   * goes into the stored meta for one fresh run, sown through the store, then the meta is put back.
   */
  async keepsakePlanted() {
    const { page } = this;
    const reload = async () => {
      await this.load(this.url);
      await this.byTestId('home-screen').waitFor();
      await page.waitForFunction(() => !!window.__lotus?.store);
    };
    const had = await page.evaluate(() => {
      const m = JSON.parse(localStorage.getItem('lotus.meta.v1'));
      const before = m.upgrades?.keepsake ?? null;
      m.upgrades = { ...(m.upgrades ?? {}), keepsake: 1 };
      localStorage.setItem('lotus.meta.v1', JSON.stringify(m));
      return before;
    });
    await reload();
    await page.evaluate(() => window.__lotus.store.actions.newRun(0));
    await this.byTestId('draft-screen').waitFor();
    const mark = await this.cueMark();
    const sown = await page.evaluate(() => {
      const L = window.__lotus;
      let n = 0;
      for (let run = L.store.getState().run; run?.stage === 'draft' && n < 100; run = L.store.getState().run) {
        L.store.actions.draftPick(run.draft.offer[0]);
        n++;
      }
      const run = L.store.getState().run;
      return { n, stage: run?.stage, relics: run?.relics.length ?? 0 };
    });
    if (sown.stage !== 'ladder' || sown.relics !== 1) fail(`the Keepsake Sowing ended in ${sown.stage} with ${sown.relics} relics after ${sown.n} seeds`);
    await this.byTestId('planted-keepsake').waitFor();
    await this.waitForCue(mark, 'relic.take');
    const k = await page.evaluate(() => {
      const screen = document.querySelector('[data-testid="planted-screen"]');
      const box = screen.querySelector('[data-testid="planted-keepsake"] .planted-keepsake-box').getBoundingClientRect();
      const bar = screen.querySelector('.topbar')?.getBoundingClientRect();
      const footer = screen.querySelector('.screen-footer').getBoundingClientRect();
      return {
        top: box.top,
        bottom: box.bottom,
        barBottom: bar ? bar.bottom : 0,
        footerTop: footer.top,
        vh: window.innerHeight,
        scrolled: screen.querySelector('.screen-body').scrollTop,
      };
    });
    if (k.scrolled !== 0) fail(`the planted garden had scrolled (${k.scrolled} px) before the Keepsake's reveal`);
    if (k.top < k.barBottom - 0.5 || k.bottom > Math.min(k.footerTop, k.vh) + 0.5)
      fail(
        `the Keepsake's reveal sounds with its box off screen: box ${k.top.toFixed(0)}-${k.bottom.toFixed(0)}, ` +
          `visible between ${k.barBottom.toFixed(0)} and ${Math.min(k.footerTop, k.vh).toFixed(0)}`,
      );
    await this.shot('planted-keepsake');
    await this.expectCues('Garden planted (Keepsake)', mark, { 'relic.take': 1 });
    await page.evaluate(() => window.__lotus.store.actions.abandonRun());
    await this.byTestId('home-screen').waitFor();
    await page.waitForFunction(() => !history.state?.lotusBackGuard);
    await page.evaluate((v) => {
      const m = JSON.parse(localStorage.getItem('lotus.meta.v1'));
      if (v === null) delete m.upgrades.keepsake;
      else m.upgrades.keepsake = v;
      localStorage.setItem('lotus.meta.v1', JSON.stringify(m));
    }, had);
    await reload();
    const now = await page.evaluate(() => window.__lotus.store.getState().meta.upgrades?.keepsake ?? null);
    if (now !== had) fail(`the Keepsake upgrade was not put back (${now}, was ${had})`);
    log(
      `Keepsake planted: ${sown.n} seeds, relic.take with the box at ${k.top.toFixed(0)}-${k.bottom.toFixed(0)} px ` +
        `(on screen between ${k.barBottom.toFixed(0)} and ${Math.min(k.footerTop, k.vh).toFixed(0)}); the upgrade put back`,
    );
    this.checkErrors();
  }

  /**
   * A run saved on the Moonpath before WP-21, in Auto attunement (P6b review): its 11 shrines
   * are under today's floor of 16, and tapping the active Auto does nothing. The ladder's
   * chip opens the deck on its Shrines tab, "Attune to 16" attunes in one tap, and the chip
   * goes. The frozen fixture goes into the stored run; the stored meta is put back afterwards.
   */
  async legacyAttune() {
    const { page } = this;
    const reload = async () => {
      await this.load(this.url);
      await this.byTestId('home-screen').waitFor();
      await page.waitForFunction(() => !!window.__lotus?.store);
    };
    const pre = JSON.parse(fs.readFileSync(path.join(ROOT, 'src/run/fixtures/v1-runs-pre-wp21.json'), 'utf8'));
    const meta = await page.evaluate((run) => {
      if (window.__lotus.store.getState().run) return null;
      localStorage.setItem('lotus.run.v1', JSON.stringify(run));
      return localStorage.getItem('lotus.meta.v1');
    }, pre.moonpath);
    if (meta === null) fail('a run was in progress before the legacy attunement check');
    await reload();
    await page.evaluate(() => window.__lotus.store.actions.continueRun());
    await this.byTestId('ladder-screen').waitFor();
    const chip = (await this.byTestId('shrine-warning').innerText()).replace(/\s+/g, ' ').trim();
    if (!/^⚠ 11 shrines · deck wants 16$/.test(chip)) fail(`the legacy run's shrine chip reads "${chip}"`);
    await this.shot('legacy-ladder');
    await this.tap(this.byTestId('shrine-warning'));
    await this.byTestId('attune-now').waitFor();
    if ((await this.byTestId('deck-tab-shrines').getAttribute('aria-selected')) !== 'true') fail('the shrine chip did not open the Shrines tab');
    const label = (await this.byTestId('attune-now').innerText()).trim();
    if (label !== 'Attune to 16') fail(`the attune button reads "${label}"`);
    await this.shot('legacy-shrines');
    await this.tap(this.byTestId('attune-now'));
    // 16 with its dual shrine: the basics rise from 10 to 15.
    await this.waitUntil(() => /^16\s*\/\s*16 shrines/.test(document.querySelector('[data-testid="attune-total"]')?.innerText.replace(/\s+/g, ' ').trim() ?? ''), undefined, 5_000);
    const total = (await this.byTestId('attune-total').innerText()).replace(/\s+/g, ' ').trim();
    if (!/^16 \/ 16 shrines ✓/.test(total) || (await this.byTestId('attune-now').count()) !== 0) fail(`after Attune the panel reads "${total}"`);
    await this.tap(this.byTestId('deck-close'));
    await this.byTestId('ladder-screen').waitFor();
    if ((await this.byTestId('shrine-warning').count()) !== 0) fail('the shrine chip stayed after attuning');
    await page.evaluate(() => window.__lotus.store.actions.abandonRun());
    await this.byTestId('home-screen').waitFor();
    await page.waitForFunction(() => !history.state?.lotusBackGuard);
    await page.evaluate((m) => localStorage.setItem('lotus.meta.v1', m), meta);
    await reload();
    log('legacy Moonpath run (Auto, 11 shrines): the chip opened Shrines, "Attune to 16" attuned it in one tap, the chip went; the meta put back');
    this.checkErrors();
  }

  // ---- fast-forward and meta screens -----------------------------------------------

  /** Play the current run to its end through the store (AI on both seats). */
  async fastForwardRun() {
    return this.page.evaluate(() => {
      const L = window.__lotus;
      const A = L.store.actions;
      // The AI-proxy wake count (plan 4.5): the player seat is played by the AI through the
      // store, so with real stops (Light sleep); each stop where the player seat holds the
      // say counts, plus block steps entered with no legal block; choices separately;
      // rounds = turns / 2.
      const counts = { duels: 0, actions: 0, wakes: 0, blockWakes: 0, choices: 0, rounds: 0 };
      let blockTurn = '';
      for (let i = 0; i < 100_000; i++) {
        const run = L.store.getState().run;
        if (!run) return { end: 'no run', ...counts };
        switch (run.stage) {
          case 'victory':
          case 'defeat':
            // `mark`: the cue trail at the run's end, in the task that ended it. The last
            // finishDuel shows the run screen, so the Run end can mount (and play its moment)
            // before a mark taken in a later evaluate.
            return { end: run.stage, won: run.duelsWon, petals: run.petalsEarned, mark: L.feel.mark(), ...counts };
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
              counts.rounds += Math.max(1, Math.ceil(d.turn / 2));
              A.finishDuel();
              break;
            }
            const who = L.engine.whoMustAct(d);
            if (who === 'player' && d.choices?.[0]?.player === 'player') counts.choices += 1;
            else if (who === 'player' && d.priority === 'player') counts.wakes += 1;
            else if (who === 'player' && d.phase === 'declareBlockers' && d.combat && blockTurn !== `${counts.rounds}:${d.turn}`) {
              blockTurn = `${counts.rounds}:${d.turn}`;
              // A block step with no legal block is entered only to wake (blockStepWakes): a stop.
              const canAny = d.players.player.spirits.some((b) => d.combat.attackers.some((a) => L.engine.canBlock(d, b.uid, a)));
              if (!canAny) {
                counts.wakes += 1;
                counts.blockWakes += 1;
              }
            }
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
    // A run lost (or won) in the last UI duel is already over: its Run end has mounted at that
    // duel's Continue and played its moment, so the Run end cues count from before that duel.
    const { stage } = await this.info();
    const endedInUi = stage === 'victory' || stage === 'defeat';
    // Leave the run screens first so the duel screen's own AI driver can't race us.
    await this.page.evaluate(() => window.__lotus.store.actions.navigate('home'));
    await this.byTestId('home-screen').waitFor();
    const r = await this.fastForwardRun();
    log(`run over: ${r.end} after ${r.won} duel wins (${r.duels} fast duels, ${r.actions} AI actions)`);
    this.addProxy(r);
    this.checkErrors();
    // A run ended here: the mark from the fast-forward's own task (its last finishDuel already
    // shows the run screen, so a mark taken now could come after the Run end's moment).
    this.runEndMark = endedInUi && this.lastDuelMark !== undefined ? this.lastDuelMark : (r.mark ?? (await this.cueMark()));
    await this.page.evaluate(() => window.__lotus.store.actions.continueRun());
  }

  async afterRun() {
    const { page } = this;
    await this.byTestId('run-end').waitFor();
    await this.shot('run-end', { settle: 800 });
    await this.checkRunEndKeepsake();
    await this.checkUnlockIcons('run end');
    await this.runEndCues();
    await this.checkGrowCta();
    await this.tap(this.byTestId('run-finish'));
    await this.byTestId('home-screen').waitFor();
    await this.shot('home-after-run');
    await this.checkCanGrow();

    // Make sure an upgrade is affordable: fast-forward whole extra runs if needed.
    let tree = await this.treeAffordable();
    for (let extra = 1; !tree.any && extra <= MAX_EXTRA_RUNS; extra++) {
      await page.evaluate(() => window.__lotus.store.actions.newRun(0));
      const r = await this.fastForwardRun();
      this.addProxy(r);
      await page.evaluate(() => window.__lotus.store.actions.finishRun());
      await this.byTestId('home-screen').waitFor();
      tree = await this.treeAffordable();
      log(`extra run ${extra}: ${r.end}, ${r.won} wins, +${r.petals} petals (bank ${tree.petals})`);
    }
    this.checkErrors();

    // FC-17: Home counts what can grow.
    await this.checkCanGrow();

    // Lotus Tree: buy the first affordable upgrade with a tap.
    await this.tap(this.byTestId('nav-tree'));
    await this.byTestId('tree-screen').waitFor();
    await this.shot('tree');
    await this.checkUnlockIcons('Lotus Tree');
    const buyable = page.locator('[data-testid^="buy-"]:not([disabled])');
    if ((await buyable.count()) === 0) fail('no Lotus Tree upgrade affordable even after extra runs');
    const buy = buyable.first();
    const id = (await buy.getAttribute('data-testid')).slice(4);
    const before = await this.info();
    await buy.scrollIntoViewIfNeeded();
    const growMark = await this.cueMark();
    await this.tap(buy);
    await this.expectCues('Lotus Tree', growMark, { 'tree.grow': 1, 'ui.tap': 0 });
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
    // A face near the screen is measured in idle time, so a count read right after a scroll can
    // miss faces still waiting (P9 fix: 2 of them then showed up as "measured again"). Read the
    // count once it holds still for 400 ms.
    const settledFit = async () => {
      let last = await fitStats();
      for (let still = 0, i = 0; still < 2 && i < 30; i++) {
        await this.page.waitForTimeout(200);
        const now = await fitStats();
        still = now.measured === last.measured ? still + 1 : 0;
        last = now;
      }
      return last;
    };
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
    await this.checkHerbariumFaces();
    await this.checkHerbariumLocks();
    const fit1 = await settledFit();
    const firstOpen = fit1.measured - fit0.measured;
    log(`Herbarium: ${mounted} card slots, ${firstOpen} fit measurements on opening`);
    if (firstOpen > mounted / 4) fail(`opening the Herbarium measured ${firstOpen} card faces of ${mounted}: off-screen faces must wait`);
    await this.shot('codex-cards');
    await this.tap(this.byTestId('codex-tab-relics'));
    await this.byTestId('codex-relic').first().waitFor();
    await this.tap(this.byTestId('codex-tab-cards'));
    await this.byTestId('codex-card').first().waitFor();
    await allCards();
    const again = (await settledFit()).measured - fit1.measured;
    if (again !== 0) fail(`opening the Herbarium's cards again measured ${again} card faces (fits are kept for the session)`);
    await this.checkHerbariumFilters(allCards);
    // The new set shows as Small Hours, after Echoes (plan 3.1), as a filter and in the card details.
    await this.tap(this.byTestId('codex-filter-open'));
    await this.byTestId('codex-filter-sheet').waitFor();
    const sets = await page.locator('[data-testid^="codex-set-"]').allInnerTexts();
    if (sets.join('|') !== 'All sets|Echoes|Small Hours') fail(`the Herbarium's set filter reads "${sets.join(' · ')}", expected All sets · Echoes · Small Hours`);
    await this.tap(this.byTestId('codex-set-budding'));
    await this.tap(this.byTestId('codex-filter-done'));
    await this.byTestId('codex-filter-sheet').waitFor({ state: 'detached' });
    const smallHours = await allCards();
    if (smallHours !== 17) fail(`the Small Hours filter shows ${smallHours} cards, expected 17`);
    await this.tap(this.byTestId('codex-card').first());
    await this.byTestId('codex-set-note').waitFor();
    const setNote = await this.byTestId('codex-set-note').innerText();
    if (!/Set:\s*Small Hours/.test(setNote)) fail(`a Small Hours card's details read "${setNote}"`);
    await this.shot('codex-small-hours');
    await this.tap(this.byTestId('sheet-close'));
    await this.byTestId('codex-set-note').waitFor({ state: 'detached' });
    await this.tap(this.byTestId('codex-filter-open'));
    await this.tap(this.byTestId('codex-set-all'));
    await this.tap(this.byTestId('codex-filter-done'));
    await this.byTestId('codex-filter-sheet').waitFor({ state: 'detached' });
    await allCards();
    await this.tap(this.byTestId('codex-tab-relics'));
    await this.byTestId('codex-relic').first().waitFor();
    await this.shot('codex-relics');
    await this.tap(this.byTestId('topbar-back'));
    await this.byTestId('home-screen').waitFor();
    await this.shot('home-final');
  }

  /**
   * SH-05 at the run end: the petals bank once (when there are any) and the unlocks land
   * once (when there are new ones); Home and back to the same run end stays quiet.
   */
  async runEndCues() {
    const want = await this.page.evaluate(() => {
      const r = window.__lotus.store.getState().run;
      return { 'petals.count': r.petalsEarned > 0 ? 1 : 0, unlock: r.newUnlocks.length > 0 ? 1 : 0 };
    });
    const mark = this.runEndMark;
    await this.expectCues('Run end', mark, want);
    // Back (Android back or the browser's) goes Home with the run kept; Continue run returns.
    await this.page.evaluate(() => window.__lotus.store.actions.navigate('home'));
    await this.byTestId('home-screen').waitFor();
    await this.tap(this.byTestId('continue-run'));
    await this.byTestId('run-end').waitFor();
    await this.expectCues('Run end, second visit', mark, want, 300);
    log(`run end: petals ×${want['petals.count']}, unlock ×${want.unlock}; quiet on a second visit`);
  }

  /**
   * P8-PROD-03: unlock rows (the run end, the Harvest gift, the Lotus Tree) draw an element's
   * or a Thorn's glyph as its icon, as "Your elements" does; no mapped emoji is left as text.
   * Relic and upgrade glyphs (🐉, 🏺, 🎀) stay emoji by design (WP-17). On the Lotus Tree,
   * every element's Seeds row (owned or locked) shows that element's icon.
   */
  async checkUnlockIcons(where) {
    const r = await this.page.evaluate(() => {
      const mapped = /[\u{1F338}\u{1F30A}\u{1F311}\u{1F525}\u{1FAA8}\u{1F940}]/u;
      const raw = [...document.querySelectorAll('.unlock-glyph, .unlock-glyph-faint, .harvest-gift-glyphs')]
        .filter((el) => mapped.test(el.textContent ?? ''))
        .map((el) => (el.textContent ?? '').trim());
      const seeds = ['bloom', 'tide', 'shade', 'ember', 'stone'].map((e) => {
        const row = document.querySelector(`[data-testid="unlock-${e}_seeds"]`);
        return { e, row: !!row, icon: !!row?.querySelector(`svg[data-icon="${e}"]`) };
      });
      return { raw, rows: document.querySelectorAll('.unlock-glyph').length, seeds };
    });
    if (r.raw.length) fail(`${where}: an unlock row still prints its glyph as an emoji: ${r.raw.join(', ')}`);
    const noIcon = r.seeds.filter((s) => s.row && !s.icon).map((s) => s.e);
    if (noIcon.length) fail(`${where}: these Seeds rows show no element icon: ${noIcon.join(', ')}`);
    log(`${where}: ${r.rows} unlock rows, element and Thorn glyphs drawn as icons`);
  }

  /** FC-17: the run end offers Grow the Lotus Tree exactly when the banked petals can buy an upgrade. */
  async checkGrowCta() {
    const want = await this.page.evaluate(() => {
      const L = window.__lotus;
      const s = L.store.getState();
      const meta = { ...s.meta, petals: s.meta.petals + (s.run?.petalsEarned ?? 0) };
      return L.run.UPGRADES.filter((u) => {
        const cost = L.run.upgradeCost(meta, u.id);
        return cost !== null && meta.petals >= cost;
      }).length;
    });
    const cta = this.byTestId('run-grow-tree');
    const shown = await this.visible(cta);
    if (shown !== want > 0) fail(`the run end ${shown ? 'shows' : 'does not show'} Grow the Lotus Tree with ${want} upgrades affordable`);
    if (shown && !/Grow the Lotus Tree/.test(await cta.innerText())) fail('the run end CTA does not read "Grow the Lotus Tree"');
    log(`run end: ${shown ? `Grow the Lotus Tree (${want} can grow)` : 'nothing can grow yet'}`);
  }

  /** FC-17: Home's Lotus Tree button carries "N can grow" when N upgrades are affordable. */
  async checkCanGrow() {
    const want = await this.page.evaluate(() => {
      const L = window.__lotus;
      const meta = L.store.getState().meta;
      return L.run.UPGRADES.filter((u) => {
        const cost = L.run.upgradeCost(meta, u.id);
        return cost !== null && meta.petals >= cost;
      }).length;
    });
    const badge = this.byTestId('tree-can-grow');
    const shown = await this.visible(badge);
    if (want === 0 && shown) fail('Home shows a can-grow badge with nothing affordable');
    if (want > 0) {
      if (!shown) fail(`Home shows no can-grow badge with ${want} upgrades affordable`);
      const text = (await badge.innerText()).trim();
      if (text !== `${want} can grow`) fail(`the can-grow badge reads "${text}", expected "${want} can grow"`);
    }
  }

  /**
   * The Herbarium's filters (LR-14) and drawing (PF-02): one sticky row (five elements and
   * Filter) that stays put while the cards scroll; the Filter sheet with type, Windsown or
   * Handsown, rarity, keyword, Spur, unlocked or locked and set, and the count of active
   * filters on its button; every card has a slot, but only faces near the screen are drawn.
   */
  async checkHerbariumFilters(allCards) {
    const page = this.page;
    const bar = await page.evaluate(() => {
      const el = document.querySelector('[data-testid="codex-filterbar"]');
      const kids = [...el.querySelectorAll('button')].map((b) => b.getBoundingClientRect());
      const body = document.querySelector('.codex-screen .screen-body');
      return {
        h: el.getBoundingClientRect().height,
        rows: new Set(kids.map((r) => Math.round(r.top))).size,
        n: kids.length,
        minTap: Math.min(...kids.map((r) => Math.min(r.width, r.height))),
        right: Math.max(...kids.map((r) => r.right)),
        width: document.documentElement.clientWidth,
        outside: !body.contains(el),
        slots: document.querySelectorAll('[data-testid="codex-card"]').length,
        faces: document.querySelectorAll('[data-testid="codex-card"] .card').length,
      };
    });
    if (bar.n !== 6 || bar.rows !== 1) fail(`the Herbarium's filter row has ${bar.n} buttons on ${bar.rows} lines (expected the five elements and Filter on one)`);
    if (bar.right > bar.width + 0.5) fail(`the Herbarium's filter row runs ${Math.round(bar.right - bar.width)} px off screen`);
    if (bar.minTap < 43.5) fail(`a Herbarium filter button is ${bar.minTap.toFixed(0)} px (44 px touch targets)`);
    if (!bar.outside) fail('the Herbarium filter row scrolls with the cards');
    if (bar.faces >= bar.slots) fail(`the Herbarium drew all ${bar.slots} faces on opening (only faces near the screen should draw)`);
    if (await this.byTestId('codex-filter-count').count()) fail('the Filter button shows a count with no filter on');
    // The sheet: every group, Windsown/Handsown and Spur included.
    await this.tap(this.byTestId('codex-filter-open'));
    await this.byTestId('codex-filter-sheet').waitFor();
    for (const id of ['codex-type-rite', 'codex-speed-windsown', 'codex-speed-handsown', 'codex-rarity-mythic', 'codex-keyword-swift', 'codex-spur', 'codex-owned-locked', 'codex-set-budding']) {
      if (!(await this.byTestId(id).count())) fail(`the Filter sheet has no ${id}`);
    }
    await this.tap(this.byTestId('codex-type-rite'));
    await this.tap(this.byTestId('codex-speed-windsown'));
    await this.tap(this.byTestId('codex-filter-done'));
    await this.byTestId('codex-filter-sheet').waitFor({ state: 'detached' });
    const count = (await this.byTestId('codex-filter-count').innerText()).trim();
    if (count !== '2') fail(`the Filter button counts "${count}" active filters, expected 2`);
    const windRites = await allCards();
    const rites = await page.evaluate(() =>
      [...document.querySelectorAll('[data-testid="codex-card"]')].map((el) => window.__lotus.engine.getCardDef(el.dataset.cardId)),
    );
    const wrong = rites.filter((c) => c.type !== 'rite' || c.speed !== 'windsown').map((c) => c.id);
    if (!windRites || wrong.length) fail(`the Windsown rites filter shows ${windRites} cards, ${wrong.length} not Windsown rites (${wrong.slice(0, 3).join(', ')})`);
    await this.shot('codex-filtered');
    // An element on the row narrows further; tapping it again shows every element.
    await this.tap(this.byTestId('codex-filter-tide'));
    const tide = await allCards();
    if (!(tide > 0 && tide < windRites)) fail(`Tide on top of Windsown rites shows ${tide} cards (of ${windRites})`);
    await this.tap(this.byTestId('codex-filter-tide'));
    if ((await allCards()) !== windRites) fail('tapping the lit element again did not show every element');
    await this.tap(this.byTestId('codex-filter-open'));
    await this.tap(this.byTestId('codex-filter-clear'));
    await this.tap(this.byTestId('codex-filter-done'));
    await this.byTestId('codex-filter-sheet').waitFor({ state: 'detached' });
    if (await this.byTestId('codex-filter-count').count()) fail('Clear all left a filter count on the button');
    const back = await allCards();
    if (back !== bar.slots) fail(`after Clear all the Herbarium shows ${back} cards, expected ${bar.slots}`);
    log(`Herbarium filters: one row (5 elements + Filter), ${windRites} Windsown rites, ${tide} of them Tide; ${bar.faces} of ${bar.slots} faces drawn on opening`);
  }

  /**
   * The Herbarium's faces (LR-12): under 150 px a face is compact (a one-line summary, no
   * rules box); at 150 px and wider no card text is under 11 px.
   */
  /**
   * AF-17: Home's pond, and every loop on Home pauses while the page is hidden (the real
   * visibilitychange path: feel's `page-hidden` root class). Calm motion stills it (calmLoops).
   */
  async checkHomeAmbient() {
    const r = await this.page.evaluate(async () => {
      const loops = () =>
        document
          .getAnimations()
          .filter((a) => a.effect?.getComputedTiming().iterations === Infinity && a.effect.target?.closest?.('[data-testid="home-screen"]'));
      const pond = document.querySelector('[data-testid="home-pond"]');
      const running = loops().filter((a) => a.playState === 'running').length;
      Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));
      await new Promise((res) => requestAnimationFrame(() => setTimeout(res, 50)));
      const marked = document.documentElement.classList.contains('page-hidden');
      const still = loops()
        .filter((a) => a.playState !== 'paused')
        .map((a) => `${a.animationName ?? 'animation'} on ${a.effect.target.className}`);
      delete document.visibilityState;
      document.dispatchEvent(new Event('visibilitychange'));
      await new Promise((res) => requestAnimationFrame(() => setTimeout(res, 50)));
      return { pond: !!pond, running, marked, still, back: !document.documentElement.classList.contains('page-hidden') && loops().some((a) => a.playState === 'running') };
    });
    if (!r.pond) fail('Home has no pond (AF-17)');
    if (!r.marked) fail('a hidden page does not set the page-hidden root class');
    if (r.still.length) fail(`Home loops while the page is hidden:\n  ${r.still.join('\n  ')}`);
    if (!r.back) fail('the loops on Home do not run again once the page shows');
    log(`Home: the pond and ${r.running} loops pause while the page is hidden and run again after`);
  }

  /** FC-23: the ladder's versus row (your start life against his) and at most two milestone chips. */
  async checkLadderVersus() {
    const v = await this.page.evaluate(() => {
      const row = document.querySelector('[data-testid="versus-row"]');
      const life = document.querySelector('[data-testid="your-start-life"]')?.textContent ?? '';
      const chips = [...document.querySelectorAll('[data-testid="milestone-chip"]')].map((c) => ({ text: c.textContent.trim(), px: parseFloat(getComputedStyle(c).fontSize) }));
      // LR-21: no text in the versus row is cut short (a long foe name read "The Stone A…" at 360).
      const cut = [...(row?.querySelectorAll('.versus-name, .versus-life, .versus-note') ?? [])]
        .filter((e) => e.scrollWidth > e.clientWidth + 1)
        .map((e) => e.textContent.trim());
      return { row: !!row, life, chips, cut };
    });
    if (!v.row) fail('the ladder has no versus row (FC-23)');
    if (v.cut.length) fail(`the ladder's versus row cuts ${JSON.stringify(v.cut)}`);
    if (!/\d/.test(v.life)) fail(`the versus row's start life reads "${v.life}"`);
    if (v.chips.length > 2) fail(`the ladder shows ${v.chips.length} milestone chips (2 at most)`);
    for (const c of v.chips) {
      if (!/^\d+ wins? to /.test(c.text)) fail(`a milestone chip reads "${c.text}"`);
      if (c.px < 12) fail(`a milestone chip is ${c.px} px (12 px floor)`);
    }
    if (!this.versusLogged) log(`ladder: versus row (your life ${v.life.trim()}), chips ${JSON.stringify(v.chips.map((c) => c.text))}`);
    this.versusLogged = true;
  }

  /** FC-25: the deck overlay closes by ✕, by Done and by a swipe down on its header. */
  async checkDeckCloses() {
    const { page } = this;
    const reopen = async () => {
      await this.tap(this.byTestId('draft-view-deck'));
      await this.byTestId('deck-screen').waitFor();
      await this.settle('[data-testid="deck-screen"]');
    };
    await this.tap(this.byTestId('deck-close'));
    await this.byTestId('deck-screen').waitFor({ state: 'detached' });
    await this.byTestId('draft-screen').waitFor();
    await reopen();
    const x = page.locator('[data-testid="deck-screen"] [aria-label="Close deck"]');
    const xb = await x.boundingBox();
    if (!xb || xb.width < 43.5 || xb.height < 43.5) fail(`the deck's ✕ is ${xb?.width}×${xb?.height} px (44 px wanted)`);
    await this.tap(x);
    await this.byTestId('deck-screen').waitFor({ state: 'detached' });
    await reopen();
    const grip = await this.byTestId('deck-drag').boundingBox();
    if (!grip) fail('the deck has no drag zone (FC-25)');
    // Drag on the zone, clear of its buttons: a short drag springs back, a long one closes.
    const gx = grip.x + grip.width * 0.5;
    const gy = grip.y + Math.min(10, grip.height / 2);
    const drag = async (dy) => {
      await page.mouse.move(gx, gy);
      await page.mouse.down();
      for (let i = 1; i <= 8; i++) await page.mouse.move(gx, gy + (dy * i) / 8);
      await page.mouse.up();
    };
    await page.waitForTimeout(450);
    await drag(20);
    await page.waitForTimeout(400);
    if (!(await this.visible(this.byTestId('deck-screen')))) fail('a short drag down closed the deck (it should spring back)');
    await page.waitForTimeout(450);
    await drag(200);
    await this.byTestId('deck-screen').waitFor({ state: 'detached', timeout: 5_000 });
    await this.byTestId('draft-screen').waitFor();
    log('deck view closes by Done, by ✕ and by a swipe down; a short drag springs back');
  }

  /** LR-20: locked cards are silhouettes that keep the name, the element and a short unlock line. */
  async checkHerbariumLocks() {
    // Faces mount only near the screen; the locked cards sit further down, so bring one up.
    const locked = this.page.locator('[data-testid="codex-card"][data-locked]');
    const total = await locked.count();
    if (total > 0) {
      await locked.first().evaluate((el) => el.scrollIntoView({ block: 'center' }));
      await locked.first().locator('[data-testid="codex-lock"]').waitFor({ timeout: 5_000 });
    }
    const r = await this.page.evaluate(() => {
      const slots = [...document.querySelectorAll('[data-testid="codex-card"][data-locked]')].filter((s) => s.querySelector('.card'));
      const bad = [];
      const covers = [];
      for (const s of slots.slice(0, 12)) {
        const lock = s.querySelector('[data-testid="codex-lock"]');
        const cond = s.querySelector('[data-testid="codex-lock-cond"]');
        const name = s.querySelector('.card-name');
        const art = s.querySelector('.card-art-img');
        if (!lock || !cond || !cond.textContent.trim()) bad.push(`${s.dataset.cardId}: no lock plaque or condition`);
        else if (parseFloat(getComputedStyle(cond).fontSize) < 12) bad.push(`${s.dataset.cardId}: condition at ${getComputedStyle(cond).fontSize}`);
        if (!lock?.querySelector('.element-badge, [class*="el-"]')) bad.push(`${s.dataset.cardId}: no element on the plaque`);
        if (!name || getComputedStyle(name).visibility === 'hidden' || !name.textContent.trim()) bad.push(`${s.dataset.cardId}: the name is hidden`);
        if (art && !/grayscale/.test(getComputedStyle(art).filter)) bad.push(`${s.dataset.cardId}: the art is not a silhouette`);
        // P9 fix: the silhouette must show. The plaque may cover at most 40% of the art
        // window (the 3-column compact faces on a phone had 64% covered), and its own text
        // must not be cut by its box.
        const win = s.querySelector('.card-art');
        if (lock && win && cond) {
          const a = win.getBoundingClientRect();
          const l = lock.getBoundingClientRect();
          const ix = Math.max(0, Math.min(a.right, l.right) - Math.max(a.left, l.left));
          const iy = Math.max(0, Math.min(a.bottom, l.bottom) - Math.max(a.top, l.top));
          const cover = (ix * iy) / Math.max(1, a.width * a.height);
          if (cover > 0.4) bad.push(`${s.dataset.cardId}: the lock plaque covers ${(cover * 100).toFixed(0)}% of the art window`);
          if (lock.scrollHeight > lock.clientHeight + 1 || cond.scrollWidth > cond.clientWidth + 1)
            bad.push(`${s.dataset.cardId}: the lock plaque cuts its text ("${cond.textContent}")`);
          covers.push(cover);
        }
        if (!/^Locked\. ./.test(lock?.getAttribute('aria-label') ?? '')) bad.push(`${s.dataset.cardId}: aria-label "${lock?.getAttribute('aria-label')}"`);
      }
      const card = slots[0]?.querySelector('.card')?.getBoundingClientRect().width ?? 0;
      return { n: slots.length, bad, card, cover: Math.max(0, ...covers), sample: slots[0]?.querySelector('[data-testid="codex-lock-cond"]')?.textContent ?? '' };
    });
    if (r.bad.length) fail(`Herbarium locked cards (LR-20):\n  ${r.bad.slice(0, 8).join('\n  ')}`);
    if (total > 0 && r.n === 0) fail(`Herbarium: ${total} locked cards, none drawn near the screen to check (LR-20)`);
    // Back to the top for the checks that follow.
    await this.page.evaluate(() => document.querySelector('[data-testid="codex-card"]')?.scrollIntoView({ block: 'start' }));
    log(
      `Herbarium: ${total} locked cards; ${r.n} drawn near the screen, laid out as silhouettes ("${r.sample}"; ${r.card.toFixed(0)} px faces, plaque over at most ${(r.cover * 100).toFixed(0)}% of the art)`,
    );
  }

  /** AF-15 and LR-21: the run end shows a keepsake card and names each relic. */
  async checkRunEndKeepsake() {
    const r = await this.page.evaluate(() => {
      const run = window.__lotus.store.getState().run;
      const keep = document.querySelector('[data-testid="run-end-keepsake"]');
      const els = [...document.querySelectorAll('[data-testid="run-end"] .relic-chip, [data-testid="run-end"] [data-testid="relic-chip"]')];
      const chips = els.map((c) => c.textContent.trim());
      const small = els.map((c) => c.getBoundingClientRect()).filter((b) => b.height < 43.5 || b.width < 43.5).length;
      const kicker = document.querySelector('[data-testid="run-end-keepsake-kicker"]')?.textContent.trim() ?? '';
      return { keep: keep?.dataset.cardId ?? null, deck: run?.deck ?? [], relics: run?.relics?.length ?? 0, chips, small, kicker };
    });
    // 0b.6: "Keepsake" is the Lotus Tree upgrade (and its relic on the planted screen), so the run end's card has its own name.
    if (r.keep && (!r.kicker || /keepsake/i.test(r.kicker))) fail(`the run end's card is titled "${r.kicker}" (it must not reuse the Keepsake upgrade's name)`);
    if (r.small) fail(`${r.small} relic chips on the run end are under 44 px to tap`);
    if (r.deck.length && !r.keep) fail('the run end shows no keepsake card (AF-15)');
    if (r.keep && !r.deck.includes(r.keep)) fail(`the keepsake ${r.keep} is not in the run's deck`);
    if (r.relics > 0 && (r.chips.length < r.relics || r.chips.some((t) => t.length < 3))) fail(`the run end's relics read ${JSON.stringify(r.chips)} for ${r.relics} relics (each named, LR-21)`);
    log(`run end: "${r.kicker}" ${r.keep}, relics ${JSON.stringify(r.chips)}`);
  }

  async checkHerbariumFaces() {
    const r = await this.page.evaluate(() => {
      const shown = (el) => !!el && getComputedStyle(el).display !== 'none' && el.getBoundingClientRect().height > 0;
      const out = { compact: 0, full: 0, bad: [], min: Infinity };
      const faces = [...document.querySelectorAll('[data-testid="codex-card"]:not(.is-locked) .card')].filter((c) => {
        const b = c.getBoundingClientRect();
        return b.bottom > 0 && b.top < window.innerHeight;
      });
      for (const card of faces) {
        const w = card.getBoundingClientRect().width;
        if (w < 149.5) {
          out.compact += 1;
          if (!shown(card.querySelector('.card-summary')) || shown(card.querySelector('.card-text'))) out.bad.push(`${w.toFixed(0)} px face not compact`);
        } else {
          out.full += 1;
          const walk = document.createTreeWalker(card, NodeFilter.SHOW_TEXT);
          for (let n = walk.nextNode(); n; n = walk.nextNode()) {
            const el = n.parentElement;
            if (!n.textContent.trim() || !el || el.closest('[aria-hidden="true"]') || !shown(el)) continue;
            out.min = Math.min(out.min, parseFloat(getComputedStyle(el).fontSize));
          }
        }
      }
      return out;
    });
    if (r.bad.length) fail(`Herbarium: ${r.bad.join('; ')}`);
    if (r.full > 0 && r.min < 11) fail(`Herbarium: a 150 px face has text at ${r.min} px (11 px floor)`);
    log(`Herbarium faces: ${r.compact} compact, ${r.full} full${r.full ? ` (smallest text ${r.min} px)` : ''}`);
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

  /** Add a fast-forwarded run's stops and rounds to the AI-proxy wake count. */
  addProxy(r) {
    const p = this.proxy ?? { wakes: 0, blockWakes: 0, choices: 0, rounds: 0, duels: 0 };
    p.wakes += r.wakes;
    p.blockWakes += r.blockWakes;
    p.choices += r.choices;
    p.rounds += r.rounds;
    p.duels += r.duels;
    this.proxy = p;
  }

  // ---- WP-18: the welcome page, What's new, the Almanac and the notes (FC-01, 5.11) ----

  /**
   * A new save: the welcome page replaces Home's hero, three pages (Next, Next, Begin), each
   * inside the 12 px and 44 px floors. Begin saves both welcome ids as seen, the hero and the
   * Almanac link come back, and a reload shows Home without it.
   */
  async welcomeOnce() {
    const { page } = this;
    const card = this.byTestId('welcome');
    await card.waitFor({ timeout: 10_000 }).catch(() => fail('a new save did not show the welcome page on Home (FC-01, 5.11)'));
    if (await this.byTestId('whats-new').count()) fail(`a new save showed "What's new in the Bud" instead of the welcome page`);
    for (let n = 1; n <= WELCOME_PAGES; n++) {
      await page.waitForFunction((k) => document.querySelector('[data-testid="welcome"]')?.dataset.page === String(k), n, { timeout: 5_000 });
      await page.waitForTimeout(450); // its entry animation
      const bad = await surfaceProblems(page, '[data-testid="welcome"]');
      if (bad.length) fail(`welcome page ${n}: ${bad.join('; ')}`);
      await this.shot(`welcome-${n}`, { settle: 0 });
      if (n < WELCOME_PAGES) await this.tap(this.byTestId('welcome-next'));
    }
    if (!(await this.visible(this.byTestId('welcome-almanac')))) fail('the last welcome page has no Almanac link');
    await this.tap(this.byTestId('welcome-done'));
    await card.waitFor({ state: 'detached', timeout: 5_000 });
    await this.byTestId('home-pond').waitFor();
    await this.byTestId('nav-almanac').waitFor();
    const seen = await page.evaluate(() => window.__lotus.store.getState().meta.seenNotes);
    if (!WELCOME_IDS.every((id) => seen.includes(id))) fail(`after Begin the save's seen list is ${JSON.stringify(seen)}, expected both welcome ids`);
    await this.load(this.url);
    await this.byTestId('home-screen').waitFor();
    await page.waitForFunction(() => !!window.__lotus?.store);
    await page.waitForTimeout(800);
    if ((await this.byTestId('welcome').count()) || (await this.byTestId('whats-new').count())) fail('the welcome page showed again after a reload');
    log(`welcome page: ${WELCOME_PAGES} pages on a new save, Begin, saved as seen, not shown after a reload`);
  }

  /**
   * The UI duels meet real notes (Tips on, the default). The bots don't read them: each note
   * card is closed with its Got it as it appears (in the page, so no tap of the bot lands on it).
   */
  async watchNotes() {
    const closeNotes = () => {
      const start = () => {
        new MutationObserver(() => {
          const ok = document.querySelector('[data-testid="note-got-it"]:not([data-closed])');
          if (ok) {
            ok.setAttribute('data-closed', '');
            ok.click();
          }
        }).observe(document.documentElement, { childList: true, subtree: true });
      };
      if (document.documentElement) start();
      else document.addEventListener('DOMContentLoaded', start);
    };
    await this.page.addInitScript(closeNotes);
    await this.page.evaluate(closeNotes);
  }

  /** The notes the UI duels met (saved as seen). */
  async notesMetInPlay() {
    const seen = await this.page.evaluate(() => window.__lotus.store.getState().meta.seenNotes);
    const met = seen.filter((id) => NOTE_IDS.includes(id));
    if (met.length === 0) fail('the UI duels met no Almanac note (5.11 item 13: the basics show on the first duel)');
    if (!met.includes('energy')) fail(`the first duel did not show the energy note (5.11 item 13); met: ${met.join(', ')}`);
    log(`notes met in the UI duels (${met.length}): ${met.join(', ')}`);
  }

  /**
   * The Almanac (FC-01): from Home's link, from Settings' row (the Tips toggle shown beside it)
   * and as the Herbarium's third tab. Its notes section lists every note of 5.11, the ones not
   * met yet tagged so; each surface stays inside the 12 px and 44 px floors and the screen.
   */
  async almanacChecks() {
    const { page } = this;
    await page.evaluate(() => window.__lotus.store.actions.navigate('home'));
    await this.byTestId('nav-almanac').waitFor();
    await this.tap(this.byTestId('nav-almanac'));
    await this.byTestId('almanac').waitFor({ timeout: 10_000 });
    await page.waitForTimeout(500); // the sheet slides up
    let bad = await surfaceProblems(page, '.almanac-sheet');
    if (bad.length) fail(`the Almanac sheet: ${bad.join('; ')}`);
    await this.shot('almanac-home', { settle: 0 });
    await this.tap(this.byTestId('almanac-nav-notes'));
    await page.waitForTimeout(700);
    const notes = await almanacNotes(page);
    const seen = await page.evaluate(() => window.__lotus.store.getState().meta.seenNotes);
    const missing = NOTE_IDS.filter((id) => !notes[id]);
    if (missing.length) fail(`the Almanac lacks these notes: ${missing.join(', ')}`);
    const wrongTag = NOTE_IDS.filter((id) => notes[id].unmet === seen.includes(id));
    if (wrongTag.length) fail(`the Almanac's "Not met yet" tags are wrong for: ${wrongTag.join(', ')}`);
    await this.shot('almanac-notes', { settle: 0 });
    let covered = await almanacNavCovered(page);
    if (covered.length) fail(`the Almanac's chip row has cards drawn over it: ${covered.join('; ')}`);
    await this.tap(this.byTestId('sheet-close'));
    await this.byTestId('almanac').waitFor({ state: 'detached', timeout: 5_000 });

    await this.tap(this.byTestId('nav-settings'));
    await this.byTestId('settings-screen').waitFor();
    const tips = this.byTestId('setting-tips');
    if (!(await this.visible(tips))) fail('Settings does not show the Tips toggle (5.10, FC-01)');
    await this.byTestId('setting-almanac').scrollIntoViewIfNeeded();
    await this.tap(this.byTestId('setting-almanac'));
    await this.byTestId('almanac').waitFor({ timeout: 10_000 });
    await page.waitForTimeout(500);
    await this.tap(this.byTestId('sheet-close'));
    await this.byTestId('almanac').waitFor({ state: 'detached', timeout: 5_000 });

    await page.evaluate(() => window.__lotus.store.actions.navigate('codex'));
    await this.byTestId('codex-tab-almanac').waitFor();
    await this.tap(this.byTestId('codex-tab-almanac'));
    await this.byTestId('almanac').waitFor({ timeout: 10_000 });
    await page.waitForTimeout(400);
    bad = await surfaceProblems(page, '[data-testid="codex-screen"]');
    if (bad.length) fail(`the Herbarium's Almanac tab: ${bad.join('; ')}`);
    await this.shot('almanac-herbarium', { settle: 0 });
    covered = await almanacNavCovered(page);
    if (covered.length) fail(`the Herbarium's Almanac chip row has cards drawn over it: ${covered.join('; ')}`);
    await page.evaluate(() => window.__lotus.store.actions.navigate('home'));
    await this.byTestId('home-screen').waitFor();
    log(`Almanac: opens from Home, Settings (Tips shown) and the Herbarium tab; all ${NOTE_IDS.length} notes listed, ${NOTE_IDS.length - seen.filter((id) => NOTE_IDS.includes(id)).length} tagged "Not met yet"; cards scroll under the chip row`);
  }

  /**
   * A v0.3.0 save (runs played, petals banked, no notes seen) gets "What's new in the Bud" once,
   * with its Almanac link; then, with the network off, the Almanac (sheet and Herbarium tab)
   * still opens from the service worker's cache.
   */
  /**
   * P10-PROD-09: a v0.3.0 save with a run on the Moonpath. On a short screen (700 px or less)
   * What's new is a one-line banner, 8 px or more above the next foe's card, and Home fits the
   * screen with its menu; Read opens the four lines. On a tall screen the full card shows.
   */
  async whatsNewMidRun() {
    const vp = this.page.viewportSize();
    const context = await this.page.context().browser().newContext({ viewport: vp, deviceScaleFactor: 2, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
    const page = await context.newPage();
    page.setDefaultTimeout(20_000);
    const errors = [];
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text());
    });
    page.on('pageerror', (e) => errors.push(e.message));
    try {
      await page.goto(this.url, { waitUntil: 'load' });
      await page.waitForFunction(() => !!window.__lotus?.store);
      await page.evaluate(() => {
        const s = window.__lotus.store;
        s.actions.newRun(0);
        for (let i = 0; i < 100 && s.getState().run?.stage === 'draft'; i++) s.actions.draftPick(s.getState().run.draft.offer[0]);
        const meta = structuredClone(s.getState().meta);
        meta.petals = 23;
        meta.stats = { ...meta.stats, runsStarted: 3 };
        meta.seenNotes = [];
        localStorage.setItem('lotus.meta.v1', JSON.stringify(meta));
      });
      await page.waitForTimeout(400);
      await page.reload({ waitUntil: 'load' });
      await page.waitForFunction(() => !!window.__lotus?.store);
      await page.evaluate(() => window.__lotus.store.actions.navigate('home'));
      const card = page.getByTestId('whats-new');
      await card.waitFor({ timeout: 10_000 }).catch(() => fail(`a v0.3.0 save mid-run did not show "What's new in the Bud"`));
      await page.waitForTimeout(500);
      const m = await page.evaluate(() => {
        const box = (sel) => document.querySelector(sel)?.getBoundingClientRect() ?? null;
        const wn = box('[data-testid="whats-new"]');
        const band = box('.home-band');
        return {
          brief: document.querySelector('[data-testid="whats-new"]')?.dataset.brief === 'true',
          gap: wn && band ? Math.round(band.top - wn.bottom) : null,
          height: document.scrollingElement.scrollHeight,
          settings: box('[data-testid="nav-settings"]')?.bottom ?? 0,
          band: !!band,
        };
      });
      const short = vp.height <= 700;
      if (!m.band) fail(`What's new mid-run at ${vp.width}x${vp.height}: no next-foe card on Home`);
      if (m.brief !== short) fail(`What's new mid-run at ${vp.width}x${vp.height}: ${m.brief ? 'a banner' : 'the full card'} (the banner only at 700 px or less)`);
      if (m.gap !== null && m.gap < 8) fail(`What's new mid-run at ${vp.width}x${vp.height}: ${m.gap} px above the next foe's card (8 wanted)`);
      if (short && (m.height > vp.height || m.settings > vp.height)) fail(`What's new mid-run at ${vp.width}x${vp.height}: Home is ${m.height} px tall, Settings ends at ${Math.round(m.settings)} px`);
      this.shotCount += 1;
      await page.screenshot({ path: path.join(SHOTS, `${String(this.shotCount).padStart(2, '0')}-whats-new-midrun.png`) });
      if (short) {
        await page.getByTestId('whats-new-read').tap();
        await page.waitForTimeout(400);
        const lines = await card.locator('li').count();
        if (lines !== 4) fail(`What's new's Read opened ${lines} lines, expected 4`);
      }
      await page.getByTestId('welcome-done').tap();
      await page.waitForTimeout(300);
      if (await page.getByTestId('whats-new').count()) fail(`What's new mid-run stayed after Got it`);
      const h = await page.evaluate(() => document.scrollingElement.scrollHeight);
      if (short && h > vp.height) fail(`the mid-run Home is ${h} px tall at ${vp.width}x${vp.height} (fits the screen wanted)`);
      if (errors.length) fail(`What's new mid-run: console errors: ${errors.join(' | ')}`);
      log(`What's new mid-run at ${vp.width}x${vp.height}: ${m.brief ? 'a banner' : 'the full card'}, ${m.gap} px above the next foe; Home ${m.height} px, then ${h} px after Got it`);
    } finally {
      await context.close();
    }
  }

  /**
   * R2: the Welcome chunk fails to load (offline, or a deploy removed it). Home shows without
   * the page and leaving Home must not save it as seen, so it shows once it can load. The
   * service worker is blocked here, so the failed request really reaches the network. The next
   * launch is a new tab in the same profile (a reload of the routed tab was aborted once).
   */
  async welcomeChunkFails() {
    const vp = this.page.viewportSize();
    const context = await this.page.context().browser().newContext({ viewport: vp, deviceScaleFactor: 2, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
    let page = await context.newPage();
    page.setDefaultTimeout(20_000);
    try {
      let aborted = 0;
      await page.route(/\/assets\/Welcome-[^/]*\.js$/, (route) => {
        aborted += 1;
        return route.abort();
      });
      await page.goto(this.url, { waitUntil: 'load' });
      await page.getByTestId('home-screen').waitFor();
      await page.waitForFunction(() => !!window.__lotus?.store);
      await page.waitForTimeout(800);
      if (!aborted) fail('the welcome check never asked for the Welcome chunk');
      if (await page.getByTestId('welcome').count()) fail('the welcome page showed with its chunk missing');
      await page.evaluate(() => window.__lotus.store.actions.navigate('settings'));
      await page.getByTestId('settings-screen').waitFor();
      await page.evaluate(() => window.__lotus.store.actions.navigate('home'));
      await page.getByTestId('home-screen').waitFor();
      const seen = await page.evaluate(() => window.__lotus.store.getState().meta.seenNotes);
      if (WELCOME_IDS.some((id) => seen.includes(id))) fail(`the welcome page never showed (chunk missing) but was saved as seen: ${JSON.stringify(seen)}`);
      await page.close();
      page = await context.newPage();
      page.setDefaultTimeout(20_000);
      await page.goto(this.url, { waitUntil: 'load' });
      await page.getByTestId('welcome').waitFor({ timeout: 10_000 }).catch(() => fail('the welcome page did not show on the launch after its chunk failed'));
      log(`welcome page: with its chunk missing Home shows without it, it is not saved as seen, and it shows on the next launch`);
    } finally {
      await context.close();
    }
  }

  async whatsNewAndOffline() {
    const vp = this.page.viewportSize();
    const context = await this.page.context().browser().newContext({ viewport: vp, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
    const page = await context.newPage();
    page.setDefaultTimeout(20_000);
    const errors = [];
    page.on('console', (m) => {
      if (m.type() === 'error' && !/ERR_INTERNET_DISCONNECTED|Failed to fetch|net::ERR/.test(m.text())) errors.push(m.text());
    });
    page.on('pageerror', (e) => errors.push(e.message));
    const shot = async (name) => {
      this.shotCount += 1;
      await page.screenshot({ path: path.join(SHOTS, `${String(this.shotCount).padStart(2, '0')}-${name}.png`) });
    };
    try {
      await page.goto(this.url, { waitUntil: 'load' });
      await page.getByTestId('home-screen').waitFor();
      await page.waitForFunction(() => !!window.__lotus?.store);
      await page.evaluate(() => {
        const meta = structuredClone(window.__lotus.store.getState().meta);
        meta.petals = 23;
        meta.stats = { ...meta.stats, runsStarted: 3 };
        meta.seenNotes = [];
        localStorage.setItem('lotus.meta.v1', JSON.stringify(meta));
      });
      await page.reload({ waitUntil: 'load' });
      const card = page.getByTestId('whats-new');
      await card.waitFor({ timeout: 10_000 }).catch(() => fail(`a v0.3.0 save did not show "What's new in the Bud"`));
      if (await page.getByTestId('welcome').count()) fail('a v0.3.0 save showed the new-player welcome');
      const lines = await card.locator('li').count();
      if (lines !== 4) fail(`"What's new in the Bud" has ${lines} lines, expected 4 (5.11)`);
      await page.waitForTimeout(450);
      const bad = await surfaceProblems(page, '[data-testid="whats-new"]');
      if (bad.length) fail(`What's new: ${bad.join('; ')}`);
      await shot('whats-new');
      await page.getByTestId('welcome-almanac').tap();
      await page.getByTestId('almanac').waitFor({ timeout: 10_000 });
      await page.waitForTimeout(600);
      const atStart = await page.evaluate(() => {
        const sec = document.getElementById('almanac-start')?.getBoundingClientRect();
        return !!sec && sec.top < innerHeight && sec.bottom > 0;
      });
      if (!atStart) fail(`What's new's Almanac link did not open the Almanac at First steps`);
      await page.getByTestId('sheet-close').tap();
      const seen = await page.evaluate(() => window.__lotus.store.getState().meta.seenNotes);
      if (!WELCOME_IDS.every((id) => seen.includes(id))) fail(`after What's new the seen list is ${JSON.stringify(seen)}`);
      await page.reload({ waitUntil: 'load' });
      await page.getByTestId('home-screen').waitFor();
      await page.waitForTimeout(800);
      if ((await page.getByTestId('whats-new').count()) || (await page.getByTestId('welcome').count())) fail(`"What's new" showed again after a reload`);
      log(`What's new in the Bud: shown once to a v0.3.0 save (4 lines), its link opens the Almanac at First steps`);

      // Offline: the service worker controls the page, then the network goes away.
      await page.evaluate(async () => {
        await Promise.race([navigator.serviceWorker.ready, new Promise((r) => setTimeout(r, 10_000))]);
      });
      if (!(await page.evaluate(() => !!navigator.serviceWorker.controller))) {
        await page.reload({ waitUntil: 'load' });
        await page.getByTestId('home-screen').waitFor();
      }
      if (!(await page.evaluate(() => !!navigator.serviceWorker.controller))) fail('the service worker does not control the page (offline Almanac check)');
      await context.setOffline(true);
      await page.reload({ waitUntil: 'load' });
      await page.getByTestId('home-screen').waitFor();
      await page.getByTestId('nav-almanac').tap();
      await page.getByTestId('almanac').waitFor({ timeout: 10_000 }).catch(() => fail('offline, the Almanac did not open from Home'));
      // Sections mount a few frames apart (P10-PROD-04), so wait for the notes section.
      await page.getByTestId('almanac-note-energy').waitFor({ state: 'attached', timeout: 5_000 }).catch(() => fail('offline, the Almanac shows no notes'));
      await page.waitForTimeout(500);
      await shot('almanac-offline');
      await page.getByTestId('sheet-close').tap();
      await page.evaluate(() => window.__lotus.store.actions.navigate('codex'));
      await page.getByTestId('codex-tab-almanac').tap();
      await page.getByTestId('almanac').waitFor({ timeout: 10_000 }).catch(() => fail(`offline, the Herbarium's Almanac tab did not open`));
      if (await page.getByTestId('screen-load-failed').count()) fail('offline, a screen failed to load');
      await context.setOffline(false);
      log('Almanac offline: opens from Home and as the Herbarium tab with the network off');
      if (errors.length) fail(`What's new / offline Almanac page errors:\n  ${errors.join('\n  ')}`);
    } finally {
      await context.close();
    }
  }

  /** The notes tour (NotesTour) on the smoke build, at this session's viewport. */
  async notesTour() {
    if (process.env.SMOKE_NOTES === '0') {
      log('notes tour skipped (SMOKE_NOTES=0)');
      return;
    }
    if (process.env.SMOKE_ONLY === 'run' || !fs.existsSync(path.join(SMOKE_DIST, 'index.html'))) buildSmokeDist();
    const port = await freePort();
    const child = startPreview(port, SMOKE_DIST);
    try {
      const url = `http://127.0.0.1:${port}/`;
      await waitForHttp(url, 20_000);
      const vp = this.page.viewportSize();
      const context = await this.page.context().browser().newContext({ viewport: vp, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
      const page = await context.newPage();
      page.setDefaultTimeout(20_000);
      const tour = new NotesTour(page, url, [vp.width, vp.height]);
      try {
        await tour.run();
      } catch (err) {
        await tour.failureReport();
        throw err;
      } finally {
        await context.close();
      }
    } finally {
      stopPreview(child);
    }
  }
}

// ---------------------------------------------------------------------------
// WP-18: the notes tour (plan 5.11) on the smoke build
// ---------------------------------------------------------------------------

/** The notes of plan 5.11, in the Almanac's order (src/ui/duel/copy.ts NOTE_IDS; the tour checks they match). */
const NOTE_IDS = [
  'energy',
  'attack',
  'block',
  'fallen',
  'bud',
  'windsown',
  'handsown',
  'spur',
  'arrived',
  'tailwind',
  'nip',
  'drop',
  'offering',
  'thicket',
  'rake',
  'brink',
  'tillDawn',
  'ability',
  'order',
  'both',
  'stake',
  'resumeSay',
];
/** The welcome page's and What's new's seen ids (src/ui/almanac/welcomeKind.ts). */
const WELCOME_IDS = ['welcome', 'whatsNew'];
const WELCOME_PAGES = 3;

/** The smoke build, made here when this session runs alone (`SMOKE_ONLY=run`) or it is missing. */
function buildSmokeDist() {
  log('building the smoke build for the notes tour');
  const res = spawnSync(process.execPath, [VITE_BIN, 'build', '--mode', 'smoke', '--outDir', SMOKE_DIST, '--emptyOutDir', '--logLevel', 'warn'], {
    cwd: ROOT,
    stdio: ['ignore', 'inherit', 'inherit'],
    env: { ...process.env, FORCE_COLOR: '0' },
  });
  if (res.status !== 0) fail(`the smoke build failed (exit ${res.status})`);
}

/**
 * A WP-18 surface's floor problems: shown text under 12 px (card faces keep their own floor,
 * LR-12), a control under 44 px either way, anything past the screen's sides (outside a
 * sideways scroller such as the Almanac's chip row).
 */
async function surfaceProblems(page, selector) {
  return page.evaluate((sel) => {
    const root = document.querySelector(sel);
    if (!root) return [`${sel} is not on screen`];
    const out = [];
    const shown = (el) => {
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) === 0) return false;
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0;
    };
    const inScroller = (el) => {
      for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
        const ox = getComputedStyle(p).overflowX;
        if ((ox === 'auto' || ox === 'scroll') && p.scrollWidth > p.clientWidth) return true;
      }
      return false;
    };
    const name = (el) => el.dataset.testid ?? (typeof el.className === 'string' ? el.className.split(' ')[0] : el.tagName.toLowerCase());
    for (const el of [root, ...root.querySelectorAll('*')]) {
      if (el.closest('.card, .sr-only') || !shown(el)) continue;
      const own = [...el.childNodes]
        .filter((n) => n.nodeType === 3)
        .map((n) => n.textContent)
        .join('')
        .trim();
      if (/[\p{L}\p{N}]/u.test(own) && !el.closest('[aria-hidden="true"]')) {
        const px = parseFloat(getComputedStyle(el).fontSize);
        if (px < 11.95) out.push(`"${own.slice(0, 30)}" is ${px} px (12 px floor)`);
      }
      const r = el.getBoundingClientRect();
      if (el.matches('button, a[href], [role="button"], [role="tab"], input, select') && (r.width < 43.5 || r.height < 43.5)) {
        out.push(`${name(el)} is ${Math.round(r.width)}×${Math.round(r.height)} px (44 px targets)`);
      }
      if ((r.right > innerWidth + 0.5 || r.left < -0.5) && !inScroller(el)) out.push(`${name(el)} runs past the screen (${Math.round(r.left)}..${Math.round(r.right)})`);
    }
    return [...new Set(out)].slice(0, 12);
  }, selector);
}

/**
 * Scrolls the keyword cards under the Almanac's sticky chip row and reports any spot in the
 * row where something else is on top (R2: a card's badges and frame corners drew over it).
 */
async function almanacNavCovered(page) {
  await page.waitForFunction(() => document.getElementById('almanac-keywords'), null, { timeout: 10_000 });
  await page.evaluate(() => document.getElementById('almanac-keywords').scrollIntoView({ block: 'start' }));
  await page.waitForFunction(() => document.querySelectorAll('[data-section="keywords"] .almanac-card > *').length >= 3, null, { timeout: 10_000 });
  return page.evaluate(async () => {
    const nav = document.querySelector('.almanac-nav');
    if (!nav) return ['no chip row'];
    let scroller = nav.parentElement;
    while (scroller && !(scroller.scrollHeight > scroller.clientHeight && /auto|scroll/.test(getComputedStyle(scroller).overflowY))) scroller = scroller.parentElement;
    if (!scroller) return ['no scrolling box'];
    const before = scroller.scrollTop;
    const out = [];
    for (const card of [...document.querySelectorAll('[data-section="keywords"] .almanac-card')].slice(0, 3)) {
      for (const f of [0.15, 0.5, 0.85]) {
        const c = card.getBoundingClientRect();
        scroller.scrollTop += c.top - (nav.getBoundingClientRect().bottom - c.height * f);
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
        const r = nav.getBoundingClientRect();
        for (let y = r.top + 2; y < r.bottom - 2; y += 6) {
          for (let x = Math.max(r.left, 0) + 2; x < Math.min(r.right, innerWidth) - 2; x += 6) {
            const el = document.elementFromPoint(x, y);
            if (el && !el.closest('.almanac-nav')) out.push(`${el.getAttribute('class') || el.tagName} at ${Math.round(x)},${Math.round(y)}`);
          }
        }
      }
    }
    scroller.scrollTop = before;
    return [...new Set(out)].slice(0, 6);
  });
}

/** The Almanac's note entries on screen: id → { unmet } (the "Not met yet" tag). */
async function almanacNotes(page) {
  return page.evaluate(() =>
    Object.fromEntries(
      [...document.querySelectorAll('[data-testid^="almanac-note-"]')].map((el) => [el.getAttribute('data-note'), { unmet: !!el.querySelector('.almanac-tag') }]),
    ),
  );
}

/**
 * The notes tour (plan 5.11; WP-18's acceptance): on the smoke build, with notes turned on
 * (`window.__lotusNotes`), each note gets a scene of its own built from the duel fixtures
 * (`window.__lotusDev`). Before it, every other note is marked seen, so the card that shows
 * must be this one. It is read and closed with a real tap on Got it, is then saved as seen,
 * and does not come back. Then: with every note seen, replayed scenes show none; with Tips off
 * and every note new, none shows; with Tips on again the energy note shows, and its Read more
 * opens the Almanac at it; the Almanac lists every note.
 */
class NotesTour extends Scenes {
  constructor(page, url, viewport) {
    super(page, url, viewport);
    this.shotPrefix = `notes-${viewport[0]}-`;
    this.tag = `notes ${viewport.join('x')}`;
  }

  async run() {
    const { page } = this;
    await page.goto(this.url, { waitUntil: 'load' });
    await page.waitForFunction(() => !!window.__lotusDev && !!window.__lotusNotes && !!window.__lotus?.store, null, { timeout: 20_000 });
    const ids = await page.evaluate(() => [...window.__lotusNotes.ids]);
    if (JSON.stringify(ids) !== JSON.stringify(NOTE_IDS)) fail(`${this.tag}: the app's note ids ${JSON.stringify(ids)} differ from the smoke list`);
    await page.evaluate(() => {
      window.__lotus.store.actions.setSettings({ fastAnimations: true, autoEnd: false, tips: true, wake: 'light' });
      window.__lotusNotes.enable(true);
    });
    await this.watchNoteOpen();
    log(`notes tour at ${this.tag}`);
    const t0 = Date.now();
    for (const id of NOTE_IDS) {
      await this.isolate(id);
      await this[`scene_${id}`]();
      await this.expectNote(id);
      await this.afterScene();
    }
    const shown = await page.evaluate(() => window.__lotusNotes.shown());
    const saved = await page.evaluate(() => window.__lotusNotes.saved());
    const unsaved = NOTE_IDS.filter((id) => !saved.includes(id));
    if (unsaved.length) fail(`${this.tag}: notes not saved as seen after the tour: ${unsaved.join(', ')}`);
    log(`  ${this.tag}: all ${NOTE_IDS.length} notes fired once, each in its scene, read and closed with Got it (${((Date.now() - t0) / 1000).toFixed(0)} s); last shown: ${shown.join(', ')}`);

    // Once: with every note seen, the same moments show nothing.
    await this.replayNone('with every note seen');

    // The Almanac lists every note, none still "Not met yet".
    await this.almanacFromHome((notes) => {
      const tagged = NOTE_IDS.filter((id) => notes[id]?.unmet);
      if (tagged.length) fail(`${this.tag}: after the tour the Almanac still tags as not met: ${tagged.join(', ')}`);
    });
    await this.entryLink();

    // Tips off: every note new again, and none shows. Tips go off first: the layer looks for a
    // note on every store change, so the other order could show one in between.
    await page.evaluate((w) => {
      window.__lotus.store.actions.setSettings({ tips: false });
      window.__lotusNotes.setSeen(w);
    }, WELCOME_IDS);
    await this.replayNone('with Tips off');
    const afterOff = await page.evaluate(() => window.__lotusNotes.saved());
    if (afterOff.some((id) => NOTE_IDS.includes(id))) fail(`${this.tag}: with Tips off some notes were still saved as seen: ${afterOff.join(', ')}`);

    // Tips on (in your main phase) from the duel menu, without leaving the duel (5.10, PLAY-03):
    // no note while the menu is up; once it closes, the first note shows; Read more opens the
    // Almanac at it.
    await this.loadScene('endTurnArm');
    await this.settle();
    await page.evaluate(() => (window.__noteOpen = null));
    await this.tap(this.byTestId('duel-menu'));
    const tipsRow = this.byTestId('menu-tips');
    await tipsRow.waitFor({ state: 'attached', timeout: 5_000 }).catch(() => fail(`${this.tag}: the duel menu has no Tips switch (5.10)`));
    if (await tipsRow.isChecked()) fail(`${this.tag}: the duel menu's Tips switch is on while Tips are off`);
    const menuBad = await surfaceProblems(page, '.duel-menu');
    if (menuBad.length) fail(`${this.tag}: the duel menu: ${menuBad.join('; ')}`);
    await this.tap(page.locator('label:has([data-testid="menu-tips"])'));
    await page.waitForFunction(() => window.__lotus.store.getState().meta.settings.tips === true, null, { timeout: 5_000 }).catch(() => fail(`${this.tag}: the duel menu's Tips switch did not turn Tips on`));
    await page.waitForTimeout(800);
    if (await page.evaluate(() => window.__noteOpen)) fail(`${this.tag}: a note opened over the duel menu`);
    await this.shot('menu-tips', { settle: 0 });
    await this.tap(this.byTestId('sheet-close'));
    const card = this.byTestId('note-card');
    await card.waitFor({ timeout: 15_000 }).catch(() => fail(`${this.tag}: with Tips on again no note showed`));
    const first = await card.getAttribute('data-note');
    if (first !== 'energy') fail(`${this.tag}: the first note of a duel is "${first}", expected energy`);
    await page.waitForTimeout(400);
    await this.tap(this.byTestId('note-more'));
    await this.byTestId('almanac').waitFor({ timeout: 10_000 });
    await page.waitForTimeout(700);
    const at = await page.evaluate(() => {
      const el = document.querySelector('[data-testid="almanac-note-energy"]');
      const r = el?.getBoundingClientRect();
      return r ? { top: Math.round(r.top), bottom: Math.round(r.bottom), vh: innerHeight, target: el.classList.contains('is-target') } : null;
    });
    if (!at || at.top < 0 || at.top > at.vh - 40) fail(`${this.tag}: Read more did not open the Almanac at the energy note (${JSON.stringify(at)})`);
    await this.shot('read-more');
    await this.tap(this.byTestId('sheet-close'));
    await this.byTestId('almanac').waitFor({ state: 'detached', timeout: 5_000 });
    if (await card.count()) fail(`${this.tag}: the note card is still up after Read more`);
    const seenNow = await page.evaluate(() => window.__lotusNotes.saved());
    if (!seenNow.includes('energy')) fail(`${this.tag}: the note read through Read more was not saved as seen`);
    log(`  ${this.tag}: none shown again with every note seen, none with Tips off; with Tips on the energy note shows and Read more opens the Almanac at it`);
    await this.ringUnderNote();
    this.checkErrors();
  }

  /**
   * FC-11 with 5.11 (P10-ALM-01): with Auto-end on (the default), a note that shows when nothing
   * is left to do stops the ring. The turn never ends behind the card, and closing it doesn't
   * start the ring again in that step: the player ends the turn.
   */
  async ringUnderNote() {
    const { page } = this;
    await this.isolate('bud');
    await page.evaluate(() => window.__lotus.store.actions.setSettings({ autoEnd: true }));
    await this.loadScene('endTurnArm');
    await this.cast('mistveil_swan');
    const card = this.byTestId('note-card');
    await card.waitFor({ timeout: 15_000 }).catch(() => fail(`${this.tag}: with Auto-end on, the bud note never showed`));
    const at = async () =>
      page.evaluate(() => {
        const d = window.__lotusDev.getDuel();
        return { turn: d.turn, phase: d.phase, active: d.active, ring: !!document.querySelector('.auto-end-ring') };
      });
    const a = await at();
    await page.waitForTimeout(2_000);
    const b = await at();
    if (a.turn !== b.turn || a.phase !== b.phase || a.active !== b.active) fail(`${this.tag}: the auto-end ring ended the turn behind the note (${JSON.stringify(a)} -> ${JSON.stringify(b)})`);
    if (b.ring) fail(`${this.tag}: the auto-end ring runs under the note card`);
    if (!(await card.count())) fail(`${this.tag}: the note card closed on its own`);
    await this.shot('ring-under-note', { settle: 0 });
    await this.tap(this.byTestId('note-got-it'));
    await card.waitFor({ state: 'detached', timeout: 5_000 });
    await page.waitForTimeout(1_800);
    const c = await at();
    if (c.turn !== a.turn || c.phase !== a.phase || c.active !== a.active || c.ring) fail(`${this.tag}: after Got it the ring ended the turn on its own (${JSON.stringify(a)} -> ${JSON.stringify(c)})`);
    await page.evaluate(() => window.__lotus.store.actions.setSettings({ autoEnd: false }));
    log(`  ${this.tag}: Auto-end on: the note stops the ring (turn ${a.turn} ${a.phase} held 2 s under it, and after Got it)`);
  }

  // ---- helpers ---------------------------------------------------------------

  /** Every note but `id` seen (and both welcome pages), so the only note that can show is `id`. */
  async isolate(id) {
    await this.page.evaluate(([keep, all, w]) => window.__lotusNotes.setSeen([...w, ...all.filter((x) => x !== keep)]), [id, NOTE_IDS, WELCOME_IDS]);
    await this.page.evaluate(() => (window.__noteOpen = null));
  }

  /**
   * PLAY-01: records the board as it is when a note card first appears (`window.__noteOpen`).
   * A note waits until the board shows the store's duel and has played it: before, a note
   * opened on the last state's "settled" and covered the cast or ability it was about.
   */
  async watchNoteOpen() {
    await this.page.evaluate(() => {
      window.__noteOpen = null;
      window.__noteOpenWatch?.disconnect();
      window.__noteOpenWatch = new MutationObserver(() => {
        const el = document.querySelector('[data-testid="note-card"]');
        if (!el || window.__noteOpen) return;
        const b = document.querySelector('[data-testid="duel-screen"]');
        window.__noteOpen = {
          note: el.getAttribute('data-note'),
          settled: b?.getAttribute('data-settled') ?? null,
          staged: b?.hasAttribute('data-staged') ?? false,
        };
      });
      window.__noteOpenWatch.observe(document.body, { childList: true, subtree: true });
    });
  }

  async afterScene() {
    if (await this.byTestId('preview-close').count()) await this.tap(this.byTestId('preview-close'));
    await this.page.evaluate(() => {
      const a = window.__lotus.store.actions;
      a.setSettings({ wake: 'light' });
      a.resetStops?.();
    });
  }

  /** A fixture by name, or a fixture changed by `edit` (a function run on a copy in the page). */
  async loadScene(name, opts = {}, edit = null) {
    const { page } = this;
    await this.settle();
    if (await this.byTestId('note-card').count()) fail(`${this.tag}: a note card was still up before the ${name} scene`);
    await page.evaluate(
      ([n, o, src]) => {
        const D = window.__lotusDev;
        const d = D.loadFixture(n, o);
        if (src) {
          const copy = structuredClone(d);
          // eslint-disable-next-line no-new-func
          new Function('d', src)(copy);
          D.loadFixture(copy, o);
        }
      },
      [name, opts, edit],
    );
    await this.byTestId('duel-screen').waitFor();
    await page.waitForFunction(() => {
      const root = document.querySelector('[data-testid="duel-screen"]');
      return root && root.getAttribute('data-phase') !== 'mulligan' && !document.querySelector('.duel-missing');
    });
  }

  /** A store action for the player (the same path as a tap); false when the game refuses it. */
  async act(action) {
    return this.page.evaluate((a) => !!window.__lotus.store.actions.duelAction(a), action);
  }

  async uid(side, zone, defId) {
    const d = await this.duel();
    const card = d.players[side][zone].find((c) => c.defId === defId);
    if (!card) fail(`${this.tag}: no ${defId} in ${side}'s ${zone}`);
    return card.uid;
  }

  async cast(defId, target) {
    const uid = await this.uid('player', 'hand', defId);
    if (!(await this.act({ type: 'cast', player: 'player', uid, ...(target ? { target } : {}) }))) fail(`${this.tag}: could not cast ${defId}`);
  }

  async release() {
    await this.page.evaluate(() => window.__lotusDev.holdEnemy(false));
  }

  /**
   * Pass (as the player) whenever you hold the say, until `until` (a named check, below) holds.
   * A note card may be up meanwhile: store actions don't go through it.
   */
  async passUntil(until, what, timeout = 25_000) {
    const end = Date.now() + timeout;
    for (;;) {
      const r = await this.page.evaluate((k) => {
        const L = window.__lotus;
        const d = window.__lotusDev.getDuel();
        if (!d) return 'gone';
        const fallen = (side, id) => d.players[side].graveyard.some((c) => c.defId === id);
        const checks = {
          fallen: () => d.bud.length === 0 && d.players.player.graveyard.length + d.players.enemy.graveyard.length > 0,
          nipped: () => d.bud.length === 0 && fallen('enemy', 'bd_lost_among_the_reeds'),
          dropped: () => d.bud.length === 0 && fallen('player', 'ec_sh_blackpetal_kiss'),
          stake: () => d.choices[0]?.kind === 'stake',
          dawnSay: () => d.active === 'player' && d.resume === 'draw' && d.priority === 'player' && d.bud.length > 0,
          bothFell: () => fallen('player', 'duskwing_bat') && fallen('enemy', 'fuseling'),
          budEmpty: () => d.bud.length === 0,
        };
        if (checks[k]()) return 'done';
        if (d.winner) return 'over';
        if (d.choices.length === 0 && d.priority === 'player' && L.engine.whoMustAct(d) === 'player') return 'say';
        return 'wait';
      }, until);
      if (r === 'done') return;
      if (r === 'gone' || r === 'over' || Date.now() > end) {
        const d = await this.duel();
        fail(`${this.tag}: waiting for ${what}: ${r} (turn ${d?.turn}, ${d?.phase}, active ${d?.active}, say ${d?.priority}, Bud ${d?.bud?.length})`);
      }
      if (r === 'say') await this.act({ type: 'pass', player: 'player' });
      await this.page.waitForTimeout(r === 'say' ? 120 : 150);
    }
  }

  /** Wait for your say on the enemy's turn (Slip in). */
  async wokenOnTheirTurn() {
    await this.waitDuel(
      () => {
        const d = window.__lotusDev.getDuel();
        return d.active === 'enemy' && d.priority === 'player';
      },
      null,
      20_000,
      'your say on his turn',
    );
  }

  /**
   * The note for `id` shows (and no other), inside the floors; Got it (a real tap) closes it,
   * it is saved as seen, and it doesn't come back while its moment lasts.
   */
  async expectNote(id, timeout = 25_000) {
    const { page } = this;
    const card = this.byTestId('note-card');
    try {
      await card.waitFor({ timeout });
    } catch {
      const d = await this.duel();
      fail(
        `${this.tag}: the "${id}" note never showed (turn ${d?.turn}, ${d?.phase}, active ${d?.active}, say ${d?.priority}, ` +
          `Bud ${d?.bud?.length}, choices ${d?.choices?.length}; shown so far ${JSON.stringify(await page.evaluate(() => window.__lotusNotes.shown()))})`,
      );
    }
    const got = await card.getAttribute('data-note');
    if (got !== id) fail(`${this.tag}: the ${id} scene showed the "${got}" note`);
    const opened = await page.evaluate(() => window.__noteOpen);
    if (!opened || opened.settled !== 'true' || opened.staged)
      fail(`${this.tag}: the "${id}" note opened before the board had played the moment (PLAY-01): ${JSON.stringify(opened)}`);
    await page.waitForTimeout(450); // the card's entry
    const bad = await surfaceProblems(page, '.note-card');
    if (bad.length) fail(`${this.tag}: the "${id}" note card: ${bad.join('; ')}`);
    const title = (await page.locator('.note-title').innerText()).trim();
    const line = (await page.locator('.note-line').innerText()).trim();
    if (!title || line.length < 12) fail(`${this.tag}: the "${id}" note has no title or line ("${title}", "${line}")`);
    await this.shot(id, { settle: 0 });
    await this.tap(this.byTestId('note-got-it'));
    await card.waitFor({ state: 'detached', timeout: 5_000 });
    if (!(await page.evaluate((i) => window.__lotusNotes.saved().includes(i), id))) fail(`${this.tag}: the "${id}" note was not saved as seen`);
    await page.waitForTimeout(1_200);
    if (await card.count()) fail(`${this.tag}: after Got it a note showed again ("${await card.getAttribute('data-note')}")`);
  }

  /** Scenes that would show notes, replayed: no note card may appear. */
  async replayNone(what) {
    const { page } = this;
    await page.evaluate(() => {
      window.__noteAppeared = null;
      window.__noteWatch?.disconnect();
      window.__noteWatch = new MutationObserver(() => {
        const el = document.querySelector('[data-testid="note-card"]');
        if (el && !window.__noteAppeared) window.__noteAppeared = el.getAttribute('data-note');
      });
      window.__noteWatch.observe(document.body, { childList: true, subtree: true });
    });
    const quiet = async (scene) => {
      await page.waitForTimeout(1_500);
      const n = await page.evaluate(() => window.__noteAppeared);
      if (n) fail(`${this.tag}: ${what}, the ${scene} scene showed the "${n}" note`);
    };
    await this.loadScene('endTurnArm');
    await quiet('main phase');
    await this.scene_fallen();
    await quiet('cast and unfurl');
    await this.scene_block();
    await quiet('block');
    await this.scene_order();
    await this.waitDuel(() => window.__lotusDev.getDuel().choices[0]?.kind === 'order', null, 20_000, 'the order sheet');
    await quiet('order sheet');
    await this.afterScene();
    await this.scene_resumeSay();
    await quiet('Dawn say');
    await this.afterScene();
    await page.evaluate(() => window.__noteWatch?.disconnect());
    log(`  ${this.tag}: ${what}, no note in 5 replayed scenes`);
  }

  /** Home's Almanac link, its notes section; `check` gets the note entries. */
  async almanacFromHome(check) {
    const { page } = this;
    await page.evaluate(() => window.__lotus.store.actions.navigate('home'));
    await this.byTestId('nav-almanac').waitFor();
    await this.tap(this.byTestId('nav-almanac'));
    await this.byTestId('almanac').waitFor({ timeout: 10_000 });
    await page.waitForTimeout(500);
    await this.tap(this.byTestId('almanac-nav-notes'));
    await page.waitForTimeout(700);
    const notes = await almanacNotes(page);
    const missing = NOTE_IDS.filter((id) => !notes[id]);
    if (missing.length) fail(`${this.tag}: the Almanac lacks these notes: ${missing.join(', ')}`);
    check(notes);
    await this.shot('almanac-notes');
    await this.tap(this.byTestId('sheet-close'));
    await this.byTestId('almanac').waitFor({ state: 'detached', timeout: 5_000 });
    await page.evaluate(() => window.__lotus.store.actions.navigate('run'));
    log(`  ${this.tag}: every note readable again in the Almanac (Home → Almanac → Notes)`);
  }

  /** A link straight to one entry (LR-19's pips line links to "Costs and pips"). */
  async entryLink() {
    const { page } = this;
    await page.evaluate(() => window.__lotusNotes.open({ section: 'cards', entry: 'pips' }));
    await this.byTestId('almanac').waitFor({ timeout: 10_000 });
    await page.waitForTimeout(700);
    const at = await page.evaluate(() => {
      const r = document.getElementById('almanac-cards-pips')?.getBoundingClientRect();
      return r ? { top: Math.round(r.top), vh: innerHeight } : null;
    });
    if (!at || at.top < 0 || at.top > at.vh / 2) fail(`${this.tag}: a link to the pips entry did not open the Almanac at it (${JSON.stringify(at)})`);
    await this.tap(this.byTestId('sheet-close'));
    await this.byTestId('almanac').waitFor({ state: 'detached', timeout: 5_000 });
    log(`  ${this.tag}: a link opens the Almanac at "Costs and pips" (LR-19)`);
  }

  // ---- one scene per note (5.11's numbers) -------------------------------------

  /** 13: your main phase, energy to spend. */
  async scene_energy() {
    await this.loadScene('endTurnArm');
  }

  /** 13: your main phase with spirits ready to attack. */
  async scene_attack() {
    await this.loadScene('rustleConfirm');
  }

  /** 13 and LR-22: he attacks; you choose blocks. */
  async scene_block() {
    await this.loadScene('block', { hold: true });
    await this.enemyAttacks();
  }

  /** 13: a card goes to a Fallen pile (your Cinder Arrow, after it unfurls). */
  async scene_fallen() {
    await this.loadScene('bud', { hold: true });
    await this.cast('cinder_arrow', { kind: 'player', player: 'enemy' });
    await this.release();
    await this.passUntil('fallen', 'the Arrow in the Fallen pile');
  }

  /** 1: something is budding (your Cinder Arrow). */
  async scene_bud() {
    await this.loadScene('bud', { hold: true });
    await this.cast('cinder_arrow', { kind: 'player', player: 'enemy' });
    await this.release();
  }

  /** 2: a Windsown card in your hand (Tea-Leaf Augury). */
  async scene_windsown() {
    await this.loadScene('bud');
  }

  /**
   * 3: a Handsown card refused outside your main phase (woken on his turn, you tap a Swan). The
   * tap path, the phone's main gesture: the preview shows the reason with Play disabled and no
   * toast, and the note still fires (P10-ALM-02).
   */
  async scene_handsown() {
    const { page } = this;
    await this.loadScene('slipIn', { hold: true }, `d.players.player.hand.push({ uid: 'note-swan', defId: 'mistveil_swan', owner: 'player' });`);
    await page.evaluate(() => window.__lotus.store.actions.slipIn(true));
    await this.release();
    await this.wokenOnTheirTurn();
    await this.settle();
    await this.tap(page.locator('[data-testid="hand-card"][data-uid="note-swan"]'));
    await this.byTestId('preview-reason').waitFor({ timeout: 5_000 }).catch(() => fail(`${this.tag}: the Swan's preview shows no reason on his turn`));
    if (!(await this.byTestId('play-card').isDisabled())) fail(`${this.tag}: Play is enabled for a Handsown Swan on his turn`);
    const toast = await page.evaluate(() => window.__lotus.store.getState().toast);
    if (toast) fail(`${this.tag}: the Handsown tap raised a toast ("${toast}"): the scene must test the preview path`);
  }

  /** 6: a Spur you can use now. */
  async scene_spur() {
    await this.loadScene('spur');
  }

  /** FC-20: a spirit that just arrived. */
  async scene_arrived() {
    await this.loadScene('readability');
  }

  /** 10: the Tailwind chip (his turn, Ember Flick in hand, woken by Slip in). */
  async scene_tailwind() {
    await this.loadScene('slipIn', { hold: true });
    await this.page.evaluate(() => window.__lotus.store.actions.slipIn(true));
    await this.release();
    await this.wokenOnTheirTurn();
  }

  /** 8: a Nip (he nips your Cinder Arrow with Lost Among the Reeds). */
  async scene_nip() {
    await this.loadScene('bud', { hold: true });
    await this.page.evaluate(() =>
      window.__lotusDev.enemyAction((s) => {
        const top = s.bud[s.bud.length - 1];
        const nip = s.players.enemy.hand.find((c) => c.defId === 'bd_lost_among_the_reeds');
        return top && nip ? { type: 'cast', player: 'enemy', uid: nip.uid, target: { kind: 'bud', id: top.id } } : null;
      }),
    );
    await this.release();
    await this.cast('cinder_arrow', { kind: 'player', player: 'enemy' });
    await this.passUntil('nipped', 'the Nip');
  }

  /** 7: a drop (your Blackpetal Kiss loses its target to his Receding Wave). */
  async scene_drop() {
    await this.loadScene('tourDrop', { hold: true });
    const swan = await this.uid('enemy', 'spirits', 'mistveil_swan');
    await this.page.evaluate((target) => {
      window.__lotusDev.enemyAction((s) => {
        const wave = s.players.enemy.hand.find((c) => c.defId === 'receding_wave');
        return wave && s.bud.length === 1 ? { type: 'cast', player: 'enemy', uid: wave.uid, target: { kind: 'spirit', uid: target } } : null;
      });
    }, swan);
    await this.release();
    await this.cast('ec_sh_blackpetal_kiss', { kind: 'spirit', uid: swan });
    await this.passUntil('dropped', 'the Kiss to drop');
  }

  /** 12: an offering at cast (Crimson Offering offers up one of your spirits). */
  async scene_offering() {
    await this.loadScene('readability', { hold: true }, `d.players.player.hand.find((c) => c.defId === 'cinder_arrow').defId = 'sh_crimson_offering';`);
    await this.cast('sh_crimson_offering');
    await this.release();
  }

  /** 4: a Thicket you can make (he attacks; two of yours can block his Bison). */
  async scene_thicket() {
    await this.loadScene('thicket', { hold: true });
    await this.enemyAttacks();
  }

  /** Your Wyrm attacks; he blocks with all five; your Brink. */
  async wyrmToBrink() {
    await this.loadScene('rake', { hold: true });
    await this.page.evaluate(() => {
      window.__lotusDev.enemyAction((s) =>
        s.phase === 'declareBlockers' && s.combat
          ? { type: 'declareBlockers', player: 'enemy', blocks: Object.fromEntries(s.players.enemy.spirits.map((x) => [x.uid, s.combat.attackers[0]])) }
          : null,
      );
    });
    await this.release();
    const wyrm = await this.uid('player', 'spirits', 'wildfire_wyrm');
    if (!(await this.act({ type: 'goToCombat', player: 'player' }))) fail(`${this.tag}: could not go to combat`);
    await this.waitDuel(
      () => {
        const d = window.__lotusDev.getDuel();
        return d.phase === 'declareAttackers' && window.__lotus.engine.whoMustAct(d) === 'player';
      },
      null,
      20_000,
      'your attack step',
    );
    if (!(await this.act({ type: 'declareAttackers', player: 'player', attackers: [wyrm] }))) fail(`${this.tag}: could not attack with the Wyrm`);
    await this.waitDuel(() => window.__lotusDev.getDuel().phase === 'brink' && window.__lotusDev.getDuel().priority === 'player', null, 20_000, 'your Brink');
  }

  /** 5: the Rake chip. */
  async scene_rake() {
    await this.wyrmToBrink();
  }

  /** 9: a Brink wake. */
  async scene_brink() {
    await this.wyrmToBrink();
  }

  /** 11: the Till dawn offer (his turn; the note waits for your next quiet moment). */
  async scene_tillDawn() {
    await this.loadScene('tillDawn');
  }

  /** 14: an ability buds (Pillar Sage at your Dawn). */
  async scene_ability() {
    await this.loadScene('dawnSay');
  }

  /** 15: the order sheet (his Arrow fells your Gravecat beside the Necromancer). */
  async scene_order() {
    await this.loadScene('order', { hold: true });
    await this.page.evaluate(() => {
      window.__lotusDev.enemyAction((s) => {
        const arrow = s.players.enemy.hand.find((c) => c.defId === 'cinder_arrow');
        const cat = s.players.player.spirits.find((x) => x.defId === 'ec_sh_ninelife_gravecat');
        return arrow && cat ? { type: 'cast', player: 'enemy', uid: arrow.uid, target: { kind: 'spirit', uid: cat.uid } } : null;
      });
    });
    await this.release();
  }

  /** 16: both sides' abilities in one batch (his Fuseling and your Duskwing Bat fall in one blow). */
  async scene_both() {
    await this.loadScene(
      'block',
      { hold: true },
      `d.players.player.spirits = d.players.player.spirits.slice(0, 1); d.players.player.spirits[0].defId = 'duskwing_bat';
       d.players.enemy.spirits = d.players.enemy.spirits.slice(0, 1); d.players.enemy.spirits[0].defId = 'fuseling';`,
    );
    await this.page.evaluate(() => {
      const dev = window.__lotusDev;
      dev.enemyAction((s) => (s.phase === 'main1' && s.bud.length === 0 && s.priority === null ? { type: 'goToCombat', player: 'enemy' } : null));
      dev.enemyAction((s) => (s.phase === 'declareAttackers' ? { type: 'declareAttackers', player: 'enemy', attackers: s.players.enemy.spirits.map((x) => x.uid) } : null));
    });
    await this.release();
    await this.waitDuel(
      () => {
        const d = window.__lotusDev.getDuel();
        return d.phase === 'declareBlockers' && window.__lotus.engine.whoMustAct(d) === 'player';
      },
      null,
      20_000,
      'your block step',
    );
    const bat = await this.uid('player', 'spirits', 'duskwing_bat');
    const fuse = await this.uid('enemy', 'spirits', 'fuseling');
    if (!(await this.act({ type: 'declareBlockers', player: 'player', blocks: { [bat]: fuse } }))) fail(`${this.tag}: could not block the Fuseling`);
    await this.passUntil('bothFell', 'the Bat and the Fuseling to fall');
  }

  /** 17: the stake prompt (his Heron on your Cinder Arrow). */
  async scene_stake() {
    await this.loadScene('stake', { hold: true });
    await this.page.evaluate(() => {
      window.__lotusDev.enemyAction((s) => {
        const top = s.bud[s.bud.length - 1];
        const heron = s.players.enemy.hand.find((c) => c.defId === 'bd_what_the_heron_asks');
        return top && top.controller === 'player' && heron ? { type: 'cast', player: 'enemy', uid: heron.uid, target: { kind: 'bud', id: top.id } } : null;
      });
    });
    await this.release();
    await this.cast('cinder_arrow', { kind: 'player', player: 'enemy' });
    await this.waitDuel(() => window.__lotusDev.getDuel().bud.length === 2, null, 15_000, 'his Heron on your Arrow');
    await this.passUntil('stake', 'the stake prompt');
  }

  /** 18: a trigger-only say (your Dawn, Pillar Sage's ability before the draw, under Wide awake). */
  async scene_resumeSay() {
    await this.page.evaluate(() => window.__lotus.store.actions.setSettings({ wake: 'wide' }));
    await this.loadScene('dawnSay', { hold: true });
    await this.release();
    await this.passUntil('dawnSay', 'the say at your Dawn');
  }
}
