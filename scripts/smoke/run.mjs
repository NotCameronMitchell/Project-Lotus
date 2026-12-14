/**
 * The meta session of the smoke test: Home, Settings (fast animations, calm motion),
 * the ?sfx sound board, the service worker, a new run (Sowing picks, The Moonpath),
 * duels through the UI (scripts/smoke/duel.mjs), Harvest, a reload mid-duel, the
 * fast-forwarded rest of the run, RunEnd, Home, the Lotus Tree and the Herbarium.
 */
import { MAX_EXTRA_RUNS, MAX_RUNS, MAX_UI_DUELS, SmokeBase, UI_DUELS, fail, log, playwright } from './common.mjs';
import { DuelBots } from './duel.mjs';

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
    await this.proxyRuns();
    this.checkErrors();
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
    // Leave the run screens first so the duel screen's own AI driver can't race us.
    await this.page.evaluate(() => window.__lotus.store.actions.navigate('home'));
    await this.byTestId('home-screen').waitFor();
    const r = await this.fastForwardRun();
    log(`run over: ${r.end} after ${r.won} duel wins (${r.duels} fast duels, ${r.actions} AI actions)`);
    this.addProxy(r);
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
      this.addProxy(r);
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
}
