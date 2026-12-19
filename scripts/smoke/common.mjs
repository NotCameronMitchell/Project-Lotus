/**
 * Shared pieces of the smoke test (see scripts/smoke.mjs): paths, logging, the
 * preview server, and `SmokeBase`, the page helpers every session uses (taps,
 * waits, screenshots, store summaries, the duel-bar checks of plan 5.12).
 */
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export const DIST = path.join(ROOT, 'dist');
/** The smoke build (`vite build --mode smoke`): the app plus the dev-only duel fixture hooks. */
export const SMOKE_DIST = path.join(ROOT, 'dist-smoke');
export const SHOTS = path.join(ROOT, 'screenshots', 'smoke');
export const VITE_BIN = path.join(ROOT, 'node_modules', 'vite', 'bin', 'vite.js');

export const TOTAL_TIMEOUT_MS = 30 * 60_000;
export const DUEL_TIMEOUT_MS = 8 * 60_000;
/** Duels played through the UI before fast-forwarding (plus a reward and a duel after it). */
export const UI_DUELS = 2;
export const MAX_UI_DUELS = 10;
export const MAX_RUNS = 5;
/** Whole runs fast-forwarded (after the UI run) to afford a Lotus Tree upgrade. */
export const MAX_EXTRA_RUNS = 6;
export const MAIN_PHASES = new Set(['main1', 'main2']);

const require = createRequire(import.meta.url);
export let chromium;
export let playwright;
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
export const log = (...args) => console.log(`[smoke ${((Date.now() - t0) / 1000).toFixed(1).padStart(6)}s]`, ...args);

export class SmokeError extends Error {}
export const fail = (msg) => {
  throw new SmokeError(msg);
};

