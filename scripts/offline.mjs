#!/usr/bin/env node
/**
 * Offline and update check (plan 8.3 WP-16, FC-07, FC-08, 7.2):
 *
 *   node scripts/offline.mjs
 *
 * 1. Builds the app twice into a temp folder (A, then B with a changed entry
 *    chunk, like a new deploy). Each build stamps its own sw.js.
 * 2. Serves A, opens it once online, and checks the service worker precached
 *    every file of Vite's build manifest (lazy screens, CSS and the AI worker).
 * 3. Stops the server and turns the network off. In a fresh tab, every route
 *    is a first visit offline: `/`, `index.html`, `?sfx` and `?gallery`, then
 *    every screen (Home, Settings, Lotus Tree, Herbarium, Sowing, the deck,
 *    the ladder, a duel, the Harvest and the run's end). Every JS file in the
 *    manifest imports offline (the art-subjects chunk among them) and the AI
 *    worker starts offline; the display face (the woff2) loads offline.
 *    Then, with no worker, a missing Herbarium or duel-board chunk online shows
 *    a failure panel with Back to home below the update toast (P6-PROD-02).
 * 4. Serves B on the same address and asks the page for an update check: the
 *    new worker installs and waits, the update toast appears, Refresh reloads
 *    into B. Then B works offline too, and A's cache is gone.
 *
 * Exits non-zero on any failure or page error. Needs Playwright (as the smoke test).
 */
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { build } from 'vite';
import { ROOT, chromium, fail, freePort, log, SmokeError, startPreview, stopPreview, waitForHttp } from './smoke/common.mjs';

const VIEWPORT = { width: 390, height: 844 };
const UPDATE_TIMEOUT_MS = 30_000;
const SCREEN_TIMEOUT_MS = 20_000;

/** Tags the entry chunk so the two builds differ (like two deploys) and the page can tell which one runs. */
function buildTag(tag) {
  return {
    name: 'lotus-offline-tag',
    transform(code, id) {
      if (!id.replace(/\\/g, '/').endsWith('/src/main.tsx')) return null;
      return { code: `${code}\n;globalThis.__lotusOfflineBuild = ${JSON.stringify(tag)};\n`, map: null };
    },
  };
}

async function buildInto(outDir, tag) {
  log(`building ${tag} → ${outDir}`);
  await build({
    root: ROOT,
    configFile: path.join(ROOT, 'vite.config.ts'),
    logLevel: 'warn',
    mode: 'production',
    build: { outDir, emptyOutDir: true },
    plugins: [buildTag(tag)],
  });
  const manifest = JSON.parse(readFileSync(path.join(outDir, 'precache-manifest.json'), 'utf8'));
  const sw = readFileSync(path.join(outDir, 'sw.js'), 'utf8');
  const stamp = /const BUILD = '([^']*)';/.exec(sw)?.[1];
  if (!stamp || stamp === 'dev') fail(`build ${tag}: sw.js was not stamped with a build hash`);
  return { outDir, manifest, stamp, entry: manifest['index.html']?.file };
}

/** Every file the build manifest lists (as the service worker reads it). */
function manifestFiles(manifest) {
  const out = new Set();
  for (const chunk of Object.values(manifest)) {
    if (chunk.file) out.add(chunk.file);
    for (const f of chunk.css ?? []) out.add(f);
    for (const f of chunk.assets ?? []) out.add(f);
  }
  return [...out];
}

/** Worker scripts in the build: manifest entries flagged `isWorker`, or emitted worker files. */
function workerFiles(b) {
  const flagged = Object.values(b.manifest)
    .filter((c) => c.isWorker)
    .map((c) => c.file);
  const assets = existsSync(path.join(b.outDir, 'assets')) ? readdirSync(path.join(b.outDir, 'assets')) : [];
  const named = assets.filter((f) => /worker/i.test(f) && f.endsWith('.js')).map((f) => `assets/${f}`);
  return [...new Set([...flagged, ...named])];
}

