/**
 * The duel scenes of the smoke test (plan 5.12, WP-06), on the smoke build, which
 * adds the dev-only `window.__lotusDev` hooks (src/ui/duel/devHooks.ts): each scene
 * loads a hand-built duel against Old Ruo, scripts the enemy through the real driver
 * (`enemyAction`, so its decisions keep their beats) and plays through the real
 * controls. Run at 390x844 and 360x640; every scene checks the duel bars for
 * overflow and 44 px tap targets.
 *
 * - Bud: you cast Cinder Arrow; Old Ruo nips it (enemyAction); "Old Ruo slips in!";
 *   the Bud sheet lists both; you tap Unfurl; the Nip pinches your rite.
 * - Slip in: on his turn you tap Slip in; you are woken at Rustle (the wake alert
 *   plays) and cast Ember Flick there.
 * - Spur: a Spur gem (44 px), its popover, `Spur`, a target, Unfurl: +1/+1.
 * - Talisman gems (P3-PROD-09): beside each talisman's 44 px gem its chip keeps 44 px to tap,
 *   and tapping it opens the card.
 * - Till dawn: he casts at your spirit while you hold an answer; no wake, no alert,
 *   no haptic; the "While you slept" recap shows at your Dawn and goes about 5 s later,
 *   though you play a shrine meanwhile (P3-PROD-01).
 * - Light sleep: holding no Windsown card, no stop at Rustle, Brink or Dusk.
 * - Auto-end (FC-11): the ring shows; any tap cancels it; untouched it ends the turn.
 * - Decision beat (5.3): you end your turn while he has ready energy, once holding a
 *   Windsown trick he passes on and once holding none; both show "Old Ruo
 *   considers…" at Dusk and reach his Dawn within 50 ms of each other.
 *
 * - Long title (5.2, the P3 gate): the longest card names budding, while he considers
 *   and while you hold the say: "Budding · <name> → <target>" fits its two lines with
 *   the card name whole (the font steps down, then the target is dropped).
 *
 * - Block bar (P3-PROD-02): "No blocks" and "Confirm blocks" leave the title whole and the
 *   how-to hint readable at both sizes; one block is confirmed.
 *
 * The Thicket block of 5.12 needs WP-05's gang blocks: not part of these scenes.
 */
import { SmokeBase, fail, log } from './common.mjs';
import { DuelBots } from './duel.mjs';

const DECISION_BEAT_MS = 300;
const SAME_SCHEDULE_MS = 50;

export class Scenes extends DuelBots(SmokeBase) {
  constructor(page, url, viewport) {
    super(page, url);
    this.viewport = viewport;
    this.tag = viewport.join('x');
    this.shotPrefix = `scene-${viewport[0]}-`;
  }

  async run() {
    const { page } = this;
    await page.goto(this.url, { waitUntil: 'load' });
    await page.waitForFunction(() => !!window.__lotusDev && !!window.__lotus?.store, null, { timeout: 20_000 });
    // Fast animations (beats are never shortened by it); auto-end off except in its own scene.
    await page.evaluate(() => window.__lotus.store.actions.setSettings({ fastAnimations: true, autoEnd: false }));
    log(`scenes at ${this.tag}`);
    await this.budScene();
    await this.slipInScene();
    await this.spurScene();
    await this.talismanGemScene();
    await this.tillDawnScene();
    await this.lightSleepScene();
    await this.autoEndScene();
    await this.endTurnArmScene();
    await this.decisionBeatScene();
    await this.longTitleScene();
    await this.blockBarScene();
    const pacing = await page.evaluate(() => ({ ...window.__lotusDev.pacing }));
    log(`  ${this.tag}: ${pacing.decisions} AI decisions, ${pacing.overruns} overran their beat (max compute ${pacing.maxComputeMs} ms)`);
    if (pacing.overruns > 0) log(`  note: ${pacing.overruns} AI decisions overran a beat (a perf bug to look at, not a pacing failure)`);
    this.checkErrors();
  }

  // ---- helpers ---------------------------------------------------------------

  async load(name, opts = {}) {
    const { page } = this;
    await page.evaluate(([n, o]) => window.__lotusDev.loadFixture(n, o), [name, opts]);
    await this.byTestId('duel-screen').waitFor();
    await page.waitForFunction(() => {
      const root = document.querySelector('[data-testid="duel-screen"]');
      return root && root.getAttribute('data-phase') !== 'mulligan' && !document.querySelector('.duel-missing');
    });
    await this.watch();
    await this.checkDuelBars(`${name} at ${this.tag}`);
  }

