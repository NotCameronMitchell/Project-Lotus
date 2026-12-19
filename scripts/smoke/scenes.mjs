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
 * - Big decks (WP-21): a six-digit opponent chip (10 / 33 / 25), his recent plays and the Till
 *   dawn pill (its label dropped) share the stats row uncut, the pill still 44 px.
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
 * WP-08 (5.6, 5.12 round 2), each checking no overflow, 44 px targets and the 12 px floor on
 * its surface:
 * - Thicket: on his turn you join two blockers on his Scorchhorn Bison ("Thicket ×2 · 5 vs 6",
 *   the fan); an illegal join shakes with its reason; the Glimpse marks the outcome inside the
 *   tiles (≥ 12 px) and your life chip; you unassign and re-join, then confirm.
 * - Rake: FC-05's pre-selection (`Attack ×1`, no attack step), he blocks your Wildfire Wyrm
 *   with five; at your Brink the `Rake` chip opens the sheet (needs, 🌵, `→ Old Ruo` locked;
 *   it scrolls inside at 360×640); a tap adds 1, a long press clears, Auto, Confirm.
 * - 8v8 (LR-03): he attacks with eight; every attacker shows while you block.
 * - Order sheet: under Till dawn (quietly: no wake alert, Till dawn stays on) his Cinder Arrow
 *   fells your Ninelife Gravecat beside Barrowlight Necromancer; the sheet's size, the 350 ms
 *   debounce, the backdrop and a swipe-down doing nothing, the peek handle, ↑ on the recall
 *   row, `Let them bud`, and the recall unfurling first.
 * - Stake prompt: you cast Cinder Arrow at Old Ruo, he answers with What the Heron Asks; the
 *   card (above the phase bar, the title hidden, the payment preview and its outlines, the
 *   350 ms debounce, no timeout), `Stake 2`; then at his Pillar Sage (off the target),
 *   `Don't stake`; the log lines of 5.9.
 * - Re-aim: The Gleaner aimed at his Swan, which he returns to his hand; the banner, the
 *   disabled primary, a stray tap's shake, then a glowing target.
 * - Trigger-only say: under Wide awake, Pillar Sage's dawn ability at your Dawn: "Dawn ·
 *   before the draw", `Unfurl`.
 * - Ability rows: his Someone Brought Matches (its row wraps to two lines at 360, the
 *   ribbon ≥ 12 px, the ability reminder), then Elder Solcinder fells your three Greenlings:
 *   one "×3" recall row and no order sheet.
 *
 *
 * P4 fixes:
 * - Rustle re-confirm (P4-RULES-01): you plan two attackers and tap `Attack ×2`; at your Rustle
 *   his Cinder Arrow fells one inside his one action; the other stays planned and waits for
 *   your confirm.
 * - Thicket at a row's end (P4-PROD-03): his five spirits fill a row edge to edge; his Bisons at
 *   both ends are blocked by three each; neither chip runs past the screen and the duel never
 *   scrolls sideways.
 * - Block lines (P4-PROD-04): on the 8v8 board (two rows a side) each line ends on its own
 *   attacker and blocker, not on a neighbouring row's tile.
 * - The order sheet and the stake prompt (P4-PROD-01) appear only once the cast, the peel and the
 *   fall under them have played; the order sheet's bar shows no button of its own (P4-PROD-05);
 *   an ability row that wraps leaves no "·" at the start of its second line (P4-PROD-06).
 *
 * SMOKE_SCENES=thicket,rake,… runs only those scenes (the method names without "Scene").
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
    await page.evaluate(() => window.__lotusDev.resetCues());
    const only = (process.env.SMOKE_SCENES ?? '').split(',').filter(Boolean);
    const scenes = [
      'bud',
      'slipIn',
      'spur',
      'talismanGem',
      // fix-p6
      'compactGems',
      // fix-p8
      'bigReveal',
      // R2 fixes
      'riteReveal',
      'tillDawn',
      // Close 2 fixes
      'targetLine',
      'talismanNames',
      // WP-21
      'bigDecks',
      // WP-14
      'eliteBar',
      'lightSleep',
      'autoEnd',
      'endTurnArm',
      'decisionBeat',
      'longTitle',
      'blockBar',
      // P6 gate
      'blockSpur',
      // WP-08
      'thicket',
      'rake',
      'eightByEight',
      'order',
      'stake',
      'reaim',
      'dawnSay',
      'abilityRows',
      // P4 fixes
      'rustleConfirm',
      'thicketEdge',
      'blockLines',
      // WP-10
      'combatMotion',
      'cueTour',
      'dragLinks',
      // WP-15
      'readability',
      // P10 fixes
      'longNames',
      // WP-19
      'playmat',
      'lowLife',
      'shrineDrag',
    ];
    for (const name of scenes) {
      if (only.length && !only.includes(name)) continue;
      await this[`${name}Scene`]();
      // Each scene leaves the default stops behind (Light sleep, no Slip in or Till dawn).
      await page.evaluate(() => {
        const a = window.__lotus.store.actions;
        a.setSettings({ wake: 'light' });
        a.resetStops?.();
      });
    }
    // SH-02 (WP-10): every duel cue of 6.10 fired in the scripted duels (the dev hooks count them).
    await this.settle();
    const cueCounts = await page.evaluate(() => ({ ids: window.__lotusDev.cueIds, n: window.__lotusDev.cues(), batches: window.__lotusDev.abilityBatches() }));
    log(`  ${this.tag} cues: ${cueCounts.ids.map((id) => `${id} ${cueCounts.n[id] ?? 0}`).join(', ')}`);
    if (only.length === 0) {
      const missing = cueCounts.ids.filter((id) => !(cueCounts.n[id] > 0));
      if (missing.length) fail(`${this.tag}: these duel cues of 6.10 never fired in the scenes: ${missing.join(', ')}`);
      log(`  ${this.tag} cue count: all ${cueCounts.ids.length} duel cues of 6.10 fired; bud.ability ${cueCounts.n['bud.ability']}× for ${cueCounts.batches} ability batches`);
    }
    const pacing = await page.evaluate(() => ({ ...window.__lotusDev.pacing }));
    log(`  ${this.tag}: ${pacing.decisions} AI decisions, ${pacing.overruns} overran their beat (max compute ${pacing.maxComputeMs} ms)`);
    if (pacing.overruns > 0) log(`  note: ${pacing.overruns} AI decisions overran a beat (a perf bug to look at, not a pacing failure)`);
    this.checkErrors();
  }

  // ---- helpers ---------------------------------------------------------------

  /**
   * Close V1: no Thicket (its blocker fan or its chip) covers a spirit's name. The chip hangs
   * below its tile; it used to hide "Bison" in "Scorchhorn Bison".
   */
  async thicketsOverNames() {
    return this.page.evaluate(() => {
      const hit = (a, b) => a.left < b.right - 0.5 && a.right > b.left + 0.5 && a.top < b.bottom - 0.5 && a.bottom > b.top + 0.5;
      const names = [...document.querySelectorAll('[data-testid="spirit-name"]')].map((n) => ({ text: n.textContent, r: n.getBoundingClientRect() }));
      const out = [];
      for (const part of document.querySelectorAll('[data-testid="thicket-chip"], .thicket-fan-card, .thicket-fan-more')) {
        const r = part.getBoundingClientRect();
        for (const n of names) {
          if (hit(r, n.r)) out.push(`${part.className} (${Math.round(r.top)}–${Math.round(r.bottom)}) over "${n.text}" (${Math.round(n.r.top)}–${Math.round(n.r.bottom)})`);
        }
      }
      return out;
    });
  }

  /**
   * Wait (up to `ms`) until the duel's effects timeline has played (`data-settled`), so the
   * cues still pending from the last moment fire before the next fixture replaces the duel.
   */
  async settle(ms = 6_000) {
    await this.page
      .waitForFunction(() => {
        const root = document.querySelector('[data-testid="duel-screen"]');
        return !root || root.dataset.settled === 'true';
      }, null, { timeout: ms, polling: 50 })
      .catch(() => {});
  }

  async load(name, opts = {}) {
    const { page } = this;
    await this.settle();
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
    // P3-PROD-04: your own cast never covers the phase bar (sampled every frame for 6 s). Each
    // frame is read in the task after it, so what it painted is measured: the spotlight measures
    // its band in that frame's own callbacks (PF-01), which may run after this one. Until then it
    // waits hidden (a render task can land between the mount and that frame).
    await page.evaluate(() => {
      const rec = (window.__ownCast = { seen: false, over: 0 });
      const t0 = performance.now();
      const read = () => {
        const el = document.querySelector('[data-testid="own-cast"]');
        const spot = el && getComputedStyle(el).visibility !== 'hidden' ? el.getBoundingClientRect() : null;
        const bar = document.querySelector('[data-testid="phase-bar"]')?.getBoundingClientRect();
        if (spot && bar && spot.width > 0) {
          rec.seen = true;
          const x = Math.min(spot.right, bar.right) - Math.max(spot.left, bar.left);
          const y = Math.min(spot.bottom, bar.bottom) - Math.max(spot.top, bar.top);
          if (x > 0 && y > 0) rec.over = Math.max(rec.over, Math.round(y));
        }
      };
      const tick = () => {
        setTimeout(read, 0);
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
    // Close V3: his cast over his empty half hides "Old Ruo has no spirits yet" (it showed in the
    // gap between the card and its caption), and the Nip's mark on the Bud chip leaves its label
    // ("Bud", the glyph, "×2") clear (it sat on "Bud", and hid the glyph at 360×640), and the
    // day track's dots too (at the chip's top-right it covered the first dot).
    await page.waitForSelector('[data-testid="target-line"] circle', { timeout: 5_000 });
    const clash = await page.evaluate(() => {
      const out = [];
      const spot = document.querySelector('[data-testid="enemy-cast"]');
      const empty = document.querySelector('[data-testid="field-enemy"] .field-empty');
      if (spot && empty && getComputedStyle(empty).visibility !== 'hidden' && getComputedStyle(empty).display !== 'none') {
        out.push(`"${empty.textContent}" shows under his cast`);
      }
      const chip = document.querySelector('[data-testid="bud-chip"]');
      // The label's ink: the word and the count as text, the glyph as its box.
      const boxes = [];
      for (const el of chip.querySelectorAll('.bud-chip-word, .bud-chip-count')) {
        const range = document.createRange();
        range.selectNodeContents(el);
        for (const r of range.getClientRects()) if (r.width > 0) boxes.push({ what: el.textContent, r });
      }
      const icon = chip.querySelector('.bud-icon');
      if (icon) boxes.push({ what: 'the bud glyph', r: icon.getBoundingClientRect() });
      // Drop 2 carry: and clear of the day track's dots beside the chip (it covered the first).
      for (const [i, dot] of [...document.querySelectorAll('[data-testid="day-track"] i')].entries()) boxes.push({ what: `day dot ${i + 1}`, r: dot.getBoundingClientRect() });
      const inside = (x, y, pad) => boxes.find((b) => x > b.r.left - pad && x < b.r.right + pad && y > b.r.top - pad && y < b.r.bottom + pad);
      for (const svg of document.querySelectorAll('[data-testid="target-line"]')) {
        const c = svg.querySelector('circle');
        const cx = +c.getAttribute('cx');
        const cy = +c.getAttribute('cy');
        const rr = +c.getAttribute('r') + 1.25;
        // The ring (its stroke included): nowhere near the label.
        for (const b of boxes) {
          const nx = Math.max(b.r.left, Math.min(cx, b.r.right));
          const ny = Math.max(b.r.top, Math.min(cy, b.r.bottom));
          if (Math.hypot(cx - nx, cy - ny) < rr) out.push(`the Nip's ring at ${Math.round(cx)},${Math.round(cy)} sits on "${b.what}"`);
        }
        // The dashed line (each of its pieces, Close 2 V1): sampled along its length.
        for (const l of svg.querySelectorAll('line')) {
          const [x1, y1, x2, y2] = ['x1', 'y1', 'x2', 'y2'].map((k) => +l.getAttribute(k));
          for (let i = 0; i <= 60; i++) {
            const x = x1 + ((x2 - x1) * i) / 60;
            const y = y1 + ((y2 - y1) * i) / 60;
            const b = inside(x, y, 1.25);
            if (b) {
              out.push(`the Nip's line crosses "${b.what}" at ${Math.round(x)},${Math.round(y)}`);
              break;
            }
          }
        }
      }
      return out;
    });
    if (clash.length) fail(`${this.tag}: ${clash.join('; ')}`);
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
    // P10 gate: a long foe name takes two title lines; the Slip in hint then keeps one line in
    // its short form, never an ellipsis ("…at your next chan…" at 390, "…next ch…" at 360).
    await this.load('slipIn', { hold: true, opponentId: 'grandmother_hollyhock' });
    await this.byTestId('slip-in').waitFor();
    await page.waitForTimeout(300);
    const long = await page.evaluate(() => {
      const el = document.querySelector('[data-testid="phase-hint"]');
      const title = document.querySelector('[data-testid="phase-title"]');
      const vis = [...el.querySelectorAll('.hint-full, .hint-short')].find((s) => getComputedStyle(s).display !== 'none') ?? el;
      const r = document.createRange();
      r.selectNodeContents(vis);
      const cs = getComputedStyle(el);
      const inner = el.getBoundingClientRect().width - (parseFloat(cs.paddingLeft) || 0) - (parseFloat(cs.paddingRight) || 0);
      const width = r.getBoundingClientRect().width;
      const cut = el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1 || width > inner + 0.25;
      return { text: vis.textContent, cut, width: Math.round(width), inner: Math.round(inner), titleH: Math.round(title.getBoundingClientRect().height) };
    });
    if (long.cut || !/Slip in/.test(long.text)) fail(`${this.tag}: beside Slip in, under "Grandmother Hollyhock's turn", the hint reads "${long.text}"${long.cut ? ` (cut: ${long.width} of ${long.inner} px)` : ''}`);
    log(`  ${this.tag} Slip in under a two-line title (${long.titleH} px): "${long.text}" (${long.width} of ${long.inner} px)`);
    await this.load('slipIn', { hold: true });
    const slip = this.byTestId('slip-in');
    await slip.waitFor();
    if ((await slip.getAttribute('data-label')) !== 'Slip in') fail(`${this.tag}: the enemy-turn primary is not "Slip in"`);
    // K25 (WP14-PHONE-02): while Slip in is offered, the bar's hint says what it does.
    const offer = await this.phaseText();
    if (offer.hintShown !== 'Tap Slip in to pause at your next chance' || offer.hintCut) fail(`${this.tag}: beside Slip in the hint reads "${offer.hintShown}"${offer.hintCut ? ' (cut)' : ''}`);
    // ...and the Tailwind chip (his turn, Ember Flick in hand) explains itself on a tap.
    const tailwind = page.locator('[data-testid="energy-total"][data-tailwind="true"]');
    if (!(await this.visible(tailwind))) fail(`${this.tag}: no Tailwind chip on his turn with Ember Flick and its energy`);
    const twBox = await tailwind.boundingBox();
    await this.tap(tailwind);
    await this.waitDuel(() => /can carry a Windsown card or Spur in/.test(document.querySelector('.toast')?.textContent ?? ''), null, 3_000, 'the Tailwind reminder after a tap');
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
    log(`  ${this.tag} Slip in: "${offer.hintShown}" while offered, the Tailwind chip (${Math.round(twBox.width)}×${Math.round(twBox.height)} px) explains itself on a tap; woken at ${d.phase} on his turn, Ember Flick cast and unfurled`);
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
    // WP14-PHONE-07: under a two-line name (one row of full-size tiles) the gem's face clears the
    // name's second line instead of covering 11 px of it.
    const nameGap = await page.evaluate((u) => {
      const tile = document.querySelector(`[data-testid="spirit"][data-uid="${u}"]`);
      const lines = [...tile.querySelectorAll('.spirit-name-line')];
      const face = tile.querySelector('.spur-gem-face');
      if (lines.length < 2 || !face || tile.closest('.field-row.is-wrapped')) return null;
      const text = document.createRange();
      text.selectNodeContents(lines[lines.length - 1]);
      const ink = text.getBoundingClientRect();
      return { lines: lines.length, overlap: Math.round((ink.bottom - face.getBoundingClientRect().top) * 10) / 10 };
    }, bees);
    if (nameGap && nameGap.overlap > 3) fail(`${this.tag}: the Spur gem covers ${nameGap.overlap} px of its tile's name (${nameGap.lines} lines)`);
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
    log(`  ${this.tag} Spur: gem → popover → Spur → target → Unfurl: +1/+1${nameGap ? `; the gem's face ${nameGap.overlap > 0 ? `overlaps the name's last line by ${nameGap.overlap} px` : `clears the name by ${-nameGap.overlap} px`}` : ' (no two-line name in one row)'}`);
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

  /**
   * fix-p6: Spur gems on compact tiles. Chrome's touch adjustment hands a tap to the innermost
   * element with a tap handler near the finger; the gem sat inside the tile's handler, and on a
   * compact tile its 44 px pad starts a few px below the tile's middle, so the 360 tap-bot's taps
   * opened Spur popovers instead of choosing attackers. In the declaration, a tap on each tile's
   * middle chooses it (all ten, no popover); a tap on a gem still opens its Spur.
   */
  async compactGemsScene() {
    const { page } = this;
    await this.load('compactGems');
    const field = this.byTestId('field-player');
    await field.locator('[data-testid="spur-gem"]').first().waitFor();
    const layout = await field.getAttribute('data-layout');
    const uids = await field.locator('[data-testid="spirit"]').evaluateAll((els) => els.map((el) => el.getAttribute('data-uid')));
    const gap = await field.evaluate((f) => {
      const gem = f.querySelector('[data-testid="spur-gem"]');
      const tile = gem.closest('[data-testid="spirit"]').getBoundingClientRect();
      return Math.round(gem.getBoundingClientRect().top - (tile.top + tile.height / 2));
    });
    if (uids.length !== 10) fail(`${this.tag}: expected 10 spirits on your field, saw ${uids.length}`);
    const { duel } = await this.info();
    await this.goToCombat(duel);
    await page.locator('.duel-screen.is-choosing-attack').waitFor({ timeout: 15_000 });
    for (const uid of uids) {
      await this.tap(field.locator(`[data-testid="spirit"][data-uid="${uid}"]`));
      if (await this.visible(this.byTestId('spur-popover'))) {
        fail(`${this.tag}: a tap on the middle of a tile (layout ${layout}, its gem ${gap} px below the middle) opened the Spur popover instead of choosing the attacker`);
      }
    }
    const chosen = await field.locator('[data-testid="spirit"].is-attacking').count();
    if (chosen !== uids.length) fail(`${this.tag}: tapping all ${uids.length} tiles chose ${chosen} attackers (layout ${layout})`);
    await this.tap(field.locator('[data-testid="spur-gem"]').first());
    await this.byTestId('spur-popover').waitFor({ timeout: 5_000 });
    await this.shot('compact-gems');
    await this.tap(this.byTestId('spur-popover').locator('button', { hasText: 'Close' }));
    await this.byTestId('spur-popover').waitFor({ state: 'detached', timeout: 5_000 });
    log(`  ${this.tag} compact gems: layout ${layout}, a gem ${gap} px below its tile's middle; ${chosen} of ${uids.length} tiles chosen by a tap on the middle, the gem opens its Spur`);
  }

  /**
   * P8-ART-01: a big spirit keeps its head in his cast reveal (an md face: 150 px at 390x844,
   * 96 px at 360x640). Elder Solcinder (a full window) had the cost pips on its face; the
   * Countess of the Unlit Hall (a short window: her name takes two lines) lost her head above
   * the window's top. The subject's top (CardArt's `--art-top` + 8, in scene units) must be
   * inside the window, and in a full window also below the middle of the pip row. The window's
   * placement repeats card.css: cover at the window's width, 68% down, and a short window moved
   * up to `--art-top` (never down).
   */
  async bigRevealScene() {
    const { page } = this;
    for (const id of ['elder_solcinder', 'ec_sh_countess_of_the_unlit_hall']) {
      await this.settle();
      await page.evaluate((cardId) => {
        const D = window.__lotusDev;
        const d = structuredClone(D.loadFixture('tillDawn', { hold: true }));
        const E = d.players.enemy;
        const def = window.__lotus.engine.getCardDef(cardId);
        const shrine = E.shrines[0];
        E.shrines = Array.from({ length: 8 }, (_, i) => ({ ...shrine, uid: `big-sh${i}`, defId: `shrine_${def.elements[0]}`, exhausted: false }));
        E.hand = [{ ...E.hand[0], defId: cardId, uid: 'big-cast' }];
        D.loadFixture(d, { hold: true });
        D.enemyAction((s) => (s.players.enemy.hand.some((c) => c.uid === 'big-cast') ? { type: 'cast', player: 'enemy', uid: 'big-cast' } : null));
        D.holdEnemy(false);
      }, id);
      const face = page.locator('[data-testid="enemy-cast"] .card').first();
      try {
        await face.waitFor({ timeout: 10_000 });
      } catch {
        fail(`${this.tag}: his scripted ${id} cast showed no reveal`);
      }
      // the face's fit (LR-11) settles a frame or two after it mounts
      await page.waitForTimeout(250);
      const m = await face.evaluate((card) => {
        const img = card.querySelector('.card-art > .card-art-img');
        const cost = card.querySelector('.card-cost');
        if (!img || !cost) return null;
        const b = img.getBoundingClientRect();
        const s = b.width / 320;
        const short = card.classList.contains('art-short') || card.classList.contains('art-shorter');
        const artTop = Number(img.style.getPropertyValue('--art-top'));
        const placed = 0.68 * (b.height - 240 * s);
        const offset = short && Number.isFinite(artTop) ? Math.max(placed, -artTop * s) : placed;
        const head = offset + (artTop + 8) * s;
        const p = cost.getBoundingClientRect();
        return { short, w: Math.round(card.getBoundingClientRect().width), win: `${Math.round(b.width)}×${Math.round(b.height)}`, head, pipMid: (p.top + p.bottom) / 2 - b.top, hasTop: img.style.getPropertyValue('--art-top') !== '' };
      });
      if (!m) fail(`${this.tag}: the ${id} reveal has no art window or cost pips`);
      if (!m.hasTop) fail(`${this.tag}: the ${id} reveal's art has no --art-top`);
      if (m.head < -0.5) fail(`${this.tag}: the ${id} reveal (${m.w} px, window ${m.win}${m.short ? ', short' : ''}) cuts the subject's head: its top is ${(-m.head).toFixed(1)} px above the window`);
      if (!m.short && m.head < m.pipMid) fail(`${this.tag}: the ${id} reveal (${m.w} px, window ${m.win}) has the cost pips on the subject's face: its top is ${m.head.toFixed(1)} px into the window, above the pip row's middle (${m.pipMid.toFixed(1)} px)`);
      await this.shotOf(face, `reveal-${id}`);
      log(`  ${this.tag} big reveal ${id}: ${m.w} px face, window ${m.win}${m.short ? ' (short)' : ''}, head ${m.head.toFixed(1)} px into it, pip row middle at ${m.pipMid.toFixed(1)} px`);
    }
  }

  /**
   * R2-ART-01: a drawn rite keeps its main read (the boxes its drawing marks: the horn's bell,
   * the cairn, the drum's head) clear of the cost pips in his cast reveal, the smallest md face
   * that shows a rite's pips at 360x640 (96 px). Each box is mapped through the picture's
   * cover fit and object position (as gallery-audit.mjs does) and must not meet the pip row.
   * R2: the reveal's type line shows whole ("Handsown rite ●", not "Handsown ri…"), for these
   * three, a Windsown rite and a rite of two elements.
   */
  async riteRevealScene() {
    const { page } = this;
    const reveal = async (id) => {
      await page.evaluate((cardId) => {
        const D = window.__lotusDev;
        const d = structuredClone(D.loadFixture('tillDawn', { hold: true }));
        const E = d.players.enemy;
        const def = window.__lotus.engine.getCardDef(cardId);
        const shrine = E.shrines[0];
        E.shrines = Array.from({ length: 8 }, (_, i) => ({ ...shrine, uid: `rite-sh${i}`, defId: `shrine_${def.elements[i % def.elements.length]}`, exhausted: false }));
        E.hand = [{ ...E.hand[0], defId: cardId, uid: 'rite-cast' }];
        D.loadFixture(d, { hold: true });
        D.enemyAction((s) => (s.players.enemy.hand.some((c) => c.uid === 'rite-cast') ? { type: 'cast', player: 'enemy', uid: 'rite-cast' } : null));
        D.holdEnemy(false);
      }, id);
      const face = page.locator('[data-testid="enemy-cast"] .card').first();
      try {
        await face.waitFor({ timeout: 10_000 });
      } catch {
        fail(`${this.tag}: his scripted ${id} cast showed no reveal`);
      }
      // the face's fit (LR-11, LR-13) settles a frame or two after it mounts
      await page.waitForTimeout(250);
      const type = await face.evaluate((card) => {
        const t = card.querySelector('.card-type-text');
        return t ? { over: t.scrollWidth - t.clientWidth, text: t.getAttribute('title') ?? t.textContent, medal: !!card.querySelector('.card-timing') } : null;
      });
      if (!type) fail(`${this.tag}: the ${id} reveal has no type line`);
      if (type.over > 0) fail(`${this.tag}: the ${id} reveal cuts its type line "${type.text}" (${type.over} px over)`);
      return { face, type };
    };
    const lines = [];
    for (const id of ['ec_bl_hornblast_of_the_wild', 'st_oath_of_ten_thousand_stones', 'em_cinderstorm_revel']) {
      await this.settle();
      // the drawn subjects first, so the face draws its rite and the boxes match it
      const heads = await page.evaluate((cardId) => window.__lotusDev.artHeads(cardId), id);
      if (!heads?.length) fail(`${this.tag}: the ${id} drawing marks no main read`);
      const { face, type } = await reveal(id);
      lines.push(`${type.text}${type.medal ? '' : ' (no medallion)'}`);
      const m = await face.evaluate((card, boxes) => {
        const img = card.querySelector('.card-art > .card-art-img');
        const pips = [...card.querySelectorAll('.card-cost .pip')].map((p) => p.getBoundingClientRect());
        if (!img || !pips.length) return null;
        // the picture's placement repeats card.css (see bigRevealScene): cover at the window's
        // width, centred across, 68% down, and a short window moved up to `--art-top`
        const e = img.getBoundingClientRect();
        const k = e.width / 320;
        const short = card.classList.contains('art-short') || card.classList.contains('art-shorter');
        const artTop = Number(img.style.getPropertyValue('--art-top'));
        const placed = 0.68 * (e.height - 240 * k);
        const ox = e.left;
        const oy = e.top + (short && Number.isFinite(artTop) ? Math.max(placed, -artTop * k) : placed);
        const [l, t, r, b] = [Math.min(...pips.map((p) => p.left)), Math.min(...pips.map((p) => p.top)), Math.max(...pips.map((p) => p.right)), Math.max(...pips.map((p) => p.bottom))];
        let gap = Infinity;
        let under = 0;
        for (const h of boxes) {
          const [x0, y0, x1, y1] = [ox + h[0] * k, oy + h[1] * k, ox + h[2] * k, oy + h[3] * k];
          if (x1 > l && x0 < r && y1 > t && y0 < b) under = Math.max(under, Math.min(x1 - l, r - x0, y1 - t, b - y0));
          else gap = Math.min(gap, Math.max(l - x1, y0 - b, 0));
        }
        return { w: Math.round(card.getBoundingClientRect().width), pips: pips.length, short, under, gap };
      }, heads);
      if (!m) fail(`${this.tag}: the ${id} reveal has no art window or cost pips`);
      if (m.under > 0) fail(`${this.tag}: the ${id} reveal (${m.w} px${m.short ? ', short window' : ''}) has its main read ${m.under.toFixed(1)} px under the cost pips`);
      await this.shotOf(face, `reveal-${id}`);
      log(`  ${this.tag} rite reveal ${id}: ${m.w} px face${m.short ? ' (short window)' : ''}, ${m.pips} pips, main read ${m.gap.toFixed(1)} px clear of them`);
    }
    for (const id of ['ec_sh_blackpetal_kiss', 'mu_monsoon_blessing']) {
      await this.settle();
      const { face, type } = await reveal(id);
      lines.push(`${type.text}${type.medal ? '' : ' (no medallion)'}`);
      await this.shotOf(face, `reveal-${id}`);
    }
    log(`  ${this.tag} rite reveal type lines whole: ${lines.join('; ')}`);
  }

  /**
   * Close 2 V1: his targeted cast while it buds. The dashed line from his card to its target
   * runs under the board's chrome (a gap over the phase bar's "Budding · … → …", your Tailwind
   * and energy row and the bars): it crossed their text. Its ring marks the spirit's art, clear
   * of its P/T and name, or your portrait's circle, clear of your life (it sat on the P/T badge's
   * corner, and on the heart of your life).
   */
  async targetLineScene() {
    const { page } = this;
    const cases = [
      ['ec_sh_blackpetal_kiss', 'spirit'],
      ['cinder_arrow', 'player'],
    ];
    const notes = [];
    for (const [cardId, kind] of cases) {
      await this.settle();
      await page.evaluate(
        ([id, k]) => {
          const D = window.__lotusDev;
          const d = structuredClone(D.loadFixture('tillDawn', { hold: true }));
          const E = d.players.enemy;
          const def = window.__lotus.engine.getCardDef(id);
          const shrine = E.shrines[0];
          E.shrines = Array.from({ length: 8 }, (_, i) => ({ ...shrine, uid: `line-sh${i}`, defId: `shrine_${def.elements[i % def.elements.length]}`, exhausted: false }));
          E.hand = [{ ...E.hand[0], defId: id, uid: 'line-cast' }];
          D.loadFixture(d, { hold: true });
          D.enemyAction((s) => {
            if (!s.players.enemy.hand.some((c) => c.uid === 'line-cast')) return null;
            const target = k === 'player' ? { kind: 'player', player: 'player' } : { kind: 'spirit', uid: s.players.player.spirits[0].uid };
            return { type: 'cast', player: 'enemy', uid: 'line-cast', target };
          });
          D.holdEnemy(false);
        },
        [cardId, kind],
      );
      await page.waitForSelector('[data-testid="target-line"] circle', { timeout: 10_000 }).catch(() => fail(`${this.tag}: his ${cardId} at your ${kind} drew no target line`));
      await this.waitDuel(() => /^Budding/.test(document.querySelector('[data-testid="phase-title"]')?.textContent ?? ''), null, 5_000, `the Budding title for his ${cardId}`);
      await page.waitForTimeout(120);
      const m = await page.evaluate((k) => {
        const out = [];
        const boxes = [];
        const textOf = (el, what) => {
          if (!el) return;
          const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
          for (let n = walker.nextNode(); n; n = walker.nextNode()) {
            if (!n.textContent.trim()) continue;
            const r = document.createRange();
            r.selectNodeContents(n);
            for (const b of r.getClientRects()) if (b.width > 0) boxes.push({ what, r: b });
          }
        };
        textOf(document.querySelector('[data-testid="phase-title"]'), 'the phase title');
        textOf(document.querySelector('[data-testid="phase-hint"]'), 'the phase hint');
        textOf(document.querySelector('[data-testid="player-shrines"]'), 'your energy row');
        const ringBoxes = [];
        for (const life of document.querySelectorAll('.portrait-life')) ringBoxes.push({ what: 'a life pill', r: life.getBoundingClientRect() });
        for (const sp of document.querySelectorAll('[data-testid="spirit"]')) {
          const pt = sp.querySelector('.spirit-pt');
          if (pt) ringBoxes.push({ what: 'a P/T badge', r: pt.getBoundingClientRect() });
          const nm = sp.querySelector('.spirit-name');
          if (nm) ringBoxes.push({ what: 'a spirit name', r: nm.getBoundingClientRect() });
        }
        const svg = document.querySelector('[data-testid="target-line"]');
        const c = svg.querySelector('circle');
        const cx = +c.getAttribute('cx');
        const cy = +c.getAttribute('cy');
        const rr = +c.getAttribute('r') + 1.25;
        for (const b of [...boxes, ...ringBoxes]) {
          const nx = Math.max(b.r.left, Math.min(cx, b.r.right));
          const ny = Math.max(b.r.top, Math.min(cy, b.r.bottom));
          if (Math.hypot(cx - nx, cy - ny) < rr) out.push(`the ring at ${Math.round(cx)},${Math.round(cy)} sits on ${b.what}`);
        }
        // the ring marks the target: inside the spirit's art, or inside your portrait's circle
        const home = k === 'player' ? document.querySelector('[data-testid="player-portrait"] .portrait-ring') : document.querySelector('[data-testid="field-player"] [data-testid="spirit"] .spirit-art');
        const h = home?.getBoundingClientRect();
        if (!h || cx < h.left || cx > h.right || cy < h.top || cy > h.bottom) out.push(`the ring at ${Math.round(cx)},${Math.round(cy)} is not on the target's ${k === 'player' ? 'portrait' : 'art'}`);
        const pieces = [...svg.querySelectorAll('line')];
        if (!pieces.length) out.push('the line has no pieces');
        for (const l of pieces) {
          const [x1, y1, x2, y2] = ['x1', 'y1', 'x2', 'y2'].map((a) => +l.getAttribute(a));
          for (let i = 0; i <= 120; i++) {
            const x = x1 + ((x2 - x1) * i) / 120;
            const y = y1 + ((y2 - y1) * i) / 120;
            const b = boxes.find((q) => x > q.r.left - 1.25 && x < q.r.right + 1.25 && y > q.r.top - 1.25 && y < q.r.bottom + 1.25);
            if (b) {
              out.push(`the line crosses ${b.what} at ${Math.round(x)},${Math.round(y)}`);
              break;
            }
          }
        }
        return { out, pieces: pieces.length };
      }, kind);
      if (m.out.length) fail(`${this.tag}: his ${cardId} at your ${kind}: ${[...new Set(m.out)].join('; ')}`);
      await this.shot(`target-line-${kind}`);
      notes.push(`${cardId} → your ${kind} (${m.pieces} pieces)`);
    }
    log(`  ${this.tag} target line: under the phase bar and your energy row, ring on the target, clear of P/T, names and life: ${notes.join('; ')}`);
  }

  /**
   * Close 2 V2: talisman names on the duel board. One or two chips in a row show their names
   * (three or more are compact, no name). A name shows whole, on one or two lines, or is cut
   * after a whole word with "…" (it was cut mid-word by the chip's edge: "Bone Wind-C…",
   * "Patient Wate…"). No line runs past its box, the text keeps the 12 px floor, the rows don't
   * scroll and every chip keeps a 44 px tap area (beside its Spur gem, if it has one).
   */
  async talismanNamesScene() {
    const { page } = this;
    const sets = [
      // [your talismans, his talismans]: the review's two names, then the longest names.
      [['ta_patient_water_clock', 'bd_bone_wind_chime'], ['ta_teapot_of_second_steeping']],
      [['st_helm_of_the_first_defender'], ['pr_first_coin_of_the_mountain', 'ec_mu_the_hungering_standard']],
      [['bd_the_bell_that_says_wait', 'ta_emberglass_alembic'], ['ta_wanderers_satchel', 'ta_teapot_of_second_steeping']],
    ];
    const whole = new Set();
    let cuts = 0;
    for (const [si, [mine, his]] of sets.entries()) {
      await this.settle();
      await page.evaluate(
        ([mine, his]) => {
          const D = window.__lotusDev;
          const d = structuredClone(D.loadFixture('talismanGems', { hold: true }));
          const base = d.players.player.talismans[0];
          const mk = (owner, ids) => ids.map((id, i) => ({ ...base, uid: `names-${owner}-${i}`, defId: id, owner, exhausted: false, sick: false }));
          d.players.player.talismans = mk('player', mine);
          d.players.enemy.talismans = mk('enemy', his);
          D.loadFixture(d, { hold: true });
        },
        [mine, his],
      );
      await page.waitForFunction((n) => document.querySelectorAll('[data-testid="talisman"]').length === n, mine.length + his.length, { timeout: 10_000 });
      await this.settle();
      await this.checkDuelBars(`talisman names, set ${si + 1}, at ${this.tag}`);
      const m = await page.evaluate(() => {
        const chips = [...document.querySelectorAll('[data-testid="talisman"]')].map((chip) => {
          const name = chip.querySelector('.talisman-name');
          const r = chip.getBoundingClientRect();
          const gem = chip.closest('.talisman-slot')?.querySelector('[data-testid="spur-gem"]')?.getBoundingClientRect();
          const covered = gem ? Math.max(0, Math.min(r.right, gem.right) - Math.max(r.left, gem.left)) : 0;
          // His chips draw 34 px with a 44 px tap area (LR-08: an ::after reaching 5 px out).
          const after = getComputedStyle(chip, '::after');
          const reach = after.content !== 'none' ? Math.max(0, -parseFloat(after.top) || 0) + Math.max(0, -parseFloat(after.bottom) || 0) : 0;
          const out = { label: chip.getAttribute('aria-label') ?? chip.getAttribute('title') ?? '', w: r.width - covered, h: r.height + reach };
          if (!name) return out;
          const lines = [...name.querySelectorAll('.talisman-name-line')];
          const boxes = lines.length ? lines : [name];
          let shown = '';
          for (const b of boxes) {
            const t = b.textContent;
            shown += shown && !shown.endsWith('-') && !b.previousElementSibling?.classList.contains('is-hy') ? ` ${t}` : t;
          }
          return {
            ...out,
            shown,
            over: boxes.filter((b) => b.scrollWidth > b.clientWidth + 0.5).map((b) => `"${b.textContent}" ${b.scrollWidth}/${b.clientWidth}`),
            px: Math.min(...boxes.map((b) => parseFloat(getComputedStyle(b).fontSize))),
            sq: Math.min(...boxes.map((b) => parseFloat(getComputedStyle(b).getPropertyValue('--sq')) || 1)),
          };
        });
        const rows = [...document.querySelectorAll('.talisman-chips')].map((row) => [row.scrollWidth, row.clientWidth]);
        return { chips, rows };
      });
      const names = await page.evaluate((ids) => ids.map((id) => window.__lotus.engine.getCardDef(id).name), [...mine, ...his]);
      for (const [sw, cw] of m.rows) if (sw > cw + 1) fail(`${this.tag}: set ${si + 1}: a talisman row scrolls (${sw} px in ${cw})`);
      for (const c of m.chips) {
        if (c.w < 44 || c.h < 44) fail(`${this.tag}: set ${si + 1}: a talisman chip keeps only ${Math.round(c.w)}×${Math.round(c.h)} px to tap (44 wanted)`);
        if (c.shown === undefined) continue;
        const name = names.find((n) => c.label.includes(n)) ?? names.find((n) => n.startsWith(c.shown.replace(/…$/, '')));
        if (!name) fail(`${this.tag}: set ${si + 1}: the talisman name "${c.shown}" is none of ${names.join(', ')}`);
        if (c.over.length) fail(`${this.tag}: set ${si + 1}: "${name}" runs past its box: ${c.over.join('; ')}`);
        if (c.px < 12) fail(`${this.tag}: set ${si + 1}: "${name}" shows at ${c.px} px (12 px floor)`);
        if (c.shown === name) {
          whole.add(name);
          continue;
        }
        const head = c.shown.endsWith('…') ? c.shown.slice(0, -1) : null;
        const next = head === null ? '' : name.charAt(head.length);
        if (head === null || !head || !name.startsWith(head) || (next !== ' ' && !head.endsWith('-'))) {
          fail(`${this.tag}: set ${si + 1}: "${name}" shows as "${c.shown}" (whole, or cut after a whole word with "…")`);
        }
        cuts += 1;
      }
      await this.shot(`talisman-names-${si + 1}`);
    }
    for (const n of ['Bone Wind-Chime', 'Patient Water-Clock']) if (!whole.has(n)) fail(`${this.tag}: "${n}" is not shown whole on its chip`);
    log(`  ${this.tag} talisman names: ${whole.size} whole (${[...whole].join(', ')}), ${cuts} cut after a whole word; no line past its box, rows don't scroll, chips keep 44 px`);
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
    // K25 (WP14-PHONE-02): a long press shows its 0b reminder (touch never shows `title`) and
    // leaves Till dawn off.
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.waitForTimeout(650);
    await page.mouse.up();
    await this.waitDuel(() => /No pauses until your next Dawn/.test(document.querySelector('.toast')?.textContent ?? ''), null, 3_000, 'the Till dawn reminder after a long press');
    if ((await pill.getAttribute('aria-pressed')) !== 'false') fail(`${this.tag}: a long press on the Till dawn pill also set it`);
    await this.tap(pill);
    await this.waitDuel(() => document.querySelector('[data-testid="duel-screen"]').dataset.tillDawn === 'true', null, 5_000, 'Till dawn set');
    if ((await pill.getAttribute('aria-pressed')) !== 'true') fail(`${this.tag}: Till dawn does not show as pressed`);
    // ...and once set, the bar says so (no Slip in beside it: it could not wake you).
    const set = await this.phaseText();
    if (!/Till dawn: no pauses until your Dawn/.test(set.hint) || set.hintCut) fail(`${this.tag}: with Till dawn set the hint reads "${set.hint}"${set.hintCut ? ' (cut)' : ''}`);
    if (await this.visible(this.byTestId('slip-in'))) fail(`${this.tag}: Slip in is still offered under Till dawn`);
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
    // WP14-PHONE-04: a one- or two-line toast over the enemy bar (not a half-width column of 3-5 lines).
    const recap = await page.evaluate(() => {
      const el = document.querySelector('[data-testid="slept-recap"]');
      if (!el) return null;
      const range = document.createRange();
      range.selectNodeContents(el);
      const tops = new Set([...range.getClientRects()].filter((r) => r.width > 0).map((r) => Math.round(r.top)));
      const r = el.getBoundingClientRect();
      return { lines: tops.size, width: Math.round(r.width), height: Math.round(r.height), text: el.textContent };
    });
    if (recap && recap.lines > 2) fail(`${this.tag}: the "While you slept" recap takes ${recap.lines} lines (${recap.width}×${recap.height} px): "${recap.text}"`);
    await this.shot('till-dawn-recap');
    // P3-PROD-01: the recap goes about 5 s after it shows, even while you act (a shrine here).
    const shrine = (await this.duel()).players.player.hand.find((c) => c.defId === 'shrine_ember');
    if (!shrine) fail(`${this.tag}: no shrine in hand at your Dawn to act with`);
    await this.tapPlay(shrine.uid, null);
    if ((await this.duel()).players.player.hand.some((c) => c.uid === shrine.uid)) fail(`${this.tag}: the shrine was not played`);
    await this.waitDuel(() => !document.querySelector('[data-testid="slept-recap"]'), null, 9_000, 'the recap to hide about 5 s after your Dawn');
    const shownMs = Math.round(await page.evaluate(() => performance.now() - window.__seen['slept-recap']));
    if (shownMs < 4_500 || shownMs > 6_500) fail(`${this.tag}: the recap showed for ${shownMs} ms (about 5000 wanted)`);
    log(`  ${this.tag} Till dawn: his rite at your spirit, no wake / alert / haptic, recap shown for ${shownMs} ms though you played a shrine${recap ? ` (${recap.lines} line${recap.lines === 1 ? '' : 's'}, ${recap.width} px wide)` : ''}`);
  }

  /**
   * Big decks (WP-21): his turn with 40-card-deck counts. After his scripted Cinder Arrow the
   * opponent chip reads 10 / 33 / 25 (six digits) beside his recent plays and the Till dawn pill,
   * which drops its label for the room (`enemyStatsCrowded`): nothing on the stats row is cut,
   * the three sit side by side, and the pill keeps its 44 px.
   */
  async bigDecksScene() {
    const { page } = this;
    await this.load('bigDecks', { hold: true });
    await page.evaluate(() => {
      const dev = window.__lotusDev;
      dev.enemyAction((s) => {
        const arrow = s.players.enemy.hand.find((c) => c.defId === 'cinder_arrow');
        const swan = s.players.player.spirits[0];
        return arrow && swan ? { type: 'cast', player: 'enemy', uid: arrow.uid, target: { kind: 'spirit', uid: swan.uid } } : null;
      });
      dev.holdEnemy(false);
    });
    // Hold him again as soon as the arrow shows in his recent plays (still his turn).
    await this.waitDuel(
      () => {
        const shown = !!document.querySelector('[data-testid="recent-plays"]');
        if (shown) window.__lotusDev.holdEnemy(true);
        return shown;
      },
      null,
      15_000,
      'his Cinder Arrow in his recent plays',
    );
    await this.settle();
    await this.checkDuelBars(`big decks at ${this.tag}`);
    const row = await page.evaluate(() => {
      const box = (el) => {
        if (!el) return null;
        const r = el.getBoundingClientRect();
        return { left: Math.round(r.left * 10) / 10, right: Math.round(r.right * 10) / 10, width: Math.round(r.width * 10) / 10, height: Math.round(r.height * 10) / 10 };
      };
      const pill = document.querySelector('[data-testid="till-dawn"]');
      const label = pill?.querySelector('.till-dawn-label');
      return {
        chipLabel: document.querySelector('[data-testid="opponent-chip"]')?.getAttribute('aria-label') ?? '',
        chip: box(document.querySelector('[data-testid="opponent-chip"]')),
        plays: box(document.querySelector('[data-testid="recent-plays"]')),
        pill: box(pill),
        compact: !!pill?.classList.contains('is-compact'),
        labelShown: !!label && label.getBoundingClientRect().width > 0,
      };
    });
    if (!/10 in hand, 33 in deck, 2\d in the Fallen pile/.test(row.chipLabel)) fail(`${this.tag}: the opponent chip reads "${row.chipLabel}" (10 / 33 / 25+ wanted)`);
    if (!row.chip || !row.plays || !row.pill) fail(`${this.tag}: big decks: chip, recent plays or Till dawn pill missing: ${JSON.stringify(row)}`);
    if (!row.compact || row.labelShown) fail(`${this.tag}: big decks: the Till dawn pill keeps its label beside a six-digit chip`);
    if (row.pill.width < 43.5 || row.pill.height < 43.5) fail(`${this.tag}: big decks: the Till dawn pill is ${row.pill.width}×${row.pill.height} px`);
    if (row.plays.width < 21) fail(`${this.tag}: big decks: his recent plays are ${row.plays.width} px wide (one play, 21 px, wanted)`);
    if (row.chip.right > row.plays.left + 0.5 || row.plays.right > row.pill.left + 0.5) fail(`${this.tag}: big decks: the stats row overlaps: ${JSON.stringify(row)}`);
    await this.shot('big-decks-bar');
    await page.evaluate(() => window.__lotusDev.holdEnemy(false));
    log(`  ${this.tag} big decks: chip ${row.chip.width} px (10 / 33 / 25), recent plays ${row.plays.width} px, Till dawn ${row.pill.width} px without its label`);
  }

  /**
   * WP14-PHONE-06: elite and boss bars. On his turn the name row holds his name, the Elite or
   * Boss tag, his relic chip and his energy pips, with the Till dawn pill beside them: the bar
   * lint passes (nothing cut, 44 px pads), the relic chip keeps its 28 px and its pad stays on
   * screen, and the name ellipsizes first but still shows a few letters.
   */
  async eliteBarScene() {
    const { page } = this;
    const seen = [];
    for (const [fixture, opponentId, tier] of [
      ['eliteBar', 'grandmother_hollyhock', 'Elite'],
      ['bossBar', 'sunken_sovereign', 'Boss'],
    ]) {
      await this.load(fixture, { hold: true, opponentId });
      await this.byTestId('till-dawn').waitFor();
      await this.settle();
      await this.checkDuelBars(`the ${tier.toLowerCase()} bar at ${this.tag}`);
      const bar = await page.evaluate(() => {
        const root = document.querySelector('.enemy-bar');
        const name = root.querySelector('.bar-name');
        const relic = root.querySelector('.enemy-relics .relic-compact');
        const r = relic?.getBoundingClientRect();
        const pad = relic ? getComputedStyle(relic, '::after') : null;
        return {
          name: name?.textContent ?? '',
          nameW: name ? Math.round(name.getBoundingClientRect().width) : 0,
          tag: root.querySelector('.tier-tag')?.textContent ?? '',
          relic: r ? { w: Math.round(r.width * 10) / 10, h: Math.round(r.height * 10) / 10, padTop: Math.round((r.top + parseFloat(pad.top)) * 10) / 10 } : null,
          pips: !!root.querySelector('[data-testid="enemy-energy"]'),
        };
      });
      if (bar.tag !== tier) fail(`${this.tag}: the ${fixture} bar shows the tag "${bar.tag}" (${tier} wanted)`);
      if (!bar.relic) fail(`${this.tag}: the ${fixture} bar shows no relic chip`);
      if (bar.relic.w < 27.5 || bar.relic.h < 27.5) fail(`${this.tag}: the ${tier.toLowerCase()}'s relic chip is squeezed to ${bar.relic.w}×${bar.relic.h} px`);
      if (bar.relic.padTop < -0.5) fail(`${this.tag}: the ${tier.toLowerCase()}'s relic pad starts ${bar.relic.padTop} px above the screen`);
      if (bar.nameW < 40) fail(`${this.tag}: "${bar.name}" shows in ${bar.nameW} px beside the ${tier} tag and relic`);
      await this.shot(`${fixture}-bar`);
      seen.push(`${bar.name} (${tier}): name ${bar.nameW} px, relic ${bar.relic.w}×${bar.relic.h} px (pad from y ${bar.relic.padTop}), pips ${bar.pips ? 'shown' : 'none'}`);
    }
    await page.evaluate(() => window.__lotusDev.holdEnemy(false));
    log(`  ${this.tag} elite and boss bars: ${seen.join('; ')}`);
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
        const rec = (window.__beat = { tap: 0, considers: 0, considersEnd: 0, dawn: 0, title: '', handAtDawn: [] });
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
          if (!rec.dawn && root.getAttribute('data-active') === 'enemy') {
            rec.dawn = now;
            rec.handAtDawn = window.__lotusDev.getDuel().players.enemy.hand.map((c) => c.defId);
          }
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
      const heldBefore = await page.evaluate(() => window.__lotusDev.getDuel().players.enemy.hand.map((c) => c.defId));
      const end = this.byTestId('main-action');
      await this.controlReady(end);
      if ((await end.getAttribute('data-label')) !== 'End turn') fail(`${this.tag}: ${name}: the primary is not "End turn"`);
      await this.tap(end);
      await this.waitDuel(() => !!window.__beat.dawn, null, 10_000, `${name}: his Dawn`);
      const rec = await page.evaluate(() => window.__beat);
      // The comparison needs the same visible outcome: he passes at your Dusk in both runs.
      if (!heldBefore.every((id) => rec.handAtDawn.includes(id))) fail(`${this.tag}: ${name}: Old Ruo cast from ${heldBefore.join(', ')} at your Dusk; this scene needs a hand he passes on (devHooks.ts beatSpec)`);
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

  /**
   * The P6 gate (5.7, R-P2): a Spur in your block step. The gems used to hide while you chose
   * attackers or blocks, so a Spur the AI-guided bot picked there had nothing to tap. His Swan
   * attacks; Where the Bees Winter's gem shows; its Spur gives your Swan +1/+1; back in the block
   * step, your Swan blocks his.
   */
  async blockSpurScene() {
    const { page } = this;
    await this.load('blockSpur', { hold: true });
    await this.enemyAttacks();
    const d0 = await this.duel();
    const bees = d0.players.player.spirits.find((s) => s.defId === 'bd_where_the_bees_winter').uid;
    const swan = d0.players.player.spirits.find((s) => s.defId === 'mistveil_swan').uid;
    const attacker = d0.combat.attackers[0];
    const gem = page.locator(`[data-testid="spirit"][data-uid="${bees}"] [data-testid="spur-gem"]`);
    try {
      await gem.waitFor({ timeout: 5_000 });
    } catch {
      fail(`${this.tag}: no Spur gem on Where the Bees Winter while you choose blocks`);
    }
    if ((await gem.getAttribute('data-state')) !== 'ready') fail(`${this.tag}: the block step's Spur gem is not ready`);
    await this.checkDuelBars(`the block step with a Spur gem at ${this.tag}`);
    await this.shot('block-spur-gem');
    await this.tap(gem);
    await this.byTestId('spur-popover').waitFor();
    await this.tap(this.byTestId('spur-use'));
    await page.locator('.duel-screen.is-targeting').waitFor();
    await this.tap(page.locator(`[data-testid="spirit"][data-uid="${swan}"].is-target`));
    await this.waitDuel(
      (u) => {
        const d = window.__lotusDev.getDuel();
        return d.bud.length > 0 || d.players.player.spirits.some((x) => x.uid === u && x.tempPower > 0);
      },
      swan,
      10_000,
      'the Spur on the Bud',
    );
    await this.unfurlAll('the block step\'s Spur');
    await page.locator('.duel-screen.is-blocking').waitFor({ timeout: 10_000 });
    const s = (await this.duel()).players.player.spirits.find((x) => x.uid === swan);
    if (s.tempPower !== 1 || s.tempToughness !== 1) fail(`${this.tag}: the block step's Spur gave ${s.tempPower}/${s.tempToughness}, expected +1/+1`);
    // Back in the block step: your Swan blocks his, then Confirm blocks.
    await this.tap(page.locator(`[data-testid="spirit"][data-uid="${attacker}"]`));
    await this.tap(page.locator(`[data-testid="spirit"][data-uid="${swan}"]`));
    await this.waitDuel(() => !document.querySelector('[data-testid="no-blocks"]'), null, 5_000, 'the block to be set');
    const confirm = this.byTestId('confirm-blocks');
    const { duel } = await this.info();
    await this.controlReady(confirm);
    await this.tapControl(confirm, duel, 'Confirm blocks');
    await this.waitDuel(() => window.__lotusDev.getDuel().phase === 'main2', null, 15_000, 'the combat to end');
    // Blocked: your life is untouched and his 2/1 Swan fell to your 3/2 one.
    const d1 = await this.duel();
    if (d1.players.player.life !== d0.players.player.life || d1.players.enemy.spirits.some((x) => x.uid === attacker)) {
      fail(`${this.tag}: after the block-step Spur the block did not hold (your life ${d0.players.player.life} → ${d1.players.player.life}, his Swan ${d1.players.enemy.spirits.some((x) => x.uid === attacker) ? 'still there' : 'fell'})`);
    }
    log(`  ${this.tag} block-step Spur: the gem shows while you choose blocks → Spur → +1/+1 → the block step again → one block confirmed`);
  }

  /** Plan 5.2 (P2-PROD-4's checklist, the P3 gate): a long Budding title never cuts the card name. */
  async longTitleScene() {
    const { page } = this;
    // Cards, then round-2 rows (carry, WP-06): an ability ("…'s ability → your Countess…", the
    // plan's own example) and a Spur, whose names must stay whole as the cards' do.
    const cases = [
      ['ec_sh_umbravore_the_lantern_eater', 'player', 'card'],
      ['ec_st_ten_thousand_year_tortoise', 'enemy', 'card'],
      ['duskwing_bat', 'player', 'card'],
      ['bd_the_bell_that_says_wait', 'enemy', 'card'],
      ['sparkcaller_imp', 'enemy', 'trigger'],
      ['everbud_sapling', 'player', 'spur'],
      // The P6b gate (360 smoke, turn 46): with its target this title fitted two lines only at
      // 11 px, under LR-01's 12 px floor. The font stops at 12 px and the target is dropped.
      ['shrinegate_golem', 'enemy', 'spur', 'ec_st_bellringer_sparrow', 0],
    ];
    const sizes = [];
    for (const [defId, side, kind, victimId = 'ec_sh_countess_of_the_unlit_hall', spurIndex = 1] of cases) {
      const cardName = await page.evaluate(
        ([id, who, k, victimDef, spurAt]) => {
          const dev = window.__lotusDev;
          const s = structuredClone(dev.loadFixture('tillDawn', { hold: true }));
          // A Spur here aims at a spirit of its own side; the rest at the other side's.
          const victim = k === 'spur' ? who : who === 'player' ? 'enemy' : 'player';
          s.active = who;
          s.phase = 'main1';
          const tmpl = s.players.player.spirits[0];
          s.players[victim].spirits.push({ ...structuredClone(tmpl), uid: 'u9001', defId: victimDef, owner: victim });
          if (k !== 'card') s.players[who].spirits.push({ ...structuredClone(tmpl), uid: 'u9004', defId: id, owner: who });
          const source =
            k === 'trigger'
              ? { kind: 'trigger', on: 'arrive', uid: 'u9004', defId: id }
              : k === 'spur'
                ? { kind: 'spur', uid: 'u9004', defId: id, index: spurAt }
                : { kind: 'card', card: { uid: 'u9003', defId: id, owner: who } };
          s.bud = [{ id: 'b9002', batch: 'b9002', controller: who, source, target: { kind: 'spirit', uid: 'u9001' } }];
          s.priority = who === 'player' ? 'enemy' : 'player';
          s.passedBy = null;
          s.lastAdd = who;
          dev.loadFixture(s, { hold: true });
          return window.__lotus.engine?.getCardDef ? window.__lotus.engine.getCardDef(id).name : null;
        },
        [defId, side, kind, victimId, spurIndex],
      );
      const name = cardName && (kind === 'trigger' ? `${cardName}'s ability` : kind === 'spur' ? `${cardName}'s Spur` : cardName);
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
      // WP14-PHONE-03: the hint under the Budding title is never cut (its short form under two lines).
      const hint = await this.phaseText();
      if (hint.hintCut) fail(`${this.tag}: the hint under "${r.title}" is cut: "${hint.hint}"`);
      if (name && !r.name.endsWith(name)) fail(`${this.tag}: the Budding title "${r.title}" does not carry ${name}`);
      if (r.clamped || !r.nameWhole) fail(`${this.tag}: the Budding title cuts the card name: "${r.title}" (${r.px} px, target ${r.targetShown ? 'shown' : 'dropped'})`);
      // LR-01: the title never shrinks under the 12 px floor (the P6b gate: 11 px at 360).
      if (r.px < 12) fail(`${this.tag}: the Budding title "${r.title}" shrank to ${r.px} px, under the 12 px floor (target ${r.targetShown ? 'shown' : 'dropped'})`);
      sizes.push(`${kind === 'card' ? '' : `${kind} `}${r.px}px${r.targetShown ? '' : ' (no target)'}`);
    }
    await this.shot('long-title');
    await this.checkDuelBars(`long title at ${this.tag}`);
    log(`  ${this.tag} long titles: card, ability and Spur names whole (${sizes.join(', ')})`);
  }

  // ---- WP-08: combat and the round-2 choice surfaces (5.6, 5.4a–5.4d, 5.12) -------------

  tile(uid) {
    return this.page.locator(`[data-testid="spirit"][data-uid="${uid}"]`);
  }

  /** The uid of the `i`-th spirit `defId` on `side`'s battlefield. */
  async spiritUid(side, defId, i = 0) {
    const d = await this.duel();
    const uid = d.players[side].spirits.filter((x) => x.defId === defId)[i]?.uid;
    if (!uid) fail(`${this.tag}: no ${defId} on ${side}'s side`);
    return uid;
  }

  /**
   * 5.12: inside the surface `sel` (and the duel bars): no overflow, every button at least
   * 44 px each way, and no visible text under 12 px.
   */
  async checkSurface(sel, where) {
    await this.checkDuelBars(where);
    const bad = await this.page.evaluate((selector) => {
      const out = [];
      const roots = [...document.querySelectorAll(selector)];
      if (!roots.length) return [`${selector} is not on screen`];
      const vw = document.documentElement.clientWidth;
      for (const root of roots) {
        const rr = root.getBoundingClientRect();
        if (rr.left < -1 || rr.right > vw + 1) out.push(`${selector} sticks out of the screen (${Math.round(rr.left)}–${Math.round(rr.right)} of ${vw})`);
        for (const el of [root, ...root.querySelectorAll('*')]) {
          const cs = getComputedStyle(el);
          if (cs.display === 'none' || cs.visibility === 'hidden') continue;
          const r = el.getBoundingClientRect();
          if (r.width === 0 && r.height === 0) continue;
          // Overflow: a box whose content is wider than it (and doesn't scroll on purpose; a
          // tile's name line ends in an ellipsis by design, the details show it whole).
          const clipped = cs.textOverflow === 'ellipsis' || el.classList.contains('sr-only');
          // A Thicket hangs past its tile's sides by design (it may be wider than the tile); its
          // own checks (on screen, off the bars, off names and other tiles) cover it. Measured
          // without it, the tile must still hold its contents.
          const thickets = el.classList.contains('has-thicket') ? [...el.querySelectorAll(':scope .thicket')] : [];
          for (const t of thickets) t.style.display = 'none';
          const sw = el.scrollWidth;
          for (const t of thickets) t.style.removeProperty('display');
          if (!clipped && sw > el.clientWidth + 1 && cs.overflowX !== 'auto' && cs.overflowX !== 'scroll' && el.clientWidth > 0 && !['svg', 'path', 'img'].includes(el.tagName.toLowerCase())) {
            out.push(`${el.tagName.toLowerCase()}.${[...el.classList].join('.')} overflows (${sw} > ${el.clientWidth})`);
          }
          if (el.matches('button, [role="button"]') && !el.closest('[aria-hidden="true"]')) {
            if (r.width < 43.5 || r.height < 43.5) out.push(`tap target "${el.getAttribute('data-testid') || el.getAttribute('aria-label') || el.className}" is ${r.width.toFixed(1)}×${r.height.toFixed(1)} px`);
          }
          const text = [...el.childNodes].filter((n) => n.nodeType === 3 && n.textContent.trim()).map((n) => n.textContent.trim()).join(' ');
          // Decorative layers (aria-hidden: the Bud's peel/pulse miniatures) are pictures, not text.
          if (text && !el.closest('.sr-only, [aria-hidden="true"]') && parseFloat(cs.fontSize) < 11.95) out.push(`"${text.slice(0, 30)}" (${el.tagName.toLowerCase()}.${[...el.classList].join('.')}) is ${cs.fontSize} (12 px floor)`);
        }
      }
      return out;
    }, sel);
    if (bad.length) fail(`${this.tag}: ${where}:\n  ${[...new Set(bad)].join('\n  ')}`);
  }

  /** His turn: he goes to blows with every spirit (or `pick`). */
  async enemyAttacks(pick = null) {
    await this.page.evaluate((p) => {
      const dev = window.__lotusDev;
      dev.enemyAction((s) => (s.phase === 'main1' && s.bud.length === 0 && s.priority === null ? { type: 'goToCombat', player: 'enemy' } : null));
      dev.enemyAction((s) =>
        s.phase === 'declareAttackers'
          ? { type: 'declareAttackers', player: 'enemy', attackers: s.players.enemy.spirits.filter((x) => !p || p.includes(x.defId)).map((x) => x.uid) }
          : null,
      );
      dev.holdEnemy(false);
    }, pick);
    await this.page.locator('.duel-screen.is-blocking').waitFor({ timeout: 20_000 });
  }

  /** Tap the pinned primary while it reads Unfurl (you hold the say), until `done` holds. */
  async unfurlUntil(done, what) {
    for (let i = 0; i < 12; i++) {
      await this.waitDuel(
        (fn) => {
          const d = window.__lotusDev.getDuel();
          return new Function('d', `return (${fn})(d)`)(d) || (d.priority === 'player' && !d.choices.length && d.bud.length > 0);
        },
        done.toString(),
        20_000,
        what,
      );
      if (await this.page.evaluate((fn) => new Function('d', `return (${fn})(d)`)(window.__lotusDev.getDuel()), done.toString())) return;
      const main = this.byTestId('main-action');
      await this.controlReady(main);
      const label = await main.getAttribute('data-label');
      if (label !== 'Unfurl') fail(`${this.tag}: waiting for ${what}, the primary reads "${label}", expected "Unfurl"`);
      await this.unfurlOnce(main);
    }
    fail(`${this.tag}: ${what} never came`);
  }

  /**
   * Tap Unfurl once and wait for the log to move. (Not tapControl: a card unfurling into its
   * own arrival ability leaves the duel's signature as it was, one item on the Bud and your
   * say, and a retap would unfurl the ability too.)
   */
  async unfurlOnce(main) {
    const n = await this.page.evaluate(() => window.__lotusDev.getDuel().log.length);
    for (let i = 0; i < 3; i++) {
      await this.controlReady(main);
      await this.tap(main);
      try {
        await this.page.waitForFunction((k) => window.__lotusDev.getDuel().log.length !== k, n, { timeout: 2_000, polling: 50 });
        return;
      } catch {
        // The tap fell in a debounce: tap again.
      }
    }
    fail(`${this.tag}: tapping Unfurl did nothing`);
  }

  /** Record whether a surface ever appeared (it can be brief). */
  async watchFor(testId) {
    await this.page.evaluate((id) => {
      const rec = (window.__appeared ??= {});
      rec[id] = !!document.querySelector(`[data-testid="${id}"]`);
      const obs = new MutationObserver(() => {
        if (document.querySelector(`[data-testid="${id}"]`)) rec[id] = true;
      });
      obs.observe(document.body, { childList: true, subtree: true });
    }, testId);
  }

  /**
   * The 350 ms debounce (5.4b, 5.4d): the moment `testId` appears, click it twice (at once and
   * 120 ms later, both inside the debounce) and note whether the choice was still open 200 ms
   * after. Call before the surface opens; read `window.__early[testId]` after.
   */
  async armEarlyTap(testId) {
    await this.page.evaluate((id) => {
      const rec = (window.__early ??= {});
      rec[id] = { clicked: 0, stillOpen: null };
      const obs = new MutationObserver(() => {
        const el = document.querySelector(`[data-testid="${id}"]`);
        if (!el) return;
        obs.disconnect();
        const before = window.__lotusDev.getDuel().choices.length;
        el.click();
        rec[id].clicked++;
        setTimeout(() => {
          document.querySelector(`[data-testid="${id}"]`)?.click();
          rec[id].clicked++;
        }, 120);
        setTimeout(() => {
          rec[id].stillOpen = before > 0 && window.__lotusDev.getDuel().choices.length === before;
        }, 320);
      });
      obs.observe(document.body, { childList: true, subtree: true });
    }, testId);
  }

  async expectEarlyTapIgnored(testId, what) {
    await this.waitDuel((id) => window.__early?.[id]?.stillOpen !== null, testId, 5_000, `the early taps on ${what}`);
    const rec = await this.page.evaluate((id) => window.__early[id], testId);
    if (rec.clicked < 2 || !rec.stillOpen) fail(`${this.tag}: ${what} took a tap inside its 350 ms debounce (${JSON.stringify(rec)})`);
  }

  /**
   * P4-PROD-01: the moment `testId` first appears, note the effects still playing under it (the
   * cast spotlights, the Bud's peels, sparks and pinches, falling ghosts) with more than 100 ms to
   * go. Call before the surface opens; check with `expectNoFxUnder`.
   */
  async armFxUnder(testId) {
    await this.page.evaluate((id) => {
      const rec = (window.__fxUnder ??= {});
      rec[id] = null;
      const look = () => {
        if (!document.querySelector(`[data-testid="${id}"]`)) return false;
        const els = [...document.querySelectorAll('[data-testid="enemy-cast"], [data-testid="own-cast"], [data-testid^="bud-fx-"], .spirit.is-ghost')];
        rec[id] = els.flatMap((el) =>
          el
            .getAnimations({ subtree: true })
            .filter((a) => {
              if (a.playState !== 'running') return false;
              const t = a.effect?.getComputedTiming?.();
              if (!t || t.iterations === Infinity) return false;
              return (Number(t.endTime) || 0) - (Number(a.currentTime) || 0) > 100;
            })
            .map((a) => `${el.getAttribute('data-testid') || [...el.classList].slice(0, 2).join('.')}:${a.animationName ?? 'animation'}`),
        );
        return true;
      };
      if (look()) return;
      const obs = new MutationObserver(() => {
        if (look()) obs.disconnect();
      });
      obs.observe(document.body, { childList: true, subtree: true });
    }, testId);
  }

  async expectNoFxUnder(testId, what) {
    await this.waitDuel((id) => window.__fxUnder?.[id] !== null && window.__fxUnder?.[id] !== undefined, testId, 20_000, `${what} to appear`);
    const playing = await this.page.evaluate((id) => window.__fxUnder[id], testId);
    if (playing.length) fail(`${this.tag}: ${what} appeared while the board still played ${[...new Set(playing)].join(', ')} (P4-PROD-01)`);
  }

  /** The duel log's lines (plain text). */
  async logLines() {
    return this.page.evaluate(() => (window.__lotusDev.getDuel().log ?? []).map((l) => (typeof l === 'string' ? l : (l.text ?? JSON.stringify(l)))));
  }

  /**
   * 5.6 (5.12): a Thicket block. He attacks with Scorchhorn Bison (5/3) and Mistveil Swan (2/1,
   * Drift); Pillar Sage can't block the Swan (the reason, a shake); Needlecrown Saguaro and Too
   * Tall to Argue With join on the Bison: "Thicket ×2 · 5 vs 6" with both fanned. The Glimpse
   * marks every spirit in combat inside its tile, at least 12 px, and your life chip −2.
   */
  async thicketScene() {
    const { page } = this;
    await this.load('thicket', { hold: true });
    await this.enemyAttacks();
    const bison = await this.spiritUid('enemy', 'em_scorchhorn_bison');
    const swan = await this.spiritUid('enemy', 'mistveil_swan');
    const saguaro = await this.spiritUid('player', 'ec_bl_needlecrown_saguaro');
    const stalker = await this.spiritUid('player', 'ec_sh_hollowhorn_stalker');
    const sage = await this.spiritUid('player', 'pillar_sage');
    // LR-22: the how-to whole beside both buttons.
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    const how = await this.phaseText();
    if (how.hintCut) fail(`${this.tag}: the block how-to "${how.hint}" is cut off (info ${how.infoWidth} px)`);
    if (!/Tap again to add a Thicket/.test(how.hint)) fail(`${this.tag}: the block hint reads "${how.hint}"`);
    await this.shot('thicket-how');
    // An illegal join: the reason as a toast, and the attacker shakes.
    await this.tap(this.tile(sage));
    await this.tap(this.tile(swan));
    await this.waitDuel(() => !!document.querySelector('.toast'), null, 5_000, 'the reason Pillar Sage cannot block the Swan');
    const toast = (await page.locator('.toast').innerText()).trim();
    if (!/Needs Drift or Canopy to block it/.test(toast)) fail(`${this.tag}: the illegal join says "${toast}"`);
    if (!(await page.locator(`[data-uid="${swan}"] .fx-refuse`).count())) fail(`${this.tag}: the illegal join did not shake the Swan`);
    // Close V4: the reason sits over his bar, not over the board's spirits (it hid his attackers'
    // ⚔ badges at 360×640), and taps go through it.
    const toastBox = await page.evaluate(async () => {
      const t = document.querySelector('.toast');
      // Read it where it rests, after its entrance (which slides it down from above).
      const settled = Promise.all(t.getAnimations().filter((a) => a.effect?.getComputedTiming().iterations !== Infinity).map((a) => a.finished.catch(() => {})));
      await Promise.race([settled, new Promise((res) => setTimeout(res, 1500))]);
      const r = t.getBoundingClientRect();
      const hit = (b) => r.left < b.right - 0.5 && r.right > b.left + 0.5 && r.top < b.bottom - 0.5 && r.bottom > b.top + 0.5;
      const under = [...document.querySelectorAll('[data-testid="spirit"], [data-testid="pair-badge"]')]
        .filter((el) => hit(el.getBoundingClientRect()))
        .map((el) => el.dataset.uid ?? el.textContent);
      // Drop 2 carry: nor over his bar (name, life, counters), when the hand area has room.
      const bar = document.querySelector('.enemy-bar')?.getBoundingClientRect();
      return { top: Math.round(r.top), bottom: Math.round(r.bottom), under, taps: getComputedStyle(t).pointerEvents, overBar: !!bar && hit(bar) };
    });
    if (toastBox.under.length) fail(`${this.tag}: the reason toast (${toastBox.top}–${toastBox.bottom}) covers ${toastBox.under.join(', ')}`);
    if (toastBox.overBar) fail(`${this.tag}: the reason toast (${toastBox.top}–${toastBox.bottom}) covers his bar`);
    if (toastBox.taps !== 'none') fail(`${this.tag}: the reason toast in the duel catches taps (pointer-events ${toastBox.taps})`);
    await this.tap(this.tile(sage)); // drop the pending blocker
    // The Thicket: two blockers on the Bison.
    await this.tap(this.tile(saguaro));
    await this.tap(this.tile(bison));
    await this.tap(this.tile(stalker));
    await this.tap(this.tile(bison));
    const chip = page.locator(`[data-uid="${bison}"] [data-testid="thicket-chip"]`);
    await chip.waitFor({ timeout: 5_000 });
    const chipText = await chip.getAttribute('data-text');
    if (chipText !== 'Thicket ×2 · 5 vs 6') fail(`${this.tag}: the Thicket chip reads "${chipText}"`);
    // Drop 2 carry: the Thicket never sits on the phase bar's top edge (at 360x640 it goes above
    // the Bison), nor under his bar.
    const thicketPlace = await page.evaluate(async (b) => {
      // Placed in the frame after the commit that added the chip (beforePaint), so read it painted.
      await new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(res)));
      const th = document.querySelector(`[data-uid="${b}"] [data-testid="thicket"]`).getBoundingClientRect();
      const bar = document.querySelector('[data-testid="phase-bar"]').getBoundingClientRect();
      const top = document.querySelector('.enemy-bar').getBoundingClientRect();
      const hit = (r) => th.left < r.right - 0.5 && th.right > r.left + 0.5 && th.top < r.bottom - 0.5 && th.bottom > r.top + 0.5;
      const others = [...document.querySelectorAll('[data-testid="spirit"]')]
        .filter((t) => t.dataset.uid !== String(b) && hit(t.getBoundingClientRect()))
        .map((t) => t.dataset.uid);
      const vw = document.documentElement.clientWidth;
      return {
        top: Math.round(th.top),
        bottom: Math.round(th.bottom),
        onBar: th.bottom > bar.top + 0.5,
        underHisBar: th.top < top.bottom - 0.5,
        offScreen: th.left < -0.5 || th.right > vw + 0.5,
        others,
      };
    }, bison);
    if (thicketPlace.onBar || thicketPlace.underHisBar) fail(`${this.tag}: the Thicket (${thicketPlace.top}–${thicketPlace.bottom}) sits on ${thicketPlace.onBar ? 'the phase bar' : 'his bar'}`);
    if (thicketPlace.offScreen) fail(`${this.tag}: the Thicket runs off the screen`);
    if (thicketPlace.others.length) fail(`${this.tag}: the Thicket covers other tiles (${thicketPlace.others.join(', ')})`);
    const fan = await page.locator(`[data-uid="${bison}"] .thicket-fan-card`).count();
    if (fan !== 2) fail(`${this.tag}: the Thicket fans ${fan} blockers, expected 2`);
    // The Glimpse (FC-02): marks inside the tiles, at least 12 px; your life −2 (the Swan).
    // PF-01: it is worked out after the frame that changed the blocks has painted.
    await page
      .waitForFunction((b) => [...document.querySelectorAll(`[data-uid="${b}"] [data-testid="glimpse-mark"]`)].some((m) => m.querySelector('[data-icon="fallen"]')), bison, { timeout: 3_000 })
      .catch(() => {});
    const marks = await page.evaluate(() =>
      [...document.querySelectorAll('[data-testid="glimpse-mark"]')].map((m) => {
        const t = m.closest('[data-testid="spirit"]').getBoundingClientRect();
        const r = m.getBoundingClientRect();
        return {
          uid: m.closest('[data-testid="spirit"]').dataset.uid,
          // AU-03: the mark's glyph is an icon (🥀 is the `fallen` icon).
          text: m.textContent,
          icon: m.querySelector('[data-icon]')?.getAttribute('data-icon') ?? null,
          px: parseFloat(getComputedStyle(m).fontSize),
          inside: r.left >= t.left - 0.5 && r.right <= t.right + 0.5 && r.top >= t.top - 0.5 && r.bottom <= t.bottom + 0.5,
        };
      }),
    );
    const life = await page.locator('[data-testid="player-portrait"] [data-testid="glimpse-life"]').innerText().catch(() => '');
    // The Bison takes 1 + 3 and falls; its 5 go 3 to the Stalker (falls) and the rest with it.
    if (marks.length < 2) fail(`${this.tag}: the Glimpse marks ${marks.length} spirits (${JSON.stringify(marks)})`);
    for (const m of marks) {
      if (m.px < 12) fail(`${this.tag}: a Glimpse mark is ${m.px} px (12 px floor)`);
      if (!m.inside) fail(`${this.tag}: a Glimpse mark sticks out of its tile (LR-10)`);
    }
    if (!marks.some((m) => m.uid === bison && m.icon === 'fallen')) fail(`${this.tag}: the Glimpse doesn't show the Bison falling: ${JSON.stringify(marks)}`);
    if (life.trim() !== '−2') fail(`${this.tag}: your life chip reads "${life}", expected −2`);
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    const glimpseHint = await this.phaseText();
    if (!/if nothing changes$/.test(glimpseHint.hint) || glimpseHint.hintCut) fail(`${this.tag}: the hint with blocks planned reads "${glimpseHint.hint}"${glimpseHint.hintCut ? ' (cut off)' : ''}`);
    // LR-10: the pair badges stay inside their tiles.
    const badges = await page.evaluate(() =>
      [...document.querySelectorAll('[data-testid="pair-badge"]')].filter((b) => {
        const t = b.closest('[data-testid="spirit"]').getBoundingClientRect();
        const r = b.getBoundingClientRect();
        return r.top < t.top - 0.5 || r.bottom > t.bottom + 0.5;
      }).length,
    );
    if (badges) fail(`${this.tag}: ${badges} pair badges sit outside their tiles (LR-10)`);
    const named = await this.thicketsOverNames();
    if (named.length) fail(`${this.tag}: a Thicket covers a spirit's name: ${named.join('; ')}`);
    await this.checkSurface('[data-testid="field-enemy"], [data-testid="field-player"]', `the Thicket at ${this.tag}`);
    await this.shot('thicket');
    // Unassign the Stalker (a tap), then join it again.
    await this.tap(this.tile(stalker));
    await this.waitDuel((u) => (document.querySelector(`[data-uid="${u}"] [data-testid="thicket-chip"]`) ?? null) === null, bison, 5_000, 'the Thicket to break up');
    await this.tap(this.tile(stalker));
    await this.tap(this.tile(bison));
    await chip.waitFor({ timeout: 5_000 });
    const confirm = this.byTestId('confirm-blocks');
    const { duel } = await this.info();
    await this.tapControl(confirm, duel, 'Confirm blocks');
    await this.waitDuel(() => window.__lotusDev.getDuel().phase !== 'declareBlockers', null, 10_000, 'the Thicket to be declared');
    const d = await this.duel();
    const declared = Object.entries(d.combat?.blocks ?? {}).filter(([, a]) => a === bison).length;
    if (d.combat && declared !== 2) fail(`${this.tag}: the declared Thicket holds ${declared} blockers`);
    log(`  ${this.tag} Thicket: "${chipText}", fan of 2, illegal join "${toast}", ${marks.length} Glimpse marks (${marks.map((m) => m.icon ?? m.text).join(' ')}), life −2`);
  }

  /**
   * FC-05 and the Rake (5.6, 5.12): tap Wildfire Wyrm in main1 (gold outline, `Attack ×1`), tap
   * it: no attack step. He blocks with five; at your Brink the `Rake` chip opens the sheet:
   * needs per row, 🌵 on the Nettle rows, `→ Old Ruo` locked; it scrolls inside at 360×640.
   */
  async rakeScene() {
    const { page } = this;
    await this.load('rake', { hold: true });
    const wyrm = await this.spiritUid('player', 'wildfire_wyrm');
    await this.tap(this.tile(wyrm));
    await this.waitDuel((u) => !!document.querySelector(`[data-uid="${u}"].is-planned`), wyrm, 5_000, 'the planned attacker');
    if (!(await page.locator(`[data-uid="${wyrm}"] [data-testid="sword-ribbon"]`).count())) fail(`${this.tag}: the planned attacker has no sword ribbon (LR-10)`);
    const attack = this.byTestId('main-action');
    await this.controlReady(attack);
    const label = await attack.getAttribute('data-label');
    if (label !== 'Attack ×1') fail(`${this.tag}: with one planned attacker the primary reads "${label}"`);
    await this.shot('rake-planned');
    await page.evaluate(() => {
      const dev = window.__lotusDev;
      dev.enemyAction((s) =>
        s.phase === 'declareBlockers' && s.combat
          ? { type: 'declareBlockers', player: 'enemy', blocks: Object.fromEntries(s.players.enemy.spirits.map((x) => [x.uid, s.combat.attackers[0]])) }
          : null,
      );
      dev.holdEnemy(false);
    });
    const { duel } = await this.info();
    await this.tapControl(attack, duel, 'Attack ×1');
    // No attack step: the declaration goes out by itself after Rustle.
    await this.waitDuel(() => window.__lotusDev.getDuel().phase === 'brink' && window.__lotusDev.getDuel().priority === 'player', null, 20_000, 'your Brink');
    if (await this.visible(page.locator('.duel-screen.is-choosing-attack'))) fail(`${this.tag}: pre-selection still showed the attack step`);
    const rakeChip = this.byTestId('rake-chip');
    await rakeChip.waitFor({ timeout: 5_000 });
    await this.checkDuelBars(`Brink with the Rake chip at ${this.tag}`);
    const rakeNamed = await this.thicketsOverNames();
    if (rakeNamed.length) fail(`${this.tag}: the Thicket on your Wyrm covers a name: ${rakeNamed.join('; ')}`);
    await this.shot('rake-brink');
    await this.controlReady(rakeChip);
    await this.tap(rakeChip);
    const sheet = this.byTestId('rake-sheet');
    await sheet.waitFor();
    await page.waitForTimeout(450); // the sheet slides up
    const rows = page.locator('[data-testid="rake-row"]');
    const n = await rows.count();
    if (n !== 5) fail(`${this.tag}: the Rake sheet has ${n} blocker rows, expected 5`);
    const texts = await rows.allInnerTexts();
    if (!texts.every((t) => /needs \d/.test(t))) fail(`${this.tag}: a Rake row has no "needs N": ${JSON.stringify(texts)}`);
    // AU-03: the Nettle warning carries the nettle icon (it was 🌵).
    const nettles = await rows.evaluateAll((els) => els.filter((el) => el.querySelector('[data-icon="nettle"]')).length);
    if (nettles !== 2) fail(`${this.tag}: ${nettles} Rake rows warn of Nettle, expected 2`);
    const player = this.byTestId('rake-player');
    if ((await player.getAttribute('aria-disabled')) !== 'true') fail(`${this.tag}: the → Old Ruo row is enabled before every blocker has lethal`);
    if (!/→ Old Ruo/.test(await player.innerText())) fail(`${this.tag}: the Overgrow row reads "${await player.innerText()}"`);
    // 5.12: at 360×640 the body scrolls inside, the buttons stay on screen.
    const body = await page.evaluate(() => {
      const b = document.querySelector('.rake-sheet .sheet-body');
      const c = document.querySelector('[data-testid="rake-confirm"]').getBoundingClientRect();
      return { scrolls: b.scrollHeight > b.clientHeight + 1, confirmOn: c.bottom <= innerHeight + 0.5 && c.top >= 0 };
    });
    if (this.viewport[1] <= 640 && !body.scrolls) fail(`${this.tag}: the Rake sheet doesn't scroll inside at ${this.tag}`);
    if (!body.confirmOn) fail(`${this.tag}: the Rake sheet's Confirm is off screen`);
    await this.checkSurface('.rake-sheet', `the Rake sheet at ${this.tag}`);
    await this.shot('rake-sheet');
    // A long press clears a row, a tap adds 1 (the Swan's, scrolled into view), Auto restores.
    const auto = await page.evaluate(() => [...document.querySelectorAll('[data-testid="rake-row"]')].map((r) => Number(r.dataset.n)));
    const full = auto.findIndex((x) => x > 0);
    const nAt = (i) => page.evaluate((k) => Number(document.querySelectorAll('[data-testid="rake-row"]')[k].dataset.n), i);
    const held = rows.nth(full);
    await held.scrollIntoViewIfNeeded();
    await held.dispatchEvent('pointerdown', { pointerType: 'touch', isPrimary: true, pointerId: 3 });
    await page.waitForTimeout(800);
    await held.dispatchEvent('pointerup', { pointerType: 'touch', isPrimary: true, pointerId: 3 });
    await this.waitDuel((k) => Number(document.querySelectorAll('[data-testid="rake-row"]')[k].dataset.n) === 0, full, 3_000, 'a long press to clear a row');
    // A long press swallows the release's click for 900 ms (useLongPress); no release click came.
    await page.waitForTimeout(950);
    const last = rows.nth(n - 1);
    await last.scrollIntoViewIfNeeded();
    const before = await nAt(n - 1);
    await this.tap(last);
    await this.waitDuel(([k, b]) => Number(document.querySelectorAll('[data-testid="rake-row"]')[k].dataset.n) === b + 1, [n - 1, before], 3_000, 'a tap to add 1');
    await this.tap(this.byTestId('rake-auto'));
    await this.waitDuel((a) => [...document.querySelectorAll('[data-testid="rake-row"]')].map((r) => Number(r.dataset.n)).join() === a.join(), auto, 3_000, 'Auto to restore the split');
    const split = await page.evaluate(() => [...document.querySelectorAll('[data-testid="rake-row"]')].map((r) => Number(r.dataset.n)));
    const confirm = this.byTestId('rake-confirm');
    if (await confirm.isDisabled()) fail(`${this.tag}: Confirm is disabled on the Auto split ${split.join('/')}`);
    await this.tap(confirm);
    await page.locator('.rake-sheet').waitFor({ state: 'detached' });
    const d = await this.duel();
    const rake = d.combat?.rake?.[wyrm];
    if (!rake) fail(`${this.tag}: Confirm sent no Rake (combat.rake ${JSON.stringify(d.combat?.rake)})`);
    log(`  ${this.tag} Rake: planned → Attack ×1 → Brink; ${n} rows (${nettles} with the nettle icon), → Old Ruo locked, split ${split.join('/')} sent${body.scrolls ? ', body scrolls' : ''}`);
  }

  /** LR-03: an 8v8 board at 360×640; he attacks with all eight and every attacker shows. */
  /**
   * AU-09 (WP-19): each side's playmat in its deck's elements, meeting at the phase bar, with
   * the pond strip between; the strip's water flows, stops while the page is hidden or the
   * duel idles, and never loops under calm motion (the calm lint covers that).
   */
  async playmatScene() {
    const { page } = this;
    await this.load('eightByEight');
    // PF-01: the pictures are set a task after the board's first paint.
    await page.locator('[data-testid="playmat"].is-drawn').waitFor({ timeout: 5_000 });
    const r = await page.evaluate(() => {
      const mat = document.querySelector('[data-testid="playmat"]');
      const board = document.querySelector('.board')?.getBoundingClientRect();
      const bar = document.querySelector('[data-testid="phase-bar"]')?.getBoundingClientRect();
      const pond = document.querySelector('[data-testid="pond-strip"]');
      const sides = [...(mat?.querySelectorAll('.playmat-side') ?? [])].map((s) => getComputedStyle(s).backgroundImage);
      const water = pond?.querySelector('.playmat-pond-water');
      const flow = water ? water.getAnimations().length : 0;
      const split = mat ? parseFloat(getComputedStyle(mat).getPropertyValue('--mat-split')) : NaN;
      document.documentElement.classList.add('page-hidden');
      const hidden = water ? water.getAnimations().every((a) => a.playState === 'paused') : true;
      document.documentElement.classList.remove('page-hidden');
      return {
        mat: !!mat,
        enemy: mat?.dataset.enemy ?? '',
        player: mat?.dataset.player ?? '',
        sides,
        pond: !!pond,
        flow,
        hidden,
        splitOff: board && bar ? Math.abs(board.top + split - (bar.top + bar.height / 2)) : 99,
      };
    });
    if (!r.mat || !r.pond) fail(`${this.tag}: no playmat (${r.mat}) or pond strip (${r.pond}) under the board (AU-09)`);
    if (r.sides.length !== 2 || r.sides.some((b) => !/svg/.test(b))) fail(`${this.tag}: the playmat's two sides draw ${JSON.stringify(r.sides.map((b) => b.slice(0, 40)))}`);
    if (!r.enemy || !r.player) fail(`${this.tag}: the playmat names no elements (enemy "${r.enemy}", you "${r.player}")`);
    if (r.splitOff > 2) fail(`${this.tag}: the mats meet ${r.splitOff.toFixed(1)} px off the phase bar's middle`);
    if (r.flow === 0) fail(`${this.tag}: the pond strip's water does not flow`);
    if (!r.hidden) fail(`${this.tag}: the pond strip flows while the page is hidden`);
    await this.checkDuelBars(`the playmat at ${this.tag}`);
    await this.shot('playmat');
    log(`  ${this.tag} playmat: his ${r.enemy}, your ${r.player}; the pond strip flows and stops while hidden`);
  }

  /**
   * AF-14 (WP-19): at 5 life or less your heart cracks, the edges pulse and the heartbeat
   * plays (counted once); with his board able to finish you, the alarm is lethal. Both keep
   * the bars' 12 px and 44 px lints.
   */
  async lowLifeScene() {
    const { page } = this;
    const beats0 = await page.evaluate(() => window.__lotusDev.cues()['lethal.loop'] ?? 0);
    await this.load('lowLife');
    await page.waitForFunction(() => document.querySelector('[data-testid="duel-screen"]')?.dataset.alarm === 'low', null, { timeout: 5_000 }).catch(() => {});
    const low = await page.evaluate(() => ({
      alarm: document.querySelector('[data-testid="duel-screen"]')?.dataset.alarm,
      cracked: !!document.querySelector('[data-testid="player-life"][data-cracked]'),
      vignette: getComputedStyle(document.querySelector('[data-testid="life-vignette"]')).opacity,
      beats: window.__lotusDev.cues()['lethal.loop'] ?? 0,
    }));
    low.beats -= beats0;
    if (low.alarm !== 'low') fail(`${this.tag}: at 4 life against a 2-power board the alarm is "${low.alarm}", expected low`);
    if (!low.cracked) fail(`${this.tag}: at 4 life the heart does not crack`);
    if (!(Number(low.vignette) > 0)) fail(`${this.tag}: the low-life edges do not show (opacity ${low.vignette})`);
    if (low.beats !== 1) fail(`${this.tag}: the heartbeat started ${low.beats} times (once wanted)`);
    await this.checkDuelBars(`low life at ${this.tag}`);
    await this.shot('low-life');
    await this.load('lowLifeLethal');
    await page.waitForFunction(() => document.querySelector('[data-testid="duel-screen"]')?.dataset.alarm === 'lethal', null, { timeout: 5_000 }).catch(() => {});
    const lethal = await page.evaluate(() => document.querySelector('[data-testid="duel-screen"]')?.dataset.alarm);
    if (lethal !== 'lethal') fail(`${this.tag}: at 4 life against a 5-power board the alarm is "${lethal}", expected lethal`);
    await this.shot('low-life-lethal');
    log(`  ${this.tag} low life: cracked heart, edges at ${low.vignette}, heartbeat once; lethal against 5 power`);
  }

  /**
   * FC-21 (WP-19): a shrine dragged from the hand lights the shrine row (hot once over the
   * board), the field shows no drop zone, and the ghost says what release does.
   */
  async shrineDragScene() {
    const { page } = this;
    await this.load('lowLife');
    const uid = await page.evaluate(() => window.__lotusDev.getDuel().players.player.hand.find((c) => c.defId.startsWith('shrine_'))?.uid);
    if (!uid) fail(`${this.tag}: the lowLife fixture has no shrine in hand`);
    const card = page.locator(`[data-testid="hand-card"][data-uid="${uid}"]`);
    const b = await card.boundingBox();
    const x = b.x + Math.min(12, b.width / 4);
    const y = b.y + b.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x, y - 40, { steps: 4 });
    await page.mouse.move(x, y - 240, { steps: 8 });
    await page.waitForTimeout(250);
    const st = await page.evaluate(() => {
      const label = document.querySelector('[data-testid="drag-label"]');
      const r = label?.getBoundingClientRect();
      return {
        drop: document.querySelector('[data-testid="player-shrines"]')?.dataset.drop,
        label: label?.textContent ?? '',
        px: label ? parseFloat(getComputedStyle(label).fontSize) : 0,
        inside: r ? r.left >= -0.5 && r.right <= innerWidth + 0.5 : false,
        zone: !!document.querySelector('[data-testid="drop-zone"]'),
      };
    });
    await this.shot('shrine-drag');
    await page.mouse.up();
    if (st.drop !== 'hot') fail(`${this.tag}: a shrine over the board leaves the shrine row "${st.drop}" (hot wanted)`);
    if (!/shrine/i.test(st.label)) fail(`${this.tag}: the dragged shrine's label reads "${st.label}"`);
    if (st.px < 12 || !st.inside) fail(`${this.tag}: the drag label is ${st.px} px or off screen`);
    if (st.zone) fail(`${this.tag}: a dragged shrine shows the field's drop zone`);
    await this.waitDuel((u) => !window.__lotusDev.getDuel().players.player.hand.some((c) => c.uid === u), uid, 5_000, 'the dropped shrine to leave the hand');
    log(`  ${this.tag} shrine drag: the row lights, "${st.label}", no field drop zone; released, it is played`);
  }

  async eightByEightScene() {
    const { page } = this;
    await this.load('eightByEight', { hold: true });
    await this.enemyAttacks();
    await page.waitForTimeout(500);
    const r = await page.evaluate(() => {
      const d = window.__lotusDev.getDuel();
      const field = document.querySelector('[data-testid="field-enemy"]');
      const row = field.querySelector('.field-row').getBoundingClientRect();
      const hidden = d.combat.attackers.filter((u) => {
        const t = document.querySelector(`[data-testid="spirit"][data-uid="${u}"]`).getBoundingClientRect();
        return t.left < row.left - 1 || t.right > row.right + 1 || t.top < 0 || t.bottom > innerHeight || t.width < 40;
      });
      // AU-08: every spirit tile shows its rarity gem (the ::before of its body), not only mythics.
      const noGem = [...document.querySelectorAll('[data-testid="spirit"]')]
        .filter((t) => !/\brarity-(common|uncommon|rare|mythic)\b/.test(t.className) || getComputedStyle(t.querySelector('.spirit-body'), '::before').content === 'none')
        .map((t) => t.dataset.uid);
      return { n: d.combat.attackers.length, hidden: hidden.length, noGem, layout: field.dataset.layout, width: Math.round(document.querySelector(`[data-uid="${d.combat.attackers[0]}"]`).getBoundingClientRect().width) };
    });
    if (r.n !== 8) fail(`${this.tag}: ${r.n} attackers, expected 8`);
    if (r.hidden) fail(`${this.tag}: ${r.hidden} of 8 attackers are off screen while you block (layout ${r.layout})`);
    if (r.noGem.length) fail(`${this.tag}: ${r.noGem.length} spirit tiles show no rarity gem (AU-08): ${r.noGem.join(', ')}`);
    await this.checkDuelBars(`8v8 blocks at ${this.tag}`);
    await this.shot('8v8-block');
    log(`  ${this.tag} 8v8: every attacker on screen while you block (layout ${r.layout}, ${r.width} px tiles)`);
  }

  /**
   * The order sheet (5.4b, 5.12): under Till dawn, his Cinder Arrow fells your Ninelife
   * Gravecat beside Barrowlight Necromancer; Perennial and the recall need an order.
   */
  async orderScene() {
    const { page } = this;
    await this.load('order', { hold: true });
    const pill = this.byTestId('till-dawn');
    await pill.waitFor();
    await this.tap(pill);
    await this.waitDuel(() => window.__lotus.store.getState().stops.tillDawn === true, null, 3_000, 'Till dawn on');
    await this.armEarlyTap('order-confirm');
    await this.armFxUnder('order-sheet');
    await page.evaluate(() => {
      const dev = window.__lotusDev;
      dev.enemyAction((s) => {
        const arrow = s.players.enemy.hand.find((c) => c.defId === 'cinder_arrow');
        const cat = s.players.player.spirits.find((x) => x.defId === 'ec_sh_ninelife_gravecat');
        return arrow && cat ? { type: 'cast', player: 'enemy', uid: arrow.uid, target: { kind: 'spirit', uid: cat.uid } } : null;
      });
      dev.holdEnemy(false);
    });
    const sheet = this.byTestId('order-sheet');
    await sheet.waitFor({ timeout: 20_000 });
    // P4-PROD-01: the cast, its unfurl, the Gravecat's fall and the bud beat have played.
    await this.expectNoFxUnder('order-sheet', 'the order sheet');
    await this.expectEarlyTapIgnored('order-confirm', '`Let them bud`');
    // P4-PROD-05: the bar under the backdrop shows no title, hint or button of its own.
    const bar = await page.evaluate(() => {
      const shown = (el) => !!el && el.getBoundingClientRect().height > 0 && getComputedStyle(el).display !== 'none';
      return {
        buttons: [...document.querySelectorAll('[data-testid="phase-bar"] .phase-actions button')].map((b) => b.getAttribute('data-label')),
        title: shown(document.querySelector('[data-testid="phase-bar"] .phase-title')),
        hint: shown(document.querySelector('[data-testid="phase-hint"]')),
      };
    });
    if (bar.buttons.length || bar.title || bar.hint) fail(`${this.tag}: under the order sheet the phase bar still shows ${JSON.stringify(bar)} (P4-PROD-05)`);
    // Quietly (5.8): no wake alert, and Till dawn stays on.
    const wakes = await page.evaluate(() => window.__lotusDev.wakes());
    if (wakes.alerts > 0) fail(`${this.tag}: the order sheet under Till dawn played a wake alert`);
    const rows = page.locator('[data-testid="order-row"]');
    const first = await rows.allInnerTexts();
    if (first.length !== 2 || !/Ninelife Gravecat[\s\S]*Perennial/.test(first[0]) || !/Barrowlight Necromancer[\s\S]*Spirit falls/.test(first[1])) {
      fail(`${this.tag}: the order sheet's rows read ${JSON.stringify(first)}`);
    }
    const instruction = (await this.byTestId('order-instruction').innerText()).trim();
    if (instruction !== 'The top one unfurls first. Tap ↑ to move one up.') fail(`${this.tag}: the instruction reads "${instruction}"`);
    if (await page.locator('.order-grip').count()) fail(`${this.tag}: a drag grip shows though the drag didn't ship`);
    if (await rows.nth(0).locator('[data-testid="order-up"]').count()) fail(`${this.tag}: the top row has an ↑ button`);
    const size = await page.evaluate(() => {
      const s = document.querySelector('[data-testid="order-sheet"]').getBoundingClientRect();
      const c = document.querySelector('[data-testid="order-confirm"]').getBoundingClientRect();
      return { h: s.height, vh: innerHeight, confirmOn: c.bottom <= innerHeight + 0.5 && c.top >= s.top, right: innerWidth - c.right };
    });
    const max = this.viewport[1] <= 640 ? 0.7 : 0.6;
    if (size.h > size.vh * max + 1) fail(`${this.tag}: the order sheet is ${Math.round(size.h)} px tall (at most ${Math.round(max * 100)}%)`);
    if (!size.confirmOn) fail(`${this.tag}: Let them bud is off screen`);
    await this.checkSurface('[data-testid="order-sheet"]', `the order sheet at ${this.tag}`);
    await this.shot('order-sheet');
    // The backdrop and a swipe-down do nothing.
    await page.touchscreen.tap(Math.round(this.viewport[0] / 2), 60);
    const cdp = await this.touchSession();
    const handle = await this.byTestId('order-handle').boundingBox();
    const touch = (type, p) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: p ? [{ x: p.x, y: p.y, id: 7, radiusX: 4, radiusY: 4, force: 1 }] : [] });
    const x = handle.x + handle.width / 2;
    await touch('touchStart', { x, y: handle.y + 10 });
    for (let i = 1; i <= 8; i++) {
      await touch('touchMove', { x, y: handle.y + 10 + i * 30 });
      await page.waitForTimeout(16);
    }
    await touch('touchEnd', null);
    await page.waitForTimeout(400);
    const still = await page.evaluate(() => !!document.querySelector('[data-testid="order-sheet"]') && window.__lotusDev.getDuel().choices[0]?.kind === 'order');
    if (!still) fail(`${this.tag}: the backdrop or a swipe-down dismissed the order sheet`);
    // The handle folds it to a peek of the board, and back (the handle may have taken the swipe's tap).
    const peeked = async () => page.evaluate(() => document.querySelector('[data-testid="order-sheet"]').classList.contains('is-peek'));
    if (await peeked()) await this.tap(this.byTestId('order-handle'));
    await this.tap(this.byTestId('order-handle'));
    const peek = await page.evaluate(() => ({ on: document.querySelector('[data-testid="order-sheet"]').classList.contains('is-peek'), h: document.querySelector('[data-testid="order-sheet"]').getBoundingClientRect().height }));
    if (!peek.on || peek.h > this.viewport[1] * 0.25 + 1) fail(`${this.tag}: the handle's peek is ${Math.round(peek.h)} px (${peek.on ? 'peeking' : 'not peeking'})`);
    await this.shot('order-peek');
    await this.tap(this.byTestId('order-handle'));
    await rows.first().waitFor();
    // ↑ on the recall row: it unfurls first.
    await this.tap(rows.nth(1).locator('[data-testid="order-up"]'));
    await this.waitDuel(() => /Barrowlight/.test(document.querySelector('[data-testid="order-row"]')?.textContent ?? ''), null, 3_000, 'the recall row on top');
    const sig = await this.info();
    await this.tapControl(this.byTestId('order-confirm'), sig.duel, 'Let them bud');
    await this.waitDuel(() => !window.__lotusDev.getDuel().choices.length && !document.querySelector('[data-testid="order-sheet"]'), null, 10_000, 'the order to be given');
    const tillDawn = await page.evaluate(() => window.__lotus.store.getState().stops.tillDawn);
    if (!tillDawn) fail(`${this.tag}: Till dawn went off after the order sheet`);
    // The recall unfurled before Perennial (the log keeps the unfurl order).
    await this.waitDuel(() => window.__lotusDev.getDuel().bud.length === 0, null, 15_000, 'the Bud to empty');
    const lines = await this.logLines();
    const recall = lines.findIndex((l) => /Barrowlight Necromancer/.test(l) && /unfurl/i.test(l));
    const perennial = lines.findIndex((l) => /Ninelife Gravecat/.test(l) && /unfurl/i.test(l));
    if (recall < 0 || (perennial >= 0 && perennial < recall)) fail(`${this.tag}: the unfurl order is wrong: ${JSON.stringify(lines.slice(-8))}`);
    log(`  ${this.tag} order sheet: quiet under Till dawn, ${Math.round(size.h)} px, debounce held, backdrop/swipe ignored, peek, ↑, recall first`);
  }

  /**
   * The stake prompt (5.4d, 5.12): you cast Cinder Arrow, he answers with What the Heron Asks
   * (enemyAction), you tap Unfurl; the card asks. `Stake 2` in the first run (at Old Ruo),
   * `Don't stake` in the second (at his Pillar Sage).
   */
  async stakeScene() {
    const { page } = this;
    for (const pay of [true, false]) {
      await this.load('stake', { hold: true });
      await page.evaluate(() => {
        window.__lotusDev.enemyAction((s) => {
          const top = s.bud[s.bud.length - 1];
          const heron = s.players.enemy.hand.find((c) => c.defId === 'bd_what_the_heron_asks');
          return top && top.controller === 'player' && heron ? { type: 'cast', player: 'enemy', uid: heron.uid, target: { kind: 'bud', id: top.id } } : null;
        });
        window.__lotusDev.holdEnemy(false);
      });
      const d0 = await this.duel();
      const arrow = d0.players.player.hand.find((c) => c.defId === 'cinder_arrow').uid;
      const sage = d0.players.enemy.spirits.find((x) => x.defId === 'pillar_sage').uid;
      const target = pay ? { kind: 'player', player: 'enemy' } : { kind: 'spirit', uid: sage };
      await this.tapPlay(arrow, target);
      await this.waitDuel(() => window.__lotusDev.getDuel().bud.length === 2, null, 15_000, 'his Heron on your rite');
      await this.armEarlyTap(pay ? 'stake-pay' : 'stake-decline');
      await this.armFxUnder('stake-prompt');
      await this.unfurlUntil((d) => d.choices[0]?.kind === 'stake', 'the stake prompt');
      const prompt = this.byTestId('stake-prompt');
      await prompt.waitFor();
      // P4-PROD-01: the Heron's spotlight and its peel have played before the prompt asks.
      await this.expectNoFxUnder('stake-prompt', 'the stake prompt');
      await page.waitForFunction(() => !!document.querySelector('[data-testid="stake-prompt"][data-anchor]'));
      await this.expectEarlyTapIgnored(pay ? 'stake-pay' : 'stake-decline', pay ? '`Stake 2`' : "`Don't stake`");
      // No timeout: it waits.
      await page.waitForTimeout(1_200);
      if (!(await this.visible(prompt))) fail(`${this.tag}: the stake prompt went away on its own`);
      const q = (await this.byTestId('stake-question').innerText()).trim();
      if (q !== 'Stake 2 to keep Cinder Arrow budding?') fail(`${this.tag}: the stake question reads "${q}"`);
      const geo = await page.evaluate((t) => {
        const r = document.querySelector('[data-testid="stake-prompt"]').getBoundingClientRect();
        const box = (sel) => document.querySelector(sel)?.getBoundingClientRect() ?? null;
        const hit = (b) => !!b && b.left < r.right && b.right > r.left && b.top < r.bottom && b.bottom > r.top;
        const targetSel = t.kind === 'player' ? `[data-testid="${t.player}-portrait"]` : `[data-testid="spirit"][data-uid="${t.uid}"]`;
        const title = document.querySelector('[data-testid="phase-title"]');
        return {
          anchor: document.querySelector('[data-testid="stake-prompt"]').dataset.anchor,
          h: r.height,
          vh: innerHeight,
          coversChip: hit(box('[data-testid="bud-chip"]')),
          coversTarget: hit(box(targetSel)),
          titleShown: !!title && title.getBoundingClientRect().height > 0 && getComputedStyle(title.closest('.phase-title')).display !== 'none',
          pips: document.querySelectorAll('.stake-pip').length,
          outlined: document.querySelectorAll('[data-paying="true"]').length,
          pay: document.querySelector('[data-testid="stake-pay"]')?.getAttribute('data-label'),
          decline: document.querySelector('[data-testid="stake-decline"]')?.getAttribute('data-label'),
          previewLines: Math.round(document.querySelector('[data-testid="stake-preview"]').getBoundingClientRect().height / parseFloat(getComputedStyle(document.querySelector('[data-testid="stake-preview"]')).lineHeight || '16')),
        };
      }, target);
      if (geo.h > geo.vh * 0.3 + 1) fail(`${this.tag}: the stake prompt is ${Math.round(geo.h)} px tall (at most 30%)`);
      if (geo.coversChip) fail(`${this.tag}: the stake prompt covers the Bud chip`);
      if (geo.coversTarget) fail(`${this.tag}: the stake prompt covers Cinder Arrow's target (anchor ${geo.anchor})`);
      if (geo.titleShown) fail(`${this.tag}: the phase bar's title shows under the stake prompt`);
      if (geo.pips !== 2 || geo.outlined < 1) fail(`${this.tag}: the payment preview shows ${geo.pips} pips and ${geo.outlined} outlined sources`);
      if (geo.pay !== 'Stake 2' || geo.decline !== "Don't stake") fail(`${this.tag}: the answers read "${geo.pay}" / "${geo.decline}"`);
      // Close V2: the card is opaque; the tile under it (his Pillar Sage) used to show through.
      const see = await page.evaluate(() => {
        const cs = getComputedStyle(document.querySelector('[data-testid="stake-prompt"]'));
        const alphas = (s) => [...s.matchAll(/rgba?\(([^)]*)\)/g)].map((m) => {
          const parts = m[1].split(/[\s,/]+/).filter(Boolean);
          return parts.length === 4 ? parseFloat(parts[3]) : 1;
        });
        const image = cs.backgroundImage === 'none' ? [] : alphas(cs.backgroundImage);
        const color = alphas(cs.backgroundColor)[0] ?? 0;
        const opaque = color === 1 || (image.length > 0 && image.every((a) => a === 1));
        return { opaque, opacity: parseFloat(cs.opacity), image: cs.backgroundImage, color: cs.backgroundColor };
      });
      if (!see.opaque || see.opacity < 1) fail(`${this.tag}: the stake prompt is see-through (opacity ${see.opacity}, background ${see.image} / ${see.color})`);
      await this.checkSurface('[data-testid="stake-prompt"]', `the stake prompt at ${this.tag}`);
      await this.shot(`stake-${pay ? 'pay' : 'decline'}`);
      const { duel } = await this.info();
      await this.tapControl(this.byTestId(pay ? 'stake-pay' : 'stake-decline'), duel, pay ? 'Stake 2' : "Don't stake");
      await this.waitDuel(() => !window.__lotusDev.getDuel().choices.length, null, 10_000, 'the stake answer');
      await this.unfurlUntil((d) => d.bud.length === 0, 'the Bud to empty');
      // The duel log as shown (5.9: "Old Ruo", not the engine's "Enemy").
      await this.unstaged();
      await this.tap(this.byTestId('log-button'));
      const logEl = this.byTestId('duel-log');
      await logEl.waitFor();
      const shown = await logEl.innerText();
      await this.tap(this.byTestId('sheet-close'));
      await page.locator('.overlay').waitFor({ state: 'detached' });
      const want = pay ? 'You stake 2: Cinder Arrow keeps budding.' : "You don't stake 2: Old Ruo nips Cinder Arrow.";
      if (!shown.includes(want)) fail(`${this.tag}: the duel log doesn't show "${want}": ${JSON.stringify(shown.split('\n').slice(-6))}`);
      const d = await this.duel();
      if (pay && d.players.enemy.life !== 17) fail(`${this.tag}: the staked Cinder Arrow didn't hit (enemy life ${d.players.enemy.life})`);
      log(`  ${this.tag} stake prompt (${pay ? 'Stake 2' : "Don't stake"}): anchored ${geo.anchor}, ${Math.round(geo.h)} px, debounce held, no timeout, "${want}"`);
    }
  }

  /**
   * Re-aim (5.4c, 5.12): The Gleaner aimed at his Mistveil Swan; he returns the Swan to his
   * hand (Receding Wave); its arrival buds with two targets left.
   */
  async reaimScene() {
    const { page } = this;
    await this.load('reaim', { hold: true });
    await page.evaluate(() => {
      window.__lotusDev.enemyAction((s) => {
        const wave = s.players.enemy.hand.find((c) => c.defId === 'receding_wave');
        const swan = s.players.enemy.spirits.find((x) => x.defId === 'mistveil_swan');
        return s.bud.length && wave && swan ? { type: 'cast', player: 'enemy', uid: wave.uid, target: { kind: 'spirit', uid: swan.uid } } : null;
      });
      window.__lotusDev.holdEnemy(false);
    });
    const d0 = await this.duel();
    const gleaner = d0.players.player.hand.find((c) => c.defId === 'hollow_reaper').uid;
    const swan = d0.players.enemy.spirits.find((x) => x.defId === 'mistveil_swan').uid;
    await this.tapPlay(gleaner, { kind: 'spirit', uid: swan });
    await this.unfurlUntil((d) => d.choices[0]?.kind === 'aim', 'the re-aim');
    const banner = this.byTestId('aim-banner');
    await banner.waitFor();
    const text = (await banner.innerText()).trim();
    if (text !== 'Its target is gone: choose another') fail(`${this.tag}: the re-aim banner reads "${text}"`);
    await this.expectText('phase-title', /^Budding · The Gleaner's ability$/, 'the re-aim title');
    const main = this.byTestId('main-action');
    if (!(await main.isDisabled()) && (await main.getAttribute('aria-disabled')) !== 'true') fail(`${this.tag}: the primary is enabled during a re-aim`);
    const targets = page.locator('[data-testid="spirit"].is-target');
    const n = await targets.count();
    if (n !== 2) fail(`${this.tag}: ${n} targets glow for the re-aim, expected 2`);
    await this.checkSurface('[data-testid="aim-banner"]', `the re-aim banner at ${this.tag}`);
    await this.shot('reaim');
    // A stray tap (your own Gleaner) shakes the banner; nothing is chosen.
    const mine = await this.spiritUid('player', 'hollow_reaper');
    await this.tap(this.tile(mine));
    await this.waitDuel(() => !!document.querySelector('.aim-banner-text.is-shaking'), null, 3_000, 'the banner to shake');
    if ((await this.duel()).choices[0]?.kind !== 'aim') fail(`${this.tag}: a stray tap answered the re-aim`);
    const pick = await targets.first().getAttribute('data-uid');
    await this.tap(targets.first());
    await this.waitDuel(() => !window.__lotusDev.getDuel().choices.length, null, 10_000, 'the re-aim to be answered');
    await this.waitDuel((u) => !window.__lotusDev.getDuel().players.enemy.spirits.some((x) => x.uid === u), pick, 15_000, 'the new target to fall');
    log(`  ${this.tag} re-aim: banner "${text}", primary disabled, ${n} targets, stray tap shook it, re-aimed`);
  }

  /** Trigger-only say (R-P11, 5.12): under Wide awake, Pillar Sage's dawn ability at your Dawn. */
  async dawnSayScene() {
    const { page } = this;
    await page.evaluate(() => window.__lotus.store.actions.setSettings({ wake: 'wide' }));
    await this.load('dawnSay', { hold: true });
    await page.evaluate(() => window.__lotusDev.holdEnemy(false));
    // Wide awake stops at his Dusk too: pass it (To dawn) until your Dawn's say.
    for (let i = 0; i < 6; i++) {
      await this.waitDuel(() => window.__lotusDev.getDuel().priority === 'player', null, 20_000, 'a say');
      const d = await this.duel();
      // The dawn say (R-P11): your ability budding before the draw (`resume: 'draw'`).
      if (d.active === 'player' && d.resume === 'draw' && d.bud.length > 0) break;
      const { duel } = await this.info();
      const main = this.byTestId('main-action');
      await this.controlReady(main);
      await this.tapControl(main, duel, await main.getAttribute('data-label'));
    }
    await this.waitDuel(
      () => {
        const d = window.__lotusDev.getDuel();
        return d.active === 'player' && d.resume === 'draw' && d.priority === 'player' && d.bud.length > 0;
      },
      null,
      5_000,
      'the say at your Dawn',
    );
    await this.unstaged();
    await this.expectText('phase-hint', /^Dawn · before the draw$/, 'the dawn say hint');
    const main = this.byTestId('main-action');
    await this.controlReady(main);
    if ((await main.getAttribute('data-label')) !== 'Unfurl') fail(`${this.tag}: the dawn say's primary is not Unfurl`);
    await this.checkSurface('[data-testid="phase-bar"]', `the dawn say at ${this.tag}`);
    await this.shot('dawn-say');
    await this.unfurlUntil((d) => d.bud.length === 0, 'the dawn ability');
    log(`  ${this.tag} trigger-only say: "Dawn · before the draw", Unfurl`);
  }

  /**
   * Ability rows (5.4a, 5.12): under Wide awake, his Someone Brought Matches arrives (its
   * ability row wraps to two lines at 360, the ribbon ≥ 12 px, the ability reminder), then his
   * Elder Solcinder fells your three Greenlings: one "×3" recall row, and no order sheet.
   */
  async abilityRowsScene() {
    const { page } = this;
    await page.evaluate(() => window.__lotus.store.actions.setSettings({ wake: 'wide' }));
    await this.load('abilityRows', { hold: true });
    await this.watchFor('order-sheet');
    await page.evaluate(() => {
      const dev = window.__lotusDev;
      dev.enemyAction((s) => {
        const imp = s.players.enemy.hand.find((c) => c.defId === 'sparkcaller_imp');
        return imp && s.phase === 'main1' ? { type: 'cast', player: 'enemy', uid: imp.uid, target: { kind: 'player', player: 'player' } } : null;
      });
      dev.holdEnemy(false);
    });
    // His Matches' arrival buds: an enemy ability row.
    await this.unfurlUntil((d) => d.bud.some((b) => b.source?.kind !== 'card' && b.controller === 'enemy'), 'his arrival ability');
    await this.unstaged();
    await this.tap(this.byTestId('bud-chip'));
    const row = page.locator('[data-testid="bud-row"]').first();
    await row.waitFor();
    const r = await page.evaluate(() => {
      const el = document.querySelector('[data-testid="bud-row"]');
      const ribbon = el.querySelector('[data-testid="bud-ribbon"]');
      const name = el.querySelector('.bud-row-name');
      const lh = parseFloat(getComputedStyle(name).lineHeight) || 18;
      const nameR = name.getBoundingClientRect();
      const lineR = el.querySelector('.bud-row-line').getBoundingClientRect();
      // P4-PROD-06: the "·" before the label shows only between the name and it on one line.
      const headR = el.querySelector('[data-testid="bud-row-head"]').getBoundingClientRect();
      const sepR = el.querySelector('[data-testid="bud-row-sep"]').getBoundingClientRect();
      return {
        sepShown: sepR.right > headR.left + 0.5,
        text: el.innerText.replace(/\s+/g, ' ').trim(),
        ribbon: ribbon?.textContent ?? null,
        ribbonPx: ribbon ? parseFloat(getComputedStyle(ribbon).fontSize) : 0,
        twoLines: lineR.top >= nameR.bottom - 1,
        nameLines: Math.round(nameR.height / lh),
        h: el.getBoundingClientRect().height,
      };
    });
    if (!/Someone Brought Matches/.test(r.text) || r.ribbon !== 'On arrival') fail(`${this.tag}: the ability row reads "${r.text}" (ribbon "${r.ribbon}")`);
    if (r.ribbonPx < 12) fail(`${this.tag}: the ribbon text is ${r.ribbonPx} px (12 px floor)`);
    if (this.viewport[0] <= 360 && !r.twoLines) fail(`${this.tag}: the Matches row doesn't wrap to two lines at ${this.tag}`);
    if (r.twoLines && r.sepShown) fail(`${this.tag}: the wrapped ability row starts its second line with "·" (P4-PROD-06)`);
    if (!r.twoLines && !r.sepShown) fail(`${this.tag}: the one-line ability row lost its "·" between the name and the label`);
    if (!(await this.visible(this.byTestId('ability-reminder')))) fail(`${this.tag}: no ability reminder under the Bud sheet's header`);
    await this.checkSurface('.bud-sheet, [data-testid="bud-row"]', `the Bud sheet's ability row at ${this.tag}`);
    await this.shot('ability-row');
    await this.tap(this.byTestId('sheet-close'));
    await page.locator('.overlay').waitFor({ state: 'detached' });
    // Then Elder Solcinder: its arrival fells your three Greenlings; three recalls bud as one row.
    await this.settle();
    const before = await page.evaluate(() => ({ cues: window.__lotusDev.cues()['bud.ability'] ?? 0, batches: window.__lotusDev.abilityBatches() }));
    await page.evaluate(() =>
      window.__lotusDev.enemyAction((s) => {
        const elder = s.players.enemy.hand.find((c) => c.defId === 'elder_solcinder');
        return elder && s.bud.length === 0 ? { type: 'cast', player: 'enemy', uid: elder.uid } : null;
      }),
    );
    await this.unfurlUntil((d) => d.bud.filter((b) => b.controller === 'player').length >= 3 || !!d.choices.length, 'the three recalls');
    const d = await this.duel();
    if (d.choices.length) fail(`${this.tag}: three identical recalls opened a ${d.choices[0].kind} choice`);
    await this.unstaged();
    await this.tap(this.byTestId('bud-chip'));
    await page.locator('[data-testid="bud-row"]').first().waitFor();
    const rows = await page.evaluate(() => [...document.querySelectorAll('[data-testid="bud-row"]')].map((el) => ({ copies: el.dataset.copies ?? '1', text: el.innerText.replace(/\s+/g, ' ').trim() })));
    if (!rows.some((x) => x.copies === '3' && /Barrowlight Necromancer/.test(x.text) && /×3/.test(x.text))) fail(`${this.tag}: no "×3" recall row: ${JSON.stringify(rows)}`);
    await this.checkSurface('.bud-sheet', `the ×3 row at ${this.tag}`);
    await this.shot('ability-copies');
    await this.tap(this.byTestId('sheet-close'));
    await page.locator('.overlay').waitFor({ state: 'detached' });
    if (await page.evaluate(() => !!window.__appeared?.['order-sheet'])) fail(`${this.tag}: an order sheet opened for identical copies`);
    // SH-02 (6.10): bud.ability plays once per batch: the three recalls ask for it once.
    await this.settle();
    const after = await page.evaluate(() => ({ cues: window.__lotusDev.cues()['bud.ability'] ?? 0, batches: window.__lotusDev.abilityBatches() }));
    const asked = after.cues - before.cues;
    const batches = after.batches - before.batches;
    if (batches < 2 || asked !== batches) fail(`${this.tag}: bud.ability played ${asked}× for ${batches} ability batches (his arrival, then your three recalls as one batch)`);
    log(`  ${this.tag} ability rows: "${r.text}" (${r.twoLines ? 'two lines' : 'one line'}, ribbon ${r.ribbonPx} px), "×3" recall row, no order sheet; bud.ability ${asked}× for ${batches} batches`);
  }
  // ---- P4 fixes ----------------------------------------------------------------------

  /**
   * FC-05 after Rustle (5.6, P4-RULES-01): plan Mistveil Swan and Pillar Sage, tap `Attack ×2`
   * holding nothing. At your Rustle his Cinder Arrow fells the Swan: it buds, unfurls and Rustle
   * closes inside his one action, so no resting state shows it budding. The Sage stays planned
   * and the declaration waits for your confirm.
   */
  async rustleConfirmScene() {
    const { page } = this;
    await this.load('rustleConfirm', { hold: true });
    const swan = await this.spiritUid('player', 'mistveil_swan');
    const sage = await this.spiritUid('player', 'pillar_sage');
    for (const uid of [swan, sage]) {
      await this.tap(this.tile(uid));
      await this.waitDuel((u) => !!document.querySelector(`[data-uid="${u}"].is-planned`), uid, 5_000, 'a planned attacker');
    }
    const attack = this.byTestId('main-action');
    await this.controlReady(attack);
    const label = await attack.getAttribute('data-label');
    if (label !== 'Attack ×2') fail(`${this.tag}: with two planned attackers the primary reads "${label}"`);
    await page.evaluate((target) => {
      const dev = window.__lotusDev;
      dev.enemyAction((s) => {
        const arrow = s.players.enemy.hand.find((c) => c.defId === 'cinder_arrow');
        return s.phase === 'rustle' && s.active === 'player' && s.bud.length === 0 && arrow
          ? { type: 'cast', player: 'enemy', uid: arrow.uid, target: { kind: 'spirit', uid: target } }
          : null;
      });
      dev.holdEnemy(false);
    }, swan);
    const { duel } = await this.info();
    await this.tapControl(attack, duel, 'Attack ×2');
    await this.waitDuel(
      (u) => {
        const d = window.__lotusDev.getDuel();
        return d.phase === 'declareAttackers' && !d.players.player.spirits.some((x) => x.uid === u);
      },
      swan,
      20_000,
      'the Swan to fall at your Rustle',
    );
    await this.unstaged();
    // Give a wrongful auto-declaration time to go out.
    await page.waitForTimeout(1_500);
    const d = await this.duel();
    if (d.phase !== 'declareAttackers' || (d.combat?.attackers?.length ?? 0) > 0) {
      fail(`${this.tag}: the planned attack went out on its own after his Arrow budded at your Rustle (${d.phase}, attackers ${JSON.stringify(d.combat?.attackers)})`);
    }
    if (!(await this.visible(page.locator('.duel-screen.is-choosing-attack')))) fail(`${this.tag}: no attack step to re-confirm after Rustle`);
    const confirm = this.byTestId('confirm-attack');
    await this.controlReady(confirm);
    const again = await confirm.getAttribute('data-label');
    if (again !== 'Attack ×1') fail(`${this.tag}: the re-confirm reads "${again}", expected "Attack ×1" (the Sage still planned)`);
    if (!(await page.locator(`[data-uid="${sage}"].is-lifted`).count())) fail(`${this.tag}: the Sage is no longer chosen for the re-confirm`);
    await this.checkDuelBars(`the Rustle re-confirm at ${this.tag}`);
    await this.shot('rustle-reconfirm');
    const before = (await this.logLines()).length;
    const sig = await this.info();
    await this.tapControl(confirm, sig.duel, 'Attack ×1');
    await this.waitDuel(() => window.__lotusDev.getDuel().phase !== 'declareAttackers', null, 10_000, 'the confirmed attack');
    const attacks = (await this.logLines()).slice(before).filter((l) => / attacks?\b/.test(l));
    if (attacks.length !== 1 || !/Pillar Sage/.test(attacks[0]) || /Swan/.test(attacks[0])) fail(`${this.tag}: the confirmed attack reads ${JSON.stringify(attacks)}, expected the Sage alone`);
    log(`  ${this.tag} Rustle re-confirm: his Arrow felled the Swan inside one action; the Sage waited for "Attack ×1"`);
  }

  /** The duel screen and the page never scroll sideways. */
  async horizontalOverflow() {
    return this.page.evaluate(() => {
      const root = document.querySelector('[data-testid="duel-screen"]');
      const doc = document.documentElement;
      return { page: doc.scrollWidth - doc.clientWidth, screen: root ? root.scrollWidth - root.clientWidth : 0 };
    });
  }

  /**
   * LR-03, 5.6 (P4-PROD-03): his five spirits fill one row edge to edge; his Bisons at both ends
   * each get a Thicket of three. Both chips stay on screen, still under their tiles, and the duel
   * never scrolls sideways. (The scene fails if the row doesn't reach the edges, so it can't pass
   * without testing the edge.)
   */
  async thicketEdgeScene() {
    const { page } = this;
    await this.load('thicketEdge', { hold: true });
    await this.enemyAttacks(['em_scorchhorn_bison']);
    const d0 = await this.duel();
    const [first, last] = d0.combat.attackers;
    const sages = d0.players.player.spirits.filter((x) => x.defId === 'pillar_sage').map((x) => x.uid);
    const saguaros = d0.players.player.spirits.filter((x) => x.defId === 'ec_bl_needlecrown_saguaro').map((x) => x.uid);
    for (const [blockers, attacker] of [[sages, last], [saguaros, first]]) {
      for (const b of blockers) {
        await this.tap(this.tile(b));
        await this.tap(this.tile(attacker));
      }
      await this.waitDuel((u) => document.querySelector(`[data-uid="${u}"] [data-testid="thicket-chip"]`)?.getAttribute('data-text')?.startsWith('Thicket ×3'), attacker, 5_000, 'a Thicket of three');
    }
    await page.waitForTimeout(400);
    const r = await page.evaluate(() => {
      const vw = document.documentElement.clientWidth;
      return [...document.querySelectorAll('[data-testid="thicket"]')].map((t) => {
        const tr = t.getBoundingClientRect();
        const tile = t.closest('[data-testid="spirit"]').getBoundingClientRect();
        return {
          left: Math.round(tr.left),
          right: Math.round(tr.right),
          vw,
          shift: t.style.getPropertyValue('--thicket-dx') || '0',
          under: tr.left < tile.right && tr.right > tile.left,
          edge: Math.round(Math.min(tile.left, vw - tile.right)),
        };
      });
    });
    const layout = await page.evaluate(() => document.querySelector('[data-testid="field-enemy"]').dataset.layout);
    if (r.length !== 2) fail(`${this.tag}: ${r.length} Thickets shown, expected 2`);
    if (!r.some((t) => t.edge <= 20)) fail(`${this.tag}: no Thicket sits on a tile at the screen's edge (layout ${layout}, ${JSON.stringify(r)}): the scene tests nothing`);
    for (const t of r) {
      if (t.left < 0 || t.right > t.vw) fail(`${this.tag}: a Thicket chip runs past the screen (${t.left}–${t.right} of ${t.vw}, layout ${layout})`);
      if (!t.under) fail(`${this.tag}: a Thicket chip slid away from its tile (${JSON.stringify(t)})`);
    }
    // WP14-PHONE-05: each chip is painted over the row's other tiles along its whole width (a
    // chip wider than its tile, slid in from the edge, used to hide its "vs 6" under the next tile).
    const hidden = await page.evaluate(() => {
      const style = document.createElement('style');
      style.textContent = '.thicket, .thicket * { pointer-events: auto !important; }';
      document.head.appendChild(style);
      const out = [];
      for (const chip of document.querySelectorAll('[data-testid="thicket-chip"]')) {
        const r = chip.getBoundingClientRect();
        const y = r.top + r.height / 2;
        for (let x = r.left + 2; x <= r.right - 2; x += 3) {
          const hit = document.elementFromPoint(x, y);
          if (!hit || !hit.closest('.thicket')) {
            out.push(`${chip.getAttribute('data-text')} at x ${Math.round(x)}: ${hit ? hit.className || hit.tagName : 'nothing'}`);
            break;
          }
        }
      }
      style.remove();
      return out;
    });
    if (hidden.length) fail(`${this.tag}: a Thicket chip is painted under another tile: ${hidden.join('; ')}`);
    const edgeNamed = await this.thicketsOverNames();
    if (edgeNamed.length) fail(`${this.tag}: a Thicket at the row's end covers a name: ${edgeNamed.join('; ')}`);
    const over = await this.horizontalOverflow();
    if (over.page > 0 || over.screen > 0) fail(`${this.tag}: the duel scrolls sideways with Thickets at the row's ends (${JSON.stringify(over)})`);
    await this.checkDuelBars(`Thickets at a row's ends at ${this.tag}`);
    await this.shot('thicket-edge');
    log(`  ${this.tag} Thickets at the row's ends (layout ${layout}): chips at ${r.map((t) => `${t.left}–${t.right} (slid ${t.shift}, tile ${t.edge} px from the edge)`).join(', ')}; no sideways scroll`);
  }

  /**
   * FC-02, LR-03 (P4-PROD-04): on the 8v8 board both fields wrap to two rows. You block an
   * attacker in his far row with a spirit in your far row (and a near pair); each line's ends sit
   * on its own attacker and blocker, never on a tile of the neighbouring row.
   */
  async blockLinesScene() {
    const { page } = this;
    await this.load('eightByEight', { hold: true });
    await this.enemyAttacks();
    await page.waitForTimeout(400);
    const rows = await page.evaluate(() => {
      const tiles = (side) =>
        [...document.querySelectorAll(`[data-testid="field-${side}"] [data-testid="spirit"]`)].map((t) => ({ uid: t.dataset.uid, top: Math.round(t.getBoundingClientRect().top) }));
      return { enemy: tiles('enemy'), player: tiles('player'), layouts: [...document.querySelectorAll('.field')].map((f) => f.dataset.layout) };
    });
    const d0 = await this.duel();
    const blockable = new Set(d0.players.enemy.spirits.filter((x) => x.defId === 'pillar_sage' || x.defId === 'em_scorchhorn_bison').map((x) => x.uid));
    const enemyTops = [...new Set(rows.enemy.map((t) => t.top))].sort((a, b) => a - b);
    const playerTops = [...new Set(rows.player.map((t) => t.top))].sort((a, b) => a - b);
    const far = (list, top) => list.filter((t) => t.top === top).map((t) => t.uid);
    // His far row is the top one, yours the bottom one; the near rows face the phase bar.
    const pairs = [
      [far(rows.player, playerTops[playerTops.length - 1])[0], far(rows.enemy, enemyTops[0]).find((u) => blockable.has(u))],
      [far(rows.player, playerTops[0])[0], far(rows.enemy, enemyTops[enemyTops.length - 1]).find((u) => blockable.has(u))],
    ].filter(([b, a], i, all) => b && a && all.findIndex(([y, x]) => x === a || y === b) === i);
    if (pairs.length === 0) fail(`${this.tag}: no blockable attacker for the block-lines check (${JSON.stringify(rows)})`);
    for (const [b, a] of pairs) {
      await this.tap(this.tile(b));
      await this.tap(this.tile(a));
      await this.waitDuel((u) => !!document.querySelector(`[data-testid="spirit"][data-uid="${u}"] [data-testid="pair-badge"]`), b, 5_000, 'a planned block');
    }
    await page.waitForTimeout(500);
    const ends = await page.evaluate(() => {
      const svg = document.querySelector('.block-lines');
      if (!svg) return null;
      const box = svg.getBoundingClientRect();
      const at = (x, y) => document.elementFromPoint(box.left + x, box.top + y)?.closest('[data-testid="spirit"]')?.dataset.uid ?? null;
      return [...svg.querySelectorAll('g')].map((g) => {
        const l = g.querySelector('line.block-line');
        const n = (k) => Number(l.getAttribute(k));
        return { top: at(n('x1'), n('y1')), bottom: at(n('x2'), n('y2')) };
      });
    });
    if (!ends || ends.length !== pairs.length) fail(`${this.tag}: ${ends?.length ?? 0} block lines drawn for ${pairs.length} planned blocks`);
    for (const [b, a] of pairs) {
      const line = ends.find((e) => e.top === a);
      if (!line) fail(`${this.tag}: no block line starts on its attacker ${a}; the ends land on ${JSON.stringify(ends)} (layouts ${rows.layouts.join('/')})`);
      if (line.bottom !== b) fail(`${this.tag}: the block line from ${a} ends on ${line.bottom}, not on its blocker ${b} (layouts ${rows.layouts.join('/')})`);
    }
    await this.checkDuelBars(`block lines on the 8v8 board at ${this.tag}`);
    await this.shot('block-lines');
    log(`  ${this.tag} block lines (layouts ${rows.layouts.join('/')}): ${pairs.length} lines, each end on its own attacker and blocker`);
  }

  // ---- WP-10 (duel motion and sound) ----------------------------------------------------

  /**
   * AF-01, AF-02, 6.8: Scorchhorn Bison (5) and Wildfire Wyrm (6) attack his empty board. The step
   * plays as one beat: both tiles wind up and lunge at his portrait (`translate` animations), the
   * board shakes (11 damage), one combined "-11" pops below his portrait inside the screen, and his
   * life rolls down to 9. Then the same under calm motion: no travel and no shake, the number still
   * shows.
   */
  async combatMotionScene() {
    const { page } = this;
    const seen = {};
    for (const calm of [false, true]) {
      await page.evaluate((c) => window.__lotus.store.actions.setSettings({ calmMotion: c ? 'on' : 'system' }), calm);
      await this.load('combatMotion', { hold: true });
      const tiles = await page.evaluate(() => window.__lotusDev.getDuel().players.player.spirits.map((x) => x.uid));
      for (const uid of tiles) {
        await this.tap(this.tile(uid));
        await this.waitDuel((u) => !!document.querySelector(`[data-uid="${u}"].is-planned`), uid, 5_000, 'a planned attacker');
      }
      // Sample every frame: tile travel (WAAPI `translate`), the shake (the rows' `translate`), the life numbers, his life.
      await page.evaluate(() => {
        const rec = (window.__motion = { travel: 0, shake: 0, nums: [], lives: [] });
        const t0 = performance.now();
        const moved = (v) => !!v && v !== 'none' && !/^0(px)?( 0(px)?)?$/.test(v.trim());
        const tick = () => {
          for (const a of document.getAnimations()) {
            const el = a.effect?.target;
            if (!el?.matches?.('[data-testid="spirit"]') || typeof a.effect.getKeyframes !== 'function') continue;
            if (a.effect.getKeyframes().some((k) => moved(k.translate))) rec.travel++;
          }
          for (const f of document.querySelectorAll('.board > .field, .board > .talisman-row')) if (moved(f.style.translate)) rec.shake++;
          for (const n of document.querySelectorAll('[data-testid="life-num"]')) {
            const r = n.getBoundingClientRect();
            if (r.width > 0) rec.nums.push({ text: n.textContent.trim(), player: n.dataset.player, l: r.left, r: r.right, t: r.top, b: r.bottom, px: parseFloat(getComputedStyle(n.firstElementChild ?? n).fontSize) });
          }
          const life = document.querySelector('[data-testid="enemy-life"]')?.textContent.replace(/\D+/g, '');
          if (life && rec.lives[rec.lives.length - 1] !== life) rec.lives.push(life);
          if (performance.now() - t0 < 15_000) requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
        window.__lotusDev.holdEnemy(false);
      });
      const { duel } = await this.info();
      const attack = this.byTestId('main-action');
      await this.controlReady(attack);
      await this.tapControl(attack, duel, 'Attack ×2');
      await this.waitDuel(() => window.__lotusDev.getDuel().players.enemy.life === 9, null, 20_000, 'the attack to land (his life 9)');
      await this.settle();
      await this.checkDuelBars(`combat motion${calm ? ' (calm)' : ''} at ${this.tag}`);
      const rec = await page.evaluate(() => window.__motion);
      const shownLife = await page.evaluate(() => document.querySelector('[data-testid="enemy-life"]')?.textContent.replace(/\D+/g, ''));
      if (shownLife !== '9') fail(`${this.tag}: his life counter shows ${shownLife} after the hit, expected 9 (rolled: ${rec.lives.join(' → ')})`);
      const vw = this.viewport[0];
      const vh = this.viewport[1];
      const texts = [...new Set(rec.nums.map((n) => `${n.player} ${n.text}`))];
      if (texts.length !== 1 || texts[0] !== 'enemy -11') fail(`${this.tag}: the step's life numbers were ${JSON.stringify(texts)}, expected one "-11" for Old Ruo (AF-02)`);
      const out = rec.nums.find((n) => n.l < 0 || n.r > vw || n.t < 0 || n.b > vh);
      if (out) fail(`${this.tag}: the life number ran off the screen (${Math.round(out.l)}–${Math.round(out.r)} × ${Math.round(out.t)}–${Math.round(out.b)})`);
      const small = rec.nums.find((n) => n.px < 12);
      if (small) fail(`${this.tag}: the life number is ${small.px} px`);
      if (calm) {
        if (rec.travel > 0 || rec.shake > 0) fail(`${this.tag}: calm motion still moved the board (${rec.travel} travel frames, ${rec.shake} shake frames)`);
      } else {
        if (rec.travel === 0) fail(`${this.tag}: the attackers never wound up or lunged (AF-01)`);
        if (rec.shake === 0) fail(`${this.tag}: 11 damage at once did not shake the board (6.8)`);
        if (rec.lives.length < 3) fail(`${this.tag}: his life jumped ${rec.lives.join(' → ')} instead of rolling (AF-02)`);
      }
      seen[calm ? 'calm' : 'normal'] = rec;
      await this.shot(`combat-motion${calm ? '-calm' : ''}`);
    }
    await page.evaluate(() => window.__lotus.store.actions.setSettings({ calmMotion: 'system' }));
    const n = seen.normal;
    log(
      `  ${this.tag} combat motion: ${n.travel} lunge frames, ${n.shake} shake frames, "-11" under his portrait, life ${n.lives[0]} → ${n.lives[n.lives.length - 1]} in ${n.lives.length - 1} steps; ` +
        `calm: ${seen.calm.travel} travel and ${seen.calm.shake} shake frames`,
    );
    await this.shakeResizeCheck();
  }

  /**
   * The shake turns the fields a fraction of a degree. A field that resizes mid-shake (the phase
   * bar's hint changes as the damage lands) must still size its tiles for its layout box, not for
   * the wider box of its turned outline: else the tiles stay a few px too big and the last one
   * pokes past the screen's edge until the next resize.
   */
  async shakeResizeCheck() {
    const { page } = this;
    const [vw, vh] = this.viewport;
    await this.load('thicketEdge');
    const sizes = () =>
      page.evaluate(() =>
        ['player', 'enemy'].map((o) =>
          [...document.querySelectorAll(`[data-testid="field-${o}"] [data-testid="spirit"]`)].map((t) => t.style.getPropertyValue('--sw')).join(','),
        ),
      );
    const resized = async (turn) => {
      await page.evaluate((r) => document.querySelectorAll('.board > .field').forEach((f) => (f.style.rotate = r)), turn);
      await page.setViewportSize({ width: vw, height: vh - 44 });
      await page.waitForTimeout(300);
      await page.evaluate(() => document.querySelectorAll('.board > .field').forEach((f) => f.style.removeProperty('rotate')));
      await page.waitForTimeout(400);
      const out = await sizes();
      await page.setViewportSize({ width: vw, height: vh });
      await page.waitForTimeout(400);
      return out;
    };
    const still = await resized('0deg');
    const shaken = await resized('0.6deg');
    if (still.join('|') !== shaken.join('|')) {
      fail(`${this.tag}: a field resized mid-shake sized its tiles for its turned outline (${shaken.join(' / ')} instead of ${still.join(' / ')})`);
    }
    await this.checkDuelBars(`shake resize at ${this.tag}`);
    log(`  ${this.tag} a field resized mid-shake keeps its tile size (${still[0].split(',')[0]})`);
  }

  /**
   * SH-02 (6.10): the cue tour. The scenes before it play most of the duel cues; this one plays the
   * rest through the real controls: a dragged shrine (card.lift, card.flick, shrine.play), Morning
   * Nectar (energy.gain), Blackpetal Kiss at his Sage (debuff), Kilnstrike Blessing (heal), a Kiss
   * that drops when his Receding Wave takes its only target (bud.drop), Second Moonrise (extraTurn)
   * and The Great Returning (wheel), an empty-deck Dawn (wilt), a win and a loss (duel.win,
   * duel.lose). The win also checks AF-08 and AF-09: his life shows 0, never below; the result card
   * shows its numbers; one Continue only.
   */
  async cueTourScene() {
    const { page } = this;
    const hand = async (defId) => (await this.duel()).players.player.hand.find((c) => c.defId === defId)?.uid;
    const settleBud = async (what) => {
      await this.unfurlAll(what);
      await this.unstaged();
    };

    // Casts.
    await this.load('tourCast');
    const shrine = await hand('shrine_bloom');
    const dragged = await this.dragCard(shrine, null, 'touch');
    if (dragged !== 'played') fail(`${this.tag}: the shrine could not be dragged out (${dragged})`);
    await this.waitDuel(() => window.__lotusDev.getDuel().players.player.shrines.length === 6, null, 10_000, 'the dragged shrine');
    await this.tapPlay(await hand('bl_morning_nectar'), null);
    await settleBud('Morning Nectar');
    const sage = await this.spiritUid('enemy', 'pillar_sage');
    await this.tapPlay(await hand('ec_sh_blackpetal_kiss'), { kind: 'spirit', uid: sage });
    await settleBud('Blackpetal Kiss');
    await this.tapPlay(await hand('ec_mu_kilnstrike_blessing'), { kind: 'player', player: 'enemy' });
    await settleBud('Kilnstrike Blessing');
    await this.waitDuel(() => window.__lotusDev.getDuel().players.player.life === 17, null, 10_000, 'the Blessing to heal you to 17');

    // A drop.
    await this.load('tourDrop', { hold: true });
    const swan = await this.spiritUid('enemy', 'mistveil_swan');
    await page.evaluate((target) => {
      const dev = window.__lotusDev;
      dev.enemyAction((s) => {
        const wave = s.players.enemy.hand.find((c) => c.defId === 'receding_wave');
        return wave && s.bud.length === 1 ? { type: 'cast', player: 'enemy', uid: wave.uid, target: { kind: 'spirit', uid: target } } : null;
      });
      dev.holdEnemy(false);
    }, swan);
    await this.tapPlay(await hand('ec_sh_blackpetal_kiss'), { kind: 'spirit', uid: swan });
    // He answers with the Wave; holding nothing, you let it unfurl (in his action), and the Kiss drops.
    await this.waitDuel(
      () => {
        const d = window.__lotusDev.getDuel();
        return d.players.player.graveyard.some((c) => c.defId === 'ec_sh_blackpetal_kiss') || (d.bud.length === 2 && d.priority === 'player');
      },
      null,
      15_000,
      'his Receding Wave',
    );
    await settleBud('his Wave and your Kiss');
    const dropped = await page.evaluate(() => window.__lotusDev.getDuel().players.player.graveyard.some((c) => c.defId === 'ec_sh_blackpetal_kiss'));
    if (!dropped) fail(`${this.tag}: the Kiss did not drop into your Fallen pile`);

    // Big moments.
    await this.load('tourTurns');
    await this.tapPlay(await hand('pr_second_moonrise'), null);
    await settleBud('Second Moonrise');
    await this.tapPlay(await hand('pr_the_great_returning'), null);
    await settleBud('The Great Returning');
    await this.waitDuel(() => window.__lotusDev.getDuel().players.player.extraTurns === 1, null, 10_000, 'the extra turn');

    // Wilt: his main 2 ends; your Dawn draws from an empty deck.
    await this.load('tourWilt');
    await this.waitDuel(() => window.__lotusDev.getDuel().players.player.wiltCount > 0, null, 20_000, 'your wilt at Dawn');

    // A win: his life shows 0 (AF-08), the result card (AF-09), one Continue.
    await this.load('tourWin');
    // P5-PROD-01: every frame until the result card shows: no "Victory!" and no Continue while
    // the blow and the finisher still play (the bar keeps the moment before, with a Wait).
    await page.evaluate(() => {
      const rec = (window.__finishFrames = []);
      const shown = (el) => !!el && el.getBoundingClientRect().width > 0 && getComputedStyle(el).visibility !== 'hidden';
      const t0 = performance.now();
      const tick = () => {
        const over = !!document.querySelector('.gameover-overlay');
        rec.push({
          t: Math.round(performance.now() - t0),
          title: document.querySelector('[data-testid="phase-title"]')?.textContent.trim() ?? '',
          cont: [...document.querySelectorAll('button')].filter((b) => /^\s*Continue\s*$/.test(b.textContent) && shown(b)).length,
          life: document.querySelector('[data-testid="enemy-life"]')?.textContent.replace(/[^\d-]+/g, '') ?? '',
          over,
        });
        if (!over && performance.now() - t0 < 25_000) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
    await this.tapPlay(await hand('cinder_arrow'), { kind: 'player', player: 'enemy' });
    await this.waitDuel(() => window.__lotusDev.getDuel().winner === 'player', null, 15_000, 'the win');
    await this.byTestId('duel-result').waitFor({ timeout: 15_000 });
    await this.settle();
    const frames = await page.evaluate(() => window.__finishFrames);
    const early = frames.filter((f) => !f.over && (/Victory|Defeat/.test(f.title) || f.cont > 0));
    if (early.length > 0) {
      fail(`${this.tag}: before the result card, ${early.length} frames show "${early[0].title}" with ${early[0].cont} Continue at his life ${early[0].life} (t=${early[0].t} ms; AF-08: no Victory and no Continue before the blow lands)`);
    }
    const rolled = frames.filter((f) => !f.over).map((f) => f.life);
    if (rolled[rolled.length - 1] !== '0') fail(`${this.tag}: his life showed "${rolled[rolled.length - 1]}" when the result card opened (AF-09: the blow lands first)`);
    const end = await page.evaluate(() => {
      const shown = (el) => !!el && el.getBoundingClientRect().width > 0 && getComputedStyle(el).visibility !== 'hidden';
      const conts = [...document.querySelectorAll('button')].filter((b) => /^\s*Continue\s*$/.test(b.textContent) && shown(b));
      return {
        engine: window.__lotusDev.getDuel().players.enemy.life,
        shown: document.querySelector('[data-testid="enemy-life"]')?.textContent.replace(/[^\d-]+/g, ''),
        continues: conts.length,
        result: document.querySelector('[data-testid="duel-result"]')?.innerText.replace(/\s+/g, ' ').trim(),
        petalIcons: [...document.querySelectorAll('[data-testid="duel-result"] [data-icon]')].map((i) => i.getAttribute('data-icon')),
      };
    });
    if (end.shown !== '0') fail(`${this.tag}: at ${end.engine} life his counter shows "${end.shown}", expected 0 (AF-08)`);
    if (end.continues !== 1) fail(`${this.tag}: ${end.continues} Continue buttons show with the result card (AF-08: one)`);
    if (!/Turns/.test(end.result ?? '') || !/Damage dealt 3/.test(end.result ?? '') || !/Cards played 1/.test(end.result ?? '') || !/Best play Cinder Arrow/.test(end.result ?? '')) {
      fail(`${this.tag}: the result card reads "${end.result}" (AF-09: turns, damage dealt, cards played, best play)`);
    }
    // 0b: petals are 🪷 (🌸 is Bloom); AU-03 draws it as the lotus icon.
    if (/Petals/.test(end.result ?? '') && (!/Petals \+\d+/.test(end.result ?? '') || !end.petalIcons.includes('lotus') || end.petalIcons.includes('bloom'))) {
      fail(`${this.tag}: the result card's petals read "${end.result}" with icons ${end.petalIcons.join(', ')} (0b: the lotus)`);
    }
    await this.checkDuelText(`the result card at ${this.tag}`);
    await this.shot('result-card');

    // A loss.
    await this.load('tourLose', { hold: true });
    await page.evaluate(() => {
      const dev = window.__lotusDev;
      dev.enemyAction((s) => {
        const arrow = s.players.enemy.hand.find((c) => c.defId === 'cinder_arrow');
        return arrow ? { type: 'cast', player: 'enemy', uid: arrow.uid, target: { kind: 'player', player: 'player' } } : null;
      });
      dev.holdEnemy(false);
    });
    await this.waitDuel(() => window.__lotusDev.getDuel().winner === 'enemy', null, 20_000, 'the loss');
    await this.byTestId('duel-continue').waitFor({ timeout: 15_000 });
    await this.settle();
    log(
      `  ${this.tag} cue tour: drag, energy, debuff, heal, drop, extra turn, wheel, wilt, win ("${end.result}", life shown ${end.shown} at ${end.engine}, ${end.continues} Continue; ` +
        `${frames.length} frames to the card, none with Victory or Continue) and loss`,
    );
  }

  /**
   * A real touch drag (CDP touch events) from the centre of `from` to the centre of `to`. The
   * finger rests on the target before it lifts, as a drop does (the target lights first): a
   * release at full speed makes Chromium's gesture detector start a fling, and the next touch
   * that stops it gets no click (tap suppression), so a tap soon after would be lost to the
   * browser, not to the app.
   */
  /**
   * WP-15's readability pass on one board (the `readability` fixture: an 11-card hand, a bowed
   * spirit, one just arrived, twins, talismans, energy of three elements), then Old Ruo's
   * scripted turn:
   * - LR-02: the hand fans (compressed at 360), each strip's name tab ≥ 12 px and its pips
   *   ≥ 14 px; a sideways thumb slide peeks the card under it (full name), release shows no
   *   preview, and a rise of 28 px picks the peeked card up;
   * - LR-04: the exhausted Swan bows (rotated) in colour; LR-06: the twins carry dots 1 and 2;
   *   FC-20: the new spirit shimmers with a ≥ 16 px sleep glyph;
   * - LR-08: the opponent chip (hand, deck, Fallen pile) opens the opponent sheet;
   * - LR-09: three pip meters after the total;
   * - AF-10: each turn banner plays inside the phase bar while its contents are hidden;
   * - LR-07: his Tide Shrine's line on the one-line ticker, never two lines at once;
   * - FC-10: his Swan in the recent-plays strip, which opens the log, whose card chips open cards.
   * The bar, 12 px and 44 px lints run at each load (`checkDuelBars`).
   */
  /**
   * P10-ART-02, P10-ART-03, P10-ART-05: whole hand cards with long names (two 4-card hands). Each
   * name line keeps clear of the corner disc and the P/T, and sits on the face's own plaque; a
   * three-line plaque shows its name whole. Then the 11-card hand: no strip shows a bare letter.
   */
  async longNamesScene() {
    const { page } = this;
    const report = [];
    for (const name of ['longNames', 'longNames2']) {
      await this.load(name, { hold: true });
      await page.waitForFunction(() => document.querySelector('[data-testid="duel-screen"]')?.dataset.settled === 'true');
      await page.waitForTimeout(300);
      const r = await page.evaluate(() => {
        const bad = [];
        let three = 0;
        const over = (a, b) => Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
        for (const slot of document.querySelectorAll('[data-testid="hand-card"]:not(.is-strip)')) {
          const id = slot.dataset.uid;
          const lines = [...slot.querySelectorAll('.hand-tab.is-plaque .hand-name-line')].map((l) => l.getBoundingClientRect());
          const name = slot.querySelector('[data-testid="hand-name"]');
          if (slot.classList.contains('is-plaque3')) {
            three++;
            if (name?.dataset.cut === 'true') bad.push(`${id}: three plaque lines and still cut ("${name.textContent}")`);
          }
          for (const sel of ['.card-type-mark', '.card-pt']) {
            const el = slot.querySelector(sel);
            if (!el || getComputedStyle(el).visibility === 'hidden') continue;
            const b = el.getBoundingClientRect();
            const hit = lines.reduce((a, l) => a + over(l, b), 0);
            if (hit > 1) bad.push(`${id}: its name runs under ${sel} (${hit.toFixed(0)} px²)`);
          }
          const plaque = slot.querySelector('.card-sm .card-name')?.getBoundingClientRect();
          const top = Math.min(...lines.map((l) => l.top));
          if (plaque && lines.length && top < plaque.top - 1) bad.push(`${id}: its first name line sits ${(plaque.top - top).toFixed(0)} px above the face's plaque`);
        }
        return { bad, three, cards: document.querySelectorAll('[data-testid="hand-card"]:not(.is-strip)').length };
      });
      for (const b of r.bad) fail(`${this.tag}: ${name}: ${b}`);
      report.push(`${name}: ${r.cards} whole cards, ${r.three} three-line plaques`);
      await this.shot(`hand-${name}`);
    }
    // P10-ART-05: in the 11-card hand no strip shows a bare initial: a cut line keeps two letters.
    await this.load('readability', { hold: true });
    await page.waitForFunction(() => document.querySelector('[data-testid="duel-screen"]')?.dataset.settled === 'true');
    const strips = await page.evaluate(() =>
      [...document.querySelectorAll('[data-testid="hand-card"].is-strip [data-testid="hand-name"]')].map((n) => ({
        text: n.textContent.replace(/\s+/g, ''),
        cut: n.dataset.cut === 'true',
      })),
    );
    for (const s of strips) if (s.cut && [...s.text].length < 2) fail(`${this.tag}: a hand strip shows "${s.text}" (a bare letter, no sign of the cut)`);
    log(`  ${this.tag} hand plaques: ${report.join('; ')}; ${strips.length} strip names, ${strips.filter((s) => s.cut).length} cut`);
  }

  async readabilityScene() {
    const { page } = this;
    await this.load('readability', { hold: true });
    await page.waitForFunction(() => document.querySelector('[data-testid="duel-screen"]')?.dataset.settled === 'true');
    // LR-02: the fan and the strips.
    const hand = await page.evaluate(() => {
      const row = document.querySelector('.hand-row');
      const tabs = [...document.querySelectorAll('[data-testid="hand-tab"]')].map((t) => {
        const name = t.querySelector('[data-testid="hand-name"]');
        const pips = [...t.querySelectorAll('.pip')].filter((p) => p.getBoundingClientRect().width > 0).map((p) => p.getBoundingClientRect().width);
        // P10-ART-05: a strip too short for two letters and "…" shows its pips alone (no name).
        return { strip: t.classList.contains('is-strip'), px: name ? parseFloat(getComputedStyle(name).fontSize) : null, minPip: pips.length ? Math.min(...pips) : null };
      });
      // P6-PROD-04: the whole front card is read without a peek: its cost digits and P/T at 12 px or more.
      const front = [...document.querySelectorAll('[data-testid="hand-card"]:not(.is-strip)')].flatMap((slot) =>
        [...slot.querySelectorAll('.card-top .pip-generic, .card-pt-face')].map((el) => ({ text: el.textContent.trim(), px: parseFloat(getComputedStyle(el).fontSize) })),
      );
      // WP-20: a strip's tab (pips and name lines) stays inside its strip, short of the next card.
      const slots = [...document.querySelectorAll('[data-testid="hand-card"]')];
      const spills = slots.flatMap((slot, i) => {
        const tab = slot.querySelector('.hand-tab.is-strip');
        const next = slots[i + 1];
        if (!tab || !next) return [];
        const over = tab.getBoundingClientRect().right - next.getBoundingClientRect().left;
        return over > 0.5 ? [`${slot.dataset.uid} by ${over.toFixed(1)} px`] : [];
      });
      return { fan: row?.dataset.fan, cards: slots.length, tabs, front, spills };
    });
    if (hand.spills.length) fail(`${this.tag}: a hand strip's tab runs into the next card: ${hand.spills.join(', ')}`);
    if (hand.cards !== 11) fail(`${this.tag}: the readability hand shows ${hand.cards} cards, expected 11`);
    if (hand.front.length < 2 || hand.front.some((f) => f.px < 12)) fail(`${this.tag}: the front hand card's cost and P/T read ${JSON.stringify(hand.front)} (12 px or more wanted)`);
    if (!['fanned', 'compressed'].includes(hand.fan)) fail(`${this.tag}: 11 cards should fan, the hand is "${hand.fan}"`);
    const strips = hand.tabs.filter((t) => t.strip);
    if (strips.length < 8) fail(`${this.tag}: only ${strips.length} hand strips carry a name tab`);
    for (const t of hand.tabs) {
      if (t.px !== null && t.px < 12) fail(`${this.tag}: a hand name tab is ${t.px} px (12 wanted)`);
      if (t.strip && t.minPip !== null && t.minPip < 13.5) fail(`${this.tag}: a hand strip's cost pip is ${t.minPip.toFixed(1)} px (14 wanted)`);
    }
    await this.shot('readability');
    // LR-02: the thumb-peek (a sideways touch slide), then release: no peek, no preview.
    const first = await page.locator('[data-testid="hand-card"]').first().boundingBox();
    const y = first.y + first.height / 2;
    const cdp = await page.context().newCDPSession(page);
    const touch = (type, x, yy = y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y: yy }] });
    await touch('touchStart', first.x + 6);
    for (let x = first.x + 6; x < first.x + 120; x += 8) {
      await touch('touchMove', x);
      await page.waitForTimeout(16);
    }
    await page.waitForTimeout(150);
    const peek = await page.evaluate(() => {
      const p = document.querySelector('[data-testid="hand-peek"]');
      if (!p) return null;
      const uid = p.dataset.uid;
      const d = window.__lotusDev.getDuel();
      const card = d.players.player.hand.find((c) => c.uid === uid);
      const name = p.querySelector('[data-testid="hand-peek-name"]');
      return { uid, defId: card?.defId, name: name?.textContent?.trim(), px: name ? parseFloat(getComputedStyle(name).fontSize) : 0 };
    });
    if (!peek) fail(`${this.tag}: a sideways slide along the hand showed no thumb-peek`);
    await this.shot('hand-peek');
    // A rise of 28 px picks the peeked card up (the drag ghost), then back down and release.
    const peekX = first.x + 118;
    for (let k = 1; k <= 6; k++) {
      await touch('touchMove', peekX, y - k * 8);
      await page.waitForTimeout(16);
    }
    const lifted = await page.evaluate(() => !!document.querySelector('[data-testid="drag-ghost"]'));
    for (let k = 5; k >= 0; k--) {
      await touch('touchMove', peekX, y - k * 8);
      await page.waitForTimeout(16);
    }
    await page.waitForTimeout(140);
    await touch('touchEnd', 0);
    await page.waitForTimeout(400);
    const after = await page.evaluate(() => ({
      peek: !!document.querySelector('[data-testid="hand-peek"]'),
      preview: !!document.querySelector('[data-testid="hand-preview"]'),
      cards: document.querySelectorAll('[data-testid="hand-card"]').length,
    }));
    if (!lifted) fail(`${this.tag}: rising out of the thumb-peek did not pick the card up`);
    if (after.peek || after.preview) fail(`${this.tag}: after the thumb-peek ${after.peek ? 'the peek stayed' : 'a preview opened'}`);
    if (after.cards !== 11) fail(`${this.tag}: the hand holds ${after.cards} cards after a cancelled pick-up`);
    if (!peek.name || /…$/.test(peek.name) || peek.px < 15) fail(`${this.tag}: the peek's name reads "${peek.name}" at ${peek.px} px (the full name, 15 px, wanted)`);
    // LR-04, LR-06, FC-20 on the field.
    const field = await page.evaluate(() => {
      const f = document.querySelector('[data-testid="field-player"]');
      const ex = f.querySelector('[data-testid="spirit"].is-exhausted .spirit-body');
      const exCs = ex ? getComputedStyle(ex) : null;
      const m = exCs ? new DOMMatrixReadOnly(exCs.transform === 'none' ? undefined : exCs.transform) : null;
      const sleepy = f.querySelector('[data-testid="spirit-sleepy"]');
      return {
        bowDeg: m ? Math.round((Math.atan2(m.b, m.a) * 180) / Math.PI) : null,
        filter: exCs?.filter ?? '',
        dups: [...f.querySelectorAll('[data-testid="spirit-dup"]')].map((x) => x.textContent.trim()).sort(),
        settle: !!f.querySelector('[data-testid="spirit-settle"]'),
        sleepyPx: sleepy ? parseFloat(getComputedStyle(sleepy).fontSize) : 0,
      };
    });
    if (field.bowDeg === null || Math.abs(field.bowDeg) < 4) fail(`${this.tag}: the exhausted Swan does not bow (rotation ${field.bowDeg}°)`);
    if (/grayscale|saturate\(0(\.[0-4])?\)/.test(field.filter)) fail(`${this.tag}: the exhausted Swan loses its colour (${field.filter})`);
    if (field.dups.join(',') !== '1,2') fail(`${this.tag}: the twin Pillar Sages carry dots ${JSON.stringify(field.dups)}, expected 1 and 2`);
    if (!field.settle || field.sleepyPx < 16) fail(`${this.tag}: the new spirit's shimmer ${field.settle ? 'shows' : 'is missing'}, its sleep glyph is ${field.sleepyPx} px`);
    // LR-06 (P6-PROD-01): the five tiles' names break only between words (checkDuelBars lints
    // every load); here Pale Lantern-Drinker takes a third line to show whole, the Swan and the
    // Sages show whole, and at most Widowmother of the Hollow is cut. Its 11-letter word may
    // break at its join ("Widow-" / "mother", Drop 1 stop list), the hyphen drawn by CSS.
    const names = await page.evaluate(() =>
      [...document.querySelectorAll('[data-testid="field-player"] [data-testid="spirit"] [data-testid="spirit-name"]')].map((n) => ({
        lines: [...n.querySelectorAll('.spirit-name-line')].map((l) => l.textContent),
        cut: n.classList.contains('is-cut'),
        clipped: n.scrollHeight > n.clientHeight + 1,
        px: parseFloat(getComputedStyle(n).fontSize),
      })),
    );
    const pale = names.find((n) => n.lines.join(' ').startsWith('Pale'));
    if (!pale || pale.cut || pale.lines.join('|') !== 'Pale|Lantern-|Drinker') fail(`${this.tag}: Pale Lantern-Drinker's name shows ${JSON.stringify(pale)} (three whole lines wanted)`);
    const widow = names.find((n) => n.lines.join('').startsWith('Widow'));
    if (widow && widow.lines[0] !== 'Widowmother' && widow.lines[0] !== 'Widow') fail(`${this.tag}: Widowmother breaks as ${JSON.stringify(widow.lines)} (whole, or at its join)`);
    const cutNames = names.filter((n) => n.cut).map((n) => n.lines.join(' '));
    if (cutNames.length > 1 || (cutNames.length === 1 && !cutNames[0].startsWith('Widow'))) fail(`${this.tag}: cut tile names ${JSON.stringify(cutNames)} (only Widowmother of the Hollow expected)`);
    if (names.some((n) => n.clipped || n.px < 12)) fail(`${this.tag}: a tile name is clipped or under 12 px: ${JSON.stringify(names)}`);
    // LR-09: the total, then three pip meters.
    const energy = await page.evaluate(() => {
      const row = document.querySelector('[data-testid="player-shrines"]');
      return {
        firstIsTotal: row?.firstElementChild?.getAttribute('data-testid') === 'energy-total',
        meters: [...row.querySelectorAll('[data-testid="energy-meter"]')].map((m) => `${m.dataset.meter}:${m.dataset.ready}/${m.querySelectorAll('.energy-pip').length}`),
        minPip: Math.min(...[...row.querySelectorAll('.energy-pip')].map((p) => p.getBoundingClientRect().width)),
      };
    });
    if (!energy.firstIsTotal) fail(`${this.tag}: the energy row does not start with the total`);
    if (energy.meters.length !== 3) fail(`${this.tag}: the energy row shows meters ${JSON.stringify(energy.meters)}, expected tide, shade and ember`);
    if (energy.minPip < 10.5) fail(`${this.tag}: an energy pip is ${energy.minPip.toFixed(1)} px`);
    // LR-08: the opponent chip opens the opponent sheet.
    await this.tap(this.byTestId('opponent-chip'));
    await this.byTestId('sheet-close').waitFor({ timeout: 5_000 });
    const sheetTitle = await page.locator('.sheet-title, .sheet h2').first().innerText().catch(() => '');
    if (!/Old Ruo/.test(sheetTitle)) fail(`${this.tag}: the opponent chip opened "${sheetTitle}", not Old Ruo's sheet`);
    await this.tap(this.byTestId('sheet-close'));
    await page.locator('.overlay').waitFor({ state: 'detached' });
    // His turn, scripted: the Tide Shrine, a Swan, then End turn; Till dawn sleeps through it.
    await page.evaluate(() => {
      const rec = (window.__wp15 = { bannerInBar: 0, bannerOutside: 0, hiddenUnder: 0, shownUnder: 0, samples: [], ticker: [], tickerMax: 0 });
      const t0 = performance.now();
      const tick = () => {
        const b = document.querySelector('[data-testid="turn-banner"], [data-testid="extra-turn-banner"]');
        if (b) {
          if (b.closest('[data-testid="phase-bar"]')) rec.bannerInBar++;
          else rec.bannerOutside++;
          // An opaque banner over contents still showing (the 150 ms crossfade puts them at
          // about 1 - the banner's opacity).
          const bOp = parseFloat(getComputedStyle(b).opacity);
          if (bOp > 0.95) {
            const info = document.querySelector('.phase-info');
            const is = info ? getComputedStyle(info) : null;
            if (!is || is.visibility === 'hidden' || parseFloat(is.opacity) < 0.1) rec.hiddenUnder++;
            else {
              rec.shownUnder++;
              if (rec.samples.length < 6) rec.samples.push(`${b.dataset.testid} ${bOp.toFixed(2)} over ${parseFloat(is.opacity).toFixed(2)} at ${Math.round(performance.now() - t0)} ms`);
            }
          }
        }
        const lines = document.querySelectorAll('[data-testid="ticker-line"]');
        rec.tickerMax = Math.max(rec.tickerMax, lines.length);
        for (const l of lines) {
          const t = l.textContent.trim();
          if (!rec.ticker.includes(t)) rec.ticker.push(t);
        }
        if (performance.now() - t0 < 20_000 && !rec.stop) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
      // His decisions, one entry per decision point: the Tide Shrine, a Swan, End turn in a
      // main phase (no attack), pass with the say anywhere else. Leftovers are cleared below.
      const did = { shrine: false, swan: false };
      const turn = (st) => {
        const free = st.active === 'enemy' && (st.phase === 'main1' || st.phase === 'main2') && st.bud.length === 0 && st.choices.length === 0;
        if (!free) return { type: 'pass', player: 'enemy' };
        const card = (defId) => st.players.enemy.hand.find((c) => c.defId === defId);
        if (!did.shrine && card('shrine_tide')) {
          did.shrine = true;
          return { type: 'playShrine', player: 'enemy', uid: card('shrine_tide').uid };
        }
        if (!did.swan && card('mistveil_swan')) {
          did.swan = true;
          return { type: 'cast', player: 'enemy', uid: card('mistveil_swan').uid };
        }
        return { type: 'endTurn', player: 'enemy' };
      };
      for (let i = 0; i < 16; i++) window.__lotusDev.enemyAction(turn);
      window.__lotusDev.holdEnemy(false);
    });
    const endBtn = page.locator('.phase-bar button[data-label="End turn"]').first();
    await this.controlReady(endBtn);
    await this.tap(endBtn);
    const armed = page.locator('.phase-bar button.is-armed').first();
    if (await armed.isVisible().catch(() => false)) {
      await this.controlReady(armed);
      await this.tap(armed);
    }
    await this.waitDuel(() => window.__lotusDev.getDuel().active === 'enemy', null, 8_000, 'his turn');
    await page.evaluate(() => {
      if (!window.__lotus.store.getState().stops.tillDawn) window.__lotus.store.actions.tillDawn();
    });
    await this.waitDuel(
      () => {
        const d = window.__lotusDev.getDuel();
        return d.active === 'player' && (d.phase === 'main1' || d.phase === 'main2');
      },
      null,
      30_000,
      'your next turn after his scripted one',
    );
    await this.settle();
    const rec = await page.evaluate(() => {
      window.__lotusDev.clearEnemyScript();
      window.__wp15.stop = true;
      return window.__wp15;
    });
    if (rec.bannerOutside > 0 || rec.bannerInBar === 0) fail(`${this.tag}: turn banners: ${rec.bannerInBar} frames in the phase bar, ${rec.bannerOutside} outside it (AF-10)`);
    if (rec.shownUnder > 0) fail(`${this.tag}: the phase bar's contents showed under a turn banner for ${rec.shownUnder} frames (AF-10): ${rec.samples.join('; ')}`);
    if (!rec.ticker.some((t) => /plays Tide Shrine/.test(t))) fail(`${this.tag}: the ticker never showed his Tide Shrine (saw ${JSON.stringify(rec.ticker)})`);
    if (rec.tickerMax > 1) fail(`${this.tag}: the ticker showed ${rec.tickerMax} lines at once (LR-07: one)`);
    // FC-10: his Swan in the recent plays; the strip opens the log; a card chip opens the card.
    const plays = await page.evaluate(() => [...document.querySelectorAll('[data-testid="recent-play"]')].map((p) => `${p.dataset.def}:${p.dataset.status}`));
    if (plays[0] !== 'mistveil_swan:played') fail(`${this.tag}: the recent-plays strip shows ${JSON.stringify(plays)}, expected his Swan first`);
    await this.checkDuelBars(`readability after his turn at ${this.tag}`);
    await this.shot('readability-recent');
    await this.tap(this.byTestId('recent-plays'));
    await this.byTestId('duel-log').waitFor({ timeout: 5_000 });
    const logView = await page.evaluate(() => ({
      chips: [...document.querySelectorAll('[data-testid="log-chip"]')].map((c) => c.textContent.trim()),
      actors: document.querySelectorAll('.log-actor').length,
    }));
    if (!logView.chips.includes('Mistveil Swan')) fail(`${this.tag}: the log has no Mistveil Swan chip (chips: ${JSON.stringify(logView.chips.slice(-6))})`);
    if (logView.actors === 0) fail(`${this.tag}: the log lines carry no actor icons`);
    await this.checkDuelTargets(`the duel log at ${this.tag}`);
    await this.shot('log-chips');
    await this.tap(page.locator('[data-testid="log-chip"]', { hasText: 'Mistveil Swan' }).last());
    await page.waitForFunction(() => document.querySelectorAll('[data-testid="sheet-close"]').length >= 2 || !!document.querySelector('.card-detail, [data-testid="card-detail"]'), null, { timeout: 5_000 });
    while ((await page.locator('[data-testid="sheet-close"]').count()) > 0) {
      await this.tap(page.locator('[data-testid="sheet-close"]').last());
      await page.waitForTimeout(250);
    }
    await page.locator('.overlay').waitFor({ state: 'detached' });
    await page.evaluate(() => window.__lotus.store.actions.resetStops?.());
    log(
      `  ${this.tag} readability: fan ${hand.fan}, ${strips.length} strips (tabs ≥ ${Math.min(...hand.tabs.filter((t) => t.px !== null).map((t) => t.px))} px, ${hand.tabs.filter((t) => t.px === null).length} with no name), peek "${peek.name}", pick-up on a rise; ` +
        `bow ${field.bowDeg}°, dots ${field.dups.join('/')}, sleep glyph ${field.sleepyPx} px; meters ${energy.meters.join(' ')}; ` +
        `banners in the bar (${rec.hiddenUnder} frames over hidden contents), ticker ${JSON.stringify(rec.ticker)}, recent ${plays.join(',')}, log chips ${logView.chips.length}`,
    );
  }

  async touchDrag(from, to) {
    const a = await from.boundingBox();
    const b = await to.boundingBox();
    if (!a || !b) fail(`${this.tag}: a drag end is not on screen`);
    const start = { x: a.x + a.width / 2, y: a.y + a.height / 2 };
    const end = { x: b.x + b.width / 2, y: b.y + b.height / 2 };
    const cdp = await this.touchSession();
    const touch = (type, p) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: p ? [{ x: p.x, y: p.y, id: 1, radiusX: 4, radiusY: 4, force: 1 }] : [] });
    await touch('touchStart', start);
    let line = false;
    for (let i = 1; i <= 12; i++) {
      const k = i / 12;
      await touch('touchMove', { x: start.x + (end.x - start.x) * k, y: start.y + (end.y - start.y) * k });
      await this.page.waitForTimeout(16);
      if (i === 8) line = await this.visible(this.byTestId('drag-link'));
    }
    for (let i = 0; i < 4; i++) {
      await touch('touchMove', end);
      await this.page.waitForTimeout(30);
    }
    await touch('touchEnd', null);
    return line;
  }

  /**
   * P4-PROD-07: the drag paths of 5.6 and 5.4c. On his attack you drag Needlecrown Saguaro onto his
   * Bison, then Hollowhorn Stalker onto it too ("Thicket ×2 · 5 vs 6"), and drop Pillar Sage on the
   * Swan (refused with its reason). Then, in the re-aim, you drag from the Bud chip onto a glowing
   * target and The Gleaner's ability takes it.
   */
  async dragLinksScene() {
    const { page } = this;
    await this.load('thicket', { hold: true });
    await this.enemyAttacks();
    const bison = await this.spiritUid('enemy', 'em_scorchhorn_bison');
    const swan = await this.spiritUid('enemy', 'mistveil_swan');
    const saguaro = await this.spiritUid('player', 'ec_bl_needlecrown_saguaro');
    const stalker = await this.spiritUid('player', 'ec_sh_hollowhorn_stalker');
    const sage = await this.spiritUid('player', 'pillar_sage');
    await page.locator('.duel-screen.is-blocking').waitFor({ timeout: 15_000 });
    await this.unstaged();
    let lines = 0;
    for (const b of [saguaro, stalker]) if (await this.touchDrag(this.tile(b), this.tile(bison))) lines++;
    const chip = page.locator(`[data-uid="${bison}"] [data-testid="thicket-chip"]`);
    await chip.waitFor({ timeout: 5_000 });
    const chipText = await chip.getAttribute('data-text');
    if (chipText !== 'Thicket ×2 · 5 vs 6') fail(`${this.tag}: after two drags onto the Bison the Thicket chip reads "${chipText}"`);
    if (lines !== 2) fail(`${this.tag}: the drag line showed in ${lines} of 2 drags`);
    if (await this.visible(page.locator('.card-detail'))) fail(`${this.tag}: a drag opened a card's details`);
    await this.touchDrag(this.tile(sage), this.tile(swan));
    await this.waitDuel(() => !!document.querySelector('.toast'), null, 5_000, 'the reason Pillar Sage cannot block the Swan');
    const toast = (await page.locator('.toast').innerText()).trim();
    if (!/Needs Drift or Canopy to block it/.test(toast)) fail(`${this.tag}: the refused drag says "${toast}"`);
    if (await page.locator(`[data-uid="${sage}"] .pair-badge.pair-blocker`).count()) fail(`${this.tag}: the refused drag paired the Sage anyway`);
    // A tap right after a drag is a tap: only the drag's own click is swallowed (a touch drag
    // leaves none, so a blanket swallow would eat the next tap instead).
    await this.tap(this.tile(sage));
    await this.waitDuel((u) => !!document.querySelector(`[data-testid="spirit"][data-uid="${u}"].is-selected`), sage, 3_000, 'a tap right after a drag to pick the Sage');
    await this.shot('drag-thicket');

    // Re-aim by dragging from the Bud chip.
    await this.load('reaim', { hold: true });
    await page.evaluate(() => {
      window.__lotusDev.enemyAction((s) => {
        const wave = s.players.enemy.hand.find((c) => c.defId === 'receding_wave');
        const sw = s.players.enemy.spirits.find((x) => x.defId === 'mistveil_swan');
        return s.bud.length && wave && sw ? { type: 'cast', player: 'enemy', uid: wave.uid, target: { kind: 'spirit', uid: sw.uid } } : null;
      });
      window.__lotusDev.holdEnemy(false);
    });
    const d0 = await this.duel();
    const gleaner = d0.players.player.hand.find((c) => c.defId === 'hollow_reaper').uid;
    const swan2 = d0.players.enemy.spirits.find((x) => x.defId === 'mistveil_swan').uid;
    await this.tapPlay(gleaner, { kind: 'spirit', uid: swan2 });
    await this.unfurlUntil((d) => d.choices[0]?.kind === 'aim', 'the re-aim');
    await this.byTestId('aim-banner').waitFor();
    const target = page.locator('[data-testid="spirit"].is-target').first();
    const pick = await target.getAttribute('data-uid');
    const line = await this.touchDrag(this.byTestId('bud-chip'), target);
    await this.waitDuel(() => !window.__lotusDev.getDuel().choices.length, null, 10_000, 'the re-aim to be answered by the drag');
    if (await this.visible(page.locator('.bud-sheet'))) fail(`${this.tag}: the drag from the Bud chip opened the Bud sheet`);
    await this.waitDuel((u) => !window.__lotusDev.getDuel().players.enemy.spirits.some((x) => x.uid === u), pick, 15_000, 'the dragged-to target to fall');
    if (!line) fail(`${this.tag}: no drag line from the Bud chip`);
    log(`  ${this.tag} drag links: two drags made "${chipText}", a refused drag said "${toast}", a tap right after it picked the Sage, a drag from the Bud chip re-aimed`);
  }

  /**
   * 6.11 (WP-10): on iOS the round-2 choice buttons tick inside the tap. Run in a Chromium context
   * that looks like iOS 18 (its user agent, and the `switch` control the iOS path needs), so the
   * haptics take the iOS path: each tick toggles the hidden switch. The init script (`IOS_TICKS`)
   * records each toggle and whether a trusted tap was being dispatched then. The order sheet's
   * `Let them bud`, `Stake 2`, `Don't stake` and a re-aim target must each tick inside their tap;
   * no tick may fall outside a gesture (iOS would drop it).
   */
  async iosChoiceTicks() {
    const { page } = this;
    await page.goto(this.url, { waitUntil: 'load' });
    await page.waitForFunction(() => !!window.__lotusDev && !!window.__lotus?.store, null, { timeout: 20_000 });
    await page.evaluate(() => window.__lotus.store.actions.setSettings({ fastAnimations: true, autoEnd: false, haptics: true }));
    log(`iOS haptics (an iOS 18 user agent in Chromium) at ${this.tag}`);
    for (const name of ['order', 'stake', 'reaim']) {
      await this[`${name}Scene`]();
      await page.evaluate(() => {
        const a = window.__lotus.store.actions;
        a.setSettings({ wake: 'light' });
        a.resetStops?.();
      });
    }
    await this.settle();
    const ticks = await page.evaluate(() => window.__iosTicks);
    const inside = (what) => ticks.filter((t) => t.inside && what(t.tap ?? ''));
    const has = (id) => (x) => x.split('<').includes(id);
    const want = [
      ['order-confirm', has('order-confirm')],
      ['stake-pay', has('stake-pay')],
      ['stake-decline', has('stake-decline')],
      ['a re-aim target', (x) => has('spirit')(x) || has('enemy-portrait')(x) || has('player-portrait')(x) || has('bud-fan-item')(x)],
    ];
    for (const [label, match] of want) if (inside(match).length === 0) fail(`${this.tag}: no haptic tick inside the tap on ${label} (iOS path; ticks: ${JSON.stringify(ticks.slice(-12))})`);
    const outside = ticks.filter((t) => !t.inside);
    if (outside.length) fail(`${this.tag}: ${outside.length} haptic ticks outside a gesture on the iOS path (iOS drops them): ${JSON.stringify(outside.slice(0, 6))}`);
    log(`  iOS haptics: ${ticks.length} ticks, all inside taps (${[...new Set(ticks.map((t) => (t.tap ?? '').split('<')[0]))].join(', ')})`);
  }

  /**
   * PF-01 and 2.5's UI budgets: the throttled perf trace. First, unthrottled, an AI-vs-AI duel
   * through the duel screen's AI client, in the worker and then with workers off: the in-thread
   * fallback must play the same duel. Then a real run's first duel, from the ladder, at 4× CPU
   * throttle (CDP), played by the simple tap-bot for 10 turns: no long task over 100 ms on the
   * main thread (a PerformanceObserver for `longtask`, from the ladder tap on), every enemy
   * decision answered by the worker, and the AI's times logged at decision beats (p99 ≤ 250 ms)
   * and at its free steps (p95 ≤ 300 ms). The DOM-wide lints are off in it (they would time
   * themselves). `SMOKE_PERF_RATE` changes the throttle (default 4).
   */
  /**
   * WP-19: Home, with its pond (AF-17), its next-foe band and its petals, has no long task over
   * 100 ms at `rate`× throttle: from the step back to Home (it renders) through 3 s of its
   * ambient loops.
   */
  async homePerf(rate) {
    const { page } = this;
    await page.evaluate(() => window.__lotus.store.actions.navigate('settings'));
    await this.byTestId('settings-screen').waitFor();
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate });
    try {
      const mark = await page.evaluate(() => performance.now());
      await page.evaluate(() => window.__lotus.store.actions.navigate('home'));
      await this.byTestId('home-screen').waitFor();
      await this.byTestId('home-pond').waitFor();
      await page.waitForTimeout(3_000);
      const long = await page.evaluate((m) => (window.__longTasks ?? []).filter((t) => t.at >= m), mark);
      const over = long.filter((t) => t.ms > 100);
      log(`  Home at ${rate}×: long tasks (> 50 ms) ${long.length ? long.map((t) => t.ms).join(', ') : 'none'}`);
      if (over.length) fail(`Home has ${over.length} long tasks over 100 ms at ${rate}× (${over.map((t) => t.ms).join(', ')} ms)`);
    } finally {
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 }).catch(() => {});
      await cdp.detach().catch(() => {});
    }
  }

  /**
   * P10-PROD-04: the Almanac opens at `rate`× throttle with no long task over 100 ms: as a sheet
   * from Home, and as the Herbarium's tab. Each is timed from the tap until every section is in
   * (it mounts a section a frame) and a second after.
   */
  async almanacPerf(rate) {
    const { page } = this;
    await page.evaluate(() => window.__lotus.store.actions.navigate('home'));
    await this.byTestId('nav-almanac').waitFor();
    // The session's first gesture starts its audio (feel/audio.ts), whatever it taps: Home's
    // cost, not the Almanac's, so it happens here, before the clock (as in the duel trace).
    await page.mouse.click(1, 1);
    await page.waitForTimeout(1_500);
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate });
    const all = async () => {
      await this.byTestId('almanac').waitFor({ timeout: 15_000 });
      await page.waitForFunction(() => document.querySelectorAll('.almanac-section').length >= 11, null, { timeout: 15_000 });
      await page.waitForTimeout(1_000);
    };
    const report = [];
    try {
      for (const [what, open] of [
        ['from Home', async () => this.tap(this.byTestId('nav-almanac'))],
        [
          'as the Herbarium tab',
          async () => {
            await this.tap(this.byTestId('sheet-close'));
            await this.byTestId('almanac').waitFor({ state: 'detached', timeout: 5_000 });
            await page.evaluate(() => window.__lotus.store.actions.navigate('codex'));
            await this.byTestId('codex-tab-almanac').waitFor();
            await page.waitForTimeout(3_000);
            return 'mark';
          },
        ],
      ]) {
        let mark = await page.evaluate(() => performance.now());
        if ((await open()) === 'mark') {
          mark = await page.evaluate(() => performance.now());
          await this.tap(this.byTestId('codex-tab-almanac'));
        }
        await all();
        const long = await page.evaluate((m) => (window.__longTasks ?? []).filter((t) => t.at >= m), mark);
        const over = long.filter((t) => t.ms > 100);
        report.push(`${what}: ${long.length ? long.map((t) => t.ms).join(', ') : 'none'}`);
        if (over.length) fail(`the Almanac ${what} has ${over.length} long tasks over 100 ms at ${rate}× (${over.map((t) => t.ms).join(', ')} ms)`);
      }
      log(`  the Almanac at ${rate}×, long tasks (> 50 ms): ${report.join('; ')}`);
    } finally {
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 }).catch(() => {});
      await cdp.detach().catch(() => {});
    }
    await page.evaluate(() => window.__lotus.store.actions.navigate('home'));
    await this.byTestId('home-screen').waitFor();
  }

  /**
   * P9-PROD-01: a boss duel's entry from the Ladder at `rate`× throttle with full-speed
   * animations (fastAnimations off), on a fresh page: a run the store builds (its Sowing taken by
   * the first offers), its ladder moved on to the boss rung in the saved run, a reload, then the
   * Ladder at `rate`× for 3 s (where the duel's art is built ahead) and Begin, and 4 s of the
   * opening hand. Returns the long tasks (> 50 ms) from the Ladder on, each with its offset from
   * the tap on Begin; the caller fails on any over 100 ms.
   */
  async ladderEntryOnce(rate = 4) {
    const { page } = this;
    await page.addInitScript(() => {
      window.__entryTasks = [];
      try {
        new PerformanceObserver((list) => {
          for (const e of list.getEntries()) window.__entryTasks.push({ at: Math.round(e.startTime), ms: Math.round(e.duration) });
        }).observe({ type: 'longtask', buffered: true });
      } catch {
        window.__entryTasks = null;
      }
    });
    await page.goto(this.url, { waitUntil: 'load' });
    await page.waitForFunction(() => !!window.__lotus?.store, null, { timeout: 20_000 });
    if ((await page.evaluate(() => window.__entryTasks)) === null) fail('the Ladder entry trace needs the Long Tasks API');
    const foe = await page.evaluate(() => {
      const L = window.__lotus;
      L.store.actions.setSettings({ fastAnimations: false, autoEnd: false });
      L.store.actions.newRun(0);
      for (let i = 0; i < 60; i++) {
        const r = L.store.getState().run;
        if (!r || r.stage !== 'draft') break;
        L.store.actions.draftPick(r.draft.offer[0]);
      }
      const run = JSON.parse(localStorage.getItem('lotus.run.v1') ?? 'null');
      if (!run || run.stage !== 'ladder') return null;
      const at = run.gauntlet.findIndex((g) => g.tier === 'boss');
      run.gauntlet.forEach((g, i) => (g.defeated = i < at));
      run.position = at;
      localStorage.setItem('lotus.run.v1', JSON.stringify(run));
      return run.gauntlet[at].opponentId;
    });
    if (!foe) fail(`${this.tag}: the store-built run did not reach its ladder`);
    await page.reload({ waitUntil: 'load' });
    await page.waitForFunction(() => !!window.__lotus?.store, null, { timeout: 20_000 });
    // The session's first gesture starts its audio (as on Home in real play), before the trace.
    await page.mouse.click(1, 1);
    await page.waitForTimeout(300);
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate });
    try {
      await page.evaluate(() => {
        window.__entryTasks.length = 0;
        window.__lotus.store.actions.continueRun();
      });
      await this.byTestId('ladder-screen').waitFor();
      await page.waitForTimeout(3_000);
      const tap = await page.evaluate(() => performance.now());
      await this.tap(this.byTestId('begin-duel-ladder'));
      await this.byTestId('duel-screen').waitFor();
      await this.byTestId('opening-hand').waitFor();
      await page.waitForTimeout(4_000);
      const tasks = await page.evaluate((t) => window.__entryTasks.map((x) => ({ ...x, at: Math.round(x.at - t) })), tap);
      return { foe, tasks };
    } finally {
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 }).catch(() => {});
      await cdp.detach().catch(() => {});
    }
  }

  async perfTrace() {
    const { page } = this;
    const rate = Number(process.env.SMOKE_PERF_RATE ?? 4) || 4;
    const turns = Number(process.env.SMOKE_PERF_TURNS ?? 10) || 10;
    await page.addInitScript(() => {
      window.__longTasks = [];
      try {
        new PerformanceObserver((list) => {
          for (const e of list.getEntries()) window.__longTasks.push({ at: Math.round(e.startTime), ms: Math.round(e.duration), name: e.name });
        }).observe({ type: 'longtask', buffered: true });
      } catch {
        window.__longTasks = null;
      }
    });
    await page.goto(this.url, { waitUntil: 'load' });
    await page.waitForFunction(() => !!window.__lotusDev && !!window.__lotus?.store, null, { timeout: 20_000 });
    log(`perf trace at ${this.tag} (${rate}× CPU throttle, ${turns} turns)`);
    if ((await page.evaluate(() => window.__longTasks)) === null) fail('the perf trace needs the Long Tasks API (PerformanceObserver "longtask")');

    await this.homePerf(rate);
    await this.almanacPerf(rate);

    // PF-01: the same duel with the AI in the worker and in-thread (unthrottled: a check of play, not time).
    const same = await page.evaluate(() => window.__lotusDev.aiSameDuel(20261215));
    if (!same.ended) fail(`the AI-vs-AI check duel did not end in ${same.actions} actions`);
    if (same.viaWorker < same.actions) fail(`only ${same.viaWorker} of ${same.actions} AI decisions ran in the worker (stats ${JSON.stringify(await page.evaluate(() => window.__lotusDev.ai()))})`);
    if (same.worker !== same.thread) fail(`the in-thread AI played another duel than the worker (${same.worker} vs ${same.thread})`);
    log(`  the same duel in the worker and in-thread: ${same.actions} actions (fingerprint ${same.worker}), ${same.viaWorker} in the worker, ${same.viaThread} in-thread`);

    // A real run up to its first duel's ladder (the Sowing by the store: it is not what is timed).
    await page.evaluate(() => {
      const L = window.__lotus;
      L.store.actions.setSettings({ fastAnimations: true, autoEnd: false });
      L.store.actions.newRun(0);
      for (let i = 0; i < 60; i++) {
        const r = L.store.getState().run;
        if (!r || r.stage !== 'draft') break;
        L.store.actions.draftPick(r.draft.offer[0]);
      }
    });
    // The session's first gesture starts its audio (feel/audio.ts): on Home in real play, never
    // inside a duel's first tap, so it happens here, before the trace.
    await page.mouse.click(1, 1);
    await page.waitForTimeout(300);
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate });
    const t0 = Date.now();
    try {
      await page.evaluate(() => {
        window.__lotusDev.resetPacing();
        window.__longTasks.length = 0;
        window.__perfAi0 = window.__lotusDev.ai();
        // What changed when (a long task's report names the duel moment before it).
        window.__perfMoments = [];
        let last = null;
        window.__lotus.store.subscribe(() => {
          const d = window.__lotus.store.getState().run?.duel;
          if (!d || d === last) return;
          last = d;
          const ev = [...new Set((d.events ?? []).map((e) => e.type))].slice(0, 6).join('+');
          window.__perfMoments.push({ at: Math.round(performance.now()), what: `T${d.turn} ${d.phase}${d.priority ? ` say:${d.priority}` : ''} ${ev}` });
        });
      });
      this.perfMode = true;
      this.calmChecked.add('the duel');
      this.reloadTested = true;
      const ladder = this.byTestId('begin-duel-ladder');
      if (await ladder.isVisible().catch(() => false)) await this.tap(ladder);
      else await page.evaluate(() => window.__lotus.store.actions.startDuel());
      const end = await this.playDuelUI({ untilTurn: turns });
      await this.settle(15_000);
      // The AI's decision times in the worker: an AI-vs-AI duel, every decision timed (the UI
      // duel's own decisions are logged too, but it may meet few decision beats). RR-05 (WP-14):
      // CDP's CPU throttle on the page's session does not slow a dedicated worker, so the worker
      // figures are unthrottled; the in-thread figures are the throttled ones to quote.
      // Elite and boss decks (the AI's heaviest positions), then the same in-thread: the main
      // thread is throttled for certain, so that is the conservative figure for a slow phone.
      const MATCHUPS = [
        [424242, 'stone_abbot', 'sunken_sovereign'],
        [77, 'vesperine', 'lady_sootveil'],
        [5, 'ozul', 'grandmother_hollyhock'],
      ];
      // WP-21: how many decision beats a duel holds swings with its seed (2 to 30 in these
      // matchups), so the bench plays the matchups again on the next seeds until it has timed
      // MIN_BEATS of them (at most 4 rounds). Deterministic: the worker and in-thread runs play
      // the same duels.
      const MIN_BEATS = 20;
      const benchAll = async () => {
        const out = { beat: [], step: [], via: new Set(), duels: 0 };
        for (let round = 0; round < 4 && (round === 0 || out.beat.length < MIN_BEATS); round++) {
          for (const [seed, a, b] of MATCHUPS) {
            const r = await page.evaluate((x) => window.__lotusDev.aiTimes(...x), [seed + round, a, b]);
            out.beat.push(...r.beat);
            out.step.push(...r.step);
            r.via.forEach((v) => out.via.add(v));
            out.duels++;
          }
        }
        return { ...out, via: [...out.via] };
      };
      // The UI duel's figures first (the timing duels below are not part of it).
      const res = await page.evaluate(() => {
        const ai0 = window.__perfAi0;
        const ai = window.__lotusDev.ai();
        const p = window.__lotusDev.pacing;
        return {
          longTasks: window.__longTasks.slice(),
          beatMs: p.beatMs.slice(),
          stepMs: p.stepMs.slice(),
          overruns: p.overruns,
          dropped: p.dropped,
          moments: window.__perfMoments.slice(),
          worker: ai.worker - ai0.worker,
          thread: ai.thread - ai0.thread,
          usesWorker: ai.usesWorker,
        };
      });
      const bench = await benchAll();
      await page.evaluate(() => window.__lotusDev.aiWorker(false));
      const benchThread = await benchAll().finally(() => page.evaluate(() => window.__lotusDev.aiWorker(true)));
      const pct = (list, q) => {
        if (!list.length) return 0;
        const sorted = [...list].sort((a, b) => a - b);
        return sorted[Math.min(sorted.length - 1, Math.ceil(q * sorted.length) - 1)];
      };
      const fmt = (list) => (list.length ? `p50 ${pct(list, 0.5)}, p95 ${pct(list, 0.95)}, p99 ${pct(list, 0.99)}, max ${Math.max(...list)} ms` : 'none');
      const long = res.longTasks.filter((t) => t.ms > 50);
      log(`  ${end}: ${Math.round((Date.now() - t0) / 1000)} s at ${rate}×; long tasks (> 50 ms): ${long.length ? long.map((t) => t.ms).join(', ') : 'none'}`);
      log(`  AI decision times at decision beats (${res.beatMs.length}): ${fmt(res.beatMs)}`);
      log(`  AI decision times at its free steps (${res.stepMs.length}): ${fmt(res.stepMs)}`);
      log(`  AI: ${res.worker} decisions in the worker, ${res.thread} in-thread, ${res.dropped} stale replies dropped, ${res.overruns} beats overrun`);
      log(`  AI-vs-AI (worker, unthrottled: the page's ${rate}× throttle does not reach a worker) (${bench.via.join('/')}, ${bench.duels} duels): decision beats (${bench.beat.length}) ${fmt(bench.beat)}; free steps (${bench.step.length}) ${fmt(bench.step)}`);
      log(`  the same in-thread at ${rate}× (throttled; the figures to quote) (${benchThread.via.join('/')}): decision beats ${fmt(benchThread.beat)}; free steps ${fmt(benchThread.step)}`);
      const over = res.longTasks.filter((t) => t.ms > 100);
      if (over.length) {
        const before = (t) => res.moments.filter((m) => m.at <= t.at + t.ms).slice(-2).map((m) => `${m.what} @${m.at}`).join(' → ');
        fail(`${over.length} long tasks over 100 ms in the ${rate}× throttled duel (2.5): ${over.map((t) => `${t.ms} ms at ${t.at} (after ${before(t)})`).join('; ')}`);
      }
      if (!res.usesWorker || res.worker === 0 || res.thread > 0) fail(`the enemy's decisions did not all run in the worker (${res.worker} worker, ${res.thread} in-thread)`);
      if (!bench.via.every((v) => v === 'worker')) fail(`the AI-vs-AI timing duel did not run in the worker (${bench.via.join('/')})`);
      if (!benchThread.via.every((v) => v === 'thread')) fail(`the in-thread timing duels did not run in-thread (${benchThread.via.join('/')})`);
      const beats = [...res.beatMs, ...bench.beat];
      const steps = [...res.stepMs, ...bench.step];
      if (beats.length < MIN_BEATS) fail(`only ${beats.length} AI decisions at decision beats were timed (${bench.duels} timing duels)`);
      for (const [what, b, st] of [['in the worker', beats, steps], ['in-thread', benchThread.beat, benchThread.step]]) {
        if (pct(b, 0.99) > 250) fail(`AI decisions at decision beats ${what}: p99 ${pct(b, 0.99)} ms at ${rate}× (budget 250 ms, 2.5)`);
        if (pct(st, 0.95) > 300) fail(`AI decisions at free steps ${what}: p95 ${pct(st, 0.95)} ms at ${rate}× (budget 300 ms, 2.5)`);
      }
      log(
        `  AI decision times: decision beats p99 ${pct(beats, 0.99)} ms in the worker (unthrottled), ${pct(benchThread.beat, 0.99)} ms in-thread at ${rate}× (budget 250); ` +
          `free steps p95 ${pct(steps, 0.95)} / ${pct(benchThread.step, 0.95)} ms (budget 300)`,
      );
    } finally {
      this.perfMode = false;
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 }).catch(() => {});
    }
    this.checkErrors();
  }
}