/** Whether the source starts a Worker (WP-15's AI worker), so the build must hold one. */
function sourceStartsWorker() {
  const walk = (dir) =>
    readdirSync(dir, { withFileTypes: true }).flatMap((d) =>
      d.isDirectory() ? walk(path.join(dir, d.name)) : /\.(ts|tsx)$/.test(d.name) && !/\.test\./.test(d.name) ? [path.join(dir, d.name)] : [],
    );
  return walk(path.join(ROOT, 'src')).some((f) => /new Worker\(/.test(readFileSync(f, 'utf8')));
}

/** Whether any source file (TS, TSX or CSS, tests left out) matches `re`. */
function sourceHas(re) {
  const walk = (dir) =>
    readdirSync(dir, { withFileTypes: true }).flatMap((d) =>
      d.isDirectory() ? walk(path.join(dir, d.name)) : /\.(ts|tsx|css)$/.test(d.name) && !/\.test\./.test(d.name) ? [path.join(dir, d.name)] : [],
    );
  return walk(path.join(ROOT, 'src')).some((f) => re.test(readFileSync(f, 'utf8')));
}

class OfflineCheck {
  constructor(browser, url) {
    this.browser = browser;
    this.url = url;
    this.errors = [];
  }

  async newContext() {
    this.context = await this.browser.newContext({ viewport: VIEWPORT, isMobile: true, hasTouch: true, serviceWorkers: 'allow' });
    return this.context;
  }

  async newPage(label) {
    const page = await this.context.newPage();
    page.on('pageerror', (err) => this.errors.push(`${label}: page error: ${err.message}`));
    page.on('console', (msg) => {
      if (msg.type() === 'error') this.errors.push(`${label}: console error: ${msg.text()}`);
    });
    return page;
  }

  checkErrors(where) {
    if (this.errors.length) fail(`${where}: ${this.errors.length} page error(s):\n  ${this.errors.join('\n  ')}`);
  }

  /** Wait until the page is controlled by an activated worker. */
  async waitControlled(page) {
    await page.waitForFunction(() => !!navigator.serviceWorker.controller, null, { timeout: UPDATE_TIMEOUT_MS });
    return page.evaluate(async () => {
      const reg = await navigator.serviceWorker.ready;
      return { scope: reg.scope, state: reg.active?.state };
    });
  }

  /** The service worker's caches and, for the one in use, which of `files` it lacks. */
  async cacheReport(page, files) {
    return page.evaluate(async (want) => {
      const keys = (await caches.keys()).filter((k) => k.startsWith('lotus-'));
      const missing = [];
      for (const f of want) {
        const url = new URL(f, location.href).href;
        let hit = false;
        for (const k of keys) if (await (await caches.open(k)).match(url, { ignoreVary: true })) hit = true;
        if (!hit) missing.push(f);
      }
      return { keys, missing };
    }, files);
  }

  async screen(page, testid, label) {
    await page.getByTestId(testid).first().waitFor({ state: 'visible', timeout: SCREEN_TIMEOUT_MS });
    if (await page.getByTestId('screen-load-failed').count()) fail(`${label}: the screen's code failed to load offline`);
    log(`  offline: ${label} ✓`);
  }

  /** Drive the store until `stage` (or the run ends); returns the stage reached. */
  async advanceTo(page, stages) {
    return page.evaluate((want) => {
      const L = window.__lotus;
      const A = L.store.actions;
      for (let i = 0; i < 50_000; i++) {
        const run = L.store.getState().run;
        if (!run) return 'none';
        if (want.includes(run.stage)) return run.stage;
        switch (run.stage) {
          case 'draft':
            A.draftPick(run.draft.offer[0]);
            break;
          case 'ladder':
            A.startDuel();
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
            if (!A.duelAction(L.ai.chooseAiAction(d, who, style))) throw new Error('illegal AI action');
            break;
          }
          default:
            return run.stage;
        }
      }
      throw new Error(`never reached ${want.join('/')}`);
    }, stages);
  }

  /**
   * P6-PROD-02: a screen's chunk is missing online (a stale tab after a deploy), at 360×640 with
   * no service worker to serve it. The Herbarium's lazy screen and the duel board each show a
   * failure panel with Back to home (an installed app has no browser Back), both raise the update
   * toast (Refresh is what fixes a stale tab), and the toast covers none of the panel.
   */
  async missingChunks() {
    const context = await this.browser.newContext({ viewport: { width: 360, height: 640 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
    const cases = [
      {
        chunk: 'CodexScreen',
        panel: 'load-failed-panel',
        go: (page) => page.evaluate(() => window.__lotus.store.actions.navigate('codex')),
      },
      {
        chunk: 'DuelBoard',
        panel: 'duel-load-failed',
        go: async (page) => {
          await page.getByTestId('new-run').tap();
          await page.getByTestId('draft-screen').waitFor({ timeout: SCREEN_TIMEOUT_MS });
          if ((await this.advanceTo(page, ['ladder'])) !== 'ladder') fail('the run never reached the ladder');
          await page.evaluate(() => window.__lotus.store.actions.startDuel());
        },
      },
    ];
    try {
      for (const c of cases) {
        const page = await context.newPage();
        const errors = [];
        page.on('pageerror', (err) => errors.push(err.message));
        await page.route(new RegExp(`/assets/${c.chunk}-[^/]*\\.js$`), (route) => route.fulfill({ status: 404, contentType: 'text/plain', body: 'gone' }));
        await page.goto(this.url, { waitUntil: 'load' });
        await page.getByTestId('home-screen').waitFor({ timeout: SCREEN_TIMEOUT_MS });
        await c.go(page);
        await page.getByTestId(c.panel).waitFor({ state: 'visible', timeout: SCREEN_TIMEOUT_MS });
        await page.getByTestId('update-toast').waitFor({ state: 'visible', timeout: SCREEN_TIMEOUT_MS });
        await page.waitForTimeout(500);
        const geo = await page.evaluate((id) => {
          const toast = document.querySelector('[data-testid="update-toast"]').getBoundingClientRect();
          const panel = document.querySelector(`[data-testid="${id}"]`);
          const parts = [...panel.querySelectorAll('.h2, p, button')].map((el) => ({ text: el.textContent.trim(), r: el.getBoundingClientRect() }));
          return {
            covered: parts.filter((x) => x.r.top < toast.bottom && x.r.bottom > toast.top && x.r.left < toast.right && x.r.right > toast.left).map((x) => x.text),
            home: !!panel.querySelector('[data-testid="load-failed-home"]'),
          };
        }, c.panel);
        if (!geo.home) fail(`a missing ${c.chunk} chunk: the failure panel has no Back to home`);
        if (geo.covered.length) fail(`a missing ${c.chunk} chunk: the update toast covers the failure panel's ${JSON.stringify(geo.covered)}`);
        await page.getByTestId('load-failed-home').tap();
        await page.getByTestId('home-screen').waitFor({ timeout: SCREEN_TIMEOUT_MS });
        if (errors.length) fail(`a missing ${c.chunk} chunk: page errors:\n  ${errors.join('\n  ')}`);
        log(`  online, ${c.chunk} chunk missing: the failure panel sits below the update toast, Back to home works ✓`);
        await page.close();
      }
    } finally {
      await context.close();
    }
  }

  /** Every route and screen, each a first visit with the network off. */
  async walkOffline(files, workers) {
    const u = this.url;
    const page = await this.newPage('offline');
    await page.goto(u, { waitUntil: 'load' });
    await this.screen(page, 'home-screen', 'Home (/)');
    if (!(await page.evaluate(() => !!navigator.serviceWorker.controller))) fail('offline page is not controlled by the service worker');

    // Every JS file of the build imports from the cache (lazy screens, shared chunks, SoundBoard, Gallery).
    const js = files.filter((f) => f.endsWith('.js') && !workers.includes(f));
    const failed = await page.evaluate(async (list) => {
      const bad = [];
      for (const f of list) {
        try {
          await import(new URL(f, location.href).href);
        } catch (err) {
          bad.push(`${f}: ${err && err.message}`);
        }
      }
      return bad;
    }, js);
    if (failed.length) fail(`offline imports failed:\n  ${failed.join('\n  ')}`);
    log(`  offline: all ${js.length} JS chunks import ✓`);
    const css = files.filter((f) => f.endsWith('.css'));
    const cssBad = await page.evaluate(async (list) => {
      const bad = [];
      for (const f of list) {
        const res = await fetch(new URL(f, location.href).href).catch(() => null);
        if (!res || !res.ok) bad.push(f);
      }
      return bad;
    }, css);
    if (cssBad.length) fail(`offline stylesheets missing: ${cssBad.join(', ')}`);

    // Drop 2 (8.1 step 8): WP-11's lazy art chunk and WP-17's display face load offline.
    // The chunk was imported above with every other JS file; here it must be in the manifest.
    const artChunk = js.find((f) => /\/art-subjects-[^/]*\.js$/.test(f));
    if (!artChunk && sourceHas(/import\(\s*['"]\.\/art-subjects['"]\s*\)/)) fail('the source loads ./art-subjects lazily but the build manifest lists no art-subjects chunk');
    if (artChunk) log(`  offline: the art chunk ${artChunk} imports ✓`);
    const fontFile = files.find((f) => f.endsWith('.woff2'));
    if (fontFile) {
      const font = await page.evaluate(async () => {
        try {
          const faces = await document.fonts.load('700 20px "Lotus Display"', 'Lotus');
          return { faces: faces.length, loaded: faces.every((f) => f.status === 'loaded'), check: document.fonts.check('700 20px "Lotus Display"', 'Lotus') };
        } catch (err) {
          return { error: String(err && err.message) };
        }
      });
      if (font.error || !font.faces || !font.loaded || !font.check) fail(`offline: the display face (${fontFile}) did not load: ${JSON.stringify(font)}`);
      log(`  offline: the display face ${fontFile} loads ✓`);
    } else if (sourceHas(/\.woff2['"]\)/)) fail('the source declares a woff2 face but the build manifest lists no .woff2 file');

    // The AI worker (WP-15, PF-01) starts offline.
    for (const w of workers) {
      const res = await page.evaluate(
        (f) =>
          new Promise((resolve) => {
            let worker;
            try {
              worker = new Worker(new URL(f, location.href).href, { type: 'module' });
            } catch (err) {
              resolve(`construct: ${err && err.message}`);
              return;
            }
            const t = setTimeout(() => {
              worker.terminate();
              resolve('ok');
            }, 1500);
            worker.addEventListener('error', (e) => {
              clearTimeout(t);
              worker.terminate();
              resolve(`error: ${e.message || 'failed to load'}`);
            });
          }),
        w,
      );
      if (res !== 'ok') fail(`offline AI worker ${w}: ${res}`);
      log(`  offline: AI worker ${w} starts ✓`);
    }
    if (!workers.length) {
      if (sourceStartsWorker()) fail('the source starts a Worker but the build manifest lists none');
      log('  offline: this build has no worker chunk (the source starts none)');
    }

    // Screens reached from Home.
    await page.getByTestId('nav-settings').tap();
    await this.screen(page, 'settings-screen', 'Settings');
    await page.evaluate(() => window.__lotus.store.actions.navigate('home'));
    await this.screen(page, 'home-screen', 'Home again');
    await page.getByTestId('nav-tree').tap();
    await this.screen(page, 'tree-screen', 'Lotus Tree');
    await page.evaluate(() => window.__lotus.store.actions.navigate('codex'));
    await this.screen(page, 'codex-screen', 'Herbarium');
    await page.getByTestId('codex-card').first().waitFor({ timeout: SCREEN_TIMEOUT_MS });
    await page.evaluate(() => window.__lotus.store.actions.navigate('home'));
    await this.screen(page, 'home-screen', 'Home again');

    // A run: Sowing, the deck, the ladder, a duel, a Harvest, the run's end.
    await page.getByTestId('new-run').tap();
    await this.screen(page, 'draft-screen', 'Sowing');
    await page.evaluate(() => window.__lotus.store.actions.openDeck());
    await this.screen(page, 'deck-screen', 'Deck');
    await page.evaluate(() => window.__lotus.store.actions.closeDeck());
    await this.screen(page, 'draft-screen', 'Sowing again');
    if ((await this.advanceTo(page, ['ladder'])) !== 'ladder') fail('the run never reached the ladder');
    await this.screen(page, 'planted-screen', 'the garden planted');
    await page.getByTestId('walk-moonpath').tap();
    await this.screen(page, 'ladder-screen', 'Ladder');
    await page.evaluate(() => window.__lotus.store.actions.startDuel());
    await this.screen(page, 'duel-screen', 'Duel');
    // The duel ends in a Harvest when the player seat wins; the run's end shows either way.
    // A lost first duel ends the run, so new runs are played (through the store) until one wins.
    let harvest = false;
    for (let attempt = 0; attempt < 8 && !harvest; attempt++) {
      const after = await this.advanceTo(page, ['reward', 'victory', 'defeat']);
      if (after === 'reward') {
        harvest = true;
        await this.screen(page, 'reward-screen', 'Harvest');
        await this.advanceTo(page, ['victory', 'defeat']);
      }
      await this.screen(page, 'run-end', 'Run end');
      if (!harvest) await page.evaluate(() => (window.__lotus.store.actions.finishRun(), window.__lotus.store.actions.newRun()));
    }
    if (!harvest) fail('no run won a duel in 8 tries, so the Harvest screen was never shown offline');
    await page.close();

    // The other routes, each a first visit offline.
    for (const [route, testid, label] of [
      ['index.html', 'home-screen', 'index.html'],
      ['?sfx', 'sfx-board', 'sound board (?sfx)'],
      ['?gallery', 'gallery-stats', 'gallery (?gallery)'],
    ]) {
      const p = await this.newPage(`offline ${route}`);
      await p.goto(new URL(route, u).href, { waitUntil: 'load' });
      await this.screen(p, testid, label);
      await p.close();
    }
  }
}

async function main() {
  const tmp = mkdtempSync(path.join(os.tmpdir(), 'lotus-offline-'));
  let server = null;
  let browser = null;
  try {
    const a = await buildInto(path.join(tmp, 'a'), 'A');
    const b = await buildInto(path.join(tmp, 'b'), 'B');
    if (a.entry === b.entry) fail('the two builds have the same entry chunk');
    if (a.stamp === b.stamp) fail('the two builds stamped sw.js the same');
    const filesA = manifestFiles(a.manifest);
    const workersA = workerFiles(a);
    log(`build A: ${filesA.length} manifest files, entry ${a.entry}, sw build ${a.stamp}, workers: ${workersA.join(', ') || 'none'}`);

    const port = await freePort();
    const url = `http://127.0.0.1:${port}/`;
    server = startPreview(port, a.outDir);
    await waitForHttp(url, 30_000);
    browser = await chromium.launch();
    const check = new OfflineCheck(browser, url);
    await check.newContext();

    // 1. Online, once: the worker installs and precaches build A.
    const first = await check.newPage('online A');
    await first.goto(url, { waitUntil: 'load' });
    await first.getByTestId('home-screen').waitFor();
    log(`online: worker active (${JSON.stringify(await check.waitControlled(first))})`);
    const reportA = await check.cacheReport(first, ['index.html', 'precache-manifest.json', ...filesA]);
    if (reportA.keys.length !== 1) fail(`expected one lotus cache, found ${reportA.keys.join(', ')}`);
    if (reportA.missing.length) fail(`not precached: ${reportA.missing.join(', ')}`);
    if (!reportA.keys[0].endsWith(a.stamp)) fail(`cache ${reportA.keys[0]} is not build A's (${a.stamp})`);
    log(`online: all ${filesA.length + 2} files precached in ${reportA.keys[0]} ✓`);
    if (await first.getByTestId('update-toast').count()) fail('the first install showed the update toast');
    await first.close();
    check.checkErrors('online A');
    await check.missingChunks();

    // 2. Offline: the server is gone and the network is off.
    stopPreview(server);
    server = null;
    await check.context.setOffline(true);
    log('offline: server stopped, network off');
    await check.walkOffline(filesA, workersA);
    check.checkErrors('offline A');

    // 3. A new deploy: B on the same address. The open tab finds it, and the toast offers Refresh.
    await check.context.setOffline(false);
    server = startPreview(port, b.outDir);
    await waitForHttp(url, 30_000);
    const tab = await check.newPage('update');
    // Offline-loaded A from the cache, then B appears on the server.
    await check.context.setOffline(true);
    await tab.goto(url, { waitUntil: 'load' });
    await tab.getByTestId('home-screen').waitFor();
    if ((await tab.evaluate(() => globalThis.__lotusOfflineBuild)) !== 'A') fail('the tab did not open build A from the cache');
    await check.context.setOffline(false);
    await tab.evaluate(() => window.__lotus.pwa.checkForUpdate(true));
    await tab.getByTestId('update-toast').waitFor({ state: 'visible', timeout: UPDATE_TIMEOUT_MS });
    const toast = (await tab.getByTestId('update-toast').innerText()).replace(/\s+/g, ' ').trim();
    log(`update: the toast appeared: "${toast}" ✓`);
    const waiting = await tab.evaluate(async () => {
      const reg = await navigator.serviceWorker.getRegistration();
      return { waiting: !!reg?.waiting, active: !!reg?.active };
    });
    if (!waiting.waiting) fail('the toast showed but no worker is waiting');
    if ((await tab.evaluate(() => globalThis.__lotusOfflineBuild)) !== 'A') fail('the page changed build before Refresh');
    await Promise.all([tab.waitForEvent('load', { timeout: UPDATE_TIMEOUT_MS }), tab.getByTestId('update-refresh').tap()]);
    await tab.getByTestId('home-screen').waitFor();
    const nowBuild = await tab.evaluate(() => globalThis.__lotusOfflineBuild);
    if (nowBuild !== 'B') fail(`after Refresh the page runs build ${nowBuild}, not B`);
    if (await tab.getByTestId('update-toast').count()) fail('the update toast is still showing after Refresh');
    log('update: Refresh reloaded into build B ✓');
    const filesB = manifestFiles(b.manifest);
    const reportB = await check.cacheReport(tab, ['index.html', ...filesB]);
    if (reportB.missing.length) fail(`build B not precached: ${reportB.missing.join(', ')}`);
    if (reportB.keys.length !== 1 || !reportB.keys[0].endsWith(b.stamp)) fail(`expected only build B's cache, found ${reportB.keys.join(', ')}`);
    await tab.close();
    check.checkErrors('update');

    // 4. B offline.
    stopPreview(server);
    server = null;
    await check.context.setOffline(true);
    const off = await check.newPage('offline B');
    await off.goto(url, { waitUntil: 'load' });
    await off.getByTestId('home-screen').waitFor();
    if ((await off.evaluate(() => globalThis.__lotusOfflineBuild)) !== 'B') fail('offline after the update the page is not build B');
    await off.evaluate(() => window.__lotus.store.actions.navigate('codex'));
    await check.screen(off, 'codex-screen', 'Herbarium (build B)');
    await off.close();
    check.checkErrors('offline B');
    log('offline check passed');
  } finally {
    if (browser) await browser.close().catch(() => undefined);
    stopPreview(server);
    rmSync(tmp, { recursive: true, force: true });
  }
}

main().then(
  () => process.exit(0),
  (err) => {
    console.error(err instanceof SmokeError ? `[offline] FAILED: ${err.message}` : err);
    process.exit(1);
  },
);