  /** Record the first time each fx / control appears (they can be brief). */
  async watch() {
    await this.page.evaluate(() => {
      const seen = (window.__seen = {});
      const ids = ['enemy-cast', 'target-line', 'bud-fx-pinch', 'bud-fx-peel', 'bud-fx-sink', 'callout', 'slept-recap', 'bud-chip'];
      const check = () => {
        for (const id of ids) if (!seen[id] && document.querySelector(`[data-testid="${id}"]`)) seen[id] = performance.now();
      };
      window.__seenObserver?.disconnect();
      window.__seenObserver = new MutationObserver(check);
      window.__seenObserver.observe(document.body, { childList: true, subtree: true });
      check();
    });
  }

  async seen(id) {
    return this.page.evaluate((i) => !!window.__seen?.[i], id);
  }

  duel() {
    return this.page.evaluate(() => window.__lotusDev.getDuel());
  }

  async waitDuel(fn, arg, timeout = 15_000, what = 'the duel state') {
    try {
      await this.page.waitForFunction(fn, arg, { timeout, polling: 50 });
    } catch {
      const d = await this.duel();
      fail(`${this.tag}: timed out waiting for ${what} (turn ${d?.turn}, ${d?.phase}, active ${d?.active}, say ${d?.priority}, Bud ${d?.bud?.length})`);
    }
  }

  async label(testId) {
    const el = this.byTestId(testId);
    await el.waitFor();
    return el.getAttribute('data-label');
  }

  async expectText(testId, re, what) {
    const el = this.byTestId(testId);
    await el.waitFor();
    const text = (await el.innerText()).trim();
    if (!re.test(text)) fail(`${this.tag}: ${what}: "${text}" does not match ${re}`);
    return text;
  }

  /** Tap Unfurl while you hold the say with something budding, until the Bud is empty. */
  async unfurlAll(what) {
    for (let i = 0; i < 8; i++) {
      await this.waitDuel(
        () => {
          const d = window.__lotusDev.getDuel();
          return !d || !!d.winner || d.bud.length === 0 || (d.priority === 'player' && !d.choices.length);
        },
        null,
        15_000,
        `the say with ${what} budding`,
      );
      const d = await this.duel();
      if (!d || d.winner || d.bud.length === 0) return;
      const { duel } = await this.info();
      const main = this.byTestId('main-action');
      await this.controlReady(main);
      const label = await main.getAttribute('data-label');
      if (label !== 'Unfurl') fail(`${this.tag}: with ${what} budding the primary reads "${label}", expected "Unfurl"`);
      await this.tapControl(main, duel, 'Unfurl');
    }
    fail(`${this.tag}: the Bud never emptied (${what})`);
  }

  // ---- scenes ----------------------------------------------------------------