/**
 * The init script of the iOS haptics check (`iosChoiceTicks`): an iOS 18 switch control, and a
 * record of each tick (a click on the hidden switch's label) with the trusted tap being dispatched
 * at that moment, if any.
 */
export const IOS_TICKS = () => {
  Object.defineProperty(HTMLInputElement.prototype, 'switch', {
    configurable: true,
    get() {
      return this.hasAttribute('switch');
    },
    set(v) {
      if (v) this.setAttribute('switch', '');
      else this.removeAttribute('switch');
    },
  });
  window.__iosTicks = [];
  let tap = null;
  // The test ids from the tapped element up (the nearest first): "spirit-pt<spirit<field-enemy<…".
  const testid = (el) => {
    const ids = [];
    for (let x = el; x && x !== document.body; x = x.parentElement) if (x.dataset?.testid) ids.push(x.dataset.testid);
    return ids.join('<') || (el?.tagName ?? '?');
  };
  for (const type of ['pointerup', 'click', 'touchend']) {
    window.addEventListener(
      type,
      (e) => {
        if (!e.isTrusted) return;
        const mine = { type, what: testid(e.target) };
        tap = mine;
        setTimeout(() => {
          if (tap === mine) tap = null;
        }, 0);
      },
      true,
    );
    window.addEventListener(type, (e) => {
      if (e.isTrusted) tap = null;
    });
  }
  window.addEventListener(
    'click',
    (e) => {
      if (e.isTrusted || !(e.target instanceof HTMLLabelElement) || e.target.dataset.testid !== 'haptic-switch') return;
      window.__iosTicks.push({ inside: !!tap, tap: tap?.what ?? null, on: tap?.type ?? null });
    },
    true,
  );
};