export function freePort() {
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

export async function waitForHttp(url, ms) {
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

export function startPreview(port, outDir) {
  const child = spawn(process.execPath, [VITE_BIN, 'preview', '--host', '127.0.0.1', '--port', String(port), '--strictPort', '--bypass-lock', ...(outDir ? ['--outDir', outDir] : [])], {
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

export function stopPreview(child) {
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
// Page helpers shared by every session
// ---------------------------------------------------------------------------

export class SmokeBase {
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
    /** The human woken (holding the say on the enemy's turn): this duel, all UI duels; their rounds. */
    this.duelWakes = 0;
    this.uiWakes = 0;
    this.uiRounds = 0;
    /** End turn taps that armed first ("End turn?", FC-09). */
    this.armedEndTurns = 0;
    /** The AI-proxy wake count of the fast-forwarded duels (plan 4.5's method, Light sleep). */
    this.proxy = null;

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
    const file = path.join(SHOTS, `${this.shotPrefix ?? ''}${String(this.shotCount).padStart(2, '0')}-${name}.png`);
    if (settle) await this.page.waitForTimeout(settle); // let enter animations finish
    await this.page.screenshot({ path: file });
    const clipped = await this.clippedGradientText();
    if (clipped.length) fail(`${name}: gradient text cut by its own box (P8-ART-02):\n  ${clipped.join('\n  ')}`);
    return file;
  }

  /**
   * P8-ART-02: text painted with `background-clip: text` (the gradient titles: Home's wordmark,
   * the duel's Victory, the Harvest's and the run end's titles, a mythic's name in a list) shows
   * only inside its own box, so a descender below the box is cut off (the display face's j and y
   * reach 0.233 em below the baseline). On every screenshot, the ink of each such element on
   * screen must sit inside its box: each line's baseline comes from its Range rect (the font's
   * ascent below the rect's top) and the ink's reach from canvas measureText in the same font.
   */
  async clippedGradientText() {
    return this.page.evaluate(() => {
      const out = [];
      const ctx = document.createElement('canvas').getContext('2d');
      for (const el of document.querySelectorAll('body *')) {
        if (!el.firstChild) continue;
        const cs = getComputedStyle(el);
        if (cs.backgroundClip !== 'text' && cs.webkitBackgroundClip !== 'text') continue;
        const box = el.getBoundingClientRect();
        if (box.width < 1 || box.height < 1) continue;
        const range = document.createRange();
        range.selectNodeContents(el);
        const lines = [...range.getClientRects()].filter((r) => r.height > 0);
        if (!lines.length) continue;
        let text = el.textContent ?? '';
        if (cs.textTransform === 'uppercase') text = text.toUpperCase();
        ctx.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
        const m = ctx.measureText(text);
        let inkTop = Infinity;
        let inkBottom = -Infinity;
        for (const r of lines) {
          const baseline = r.top + m.fontBoundingBoxAscent;
          inkTop = Math.min(inkTop, baseline - m.actualBoundingBoxAscent);
          inkBottom = Math.max(inkBottom, baseline + m.actualBoundingBoxDescent);
        }
        if (inkTop < box.top - 0.75 || inkBottom > box.bottom + 0.75) {
          const cls = typeof el.className === 'string' ? el.className.trim().split(/\s+/).join('.') : el.tagName;
          out.push(`"${text.trim().slice(0, 30)}" (.${cls}): ink ${inkTop.toFixed(1)}–${inkBottom.toFixed(1)}, box ${box.top.toFixed(1)}–${box.bottom.toFixed(1)}`);
        }
      }
      return out;
    });
  }

  /** Screenshot one element (`locator`), numbered like `shot`. */
  async shotOf(locator, name) {
    this.shotCount += 1;
    const file = path.join(SHOTS, `${this.shotPrefix ?? ''}${String(this.shotCount).padStart(2, '0')}-${name}.png`);
    await locator.screenshot({ path: file });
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

  // ---- the duel's controls (plan 5.2, 5.12) ---------------------------------------

  /**
   * Wait until a phase-bar control takes taps: the board is not staged for a decision
   * beat (taps are refused then) and its label changed more than 350 ms ago (every
   * relabel ignores taps that long; the button carries `data-relabel-at`).
   */
  /** Wait until the board shows the live state (not staged for a decision beat, 5.3). */
  async unstaged() {
    await this.page.waitForFunction(() => !document.querySelector('[data-testid="duel-screen"][data-staged]'), null, {
      timeout: 15_000,
      polling: 50,
    });
  }

  async controlReady(locator) {
    await this.unstaged();
    await locator.waitFor();
    const wait = await locator.evaluate((el) => {
      const at = Number(el.getAttribute('data-relabel-at') || 0);
      return Math.max(0, at + 380 - Date.now());
    });
    if (wait > 0) await this.page.waitForTimeout(wait);
  }

  /**
   * Tap a phase-bar control and wait for the duel to move on from `duel` (an `info()`
   * duel). A tap the screen ignored (a relabel or a beat landed between the check and
   * the tap) changes nothing, since the store applies actions synchronously, so it is
   * safe to tap again.
   */
  async tapControl(locator, duel, what = 'control') {
    const sig = this.duelSig(duel);
    for (let i = 0; i < 4; i++) {
      await this.controlReady(locator);
      await this.tap(locator);
      try {
        await this.waitDuelChange(sig, i < 3 ? 2_000 : 15_000);
        return;
      } catch (err) {
        if (i === 3) throw err;
      }
    }
    fail(`tapping the ${what} did nothing`);
  }

  /**
   * 5.12: no overflow (`scrollWidth > clientWidth`) in the duel's bars or the screen,
   * and every tap target in the duel bars (enemy bar, phase bar, player bar, Spur gems,
   * the Bud chip and the Till dawn pill) at least 44 px each way.
   */
  async checkDuelBars(where) {
    // A layout in motion (the hand's margins ease for 200 ms when a card arrives) can stick
    // out for a moment: only a problem that is still there 600 ms later fails.
    let bad = await this.duelBarProblems();
    if (bad.length) {
      await this.page.waitForTimeout(600);
      bad = await this.duelBarProblems();
    }
    if (bad.length) fail(`duel bars (${where}):\n  ${bad.join('\n  ')}`);
  }

  /**
   * The phase bar's text (5.2): words of the title split across lines (P3-PROD-02: "Bloc" / "k"),
   * whether the hint is cut (an ellipsis or a clamped line), and the info area's width.
   */
  async phaseText() {
    return this.page.evaluate(() => {
      const title = document.querySelector('[data-testid="phase-title"]');
      const hint = document.querySelector('[data-testid="phase-hint"]');
      const info = document.querySelector('.phase-info');
      const chars = [];
      if (title) {
        const walker = document.createTreeWalker(title, NodeFilter.SHOW_TEXT);
        for (let n = walker.nextNode(); n; n = walker.nextNode()) {
          for (let i = 0; i < n.data.length; i++) {
            const r = document.createRange();
            r.setStart(n, i);
            r.setEnd(n, i + 1);
            const rect = r.getClientRects()[0];
            chars.push({ c: n.data[i], top: rect && rect.width > 0 ? Math.round(rect.top) : null });
          }
        }
      }
      const split = [];
      for (let i = 1; i < chars.length; i++) {
        const a = chars[i - 1];
        const b = chars[i];
        if (a.top !== null && b.top !== null && /\S/.test(a.c) && /\S/.test(b.c) && Math.abs(a.top - b.top) > 3) {
          split.push(chars.map((x) => x.c).join('').slice(Math.max(0, i - 6), i + 6));
        }
      }
      return {
        title: title?.textContent ?? '',
        hint: hint?.textContent ?? '',
        // The hint as shown: its full or its short form, where it has both (PhaseBar's hintShort).
        hintShown: hint ? ([...hint.querySelectorAll('.hint-full, .hint-short')].find((s) => getComputedStyle(s).display !== 'none') ?? hint).textContent : '',
        split,
        hintCut: !!hint && (hint.scrollWidth > hint.clientWidth + 1 || hint.scrollHeight > hint.clientHeight + 1),
        infoWidth: info ? Math.round(info.getBoundingClientRect().width) : 0,
      };
    });
  }

  async duelBarProblems() {
    return this.page.evaluate(() => {
      const out = [];
      const root = document.querySelector('[data-testid="duel-screen"]');
      if (!root) return out;
      const over = (el, name) => {
        if (!el || el.scrollWidth <= el.clientWidth + 1) return;
        // Name what sticks out (outermost elements past the right edge).
        const edge = (el === document.documentElement ? 0 : el.getBoundingClientRect().left) + el.clientWidth + 1;
        const culprits = [...el.querySelectorAll('*')]
          .filter((c) => c.getBoundingClientRect().right > edge)
          .filter((c, _, all) => !all.some((o) => o !== c && o.contains(c)))
          .slice(0, 3)
          .map((c) => `${c.tagName.toLowerCase()}.${[...c.classList].join('.')}`);
        out.push(`${name} overflows (${el.scrollWidth} > ${el.clientWidth}): ${culprits.join(', ') || 'unknown'}`);
      };
      over(document.documentElement, 'the page');
      over(root, 'the duel screen');
      for (const el of root.querySelectorAll('.duel-bar, .phase-bar')) over(el, `.${[...el.classList].join('.')}`);
      // Rows that clip (overflow: hidden) hide their overflow from scrollWidth's point of view
      // once hit-area pseudo-elements are counted, so check their children's boxes instead.
      for (const row of root.querySelectorAll('.duel-bar .bar-stats, .duel-bar .bar-name-row, .duel-bar .bar-counters')) {
        const rr = row.getBoundingClientRect();
        for (const child of row.children) {
          const cr = child.getBoundingClientRect();
          if (cr.width > 0 && (cr.right > rr.right + 1 || cr.left < rr.left - 1)) {
            out.push(`.${[...row.classList].join('.')} cuts off "${child.getAttribute('aria-label') || child.className}"`);
          }
        }
      }
      // WP-20: the opponent's name shows whole (barName.ts: a step smaller or two lines, never cut on a phone).
      const enemyName = root.querySelector('[data-testid="enemy-name"]');
      if (enemyName && (enemyName.scrollWidth > enemyName.clientWidth + 0.5 || enemyName.scrollHeight > enemyName.clientHeight + 1)) {
        out.push(`the enemy's name "${enemyName.textContent}" is cut (${enemyName.scrollWidth} > ${enemyName.clientWidth} px)`);
      }
      // LR-05's pips stay on one line (a wrapped column would grow the enemy bar and move the board).
      const pips = root.querySelector('[data-testid="enemy-energy"]');
      if (pips && pips.getBoundingClientRect().height > 20) out.push(`the enemy energy pips wrap (${pips.getBoundingClientRect().height.toFixed(0)} px tall)`);
      const targets = root.querySelectorAll(
        '.duel-bar button, .duel-bar [role="button"], .phase-bar button, .phase-bar [role="button"], [data-testid="spur-gem"]',
      );
      // The touch area: the box, grown by an absolutely placed ::before / ::after hit area
      // (the bars' compact counters use one to reach 44 px).
      const hitArea = (el, r) => {
        let { left, top, right, bottom } = r;
        if (getComputedStyle(el).position !== 'static') {
          for (const pseudo of ['::before', '::after']) {
            const ps = getComputedStyle(el, pseudo);
            if (ps.content === 'none' || ps.content === 'normal' || ps.position !== 'absolute') continue;
            const [t, rt, b, l] = [ps.top, ps.right, ps.bottom, ps.left].map(parseFloat);
            if ([t, rt, b, l].some(Number.isNaN)) continue;
            left = Math.min(left, r.left + l);
            top = Math.min(top, r.top + t);
            right = Math.max(right, r.right - rt);
            bottom = Math.max(bottom, r.bottom - b);
          }
        }
        return { w: right - left, h: bottom - top };
      };
      for (const el of targets) {
        const r = el.getBoundingClientRect();
        if (r.width === 0 && r.height === 0) continue; // not shown
        const cs = getComputedStyle(el);
        if (cs.visibility === 'hidden' || cs.display === 'none') continue;
        const { w, h } = hitArea(el, r);
        if (w < 43.5 || h < 43.5) {
          const id = el.getAttribute('data-testid') || el.getAttribute('aria-label') || el.className;
          out.push(`tap target "${id}" is ${w.toFixed(1)}×${h.toFixed(1)} px`);
        }
      }
      return out;
    });
  }

  /** The screen's top-bar title must match `re` (0b's meta labels, FC-28). */
  async expectTitle(screenTestId, re) {
    const title = this.page.locator(`[data-testid="${screenTestId}"] .topbar-title`).first();
    await title.waitFor();
    const text = (await title.innerText()).trim();
    if (!re.test(text)) fail(`${screenTestId}: title "${text}" does not match ${re}`);
  }
}