  /** The Bud scene: cast, the enemy's Nip through enemyAction, Unfurl (5.4, AF-03). */
  async budScene() {
    const { page } = this;
    await this.load('bud');
    await page.evaluate(() =>
      window.__lotusDev.enemyAction((s) => {
        const top = s.bud[s.bud.length - 1];
        const nip = s.players.enemy.hand.find((c) => c.defId === 'bd_lost_among_the_reeds');
        return top && nip ? { type: 'cast', player: 'enemy', uid: nip.uid, target: { kind: 'bud', id: top.id } } : null;
      }),
    );
    const arrow = (await this.duel()).players.player.hand.find((c) => c.defId === 'cinder_arrow').uid;
    // P3-PROD-04: your own cast never covers the phase bar (sampled every frame for 6 s).
    await page.evaluate(() => {
      const rec = (window.__ownCast = { seen: false, over: 0 });
      const t0 = performance.now();
      const tick = () => {
        const spot = document.querySelector('[data-testid="own-cast"]')?.getBoundingClientRect();
        const bar = document.querySelector('[data-testid="phase-bar"]')?.getBoundingClientRect();
        if (spot && bar && spot.width > 0) {
          rec.seen = true;
          const x = Math.min(spot.right, bar.right) - Math.max(spot.left, bar.left);
          const y = Math.min(spot.bottom, bar.bottom) - Math.max(spot.top, bar.top);
          if (x > 0 && y > 0) rec.over = Math.max(rec.over, Math.round(y));
        }
        if (performance.now() - t0 < 6_000) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
    await this.tapPlay(arrow, { kind: 'player', player: 'enemy' });
    // He slips in: his Nip buds on top of your rite.
    await this.waitDuel(() => window.__lotusDev.getDuel().bud.length === 2, null, 15_000, 'the Nip on the Bud');
    await this.waitDuel(() => document.querySelector('[data-testid="bud-chip"]')?.getAttribute('data-count') === '2', null, 5_000, 'the Bud chip ×2');
    // P3-PROD-07: "Bud ×2" at 390 (0b); the glyph and "×2" only at 360 (5.12).
    const chip = (await this.byTestId('bud-chip').innerText()).replace(/\s+/g, ' ').trim();
    const wantChip = this.viewport[0] <= 360 ? /^×2$/ : /^Bud ×2$/;
    if (!wantChip.test(chip)) fail(`${this.tag}: the Bud chip reads "${chip}", expected ${wantChip}`);
    await this.expectText('phase-title', /^Old Ruo slips in!$/, 'the title when he nips');
    await this.expectText('phase-hint', /Lost Among the Reeds → your Cinder Arrow/, 'the aim line');
    // P3-PROD-08: the aim line shows whole, its target included (two lines if it must).
    const aim = await this.phaseText();
    if (aim.hintCut) fail(`${this.tag}: the aim line "${aim.hint}" is cut off`);
    if ((await this.label('main-action')) !== 'Unfurl') fail(`${this.tag}: the primary with his Nip budding is not "Unfurl"`);
    if (!(await this.seen('enemy-cast'))) fail(`${this.tag}: his Nip was cast with no rise/hold/dock spotlight (AF-03)`);
    const own = await page.evaluate(() => window.__ownCast);
    if (!own.seen) fail(`${this.tag}: your Cinder Arrow was cast with no "You cast" spotlight`);
    if (own.over > 2) fail(`${this.tag}: your "You cast" spotlight covers the phase bar by ${own.over} px`);
    await this.checkDuelBars(`the Bud scene, budding, at ${this.tag}`);
    await this.shot('bud-slips-in');
    // The Bud sheet lists both, top first.
    await this.tap(this.byTestId('bud-chip'));
    await this.byTestId('bud-reminder').waitFor();
    const rows = await page.locator('[data-testid="bud-row"]').allInnerTexts();
    if (rows.length !== 2 || !/Lost Among the Reeds/.test(rows[0]) || !/Cinder Arrow/.test(rows[1])) {
      fail(`${this.tag}: the Bud sheet rows read ${JSON.stringify(rows)}`);
    }
    await this.shot('bud-sheet');
    await this.tap(this.byTestId('sheet-close'));
    await page.locator('.overlay').waitFor({ state: 'detached' });
    // Unfurl: the Nip unfurls and pinches your rite.
    await this.unfurlAll('his Nip');
    const d = await this.duel();
    if (d.players.enemy.life !== 20) fail(`${this.tag}: the nipped Cinder Arrow still hit (enemy life ${d.players.enemy.life})`);
    if (!d.players.player.graveyard.some((c) => c.defId === 'cinder_arrow')) fail(`${this.tag}: Cinder Arrow is not in your Fallen pile`);
    await this.waitDuel(() => !!window.__seen['bud-fx-pinch'], null, 5_000, 'the pinch animation');
    log(`  ${this.tag} Bud scene: cast → his Nip (enemyAction) → Unfurl: nipped, pinch shown`);
  }

  /** Slip in on the enemy's turn (5.8): woken at the next say where you hold an option. */
  async slipInScene() {
    const { page } = this;
    await this.load('slipIn', { hold: true });
    const slip = this.byTestId('slip-in');
    await slip.waitFor();
    if ((await slip.getAttribute('data-label')) !== 'Slip in') fail(`${this.tag}: the enemy-turn primary is not "Slip in"`);
    await this.controlReady(slip);
    await this.tap(slip);
    await this.waitDuel(() => document.querySelector('[data-testid="duel-screen"]').dataset.slipIn === 'true', null, 5_000, 'Slip in set');
    if ((await slip.getAttribute('aria-pressed')) !== 'true') fail(`${this.tag}: Slip in does not show as pressed`);
    await this.shot('slip-in-set');
    await page.evaluate(() => window.__lotusDev.holdEnemy(false));
    await this.waitDuel(
      () => {
        const d = window.__lotusDev.getDuel();
        return d.active === 'enemy' && d.priority === 'player';
      },
      null,
      20_000,
      'the wake on his turn',
    );
    const d = await this.duel();
    await this.waitDuel(() => !document.querySelector('[data-testid="duel-screen"]').dataset.slipIn, null, 5_000, 'Slip in to clear once woken');
    const wakes = await page.evaluate(() => window.__lotusDev.wakes());
    if (wakes.alerts < 1) fail(`${this.tag}: woken by Slip in with no wake alert`);
    await this.checkDuelBars(`Slip in, woken at ${d.phase}, at ${this.tag}`);
    await this.shot(`slip-in-woken-${d.phase}`);
    const flick = d.players.player.hand.find((c) => c.defId === 'ember_flick').uid;
    await this.tapPlay(flick, null);
    await this.unfurlAll('Ember Flick');
    const after = await this.duel();
    if (!after.players.player.graveyard.some((c) => c.defId === 'ember_flick')) fail(`${this.tag}: Ember Flick did not unfurl on his turn`);
    log(`  ${this.tag} Slip in: woken at ${d.phase} on his turn, Ember Flick cast and unfurled`);
  }

  /** A Spur with a target (5.7): the gem, its popover, Spur, a target, Unfurl. */
  async spurScene() {
    const { page } = this;
    await this.load('spur');
    const d0 = await this.duel();
    const bees = d0.players.player.spirits.find((s) => s.defId === 'bd_where_the_bees_winter').uid;
    const swan = d0.players.player.spirits.find((s) => s.defId === 'mistveil_swan').uid;
    const gem = page.locator(`[data-testid="spirit"][data-uid="${bees}"] [data-testid="spur-gem"]`);
    await gem.waitFor();
    const box = await gem.boundingBox();
    if (!box || box.width < 43.5 || box.height < 43.5) fail(`${this.tag}: the Spur gem is ${box?.width}×${box?.height} px (44 px wanted)`);
    if ((await gem.getAttribute('data-state')) !== 'ready') fail(`${this.tag}: the Spur gem is not ready`);
    await this.tap(gem);
    await this.byTestId('spur-popover').waitFor();
    await this.shot('spur-popover');
    await this.tap(this.byTestId('spur-use'));
    await page.locator('.duel-screen.is-targeting').waitFor();
    await this.tap(page.locator(`[data-testid="spirit"][data-uid="${swan}"].is-target`));
    await this.waitDuel(() => window.__lotusDev.getDuel().bud.length === 1 || !!window.__lotusDev.getDuel().players.player.spirits.find((s) => s.tempPower > 0), null, 10_000, 'the Spur on the Bud');
    await this.checkDuelBars(`the Spur budding at ${this.tag}`);
    await this.shot('spur-budding');
    await this.unfurlAll('the Spur');
    const s = (await this.duel()).players.player.spirits.find((x) => x.uid === swan);
    if (s.tempPower !== 1 || s.tempToughness !== 1) fail(`${this.tag}: the Spur gave ${s.tempPower}/${s.tempToughness}, expected +1/+1`);
    log(`  ${this.tag} Spur: gem → popover → Spur → target → Unfurl: +1/+1`);
  }

  /**
   * P3-PROD-09: a talisman with a Spur keeps a 44 px tap area for its details beside its 44 px
   * gem (three talismans, so the chips are compact); tapping the chip there opens its card.
   */
  async talismanGemScene() {
    const { page } = this;
    await this.load('talismanGems');
    await page.locator('[data-testid="talismans-player"] [data-testid="spur-gem"]').first().waitFor();
    const slots = await page.evaluate(() =>
      [...document.querySelectorAll('[data-testid="talismans-player"] .talisman-slot')].map((slot) => {
        const chip = slot.querySelector('[data-testid="talisman"]').getBoundingClientRect();
        const g = slot.querySelector('[data-testid="spur-gem"]')?.getBoundingClientRect();
        const covered = g ? Math.max(0, Math.min(chip.right, g.right) - Math.max(chip.left, g.left)) : 0;
        return { chip: Math.round(chip.width), free: Math.round(chip.width - covered), h: Math.round(chip.height), gem: g ? [Math.round(g.width), Math.round(g.height)] : null };
      }),
    );
    const withGem = slots.filter((x) => x.gem);
    if (withGem.length < 3) fail(`${this.tag}: expected 3 talisman Spur gems, saw ${withGem.length}`);
    for (const x of withGem) {
      if (x.gem[0] < 43.5 || x.gem[1] < 43.5) fail(`${this.tag}: a talisman's Spur gem is ${x.gem.join('×')} px (44 wanted)`);
      if (x.free < 44 || x.h < 44) fail(`${this.tag}: a talisman chip keeps only ${x.free}×${x.h} px to tap beside its gem (44 wanted)`);
    }
    await this.checkDuelBars(`talisman gems at ${this.tag}`);
    await this.shot('talisman-gems');
    // The chip's free part opens its card (not the Spur popover).
    const first = page.locator('[data-testid="talismans-player"] [data-testid="talisman"]').first();
    await this.tap(first, { position: { x: 14, y: 22 } });
    await this.byTestId('sheet-close').waitFor({ timeout: 5_000 });
    if (await this.visible(this.byTestId('spur-popover'))) fail(`${this.tag}: tapping a talisman chip opened the Spur popover`);
    await this.tap(this.byTestId('sheet-close'));
    await page.locator('.overlay').waitFor({ state: 'detached' });
    log(`  ${this.tag} talisman gems: chips keep ${withGem.map((x) => `${x.free}`).join('/')} px to tap beside 44 px gems`);
  }

  /** Till dawn (5.8, R-P8): no wake, no alert, no haptic through his turn. */
  async tillDawnScene() {
    const { page } = this;
    await this.load('tillDawn', { hold: true });
    await page.evaluate(() =>
      window.__lotusDev.enemyAction((s) => {
        const arrow = s.players.enemy.hand.find((c) => c.defId === 'cinder_arrow');
        const swan = s.players.player.spirits[0];
        return arrow && swan ? { type: 'cast', player: 'enemy', uid: arrow.uid, target: { kind: 'spirit', uid: swan.uid } } : null;
      }),
    );
    const pill = this.byTestId('till-dawn');
    await pill.waitFor();
    const box = await pill.boundingBox();
    if (!box || box.height < 43.5 || box.width < 43.5) fail(`${this.tag}: the Till dawn pill is ${box?.width}×${box?.height} px`);
    await this.tap(pill);
    await this.waitDuel(() => document.querySelector('[data-testid="duel-screen"]').dataset.tillDawn === 'true', null, 5_000, 'Till dawn set');
    if ((await pill.getAttribute('aria-pressed')) !== 'true') fail(`${this.tag}: Till dawn does not show as pressed`);
    await this.shot('till-dawn-set');
    await page.evaluate(() => window.__lotusDev.holdEnemy(false));
    await this.waitDuel(
      () => {
        const d = window.__lotusDev.getDuel();
        return d.active === 'player' && d.phase === 'main1' && d.priority === null;
      },
      null,
      40_000,
      'your next turn',
    );
    const d = await this.duel();
    if (!d.players.enemy.graveyard.some((c) => c.defId === 'cinder_arrow')) fail(`${this.tag}: his scripted Cinder Arrow was never cast`);
    const wakes = await page.evaluate(() => window.__lotusDev.wakes());
    if (wakes.saysOnTheirTurn || wakes.alerts || wakes.buzzes) fail(`${this.tag}: Till dawn still woke you: ${JSON.stringify(wakes)}`);
    await this.waitDuel(() => !document.querySelector('[data-testid="duel-screen"]').dataset.tillDawn, null, 5_000, 'Till dawn to clear at your Dawn');
    await this.waitDuel(() => !!window.__seen['slept-recap'], null, 5_000, 'the "While you slept" recap');
    await this.shot('till-dawn-recap');
    // P3-PROD-01: the recap goes about 5 s after it shows, even while you act (a shrine here).
    const shrine = (await this.duel()).players.player.hand.find((c) => c.defId === 'shrine_ember');
    if (!shrine) fail(`${this.tag}: no shrine in hand at your Dawn to act with`);
    await this.tapPlay(shrine.uid, null);
    if ((await this.duel()).players.player.hand.some((c) => c.uid === shrine.uid)) fail(`${this.tag}: the shrine was not played`);
    await this.waitDuel(() => !document.querySelector('[data-testid="slept-recap"]'), null, 9_000, 'the recap to hide about 5 s after your Dawn');
    const shownMs = Math.round(await page.evaluate(() => performance.now() - window.__seen['slept-recap']));
    if (shownMs < 4_500 || shownMs > 6_500) fail(`${this.tag}: the recap showed for ${shownMs} ms (about 5000 wanted)`);
    log(`  ${this.tag} Till dawn: his rite at your spirit, no wake / alert / haptic, recap shown for ${shownMs} ms though you played a shrine`);
  }

  /** Light sleep (R-A3): no stop at Rustle, Brink or Dusk without a castable Windsown card. */
  async lightSleepScene() {
    await this.load('lightSleep');
    await this.waitDuel(
      () => {
        const d = window.__lotusDev.getDuel();
        return d.active === 'player' && d.phase === 'main1' && d.priority === null;
      },
      null,
      40_000,
      'your next turn',
    );
    const wakes = await this.page.evaluate(() => window.__lotusDev.wakes());
    if (wakes.saysOnTheirTurn || wakes.alerts) fail(`${this.tag}: Light sleep stopped you on his turn: ${JSON.stringify(wakes)}`);
    log(`  ${this.tag} Light sleep: his whole turn with no stop`);
  }

  /** FC-11: the auto-end ring; any tap cancels it; left alone it ends the turn. */
  async autoEndScene() {
    const { page } = this;
    await page.evaluate(() => window.__lotus.store.actions.setSettings({ autoEnd: true }));
    try {
      await this.load('beatNone');
      await page.locator('.phase-bar button.has-ring').waitFor({ timeout: 5_000 });
      await this.shot('auto-end-ring');
      await this.tap(this.byTestId('phase-title'));
      await page.locator('.phase-bar button.has-ring').waitFor({ state: 'detached', timeout: 2_000 });
      await page.waitForTimeout(1_400);
      const d = await this.duel();
      if (d.active !== 'player' || d.phase !== 'main2') fail(`${this.tag}: a tap did not cancel the auto-end ring (now ${d.active} ${d.phase})`);
      await this.load('beatNone');
      await page.locator('.phase-bar button.has-ring').waitFor({ timeout: 5_000 });
      await this.waitDuel(() => window.__lotusDev.getDuel().active === 'enemy', null, 6_000, 'the auto-end to end your turn');
      log(`  ${this.tag} auto-end: the ring shows, a tap cancels it, untouched it ends the turn`);
    } finally {
      await page.evaluate(() => window.__lotus.store.actions.setSettings({ autoEnd: false }));
    }
  }

  /**
   * FC-09: with a castable Handsown card and ready shrines left, the first tap on End turn arms
   * it ("End turn?") instead of ending the turn; a second tap inside the 350 ms relabel
   * debounce does nothing; a tap after it ends the turn. With only Windsown cards left the
   * auto-end ring runs, and one tap on End turn ends the turn (P3-PROD-03).
   */
  async endTurnArmScene() {
    const { page } = this;
    await this.load('endTurnArm');
    const endBtn = page.locator('.phase-bar button[data-label="End turn"]').first();
    await this.controlReady(endBtn);
    const d0 = await this.duel();
    await this.tap(endBtn);
    const armed = page.locator('.phase-bar button.is-armed').first();
    try {
      await armed.waitFor({ timeout: 3_000 });
    } catch {
      fail(`${this.tag}: End turn did not arm with Mistveil Swan and ready shrines left`);
    }
    // A tap inside the relabel debounce is ignored (tapped first, the checks after).
    const first = await armed.evaluate((el) => {
      const d = window.__lotusDev.getDuel();
      const ms = Date.now() - Number(el.getAttribute('data-relabel-at') || 0);
      const out = { ms, label: el.getAttribute('data-label'), active: d.active, turn: d.turn, phase: d.phase };
      el.click();
      return out;
    });
    const age = first.ms;
    const same = (d) => d.active === 'player' && d.turn === d0.turn && d.phase === d0.phase;
    if (!same(first)) fail(`${this.tag}: the first tap on End turn ended the turn`);
    if (first.label !== 'End turn?') fail(`${this.tag}: the armed End turn reads "${first.label}", expected "End turn?"`);
    await page.waitForTimeout(120);
    let debounced = 'not measured (the page was too slow to tap inside 350 ms)';
    if (age < 350) {
      if (!same(await this.duel())) fail(`${this.tag}: a tap ${age} ms after "End turn?" appeared ended the turn (debounce 350 ms)`);
      debounced = `ignored ${age} ms after the relabel`;
      await this.shot('end-turn-armed');
      await this.controlReady(armed);
      await this.tap(armed);
    }
    await this.waitDuel(() => window.__lotusDev.getDuel().active === 'enemy', null, 6_000, 'the armed End turn to end your turn');
    // Only Windsown cards left (Cinder Arrow, Tea-Leaf Augury): the ring runs, one tap ends the turn.
    await page.evaluate(() => window.__lotus.store.actions.setSettings({ autoEnd: true }));
    try {
      await this.load('bud');
      await page.locator('.phase-bar button.has-ring').waitFor({ timeout: 5_000 });
      const ringBtn = page.locator('.phase-bar button.has-ring').first();
      await this.controlReady(ringBtn);
      // Tap it while the ring still runs (the click itself; the ring has about 600 ms left).
      const tapped = await ringBtn.evaluate((el) => {
        const out = { ring: el.classList.contains('has-ring'), label: el.getAttribute('data-label') };
        el.click();
        return out;
      });
      if (!tapped.ring) fail(`${this.tag}: the auto-end ring ended before End turn could be tapped`);
      if (tapped.label !== 'End turn') fail(`${this.tag}: the ring runs on "${tapped.label}", not End turn`);
      await page.waitForTimeout(60);
      if (await page.locator('.phase-bar button.is-armed').count()) fail(`${this.tag}: End turn armed ("End turn?") while the auto-end ring ran`);
      await this.waitDuel(() => window.__lotusDev.getDuel().active === 'enemy', null, 4_000, 'one tap on End turn during the ring to end your turn');
    } finally {
      await page.evaluate(() => window.__lotus.store.actions.setSettings({ autoEnd: false }));
    }
    log(`  ${this.tag} End turn: armed first ("End turn?"), a quick second tap ${debounced}, the next tap ends the turn; with only Windsown cards one tap ends it during the ring`);
  }

  /**
   * The decision beat (5.3): you end your turn while he has ready energy, holding a
   * Windsown trick he passes on (the engine stops for his AI) or holding none (the
   * engine passes for him inside your action). Both show "Old Ruo considers…" at Dusk
   * for the beat and reach his Dawn on the same schedule.
   */
  async decisionBeatScene() {
    const { page } = this;
    const runs = {};
    for (const name of ['beatWindsown', 'beatNone']) {
      await this.load(name);
      await page.evaluate(() => {
        const root = document.querySelector('[data-testid="duel-screen"]');
        const rec = (window.__beat = { tap: 0, considers: 0, considersEnd: 0, dawn: 0, title: '' });
        const check = () => {
          const now = performance.now();
          const hint = document.querySelector('[data-testid="phase-hint"]')?.textContent ?? '';
          const atDusk = root.getAttribute('data-phase') === 'dusk' && root.getAttribute('data-active') === 'player';
          const considering = atDusk && hint.includes('Old Ruo considers…');
          if (!rec.considers && considering) {
            rec.considers = now;
            rec.title = document.querySelector('[data-testid="phase-title"]')?.textContent ?? '';
          }
          if (rec.considers && !rec.considersEnd && !considering) rec.considersEnd = now;
          if (!rec.dawn && root.getAttribute('data-active') === 'enemy') rec.dawn = now;
        };
        window.__beatObserver?.disconnect();
        window.__beatObserver = new MutationObserver(check);
        window.__beatObserver.observe(root, { attributes: true, childList: true, subtree: true, characterData: true });
        document.addEventListener(
          'pointerdown',
          () => {
            if (!rec.tap) rec.tap = performance.now();
          },
          { capture: true, once: true },
        );
      });
      const end = this.byTestId('main-action');
      await this.controlReady(end);
      if ((await end.getAttribute('data-label')) !== 'End turn') fail(`${this.tag}: ${name}: the primary is not "End turn"`);
      await this.tap(end);
      await this.waitDuel(() => !!window.__beat.dawn, null, 10_000, `${name}: his Dawn`);
      const rec = await page.evaluate(() => window.__beat);
      if (!rec.considers) fail(`${this.tag}: ${name}: "Old Ruo considers…" never showed at Dusk`);
      runs[name] = {
        considers: Math.round(rec.considers - rec.tap),
        beat: Math.round((rec.considersEnd || rec.dawn) - rec.considers),
        dawn: Math.round(rec.dawn - rec.tap),
        title: rec.title,
      };
      if (runs[name].beat < DECISION_BEAT_MS - 30) fail(`${this.tag}: ${name}: the beat showed for ${runs[name].beat} ms (${DECISION_BEAT_MS} wanted)`);
    }
    const a = runs.beatWindsown;
    const b = runs.beatNone;
    log(
      `  ${this.tag} decision beat: holding a Windsown trick: considers at +${a.considers} ms for ${a.beat} ms, Dawn at +${a.dawn} ms; ` +
        `holding none: +${b.considers} ms for ${b.beat} ms, Dawn at +${b.dawn} ms (title "${a.title}")`,
    );
    if (Math.abs(a.dawn - b.dawn) > SAME_SCHEDULE_MS) {
      fail(`${this.tag}: the decision beat leaks his hand: Dawn at +${a.dawn} ms vs +${b.dawn} ms (more than ${SAME_SCHEDULE_MS} ms apart)`);
    }
  }

  /**
   * P3-PROD-02: the block bar with both buttons ("No blocks" and "Confirm blocks"). The title's
   * single word is never split ("Bloc" / "k"), the how-to hint shows whole, and the info area
   * keeps its room; then you confirm one block.
   */
  async blockBarScene() {
    const { page } = this;
    await this.load('block', { hold: true });
    await page.evaluate(() => {
      const dev = window.__lotusDev;
      dev.enemyAction((s) => (s.phase === 'main1' && s.bud.length === 0 && s.priority === null ? { type: 'goToCombat', player: 'enemy' } : null));
      dev.enemyAction((s) => (s.phase === 'declareAttackers' ? { type: 'declareAttackers', player: 'enemy', attackers: s.players.enemy.spirits.map((x) => x.uid) } : null));
      dev.holdEnemy(false);
    });
    await page.locator('.duel-screen.is-blocking').waitFor({ timeout: 20_000 });
    await this.byTestId('no-blocks').waitFor();
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    const t = await this.phaseText();
    if (t.split.length) fail(`${this.tag}: the block title "${t.title}" splits a word across lines: ${JSON.stringify(t.split)}`);
    if (t.hintCut) fail(`${this.tag}: the block hint "${t.hint}" is cut off (info area ${t.infoWidth} px)`);
    if (t.infoWidth < 100) fail(`${this.tag}: the block bar leaves the title and hint ${t.infoWidth} px`);
    await this.checkDuelBars(`the block bar at ${this.tag}`);
    await this.shot('block-bar');
    // One block (your first Swan on his first attacker), then Confirm blocks.
    const d = await this.duel();
    const blocker = d.players.player.spirits[0].uid;
    const attacker = d.combat.attackers[0];
    await this.tap(page.locator(`[data-testid="spirit"][data-uid="${attacker}"]`));
    await this.tap(page.locator(`[data-testid="spirit"][data-uid="${blocker}"]`));
    await this.waitDuel(() => !document.querySelector('[data-testid="no-blocks"]'), null, 5_000, 'the block to be set');
    const confirm = this.byTestId('confirm-blocks');
    const { duel } = await this.info();
    await this.controlReady(confirm);
    await this.tapControl(confirm, duel, 'Confirm blocks');
    await this.waitDuel(() => window.__lotusDev.getDuel().phase !== 'declareBlockers', null, 10_000, 'the blocks to be declared');
    log(`  ${this.tag} block bar: "${t.title}" whole, the how-to whole ("${t.hint}", ${t.infoWidth} px), one block confirmed`);
  }

  /** Plan 5.2 (P2-PROD-4's checklist, the P3 gate): a long Budding title never cuts the card name. */
  async longTitleScene() {
    const { page } = this;
    const cases = [
      ['ec_sh_umbravore_the_lantern_eater', 'player'],
      ['ec_st_ten_thousand_year_tortoise', 'enemy'],
      ['duskwing_bat', 'player'],
      ['bd_the_bell_that_says_wait', 'enemy'],
    ];
    const sizes = [];
    for (const [defId, side] of cases) {
      const name = await page.evaluate(
        ([id, who]) => {
          const dev = window.__lotusDev;
          const s = structuredClone(dev.loadFixture('tillDawn', { hold: true }));
          const victim = who === 'player' ? 'enemy' : 'player';
          s.active = who;
          s.phase = 'main1';
          const tmpl = s.players.player.spirits[0];
          s.players[victim].spirits.push({ ...structuredClone(tmpl), uid: 'u9001', defId: 'ec_sh_countess_of_the_unlit_hall', owner: victim });
          s.bud = [{ id: 'b9002', batch: 'b9002', controller: who, source: { kind: 'card', card: { uid: 'u9003', defId: id, owner: who } }, target: { kind: 'spirit', uid: 'u9001' } }];
          s.priority = who === 'player' ? 'enemy' : 'player';
          s.passedBy = null;
          s.lastAdd = who;
          dev.loadFixture(s, { hold: true });
          return window.__lotus.engine?.getCardDef ? window.__lotus.engine.getCardDef(id).name : null;
        },
        [defId, side],
      );
      await this.waitDuel(
        () => (document.querySelector('[data-testid="phase-title"]')?.textContent ?? '').startsWith('Budding · ') && !!document.querySelector('[data-testid="bud-chip"]'),
        null,
        5_000,
        `the Budding title for ${defId}`,
      );
      await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
      const r = await page.evaluate(() => {
        const el = document.querySelector('[data-testid="phase-title"]');
        const full = el.textContent ?? '';
        const arrow = full.indexOf(' → ');
        const end = arrow >= 0 ? arrow : full.length;
        // The text node holding the name's last character.
        const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
        let node = null;
        let at = 0;
        for (let n = walker.nextNode(), off = 0; n; off += n.textContent.length, n = walker.nextNode()) {
          if (end - 1 < off + n.textContent.length) {
            node = n;
            at = end - 1 - off;
            break;
          }
        }
        const box = el.getBoundingClientRect();
        const range = document.createRange();
        range.setStart(node, at);
        range.setEnd(node, at + 1);
        const last = range.getBoundingClientRect();
        const target = el.querySelector('.phase-title-target');
        return {
          title: full,
          name: full.slice(0, end),
          clamped: el.scrollHeight > el.clientHeight + 1,
          nameWhole: last.bottom <= box.bottom + 0.5 && last.right <= box.right + 0.5,
          targetShown: !!target && !target.hidden,
          px: parseFloat(getComputedStyle(el).fontSize),
        };
      });
      if (name && !r.name.endsWith(name)) fail(`${this.tag}: the Budding title "${r.title}" does not carry ${name}`);
      if (r.clamped || !r.nameWhole) fail(`${this.tag}: the Budding title cuts the card name: "${r.title}" (${r.px} px, target ${r.targetShown ? 'shown' : 'dropped'})`);
      sizes.push(`${r.px}px${r.targetShown ? '' : ' (no target)'}`);
    }
    await this.shot('long-title');
    await this.checkDuelBars(`long title at ${this.tag}`);
    log(`  ${this.tag} long titles: card names whole (${sizes.join(', ')})`);
  }
}
