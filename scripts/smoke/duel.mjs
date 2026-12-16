/**
 * The duel bots of the smoke test: they play duels through the real controls, the
 * way a person would (plan 5.12). The pinned primary (`main-action`) reads `Unfurl`,
 * `To arms`, `To blows` or `To dawn` with the say, `Attack`, `End turn` (which arms
 * first, "End turn?", when a play is left), and `Slip in` on the enemy's turn. Attack
 * mode has `confirm-attack` ("Attack ×N") and `skip-attack`; block mode `confirm-blocks`
 * and `no-blocks`. Choices (WP-08, 5.4b–5.4d): the order sheet's `Let them bud`
 * (`order-confirm`), a glowing target to re-aim an ability, and the stake prompt's
 * `Stake 2` (`stake-pay`) or `Don't stake` (`stake-decline`) in the phase bar. The
 * AI-guided bot uses the Spurs the AI picks (5.7: the ✴️ gem, the popover's `Spur`, a
 * target) and aims Nips at Bud items through the Bud fan (P4 gate: WP-07's AI sends both).
 * Every relabel ignores taps for 350 ms and the board can be staged for a decision
 * beat, so taps on these controls go through `tapControl`, which waits for a settled
 * label and taps again if the first tap was ignored.
 */
import { DUEL_TIMEOUT_MS, MAIN_PHASES, fail, log } from './common.mjs';

/** A chosen attacker in the attack step: lifted with a sword ribbon (LR-10), class `is-attacking`. */
const CHOSEN_ATTACKER = '[data-testid="field-player"] [data-testid="spirit"].is-attacking';

/**
 * The glowing element for a target in targeting mode: a spirit tile, a portrait, or (a Nip
 * aimed at the Bud) its item in the Bud fan, which opens while a Bud item can be aimed at.
 */
function glowingTarget(t) {
  if (t.kind === 'spirit') return `[data-testid="spirit"][data-uid="${t.uid}"].is-target`;
  if (t.kind === 'player') return `[data-testid="${t.player}-portrait"].is-target`;
  return `[data-testid="bud-fan-item"][data-bud-id="${t.id}"].is-target`;
}

/** LR-01's floor for duel text (px). */
const TEXT_FLOOR_PX = 12;

/** The duel bots as a mixin over `SmokeBase` (the meta session and the scenes both use them). */
export const DuelBots = (Base) =>
  class extends Base {
    /**
     * PF-01: while the duel is up, a state change renders in a task of its own
     * (components/renderTasks.ts). After a tap, wait for the frame that handles it (input is
     * dispatched ahead of a frame's callbacks) and then for a posted message: posted messages run
     * in order, so the render posted by the tap has run, and the next read sees the new board.
     */
    async tap(locator, opts = {}) {
      await super.tap(locator, opts);
      await this.renderSettled();
    }

    /**
     * No screenshots while the perf trace times the page (scenes.mjs), like the lints: a capture
     * makes the page lay out and paint on the spot, at 2x and 4x throttle a long task of its own
     * (the P6 gate traced 97-128 ms ones without a frame around them, mid-arrival and mid-duel).
     */
    async shot(name, opts) {
      if (this.perfMode) return null;
      return super.shot(name, opts);
    }

    async shotFirst(name) {
      if (this.perfMode) return;
      await super.shotFirst(name);
    }

    /**
     * The board's `data-staged` is DOM: a state change the bots waited for in the store may not
     * have rendered yet (PF-01), so let the waiting render run before reading it.
     */
    async unstaged() {
      await this.renderSettled();
      await super.unstaged();
    }

    async renderSettled() {
      await this.page
        .evaluate(
          () =>
            new Promise((resolve) => {
              const done = setTimeout(resolve, 1_000);
              requestAnimationFrame(() => {
                const ch = new MessageChannel();
                ch.port1.onmessage = () => {
                  clearTimeout(done);
                  ch.port1.close();
                  resolve();
                };
                ch.port2.postMessage(null);
              });
            }),
        )
        .catch(() => {});
    }

    /**
     * 5.12's bar checks (common.mjs), then LR-01's 12 px text lint (WP-10) and LR-08's 44 px
     * tap-target lint (WP-15) at the same moment.
     */
    async checkDuelBars(where) {
      // The perf trace (scenes.mjs) times the page itself: no DOM-wide lints in it.
      if (this.perfMode) return;
      await super.checkDuelBars(where);
      await this.checkDuelText(where);
      await this.checkDuelTargets(where);
      await this.checkTileNames(where);
    }

    /**
     * LR-06 (P6-PROD-01): spirit tile names break only between words. Each shown name reads as
     * its card's name (its lines rejoined at the spaces and hyphens they broke on), every line
     * sits on one line box (no wrap inside a word), no line is clipped by the band's height, and
     * a line runs past its box (a clean ellipsis) only on a tile marked cut (`is-cut`).
     */
    async checkTileNames(where) {
      let bad = await this.tileNameProblems();
      if (bad.length) {
        await this.page.waitForTimeout(600);
        bad = await this.tileNameProblems();
      }
      if (bad.length) fail(`spirit tile names (${where}):\n  ${bad.join('\n  ')}`);
    }

    async tileNameProblems() {
      return this.page.evaluate(() => {
        const duel = window.__lotusDev?.getDuel?.() ?? window.__lotus?.store.getState().run?.duel;
        if (!duel || !document.querySelector('[data-testid="duel-screen"]')) return [];
        const defOf = new Map([...duel.players.player.spirits, ...duel.players.enemy.spirits].map((s) => [s.uid, s.defId]));
        const out = [];
        for (const tile of document.querySelectorAll('[data-testid="spirit"]')) {
          const name = tile.querySelector('[data-testid="spirit-name"]');
          if (!name || (typeof name.checkVisibility === 'function' && !name.checkVisibility({ visibilityProperty: true }))) continue;
          const defId = defOf.get(tile.dataset.uid);
          if (!defId) continue;
          const want = window.__lotus.engine.getCardDef(defId).name.replace(/\s+/g, ' ').trim();
          const got = name.textContent.replace(/\s+/g, ' ').trim();
          const cut = name.classList.contains('is-cut');
          if (got !== want) out.push(`"${want}" reads "${got}"`);
          if (name.scrollHeight > name.clientHeight + 1) out.push(`"${want}" is clipped by its band (${name.scrollHeight} > ${name.clientHeight} px)`);
          for (const line of name.querySelectorAll('.spirit-name-line')) {
            const lh = parseFloat(getComputedStyle(line).lineHeight) || parseFloat(getComputedStyle(line).fontSize) * 1.2;
            if (line.offsetHeight > lh * 1.5) out.push(`"${want}": the line "${line.textContent}" wraps (${line.offsetHeight} px tall)`);
            if (!cut && line.scrollWidth > line.clientWidth + 1) out.push(`"${want}": the line "${line.textContent}" runs past its box (${line.scrollWidth} > ${line.clientWidth} px) on a tile not marked cut`);
          }
        }
        return [...new Set(out)].slice(0, 12);
      });
    }

    /**
     * LR-08 (WP-15): every tap target on the duel screen is at least 44 px each way: buttons,
     * spirit tiles, talisman chips, Spur gems, the energy meters (long-press) and the hand's
     * cards. The touch area is the box grown by an absolutely placed ::before / ::after hit area,
     * then cut by every ancestor that clips without scrolling (`overflow: hidden`/`clip`: a
     * clipped hit area doesn't take taps). Left out: what isn't shown or takes no pointer
     * events, `aria-hidden` layers, the insides of card faces (the face is the target), and
     * targets partly scrolled out of a scroller (the talisman row): scrolling reaches them.
     */
    async checkDuelTargets(where) {
      let bad = await this.duelTargetProblems();
      if (bad.length) {
        await this.page.waitForTimeout(600);
        bad = await this.duelTargetProblems();
      }
      if (bad.length) fail(`duel tap targets under 44 px (${where}):\n  ${bad.join('\n  ')}`);
    }

    /**
     * FC-19 (WP-15): a tapped hand card lifts a large preview above the hand: about 60% of the
     * screen's width (less only on a short screen, never under 120 px), the whole card between the
     * enemy's bar and the hand, Play inline under it, and the enemy's bar still in sight.
     */
    async checkHandPreview() {
      const p = await this.page.evaluate(() => {
        const box = (el) => el?.getBoundingClientRect();
        const card = box(document.querySelector('[data-testid="hand-preview"] .card'));
        const play = box(document.querySelector('[data-testid="play-card"]'));
        const hand = box(document.querySelector('.hand-row'));
        const enemy = box(document.querySelector('.duel-bar'));
        return card && play && hand && enemy ? { vw: innerWidth, card: { w: card.width, top: card.top, bottom: card.bottom }, play: { top: play.top, bottom: play.bottom, h: play.height }, handTop: hand.top, enemyBottom: enemy.bottom } : null;
      });
      if (!p) fail('FC-19: the hand preview, its Play button, the hand or the enemy bar is missing');
      const want = Math.min(p.vw, 480) * 0.6;
      if (p.card.w < 120 || p.card.w > want + 1) fail(`FC-19: the hand preview is ${p.card.w.toFixed(0)} px wide (60% of the screen is ${want.toFixed(0)})`);
      if (p.card.top < p.enemyBottom - 1) fail(`FC-19: the hand preview (top ${p.card.top.toFixed(0)}) covers the enemy's bar (bottom ${p.enemyBottom.toFixed(0)})`);
      if (p.play.top < p.card.bottom - 1 || p.play.bottom > p.handTop + 1) fail(`FC-19: Play is not inline between the preview and the hand (card bottom ${p.card.bottom.toFixed(0)}, Play ${p.play.top.toFixed(0)}–${p.play.bottom.toFixed(0)}, hand ${p.handTop.toFixed(0)})`);
      if (p.play.h < 43.5) fail(`FC-19: Play is ${p.play.h.toFixed(0)} px tall (44 wanted)`);
      log(`hand preview ${p.card.w.toFixed(0)} px wide (${Math.round((p.card.w / p.vw) * 100)}% of the screen), Play inline under it`);
    }

    async duelTargetProblems() {
      return this.page.evaluate(() => {
        const root = document.querySelector('[data-testid="duel-screen"]');
        if (!root) return [];
        const out = [];
        const sel =
          'button, [role="button"], a[href], [data-testid="spur-gem"], [data-testid="spirit"], [data-testid="talisman"], ' +
          '[data-testid="energy-meter"], [data-testid="hand-card"]';
        for (const el of root.querySelectorAll(sel)) {
          const cs = getComputedStyle(el);
          if (cs.visibility === 'hidden' || cs.display === 'none' || cs.pointerEvents === 'none') continue;
          if (el.closest('[aria-hidden="true"], .card .card, .card button')) continue;
          if (el.parentElement?.closest('.card') && !el.matches('[data-testid]')) continue;
          const r = el.getBoundingClientRect();
          if (r.width === 0 && r.height === 0) continue;
          let { left, top, right, bottom } = r;
          if (cs.position !== 'static') {
            for (const pseudo of ['::before', '::after']) {
              const ps = getComputedStyle(el, pseudo);
              if (ps.content === 'none' || ps.content === 'normal' || ps.position !== 'absolute' || ps.pointerEvents === 'none') continue;
              const [t, rt, b, l] = [ps.top, ps.right, ps.bottom, ps.left].map(parseFloat);
              if ([t, rt, b, l].some(Number.isNaN)) continue;
              left = Math.min(left, r.left + l);
              top = Math.min(top, r.top + t);
              right = Math.max(right, r.right - rt);
              bottom = Math.max(bottom, r.bottom - b);
            }
          }
          // Partly scrolled out of a scroller (the talisman row, a long hand): reached by scrolling.
          let scrolled = false;
          for (let a = el.parentElement; a && a !== document.body; a = a.parentElement) {
            const as = getComputedStyle(a);
            if (!/(auto|scroll)/.test(as.overflowX + as.overflowY)) continue;
            const ar = a.getBoundingClientRect();
            if (r.left < ar.left - 1 || r.right > ar.right + 1 || r.top < ar.top - 1 || r.bottom > ar.bottom + 1) scrolled = true;
          }
          if (scrolled) continue;
          for (let a = el.parentElement; a && a !== document.body; a = a.parentElement) {
            const as = getComputedStyle(a);
            const clips = (v) => v === 'hidden' || v === 'clip';
            if (!clips(as.overflowX) && !clips(as.overflowY)) continue;
            const ar = a.getBoundingClientRect();
            if (clips(as.overflowX)) {
              left = Math.max(left, ar.left);
              right = Math.min(right, ar.right);
            }
            if (clips(as.overflowY)) {
              top = Math.max(top, ar.top);
              bottom = Math.min(bottom, ar.bottom);
            }
          }
          const w = right - left;
          const h = bottom - top;
          if (w < 43.5 || h < 43.5) {
            const id = el.getAttribute('data-testid') || el.getAttribute('aria-label') || (typeof el.className === 'string' ? el.className : el.tagName);
            out.push(`"${String(id).slice(0, 48)}" is ${Math.max(0, w).toFixed(1)}×${Math.max(0, h).toFixed(1)} px`);
          }
        }
        return [...new Set(out)].slice(0, 12);
      });
    }

    /**
     * LR-01 (WP-10): no duel text under 12 px. Every shown text with a letter or a digit on the duel
     * screen and over it (sheets, banners, floats, the result card), `aria-hidden` text included (a
     * tile's P/T is read by eye), at its computed size. Left out: card faces (`.card`: LR-12 gives
     * the compact CardFace its own 11 px floor, WP-12), text not shown (no box, `display: none`,
     * invisible, transparent text or colour, sr-only) and glyph-only text (✦, 🌵). The hand strips'
     * name tabs (LR-02, WP-15) sit outside the face (`.hand-tab`), so they are linted with the rest,
     * and so is a whole card in the hand (a hand card that isn't a strip: the fan's front card,
     * P6-PROD-04), the one card a player reads without a peek.
     * A size in motion gets 600 ms to settle, as in `checkDuelBars`.
     */
    async checkDuelText(where) {
      let bad = await this.duelTextProblems();
      if (bad.length) {
        await this.page.waitForTimeout(600);
        bad = await this.duelTextProblems();
      }
      if (bad.length) fail(`duel text under ${TEXT_FLOOR_PX} px (${where}):\n  ${bad.join('\n  ')}`);
    }

    async duelTextProblems() {
      return this.page.evaluate((floor) => {
        if (!document.querySelector('[data-testid="duel-screen"]')) return [];
        const out = [];
        const seen = new Set();
        const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
        for (let n = walker.nextNode(); n; n = walker.nextNode()) {
          if (!/[\p{L}\p{N}]/u.test(n.data)) continue;
          const el = n.parentElement;
          if (!el || seen.has(el)) continue;
          seen.add(el);
          if (el.closest('.sr-only, .visually-hidden, script, style, noscript, [data-testid="haptic-switch"]')) continue;
          const card = el.closest('.card');
          if (card && !card.closest('[data-testid="hand-card"]:not(.is-strip)')) continue;
          if (typeof el.checkVisibility === 'function' && !el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
          const r = el.getBoundingClientRect();
          if (r.width < 1 || r.height < 1) continue;
          const cs = getComputedStyle(el);
          // Text drawn in a transparent colour isn't shown (a hand card's own name: its tab says it).
          if (/^rgba\(.*,\s*0\)$/.test(cs.color) || cs.color === 'transparent') continue;
          const px = parseFloat(cs.fontSize);
          if (px < floor - 0.05) {
            const cls = typeof el.className === 'string' && el.className ? `.${el.className.trim().split(/\s+/).join('.')}` : el.tagName.toLowerCase();
            out.push(`"${n.data.trim().slice(0, 32)}" at ${px.toFixed(1)} px (${cls}${el.closest('[aria-hidden="true"]') ? ', aria-hidden' : ''})`);
          }
        }
        return out.slice(0, 12);
      }, TEXT_FLOOR_PX);
    }

    /**
     * With the say open: tap the pinned primary (`main-action`), which reads `Unfurl`,
     * `To arms`, `To blows` or `To dawn` (pass, 5.2). With a choice of yours open: answer it
     * through its own surface (`answerChoice`), with the AI's answer when one is given.
     */
    async unfurlOrContinue(duel, answer = null) {
      if (duel.choice?.player === 'player') {
        await this.answerChoice(duel, answer);
        return;
      }
      const main = this.byTestId('main-action');
      await this.controlReady(main);
      const label = (await main.getAttribute('data-label')) ?? (await main.innerText()).trim();
      const what = `the say (Bud ${duel.bud})`;
      if (!/^(Unfurl|To arms|To blows|To dawn)$/.test(label)) fail(`expected Unfurl, To arms, To blows or To dawn with ${what} open, found "${label}"`);
      if (await main.isDisabled()) fail(`"${label}" is disabled with ${what} open`);
      if (duel.active === 'enemy' && duel.priority === 'player') this.duelWakes += 1;
      await this.shotFirst(`duel-say-${label.replace(/\s+/g, '-').toLowerCase()}`);
      await this.tapControl(main, duel, label);
    }

    /**
     * A choice of yours (5.4b–5.4d): `Let them bud` on the order sheet (its pre-filled order,
     * R-G7), a glowing target for a re-aim (the AI's, else the first), or `Stake 2` /
     * `Don't stake` (the AI's answer, else stake when the prompt offers it).
     */
    async answerChoice(duel, answer = null) {
      const kind = duel.choice.kind;
      await this.shotFirst(`duel-choice-${kind}`);
      if (kind === 'order') {
        const confirm = this.byTestId('order-confirm');
        await confirm.waitFor();
        await this.tapControl(confirm, duel, 'Let them bud');
      } else if (kind === 'aim') {
        await this.byTestId('aim-banner').waitFor();
        const t = answer?.target ?? null;
        const sel =
          t?.kind === 'spirit'
            ? `[data-testid="spirit"][data-uid="${t.uid}"]`
            : t?.kind === 'player'
              ? `[data-testid="${t.player}-portrait"]`
              : '[data-testid="spirit"].is-target, .portrait.is-target';
        const target = this.page.locator(sel).first();
        await this.unstaged();
        const sig = this.duelSig(duel);
        await this.tap(target);
        await this.waitDuelChange(sig);
      } else if (kind === 'stake') {
        await this.byTestId('stake-prompt').waitFor();
        const pay = answer ? answer.pay !== false : true;
        await this.tapControl(this.byTestId(pay ? 'stake-pay' : 'stake-decline'), duel, pay ? 'Stake' : "Don't stake");
      } else fail(`an unknown choice "${kind}" is open for you`);
    }

    // ---- the duel tap-bots -----------------------------------------------------------

    /**
     * Play the duel on screen to its end (then Continue), or with `untilTurn` until that turn
     * is over (the perf trace: the duel is left as it is, and the result is 'stopped').
     */
    async playDuelUI({ untilTurn = 0 } = {}) {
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
      let lastBarCheck = '';
      this.duelWakes = 0;
      for (;;) {
        if (Date.now() > deadline) fail(`UI duel ${n} timed out`);
        this.checkErrors();
        await this.waitForPlayer();
        const { stage, duel } = await this.info();
        if (stage !== 'duel' || !duel) fail(`duel vanished (stage ${stage})`);
        if (duel.winner) break;
        if (untilTurn > 0 && duel.turn > untilTurn) {
          log(`UI duel ${n}: stopped after turn ${untilTurn} (${duel.playerLife} vs ${duel.enemyLife}), ${this.duelPlays} cards played`);
          return 'stopped';
        }
        // While a decision beat plays the board is staged (an earlier moment): act on the live one.
        await this.unstaged();
        // 5.12: no overflow and 44 px targets in the duel bars, at each new moment.
        const moment = `${duel.turn}|${duel.phase}|${duel.priority}|${duel.bud}`;
        if (moment !== lastBarCheck) {
          lastBarCheck = moment;
          await this.checkDuelBars(`turn ${duel.turn}, ${duel.phase}`);
        }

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
      const rounds = Math.max(1, Math.ceil(end.duel.turn / 2));
      this.uiWakes += this.duelWakes;
      this.uiRounds += rounds;
      log(
        `UI duel ${n}: ${won ? 'WON' : 'lost'} on turn ${end.duel.turn} (${end.duel.playerLife} vs ${end.duel.enemyLife}), ` +
          `${this.duelPlays} cards played, ${this.duelDragPlays} by drag, woken ${this.duelWakes}× on the enemy's turn over ${rounds} rounds`,
      );
      if (this.duelPlays > 0 && this.duelDragPlays === 0) fail(`UI duel ${n}: no card could be played by dragging`);
      if (untilTurn > 0) return 'ended';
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
        case 'spur':
          await this.useSpur(duel, action);
          return;
        // The say and choices (v0.3): passing is `Unfurl`; a choice is answered on its surface.
        case 'pass':
        case 'orderTriggers':
        case 'aim':
        case 'stake':
          if (!this.sayOrChoice(duel)) fail(`AI answered ${action.type} with no say or choice open`);
          await this.unfurlOrContinue(duel, action);
          return;
        default:
          fail(`AI suggested an unexpected action ${JSON.stringify(action)}`);
      }
    }

    async attackButtonShown() {
      const main = this.byTestId('main-action');
      await this.controlReady(main);
      return (await main.getAttribute('data-label')) === 'Attack';
    }

    async goToCombat(duel) {
      await this.tapControl(this.byTestId('main-action'), duel, 'Attack');
    }

    /**
     * End turn (FC-09): with a play left the first tap arms it ("End turn?") and a second
     * tap, after the relabel debounce, ends the turn.
     */
    async endTurn(duel) {
      // The primary in a quiet main phase, the secondary beside Attack.
      const endBtn = this.page.locator('.phase-bar button[data-label="End turn"]').first();
      try {
        await endBtn.waitFor({ timeout: 10_000 });
      } catch {
        const labels = await this.page.locator('.phase-bar button[data-label]').evaluateAll((els) => els.map((e) => e.getAttribute('data-label')));
        fail(`expected an End turn button, found ${JSON.stringify(labels)}`);
      }
      await this.controlReady(endBtn);
      const sig = this.duelSig(duel);
      await this.tap(endBtn);
      // Either the turn ended, or the button armed itself.
      await this.waitUntil(
        (p) => {
          const L = window.__lotus;
          const d = L.store.getState().run?.duel;
          if (!d || d.winner) return true;
          const now =
            `${d.turn}|${d.phase}|${L.engine.whoMustAct(d)}|${d.players.player.hand.length}` +
            `|${d.priority ?? null}|${d.bud?.length ?? 0}|${d.choices?.length ?? 0}`;
          return now !== p || !!document.querySelector('.phase-bar button.is-armed');
        },
        sig,
        10_000,
      );
      if (await this.visible(this.page.locator('.phase-bar button.is-armed'))) {
        const armed = this.page.locator('.phase-bar button.is-armed').first();
        const text = await armed.getAttribute('data-label');
        if (text !== 'End turn?') fail(`the armed End turn reads "${text}", expected "End turn?"`);
        this.armedEndTurns += 1;
        await this.shotFirst('duel-end-turn-armed');
        await this.tapControl(armed, duel, 'End turn?');
      }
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
        if (await this.visible(this.byTestId('hand-preview'))) {
          await this.tap(this.byTestId('preview-close')).catch(() => {});
          await this.byTestId('hand-preview').waitFor({ state: 'detached' }).catch(() => {});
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
      // FC-19: the card lifts into a preview above the hand, Play inline.
      const play = this.byTestId('play-card');
      await play.waitFor();
      await this.shotFirst('duel-card-preview');
      if (!this.perfMode && !this.previewChecked) {
        this.previewChecked = true;
        await this.checkHandPreview();
      }
      // A beat that began as the card was tapped stages the board (Play waits for it): act once
      // the board is live again, on the preview as it then reads.
      await this.unstaged();
      if (await play.isDisabled()) {
        await this.tap(this.byTestId('preview-close'));
        await this.byTestId('hand-preview').waitFor({ state: 'detached' });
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
      if (target) options = [glowingTarget(target)];
      else {
        options = [
          '[data-testid="field-enemy"] [data-testid="spirit"].is-target',
          '[data-testid="enemy-portrait"].is-target',
          '[data-testid="spirit"].is-target',
          '[data-testid="player-portrait"].is-target',
        ];
      }
      const cast = (u) => {
        const d = window.__lotus.store.getState().run?.duel;
        return !d || !!d.winner || !d.players.player.hand.some((c) => c.uid === u);
      };
      // A beat can start just before the tap: the screen keeps the aim and says "Not now"
      // (the dropped-play carry, WP-15), so the target is tapped again.
      for (let attempt = 1; ; attempt++) {
        let tapped = false;
        for (const sel of options) {
          if ((await page.locator(sel).count()) > 0) {
            await this.tap(page.locator(sel).first());
            tapped = true;
            break;
          }
        }
        if (!tapped) fail(`targeting mode without the expected glowing target (${options.join(' | ')})`);
        try {
          await this.waitUntil(cast, uid, attempt < 3 ? 3_000 : undefined);
          return true;
        } catch (err) {
          if (attempt >= 3 || (await page.evaluate(cast, uid)) || !(await this.visible(page.locator('.duel-screen.is-targeting')))) throw err;
          log(`  the target tap for ${uid} was refused (attempt ${attempt}); tapping it again`);
          await this.unstaged();
        }
      }
    }

    /**
     * A Spur the AI chose (5.7): tap its ✴️ gem (on the spirit, or beside the talisman chip),
     * then the popover's `Spur`, then its target when it has one, and wait for it to bud.
     */
    async useSpur(duel, action) {
      const { page } = this;
      const gem = page
        .locator(
          `[data-testid="spirit"][data-uid="${action.uid}"] [data-testid="spur-gem"], ` +
            `.talisman-slot:has(> [data-testid="talisman"][data-uid="${action.uid}"]) > [data-testid="spur-gem"]`,
        )
        .first();
      try {
        await gem.waitFor({ timeout: 10_000 });
      } catch {
        fail(`the AI chose a Spur of ${action.uid}, but no Spur gem shows for it`);
      }
      const state = await gem.getAttribute('data-state');
      if (state !== 'ready') fail(`the AI chose a Spur of ${action.uid}, but its gem is "${state}"`);
      // A sent Spur exhausts its card at once (engine `spurToBud`), and its gem only shows while
      // the card is ready, so an exhausted card means the Spur went out. Not `duelSig`: a harmless Spur can bud and unfurl (he passes
      // at once) between two polls, which leaves the signature as it was. Not `log.length`
      // either: the engine keeps the last 200 lines (LOG_CAP), so in a long duel the length
      // stops changing and a sent Spur looked dropped (fix-p4: the gem was gone on the re-tap).
      const spurSent = (u) => {
        const d = window.__lotus.store.getState().run?.duel;
        if (!d || d.winner) return true;
        const perms = ['player', 'enemy'].flatMap((p) => [...d.players[p].spirits, ...d.players[p].talismans]);
        const card = perms.find((c) => c.uid === u);
        return !card || !!card.exhausted;
      };
      const sent = () => page.evaluate(spurSent, action.uid);
      // A beat can start just after the check: the screen then sends nothing, says "Not now" and
      // keeps the popover or the Spur's aim (the dropped-play carry, WP-15), so a retry picks up
      // where the tap was refused: the aim, the popover, else the gem.
      for (let attempt = 1; ; attempt++) {
        await this.unstaged();
        const aiming = action.target && attempt > 1 && (await this.visible(page.locator('.duel-screen.is-targeting')));
        const popoverOpen = attempt > 1 && !aiming && (await this.visible(this.byTestId('spur-popover')));
        if (!aiming) {
          if (!popoverOpen) {
            await this.tap(gem);
            await this.byTestId('spur-popover').waitFor();
            await this.shotFirst('duel-spur-popover');
            await this.unstaged();
          }
          await this.tap(this.byTestId('spur-use'));
        }
        if (action.target) {
          await page.locator('.duel-screen.is-targeting').waitFor();
          await this.unstaged();
          await this.tap(page.locator(glowingTarget(action.target)).first());
        }
        try {
          await this.waitUntil(spurSent, action.uid, attempt < 3 ? 3_000 : 15_000);
          break;
        } catch (err) {
          if (attempt >= 3 || (await sent())) throw err;
          log(`  the Spur of ${action.uid} was not sent (attempt ${attempt}); tapping its gem again`);
        }
      }
      log(`  Spur of ${action.uid} (turn ${duel.turn}, ${duel.phase}) used through its gem${action.target ? ' and a target' : ''}`);
    }

    /** Tap attackers (null = every ready spirit), then Confirm attack, or Skip with none. */
    async attackWith(uids) {
      const { page } = this;
      await page.locator('.duel-screen.is-choosing-attack').waitFor({ timeout: 15_000 });
      if (uids === null) {
        const sel = page.locator('[data-testid="field-player"] [data-testid="spirit"].is-selectable');
        for (let i = 0; i < 20 && (await sel.count()) > 0; i++) await this.tap(sel.first());
      } else {
        const chosenUids = () => page.locator(CHOSEN_ATTACKER).evaluateAll((els) => els.map((el) => el.getAttribute('data-uid')));
        const before = await chosenUids();
        const toasts = [];
        for (const uid of uids) {
          await this.tap(page.locator(`[data-testid="field-player"] [data-testid="spirit"][data-uid="${uid}"]`));
          const toast = await page.evaluate(() => document.querySelector('.toast')?.textContent ?? null);
          if (toast && !toasts.includes(toast)) toasts.push(toast);
        }
        const chosen = await chosenUids();
        if (chosen.length !== uids.length) {
          // Say which tap went astray, for a failure that comes once in a long duel (fix-p6 saw
          // one at 360 on turn 39 with 21 spirits on board and couldn't tell which).
          const missing = uids.filter((u) => !chosen.includes(u));
          const extra = chosen.filter((u) => !uids.includes(u));
          const tiles = await page.evaluate(
            (ids) =>
              ids.map((u) => {
                const el = document.querySelector(`[data-testid="field-player"] [data-testid="spirit"][data-uid="${u}"]`);
                if (!el) return `${u} not on the field`;
                const r = el.getBoundingClientRect();
                const row = el.closest('.field-row');
                return `${u} "${el.className.replace(/\s+/g, ' ').trim()}" at ${Math.round(r.left)},${Math.round(r.top)} ${Math.round(r.width)}x${Math.round(r.height)} (row scrollLeft ${row ? Math.round(row.scrollLeft) : '?'})`;
              }),
            [...missing, ...extra],
          );
          fail(
            `selected ${chosen.length} attackers, expected ${uids.length}: missing [${missing.join(', ')}], extra [${extra.join(', ')}], ` +
              `chosen before the taps [${before.join(', ')}], toasts ${JSON.stringify(toasts)}; ${tiles.join('; ')}`,
          );
        }
      }
      const { duel } = await this.info();
      const confirm = this.byTestId('confirm-attack');
      await confirm.waitFor();
      const n = await page.locator(CHOSEN_ATTACKER).count();
      if (n === 0) await this.tapControl(this.byTestId('skip-attack'), duel, 'Skip');
      else {
        const label = await confirm.getAttribute('data-label');
        if (label !== `Attack ×${n}`) fail(`the attack button reads "${label}", expected "Attack ×${n}"`);
        await this.shotFirst('duel-attack');
        await this.tapControl(confirm, duel, label);
      }
    }

    /** Assign blocks by tapping the attacker, then the blocker; then Confirm blocks. */
    async confirmBlocks(blocks) {
      const { page } = this;
      await page.locator('.duel-screen.is-blocking').waitFor({ timeout: 15_000 });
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
      const confirm = this.byTestId('confirm-blocks');
      await confirm.waitFor();
      if (!/confirm blocks/i.test(await confirm.innerText())) fail('expected "Confirm blocks"');
      const none = this.byTestId('no-blocks');
      if (pairs.length === 0 && (await this.visible(none))) await this.tapControl(none, duel, 'No blocks');
      else await this.tapControl(confirm, duel, 'Confirm blocks');
    }

    /** Reload mid-duel: the same duel (same hand, life, turn) must come back on screen. */
    async reloadResume() {
      // Any tap stops the auto-end ring (FC-11): left ringing, it can end the turn between the
      // snapshot and the reload. If it already has, try again at a later main phase.
      await this.page.evaluate(() => document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true })));
      const before = await this.info();
      if (before.stage !== 'duel' || before.duel.actor !== 'player' || before.duel.phase !== 'main1') return;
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
  };
