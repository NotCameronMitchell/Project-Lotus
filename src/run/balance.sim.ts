/**
 * Run-level balance simulation (v0.2). Run with `npm run sim` (together with the
 * opponent round-robin in src/ai/balance.sim.ts), or alone:
 *   npx vitest run --config vitest.sim.config.ts src/run/balance.sim.ts
 *
 * A drafter bot commits to an element plan (each of the 10 element pairs, plus a
 * mono-leaning variant per element), drafts through the REAL run API offers
 * (startRun / draftPick, no rerolls, Thorn 0, no upgrades), then plays the whole
 * gauntlet with chooseAiAction on both seats through startDuel / resolveDuel /
 * pickRewardCard / pickRelic / pruneCard / leaveReward. Many seeds per plan.
 * The same seed list is used for every plan, so each plan meets the same gauntlets.
 *
 * Reports: per plan and per element run win rate, mean duels won, duel win rate by
 * gauntlet slot; card lift (player win rate in duels where the card was cast / drawn /
 * in the deck, minus the expected rate for that plan and slot); opponent win rates by
 * slot; elites and bosses by element; opponent-card lift. Methodology, targets and
 * before/after numbers: docs/BALANCE.md.
 *
 * Env:
 *   BAL_QUICK=1        quick mode (12 seeds per plan instead of the default)
 *   BAL_SEEDS=n        seeds per plan (default 48; quick 12)
 *   BAL_WORKERS=n      parallel child processes (default: CPU count, max 4; 1 = in-process)
 *   BAL_UNLOCKS=none   play with a fresh meta (base pool only); default: every card unlock owned
 *   BAL_STYLE=midrange AI style of the player seat (default midrange)
 *   BAL_JSON=path      also write the aggregated numbers as JSON (for before/after comparisons)
 *   BAL_PLANS=a,b      only these plans (e.g. "bloom+tide,mono-ember")
 *   BAL_DEBUG=n        print the first n runs (duel results and final deck with ratings)
 *   BAL_PROXY=n        seeds per plan whose duels are replayed by the AI-proxy wake pass
 *                      (plan 4.5: real Light-sleep stops on the player seat; default 3, quick 2; 0 = off)
 * Internal (child processes): BAL_SHARD=i/n, BAL_OUT=path, BAL_PARENT=pid.
 */
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { cpus, tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { chooseAiActionTraced } from '../ai';
import { spiritValue } from '../ai/eval';
import { DuelMeter, metricsLines, proxyLines, proxyPass, proxyTotals, turnSpread, turnSpreadLine, type DuelMetrics, type ProxyMetrics } from '../ai/metrics';
import { duelEnding, type DuelEnding } from '../ai/selfplay';
import { GAME_DB, OPPONENTS, initGameDb } from '../data';
import { applyAction, TURN_CAP, whoMustAct } from '../engine';
import { ELEMENTS, UNLOCK_IDS } from '../engine/types';
import type {
  AiStyle,
  CardDef,
  Effect,
  Element,
  MetaState,
  RelicDef,
  RunState,
  TriggerKind,
  UnlockId,
} from '../engine/types';
import {
  basicShrineCount,
  currentOpponent,
  deckElements,
  DRAFT_PICKS,
  draftPick,
  fullDeck,
  leaveReward,
  newMeta,
  pickRelic,
  pickRewardCard,
  pruneCard,
  resolveDuel,
  startDuel,
  startRun,
  updateDuel,
} from './index';

// ---------------------------------------------------------------------------
// Configuration
// ---------------------------------------------------------------------------

const QUICK = process.env.BAL_QUICK === '1';
const SEEDS = Math.max(1, Number(process.env.BAL_SEEDS ?? (QUICK ? 12 : 48)));
const WORKERS = Math.max(1, Math.min(8, Number(process.env.BAL_WORKERS ?? Math.min(4, cpus().length))));
const UNLOCKS: 'all' | 'none' = process.env.BAL_UNLOCKS === 'none' ? 'none' : 'all';
const PLAYER_STYLE = (process.env.BAL_STYLE ?? 'midrange') as AiStyle;
const SHARD = process.env.BAL_SHARD;
/** Seeds per plan replayed by the AI-proxy wake pass (plan 4.5); its duels never feed the balance numbers. */
const PROXY_SEEDS = Math.max(0, Number(process.env.BAL_PROXY ?? (QUICK ? 2 : 3)));
/** Per duel (plan 4.5). A duel that reaches it is reported on its own and not scored. */
const MAX_ACTIONS = 6000;
const SEED_BASE = 0x51a7e;

interface Plan {
  id: string;
  /** Pair plans: both elements. Mono plans: the primary element only. */
  elements: Element[];
  mono: boolean;
}

const PLANS: Plan[] = (() => {
  const out: Plan[] = [];
  for (let i = 0; i < ELEMENTS.length; i++)
    for (let j = i + 1; j < ELEMENTS.length; j++)
      out.push({ id: `${ELEMENTS[i]}+${ELEMENTS[j]}`, elements: [ELEMENTS[i], ELEMENTS[j]], mono: false });
  for (const e of ELEMENTS) out.push({ id: `mono-${e}`, elements: [e], mono: true });
  const only = process.env.BAL_PLANS?.split(',').map((s) => s.trim()).filter(Boolean);
  return only && only.length > 0 ? out.filter((p) => only.includes(p.id)) : out;
})();

/** Generous per-run budget (a run takes about 0.9 s of one core today), at least the config's 10 minutes. */
const TIMEOUT_MS = Math.max(600_000, SEEDS * PLANS.length * 2_000);

// ---------------------------------------------------------------------------
// Drafter bot: a static card rating plus an element plan
// ---------------------------------------------------------------------------

const totalCost = (d: CardDef): number => d.cost.generic + d.cost.pips.length;
const card = (id: string): CardDef => GAME_DB.cards[id];
/** Value of a vanilla spirit of this cost (power c, toughness c+1) on the AI's body scale. */
const curve = (c: number): number => 1.55 + 2.05 * c;
const COUNTS = { friendly: 2, enemy: 2 };

function tokenValue(id: string): number {
  const t = card(id);
  return t ? spiritValue(t, t.power ?? 0, t.toughness ?? 0, t.keywords ?? [], true, COUNTS) : 2;
}

/** How many spirits a group selector usually covers. */
const groupSize = (to: string): number =>
  to === 'allFriendlySpirits' ? 2.5 : to === 'otherFriendlySpirits' ? 1.8 : to === 'allEnemySpirits' ? 2.2 : 1;

/** Draft value of one effect, in "vanilla spirit body" units (see curve). */
function effectRating(e: Effect, isRiteTarget: boolean): number {
  switch (e.kind) {
    case 'damage':
      if (e.to === 'opponent') return 1.1 * e.amount;
      if (e.to === 'you') return -0.8 * e.amount;
      if (e.to === 'self') return -0.6 * e.amount;
      if (e.to === 'allEnemySpirits') return 2.2 * Math.min(e.amount, 4) * 1.6;
      if (e.to === 'allSpirits') return 0.9 * Math.min(e.amount, 4);
      if (e.to === 'randomEnemySpirit') return 1.6 * Math.min(e.amount, 5);
      return 2.4 * Math.min(e.amount, 5) + (isRiteTarget ? 0 : 0);
    case 'heal':
      return e.to === 'you' ? 0.45 * e.amount : 0.2 * e.amount;
    case 'draw':
      return 2.2 * e.amount;
    case 'discard':
      return 2.0 * e.amount;
    case 'buff': {
      const per = 1.3 * e.power + 0.75 * e.toughness;
      const sign = e.to === 'allEnemySpirits' || e.to === 'randomEnemySpirit' ? -1 : 1;
      if (e.to === 'allSpirits') return -0.3 * per;
      if (e.to === 'target' && per < 0) return -per * 1.4; // shrinking an enemy (target specs decide the side)
      return sign * per * groupSize(e.to) * (e.duration === 'permanent' ? 1.15 : 0.3);
    }
    case 'grantKeyword':
      return (e.duration === 'permanent' ? 1.4 : 0.5) * groupSize(e.to);
    case 'destroy':
      if (e.to === 'allSpirits') return 5;
      if (e.to === 'allEnemySpirits') return 14;
      return 10;
    case 'bounce':
      if (e.to === 'allSpirits') return 4;
      if (e.to === 'allEnemySpirits') return 9;
      return 4;
    case 'exhaust':
      return e.to === 'allEnemySpirits' ? 3 : 1.4;
    case 'summon':
      return 0.95 * tokenValue(e.token) * e.count;
    case 'drain':
      return 1.6 * e.amount;
    case 'loseLife':
      return e.to === 'opponent' ? 1.1 * e.amount : -0.6 * e.amount;
    case 'rampShrine':
      return 3;
    case 'recall':
      return 3;
    case 'addEnergy':
      return 1.0 * e.amount;
    case 'extraTurn':
      return 9;
    case 'wheel':
      return 4;
    case 'sacrifice':
      return -2.5 * e.count;
    case 'search':
      return 2.4;
    case 'nip':
      return 0; // compile-only (WP-01): no v0.2 card nips
  }
}

/** Expected number of times a trigger fires, relative to an arrival. */
const TRIGGER_RATE: Record<TriggerKind, number> = {
  arrive: 1,
  dawn: 2,
  fall: 0.7,
  strike: 0.6,
  attack: 0.7,
  riteCast: 1.2,
  allyArrive: 1.5,
  allyFall: 0.8,
};

const ratingCache = new Map<string, number>();

/** Static draft rating: value minus the value of a vanilla spirit of the same cost (0 = par). */
export function cardRating(def: CardDef): number {
  const hit = ratingCache.get(def.id);
  if (hit !== undefined) return hit;
  const c = totalCost(def);
  let v = 0;
  if (def.type === 'spirit') {
    const p = def.power ?? 0;
    const t = def.toughness ?? 0;
    v = spiritValue({ ...def, abilities: [] }, p, t, def.keywords ?? [], false, COUNTS);
    // Measured in AI-vs-AI runs: sturdy bodies and Heartsap outperform the AI's own
    // estimate; cheap small spirits underperform (duels run long).
    v += 0.35 * Math.min(t, 6) + (def.keywords?.includes('lifebond') ? 0.8 * p : 0) - (c <= 2 ? 0.8 : 0);
    for (const ab of def.abilities ?? []) {
      if (ab.kind === 'anthem') v += 1.2 * (ab.power + ab.toughness) * (ab.element ? 1.6 : 2);
      else if (ab.kind === 'trigger') v += TRIGGER_RATE[ab.on] * ab.effects.reduce((s, e) => s + effectRating(e, false), 0);
    }
  } else if (def.type === 'rite') {
    v = 0.6 + (def.effects ?? []).reduce((s, e) => s + effectRating(e, true), 0);
    if (def.target?.exhaustedOnly) v -= 2;
    if (def.target?.maxPower !== undefined) v -= 1;
  } else if (def.type === 'talisman') {
    // An energy talisman is an energy source that doesn't use the shrine drop.
    v = def.produces && def.produces.length > 0 ? 3.2 + (def.produces.length > 1 ? 0.6 : 0) : 0.4;
    for (const ab of def.abilities ?? []) {
      if (ab.kind === 'anthem') v += 1.2 * (ab.power + ab.toughness) * 2.5;
      else if (ab.kind === 'trigger') v += 1.5 * TRIGGER_RATE[ab.on] * ab.effects.reduce((s, e) => s + effectRating(e, false), 0);
    }
  } else {
    // Dual shrines: a basic shrine upgrade, worth a late pick only.
    v = curve(c) - 1.5;
  }
  const r = v - curve(c);
  ratingCache.set(def.id, r);
  return r;
}

/** Elements the plan currently accepts (mono plans pick their splash from what they drafted). */
function planElements(plan: Plan, deck: readonly string[]): Element[] {
  if (!plan.mono) return plan.elements;
  const primary = plan.elements[0];
  const pips: Record<string, number> = {};
  for (const id of deck) for (const p of card(id)?.cost.pips ?? []) if (p !== primary) pips[p] = (pips[p] ?? 0) + 1;
  const splash = Object.entries(pips).sort((a, b) => b[1] - a[1])[0];
  return splash && splash[1] >= 2 ? [primary, splash[0] as Element] : [primary];
}

/** The bot's score for taking `id` into `deck` (higher is better). */
function pickScore(plan: Plan, deck: readonly string[], id: string): number {
  const def = card(id);
  const els = planElements(plan, deck);
  let s = cardRating(def);
  const off = def.elements.filter((e) => !els.includes(e));
  if (def.type === 'shrine') {
    // Dual shrines only if both elements are in the plan (mono: never needed early).
    if (off.length > 0 || (plan.mono && els.length < 2)) return -50;
    return s - 1.5;
  }
  if (off.length > 0) {
    // Mono plans: an undecided splash is fine early (one element only, small penalty).
    if (plan.mono && els.length === 1 && off.length === 1 && def.elements.length === 1) s -= 2.5;
    else return -100 + s - 3 * def.cost.pips.filter((p) => !els.includes(p)).length;
  }
  if (plan.mono && def.elements.length > 0 && !def.elements.includes(plan.elements[0])) s -= 1.5;
  // Curve and spirit count. The cap on 5+ drops scales with the Sowing (3 of 14 seeds, 5 of 23).
  const spells = deck.map(card).filter((d) => d.type === 'spirit' || d.type === 'rite');
  const c = totalCost(def);
  const expensive = spells.filter((d) => totalCost(d) >= 5).length;
  if (c >= 5 && expensive >= EXPENSIVE_CAP) s -= 1.2 * (expensive - EXPENSIVE_CAP + 1);
  const spirits = spells.filter((d) => d.type === 'spirit').length;
  if (def.type === 'spirit' && spells.length >= 5 && spirits < 0.6 * spells.length) s += 1.2;
  if (def.type === 'rite' && spells.length >= 5 && spirits >= 0.75 * spells.length) s += 0.8;
  // Energy talismans are energy sources, not spells: fine, but not before playables.
  if (def.type === 'talisman' && def.produces && def.produces.length > 0) s -= 0.5;
  return s;
}

/** 5+ drops the drafter takes before it starts to shy away from more (3 of 14 seeds before WP-21). */
const EXPENSIVE_CAP = Math.round((3 / 14) * DRAFT_PICKS);

function bestPick(plan: Plan, deck: readonly string[], offer: readonly string[]): string {
  let best = offer[0];
  let bestScore = -Infinity;
  for (const id of offer) {
    const sc = pickScore(plan, deck, id);
    if (sc > bestScore) {
      bestScore = sc;
      best = id;
    }
  }
  return best;
}

function relicScore(r: RelicDef, els: readonly Element[]): number {
  let s = 0;
  for (const e of r.effects) {
    switch (e.kind) {
      case 'startingLife':
        s += 0.5 * e.amount;
        break;
      case 'openingHand':
        s += 2.5 * e.amount;
        break;
      case 'startingShrine':
        s += 4;
        break;
      case 'elementAnthem':
        s += !e.element ? 2.5 * (e.power + e.toughness) : els.includes(e.element) ? 1.6 * (e.power + e.toughness) : 0;
        break;
      case 'dawnHeal':
        s += 2 * e.amount;
        break;
      case 'firstSpiritBuff':
        s += 0.8 * (e.power + e.toughness);
        break;
      case 'effectDamageBonus':
        s += els.includes('ember') ? 2.5 : 1;
        break;
      case 'startToken':
        s += 1.2 * e.count;
        break;
      case 'opponentStartDamage':
        s += 0.6 * e.amount;
        break;
      case 'extraDraw':
        s += 6 / e.every;
        break;
    }
  }
  return s;
}

// ---------------------------------------------------------------------------
// Playing runs
// ---------------------------------------------------------------------------

interface DuelRecord {
  pos: number;
  opp: string;
  won: boolean;
  attempt: number;
  turns: number;
  /** Distinct card ids the player cast. */
  casts: string[];
  /** Distinct card ids the opponent cast. */
  enemyCasts: string[];
  /** Distinct non-shrine card ids in the player's deck. */
  deck: string[];
  /** Distinct non-shrine card ids the player saw (drew into hand or searched) this duel. */
  seen: string[];
  capped: boolean;
  /**
   * How the duel ended (as selfplay's `playDuel`): life, wilting, the turn cap (R-T7: turn 80,
   * the enemy wins, so the player loses; scored as the loss it is in the game and reported on
   * its own) or the action cap (`capped`, not scored; plan 4.5).
   */
  endedBy: DuelEnding | 'actionCap';
  /** Every engine action either seat sent (plan 2.5), `pass` and choice answers included. */
  actions: number;
  /** Of those: passes, and choice answers (stake, order, aim). */
  passes: number;
  answers: number;
  /** Spurs used and Nips that landed, both seats. */
  spurs: number;
  nips: number;
  /** Abilities stopped by the 200-per-turn valve (R-G12, `triggerFaded`): must stay 0 with real cards (plan 8.1). */
  faded: number;
  /** The 4.5 / round-2 counters (ai/metrics.ts). */
  metrics: DuelMetrics;
  /** Time of each AI decision, ms (the sim's timing log). */
  ms: number[];
  /** The AI-proxy wake pass's replay of this duel from the same start (plan 4.5), when sampled. */
  proxy?: ProxyMetrics;
  /**
   * The player seat's order sheets (K20), each as its batch's source cards (sorted, ` + `-joined;
   * a builtin such as Riteflare as `id:kindle`): which cards bring the sheet.
   */
  sheets: string[];
}

interface RunRecord {
  plan: string;
  seed: number;
  won: boolean;
  duelsWon: number;
  duels: DuelRecord[];
  finalDeck: string[];
  /** Basic shrines attuned at the run's end, and the whole duel deck (drafted cards + basic shrines). */
  basicShrines: number;
  duelDeck: number;
  topElements: Element[];
}

function simMeta(): MetaState {
  const m = newMeta();
  const unlocks: UnlockId[] =
    UNLOCKS === 'all' ? UNLOCK_IDS.filter((u) => !u.startsWith('thorn_')) : [];
  return { ...m, unlocks };
}

function playRun(plan: Plan, seed: number, proxy = false): RunRecord {
  let meta = simMeta();
  let run: RunState;
  ({ run, meta } = startRun(meta, seed, 0));
  while (run.stage === 'draft' && run.draft) {
    run = draftPick(run, meta, bestPick(plan, run.deck, run.draft.offer));
  }
  const duels: DuelRecord[] = [];
  const attempts = new Map<number, number>();
  let guard = 0;
  while ((run.stage === 'ladder' || run.stage === 'reward') && guard++ < 40) {
    if (run.stage === 'reward') {
      const els = planElements(plan, run.deck);
      const rw = run.reward!;
      if (rw.cardOffer) {
        const pick = bestPick(plan, run.deck, rw.cardOffer);
        run = pickRewardCard(run, pickScore(plan, run.deck, pick) > -3 ? pick : null);
      }
      if (rw.relicOffer) {
        const best = rw.relicOffer
          .map((id) => GAME_DB.relics[id])
          .sort((a, b) => relicScore(b, els) - relicScore(a, els))[0];
        run = pickRelic(run, best.id);
      }
      if (run.reward?.canPrune) {
        const worst = run.deck
          .filter((id) => card(id).type !== 'shrine')
          .sort((a, b) => pickScore(plan, run.deck, a) - pickScore(plan, run.deck, b))[0];
        if (worst && pickScore(plan, run.deck, worst) < -1) run = pruneCard(run, worst);
      }
      run = leaveReward(run);
      continue;
    }
    // ladder: play the duel at run.position
    const pos = run.position;
    const attempt = (attempts.get(pos) ?? 0) + 1;
    attempts.set(pos, attempt);
    run = startDuel(run, meta);
    const opp = currentOpponent(run);
    let s = run.duel!;
    const start = s;
    const styles = { player: PLAYER_STYLE, enemy: opp.aiStyle } as const;
    const meter = new DuelMeter();
    const applyOpts = { onSay: meter.onSay };
    const ms: number[] = [];
    const casts = new Set<string>();
    const enemyCasts = new Set<string>();
    let actions = 0;
    const sent: Record<string, number> = {};
    let nips = 0;
    let faded = 0;
    let lastWilt = false;
    const sheets: string[] = [];
    while (s.phase !== 'ended' && actions < MAX_ACTIONS) {
      const who = whoMustAct(s)!;
      const choice = s.choices[0];
      if (choice && choice.kind === 'order' && choice.player === 'player') {
        const items = choice.ids.map((id) => s.bud.find((b) => b.id === id));
        sheets.push(
          items
            .map((b) => (b && b.source.kind === 'trigger' ? `${b.source.defId}${b.source.builtin ? `:${b.source.builtin}` : ''}` : '?'))
            .sort()
            .join(' + '),
        );
      }
      const t0 = performance.now();
      const trace = chooseAiActionTraced(s, who, styles[who]);
      ms.push(Math.round((performance.now() - t0) * 1000) / 1000);
      const a = trace.action;
      const before = s;
      s = applyAction(s, a, applyOpts);
      meter.record(before, who, a, s, trace);
      actions++;
      sent[a.type] = (sent[a.type] ?? 0) + 1;
      lastWilt = s.events.some((ev) => ev.type === 'wilt');
      for (const ev of s.events) {
        if (ev.type === 'cast') (ev.player === 'player' ? casts : enemyCasts).add(ev.defId);
        else if (ev.type === 'nipped') nips++;
        else if (ev.type === 'triggerFaded') faded++;
      }
    }
    const capped = s.phase !== 'ended';
    const endedBy: DuelRecord['endedBy'] = capped ? 'actionCap' : duelEnding(s, lastWilt);
    const left = new Map<string, number>();
    for (const c of s.players.player.deck) left.set(c.defId, (left.get(c.defId) ?? 0) + 1);
    const total = new Map<string, number>();
    for (const id of run.deck) total.set(id, (total.get(id) ?? 0) + 1);
    const seen = [...total.entries()].filter(([id, n]) => card(id).type !== 'shrine' && n > (left.get(id) ?? 0)).map(([id]) => id);
    // The run still has to go on: a capped duel resolves as a loss for the run, but it is
    // left out of every duel statistic (report()).
    if (capped) s = { ...s, phase: 'ended', winner: 'enemy' };
    duels.push({
      pos,
      opp: opp.id,
      won: s.winner === 'player',
      attempt,
      turns: s.turn,
      casts: [...casts],
      enemyCasts: [...enemyCasts],
      deck: [...new Set(run.deck.filter((id) => card(id).type !== 'shrine'))],
      seen,
      capped,
      endedBy,
      actions,
      passes: sent.pass ?? 0,
      answers: (sent.stake ?? 0) + (sent.orderTriggers ?? 0) + (sent.aim ?? 0),
      spurs: sent.spur ?? 0,
      nips,
      faded,
      metrics: meter.m,
      ms,
      sheets,
      ...(proxy ? { proxy: proxyPass(start, styles, MAX_ACTIONS) } : {}),
    });
    run = updateDuel(run, s);
    ({ run, meta } = resolveDuel(run, meta));
  }
  return {
    plan: plan.id,
    seed,
    won: run.stage === 'victory',
    duelsWon: run.duelsWon,
    duels,
    finalDeck: run.deck,
    basicShrines: basicShrineCount(run),
    duelDeck: fullDeck(run).length,
    topElements: deckElements(run).slice(0, 2),
  };
}

const seedOf = (i: number): number => (SEED_BASE + i * 7919) >>> 0;

function workItems(): Array<{ plan: Plan; seed: number }> {
  const out: Array<{ plan: Plan; seed: number }> = [];
  for (let i = 0; i < SEEDS; i++) for (const plan of PLANS) out.push({ plan, seed: seedOf(i) });
  return out;
}

function runShard(index: number, count: number): RunRecord[] {
  initGameDb();
  const out: RunRecord[] = [];
  for (const [k, { plan, seed }] of workItems().entries()) {
    if (k % count !== index) continue;
    if (k % 50 === index && parentGone()) process.exit(1);
    out.push(playRun(plan, seed, Math.floor(k / PLANS.length) < PROXY_SEEDS));
  }
  return out;
}

/** Shard processes still running: killed if this (parent) process exits early, e.g. on a test timeout. */
const CHILDREN = new Set<ReturnType<typeof spawn>>();
process.on('exit', () => CHILDREN.forEach((c) => c.kill()));

/** In a shard: true once the parent sim process is gone (so an orphaned shard stops instead of running on). */
function parentGone(): boolean {
  const pid = Number(process.env.BAL_PARENT);
  if (!pid) return false;
  try {
    process.kill(pid, 0);
    return false;
  } catch {
    return true;
  }
}

function runChild(index: number, count: number, out: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(
      process.execPath,
      ['node_modules/vitest/vitest.mjs', 'run', '--config', 'vitest.sim.config.ts', 'src/run/balance.sim.ts'],
      {
        cwd: process.cwd(),
        env: { ...process.env, BAL_SHARD: `${index}/${count}`, BAL_OUT: out, BAL_PARENT: String(process.pid) },
        stdio: ['ignore', 'ignore', 'pipe'],
      },
    );
    CHILDREN.add(child);
    let err = '';
    child.stderr.on('data', (d) => (err += String(d)));
    child.on('error', reject);
    child.on('exit', () => CHILDREN.delete(child));
    child.on('exit', (code) => (code === 0 ? resolve() : reject(new Error(`shard ${index} failed (${code}): ${err.slice(-2000)}`))));
  });
}

// ---------------------------------------------------------------------------
// Report
// ---------------------------------------------------------------------------

const pct = (n: number, d: number): string => (d === 0 ? '   -  ' : `${((100 * n) / d).toFixed(1).padStart(5)}%`);
const signed = (x: number): string => `${x >= 0 ? '+' : ''}${(100 * x).toFixed(1)}`.padStart(6);

interface Agg {
  runs: number;
  wins: number;
  duelsWon: number;
  /** Per gauntlet slot: [wins, attempts]. */
  slot: Array<[number, number]>;
}
const newAgg = (): Agg => ({ runs: 0, wins: 0, duelsWon: 0, slot: Array.from({ length: 8 }, () => [0, 0] as [number, number]) });
function addRun(a: Agg, r: RunRecord): void {
  a.runs++;
  if (r.won) a.wins++;
  a.duelsWon += r.duelsWon;
  for (const d of r.duels) {
    a.slot[d.pos][1]++;
    if (d.won) a.slot[d.pos][0]++;
  }
}

export interface BalanceSummary {
  seeds: number;
  unlocks: string;
  runs: number;
  plans: Record<string, { runWin: number; duelsWon: number; slot: number[] }>;
  elements: Record<string, { pairRunWin: number; monoRunWin: number; duelsWon: number; slot: number[] }>;
  overall: { runWin: number; duelsWon: number; slot: number[] };
  cards: Record<string, { n: number; lift: number; seenN: number; seenLift: number; deckN: number; deckLift: number }>;
  opponents: Record<string, { tier: string; byPos: Record<number, [number, number]> }>;
}

function report(allRecords: RunRecord[], seconds: number): { text: string; summary: BalanceSummary } {
  // Capped duels are reported on their own and left out of every duel statistic (plan 4.5).
  const allDuels = allRecords.flatMap((r) => r.duels);
  const capped = allDuels.filter((d) => d.capped).length;
  const records = allRecords.map((r) => ({ ...r, duels: r.duels.filter((d) => !d.capped) }));
  const L: string[] = [];
  const byPlan = new Map<string, Agg>(PLANS.map((p) => [p.id, newAgg()]));
  for (const r of records) addRun(byPlan.get(r.plan)!, r);
  const slotRate = (a: Agg) => a.slot.map(([w, n]) => (n ? w / n : NaN));
  const summary: BalanceSummary = {
    seeds: SEEDS,
    unlocks: UNLOCKS,
    runs: records.length,
    plans: {},
    elements: {},
    overall: { runWin: 0, duelsWon: 0, slot: [] },
    cards: {},
    opponents: {},
  };
  const duelCount = allDuels.length;
  L.push('');
  L.push(
    `=== Project Lotus RUN balance sim: ${records.length} runs (${SEEDS} seeds x ${PLANS.length} plans), ${duelCount} duels, unlocks ${UNLOCKS}, player AI ${PLAYER_STYLE}, ${seconds.toFixed(0)} s ===`,
  );
  const n = Math.max(1, allDuels.length);
  const perDuel = (f: (d: DuelRecord) => number) => (allDuels.reduce((x, d) => x + f(d), 0) / n).toFixed(2);
  const sortedActions = allDuels.map((d) => d.actions).sort((x, y) => x - y);
  L.push(
    `actions/duel (every action either seat sends, pass and choice answers included): avg ${perDuel((d) => d.actions)}, ` +
      `median ${sortedActions[Math.floor(sortedActions.length / 2)] ?? 0}, p95 ${sortedActions[Math.floor(sortedActions.length * 0.95)] ?? 0}, max ${sortedActions.at(-1) ?? 0} | ` +
      `per duel: passes ${perDuel((d) => d.passes)}, choice answers ${perDuel((d) => d.answers)}, Spurs ${perDuel((d) => d.spurs)}, Nips ${perDuel((d) => d.nips)}`,
  );
  L.push(`capped duels (action cap ${MAX_ACTIONS}, not scored): ${capped} of ${allDuels.length} (${pct(capped, allDuels.length).trim()})`);
  // How duels end, and how long they run (P6b review: the 40-card decks brought a tail of
  // 50-80-turn duels, some lost at the turn cap, that the average alone hid).
  const endings = new Map<string, number>();
  for (const d of allDuels) endings.set(d.endedBy, (endings.get(d.endedBy) ?? 0) + 1);
  const turnCaps = endings.get('turnCap') ?? 0;
  L.push(
    `duel endings: ${['life', 'wilting', 'turnCap', 'actionCap'].map((k) => `${k} ${endings.get(k) ?? 0} (${pct(endings.get(k) ?? 0, allDuels.length).trim()})`).join(', ')} | ` +
      `turn-cap endings (R-T7 turn ${TURN_CAP}: the player loses; scored as losses, reported here; 8.4 capped target <= 0.5%): ${turnCaps} (${pct(turnCaps, allDuels.length).trim()})`,
  );
  const scoredTurns = allDuels.filter((d) => !d.capped).map((d) => d.turns);
  L.push(turnSpreadLine('turns per duel (scored duels)', turnSpread(scoredTurns)));
  // WP-09: 8.4's wall-time row is judged per duel-turn (the 40-card decks lengthen duels; 8.4's
  // deck-size note): every duel turn this sim played, the AI-proxy replays included.
  const runTurns = allDuels.reduce((x, d) => x + d.turns, 0);
  const proxyTurns = allDuels.reduce((x, d) => x + (d.proxy ? Math.round(2 * d.proxy.rounds) : 0), 0);
  L.push(
    `duel turns played: ${runTurns} in run duels + ${proxyTurns} in AI-proxy replays = ${runTurns + proxyTurns} | ` +
      `wall ${seconds.toFixed(1)} s = ${((1000 * seconds) / Math.max(1, runTurns + proxyTurns)).toFixed(3)} ms per duel-turn`,
  );
  L.push(`abilities faded by the 200-per-turn valve (R-G12; must stay 0): ${allDuels.reduce((x, d) => x + (d.faded ?? 0), 0)}`);
  // Plan 4.5 / 8.4 (WP-07): the round-2 counters of the scored duels, and the AI-proxy wake pass.
  const scoredDuels = records.flatMap((r) => r.duels);
  L.push(...metricsLines(scoredDuels.map((d) => d.metrics), scoredDuels.flatMap((d) => d.ms)));
  // K20: where the player seat's order sheets come from (each sheet by its batch's source cards).
  const sheetSrc = new Map<string, number>();
  for (const d of scoredDuels) for (const k of d.sheets ?? []) sheetSrc.set(k, (sheetSrc.get(k) ?? 0) + 1);
  const sheetTotal = [...sheetSrc.values()].reduce((a, b) => a + b, 0);
  if (sheetTotal > 0)
    L.push(
      `player-seat order sheets by source cards (${sheetTotal} in all; top 8): ` +
        [...sheetSrc.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k, n]) => `${k} ${n}`).join(' | '),
    );
  const proxies = allDuels.flatMap((d) => (d.proxy ? [d.proxy] : []));
  if (proxies.length > 0) {
    L.push(...proxyLines(proxies, `drafted decks, ${PROXY_SEEDS} seeds per plan`));
    const ruo = allDuels.filter((d) => d.proxy && d.opp === 'old_ruo').map((d) => d.proxy!);
    if (ruo.length > 0) L.push(`  Stake prompts per duel against Old Ruo (target <= 0.5): ${(ruo.reduce((x, p) => x + p.stakePrompts, 0) / ruo.length).toFixed(2)} (${ruo.length} duels)`);
    // WP-09: the same sampled duels as the run played them (no stops), to set the proxy's order
    // sheets beside the all-duel count printed above.
    const sampled = allDuels.filter((d) => d.proxy);
    const own = sampled.reduce((x, d) => x + d.metrics.choices.player.order, 0) / Math.max(1, sampled.length);
    L.push(`  the same ${sampled.length} duels as the run played them (no stops): player-seat order sheets ${own.toFixed(2)} per duel`);
  }
  const slotHeader = 'd1     d2     d3     ELITE1 d5     d6     ELITE2 BOSS';
  L.push('');
  L.push(`plan            run win  duels won  | duel win rate by gauntlet slot (all attempts)`);
  L.push(`                                    | ${slotHeader}`);
  const all = newAgg();
  for (const r of records) addRun(all, r);
  const fmtSlots = (a: Agg) => a.slot.map(([w, n]) => pct(w, n).padStart(6)).join(' ');
  for (const p of PLANS) {
    const a = byPlan.get(p.id)!;
    L.push(`${p.id.padEnd(15)} ${pct(a.wins, a.runs)}  ${(a.duelsWon / Math.max(1, a.runs)).toFixed(2).padStart(9)}  | ${fmtSlots(a)}`);
    summary.plans[p.id] = { runWin: a.wins / Math.max(1, a.runs), duelsWon: a.duelsWon / Math.max(1, a.runs), slot: slotRate(a) };
  }
  L.push(`${'ALL'.padEnd(15)} ${pct(all.wins, all.runs)}  ${(all.duelsWon / Math.max(1, all.runs)).toFixed(2).padStart(9)}  | ${fmtSlots(all)}`);
  summary.overall = { runWin: all.wins / Math.max(1, all.runs), duelsWon: all.duelsWon / Math.max(1, all.runs), slot: slotRate(all) };
  // Sampling noise, so a small default run isn't read as a balance verdict: one plan's
  // run win rate has a standard error of sqrt(p(1-p)/seeds); an element averages 4 pair plans.
  const pAll = summary.overall.runWin;
  const sePlan = 100 * Math.sqrt((pAll * (1 - pAll)) / SEEDS);
  L.push(
    `noise (1 standard error at ${SEEDS} seeds): ±${sePlan.toFixed(1)} points per plan, ±${(sePlan / 2).toFixed(1)} per element` +
      (SEEDS < 192 ? ' — gaps of a few points are noise; use BAL_SEEDS=192 before rebalancing' : ''),
  );

  // Per element: the 4 pair plans that contain it (equal weight), and its mono-leaning plan.
  L.push('');
  L.push('element   pairs run win  mono run win  pairs duels won | pairs: duel win rate by slot');
  const pairRates: number[] = [];
  for (const e of ELEMENTS) {
    const agg = newAgg();
    const pairs = PLANS.filter((p) => !p.mono && p.elements.includes(e));
    for (const r of records) if (pairs.some((p) => p.id === r.plan)) addRun(agg, r);
    const pairMean = pairs.length ? pairs.reduce((s, p) => s + (summary.plans[p.id]?.runWin ?? 0), 0) / pairs.length : NaN;
    const mono = summary.plans[`mono-${e}`]?.runWin ?? NaN;
    pairRates.push(pairMean);
    summary.elements[e] = { pairRunWin: pairMean, monoRunWin: mono, duelsWon: agg.duelsWon / Math.max(1, agg.runs), slot: slotRate(agg) };
    L.push(
      `${e.padEnd(9)} ${(100 * pairMean).toFixed(1).padStart(8)}%  ${(100 * mono).toFixed(1).padStart(10)}%  ${(agg.duelsWon / Math.max(1, agg.runs)).toFixed(2).padStart(14)} | ${fmtSlots(agg)}`,
    );
  }
  const mean = pairRates.reduce((s, x) => s + x, 0) / pairRates.length;
  L.push(
    `mean of elements ${(100 * mean).toFixed(1)}% | spread: ${ELEMENTS.map((e, i) => `${e} ${signed(pairRates[i] - mean).trim()}`).join(', ')}`,
  );

  // Card lift: expected win rate of a duel = rate of its plan at its slot.
  const exp = new Map<string, number>();
  for (const p of PLANS) for (let s = 0; s < 8; s++) exp.set(`${p.id}|${s}`, summary.plans[p.id].slot[s]);
  interface Lift {
    n: number;
    d: number;
    sn: number;
    sd: number;
    dn: number;
    dd: number;
  }
  const lift = new Map<string, Lift>();
  const get = (id: string): Lift => {
    let x = lift.get(id);
    if (!x) lift.set(id, (x = { n: 0, d: 0, sn: 0, sd: 0, dn: 0, dd: 0 }));
    return x;
  };
  for (const r of records) {
    for (const d of r.duels) {
      const base = exp.get(`${r.plan}|${d.pos}`) ?? 0.5;
      const delta = (d.won ? 1 : 0) - base;
      for (const id of d.casts) ((get(id).n += 1), (get(id).d += delta));
      for (const id of d.seen) ((get(id).sn += 1), (get(id).sd += delta));
      for (const id of d.deck) ((get(id).dn += 1), (get(id).dd += delta));
    }
  }
  const rate = (d: number, n: number) => (n ? d / n : 0);
  for (const [id, x] of lift)
    summary.cards[id] = { n: x.n, lift: rate(x.d, x.n), seenN: x.sn, seenLift: rate(x.sd, x.sn), deckN: x.dn, deckLift: rate(x.dd, x.dn) };
  const MIN_N = QUICK ? 20 : 60;
  const ranked = [...lift.entries()]
    .filter(([, x]) => x.n >= MIN_N)
    .map(([id, x]) => ({ id, x, lift: rate(x.d, x.n) }))
    .sort((a, b) => b.lift - a.lift);
  const name = (id: string) => `${id} (${card(id).rarity[0]}${card(id).elements.map((e) => e[0].toUpperCase()).join('')})`;
  const row = (id: string, x: Lift) =>
    `  ${name(id).padEnd(40)} cast ${signed(rate(x.d, x.n))} (${String(x.n).padStart(4)})  seen ${signed(rate(x.sd, x.sn))} (${String(x.sn).padStart(4)})  deck ${signed(rate(x.dd, x.dn))} (${String(x.dn).padStart(4)})`;
  L.push('');
  L.push(`card lift = player duel win rate minus the plan x slot expectation, in duels where the card was cast / seen (drawn) / in the deck (cast in >= ${MIN_N} duels)`);
  L.push('top 20 by cast lift:');
  for (const c of ranked.slice(0, 20)) L.push(row(c.id, c.x));
  L.push('bottom 12 by cast lift:');
  for (const c of ranked.slice(-12)) L.push(row(c.id, c.x));
  const bySeen = [...lift.entries()].filter(([, x]) => x.sn >= MIN_N).sort((a, b) => rate(b[1].sd, b[1].sn) - rate(a[1].sd, a[1].sn));
  L.push('top 12 by seen lift:');
  for (const [id, x] of bySeen.slice(0, 12)) L.push(row(id, x));
  L.push('bottom 8 by seen lift:');
  for (const [id, x] of bySeen.slice(-8)) L.push(row(id, x));
  const mythics = [...lift.entries()].filter(([id]) => card(id).rarity === 'mythic').sort((a, b) => rate(b[1].d, b[1].n) - rate(a[1].d, a[1].n));
  L.push('mythics (any sample size):');
  for (const [id, x] of mythics) L.push(row(id, x));
  // Element mean lift of seen cards (mono-element cards only), a cross-check of element strength.
  const elLift = ELEMENTS.map((e) => {
    let n = 0;
    let d = 0;
    for (const [id, x] of lift) if (card(id).elements.length === 1 && card(id).elements[0] === e) ((n += x.sn), (d += x.sd));
    return `${e} ${signed(rate(d, n)).trim()}`;
  });
  L.push(`mean seen lift of mono-element cards: ${elLift.join(', ')}`);

  // Opponents: their win rate against the player, by slot.
  L.push('');
  L.push('opponent               tier    life  | opponent win rate by slot (n)                         | all');
  const oppAgg = new Map<string, Map<number, [number, number]>>();
  for (const r of records)
    for (const d of r.duels) {
      const m = oppAgg.get(d.opp) ?? new Map<number, [number, number]>();
      const x = m.get(d.pos) ?? [0, 0];
      x[1]++;
      if (!d.won) x[0]++;
      m.set(d.pos, x);
      oppAgg.set(d.opp, m);
    }
  for (const o of OPPONENTS) {
    const m = oppAgg.get(o.id);
    if (!m) continue;
    let w = 0;
    let n = 0;
    const cells: string[] = [];
    const byPos: Record<number, [number, number]> = {};
    for (const [pos, x] of [...m.entries()].sort((a, b) => a[0] - b[0])) {
      cells.push(`s${pos}: ${pct(x[0], x[1]).trim()} (${x[1]})`);
      w += x[0];
      n += x[1];
      byPos[pos] = x;
    }
    summary.opponents[o.id] = { tier: o.tier, byPos };
    L.push(`${o.id.padEnd(22)} ${o.tier.padEnd(7)} ${String(o.life).padStart(4)}  | ${cells.join('  ').padEnd(52)} | ${pct(w, n)}`);
  }

  // Duel length by opponent (P6b review): where the long tail and the turn-cap losses come from.
  L.push('');
  L.push(`duel length by opponent (scored duels): avg turns, p90, p99, share >= 50 turns, turn-cap endings (R-T7: the player loses)`);
  for (const o of OPPONENTS) {
    const ds = records.flatMap((r) => r.duels).filter((d) => d.opp === o.id);
    if (ds.length === 0) continue;
    const x = turnSpread(ds.map((d) => d.turns));
    const caps = ds.filter((d) => d.endedBy === 'turnCap').length;
    L.push(
      `  ${o.id.padEnd(22)} ${o.tier.padEnd(7)} avg ${x.avg.toFixed(1).padStart(5)}  p90 ${String(x.p90).padStart(3)}  p99 ${String(x.p99).padStart(3)}  ` +
        `>=50 ${pct(Math.round(x.atLeast50 * x.n), x.n)} (${String(Math.round(x.atLeast50 * x.n)).padStart(3)} of ${String(x.n).padStart(4)})  turn cap ${caps}`,
    );
  }

  // Opponents by element (pair plans): which matchups make an element weak, late in the run
  // (elites and bosses) and early (the normals; WP-09).
  const byElement = (title: string, opps: typeof OPPONENTS): void => {
    L.push('');
    L.push(`player win rate vs ${title}, pair plans by element (n):`);
    L.push(`${'element'.padEnd(8)}  ${opps.map((o) => o.id.slice(0, 14).padEnd(14)).join(' ')}`);
    for (const el of ELEMENTS) {
      const cells = opps.map((o) => {
        let w = 0;
        let n = 0;
        for (const r of records) {
          const plan = PLANS.find((p) => p.id === r.plan)!;
          if (plan.mono || !plan.elements.includes(el)) continue;
          for (const d of r.duels) if (d.opp === o.id) (n++, d.won && w++);
        }
        return `${pct(w, n).trim()} (${n})`.padEnd(14);
      });
      L.push(`${el.padEnd(8)}  ${cells.join(' ')}`);
    }
  };
  byElement('elites/bosses', OPPONENTS.filter((o) => o.tier !== 'normal' && oppAgg.has(o.id)));
  byElement('normals', OPPONENTS.filter((o) => o.tier === 'normal' && oppAgg.has(o.id)));
  // The worst pair plan (8.4: at least half the mean), opponent by opponent.
  const pairPlans = PLANS.filter((p) => !p.mono && summary.plans[p.id]);
  if (pairPlans.length > 0) {
    const worst = pairPlans.reduce((a, b) => (summary.plans[b.id].runWin < summary.plans[a.id].runWin ? b : a));
    const cells = OPPONENTS.flatMap((o) => {
      let w = 0;
      let n = 0;
      for (const r of records) if (r.plan === worst.id) for (const d of r.duels) if (d.opp === o.id) (n++, d.won && w++);
      return n > 0 ? [`${o.id} ${pct(w, n).trim()} (${n})`] : [];
    });
    L.push(`worst pair ${worst.id} (run win ${pct(summary.plans[worst.id].runWin * 1000, 1000).trim()}): player win rate by opponent: ${cells.join(', ')}`);
  }

  // Opponent cards: the opponent's win rate when it cast the card, minus that opponent's rate at that slot.
  const oppExp = new Map<string, number>();
  for (const [id, m] of oppAgg) for (const [pos, x] of m) oppExp.set(`${id}|${pos}`, x[0] / x[1]);
  const oppLift = new Map<string, { n: number; d: number }>();
  for (const r of records)
    for (const d of r.duels) {
      const delta = (d.won ? 0 : 1) - (oppExp.get(`${d.opp}|${d.pos}`) ?? 0.5);
      for (const id of d.enemyCasts) {
        const x = oppLift.get(id) ?? { n: 0, d: 0 };
        x.n++;
        x.d += delta;
        oppLift.set(id, x);
      }
    }
  const oppRanked = [...oppLift.entries()].filter(([, x]) => x.n >= MIN_N).sort((a, b) => b[1].d / b[1].n - a[1].d / a[1].n);
  L.push('');
  L.push(`opponent cards: opponent win rate when cast minus its slot expectation (cast in >= ${MIN_N} duels), top 10:`);
  for (const [id, x] of oppRanked.slice(0, 10)) L.push(`  ${name(id).padEnd(40)} ${signed(x.d / x.n)} (${x.n})`);

  // Drafted deck shape (sanity check of the drafter bot).
  const decks = records.map((r) => r.finalDeck.map(card));
  const avg = (f: (d: CardDef[]) => number) => (decks.reduce((s, d) => s + f(d), 0) / Math.max(1, decks.length)).toFixed(1);
  const avgOf = (f: (r: RunRecord) => number) => (records.reduce((s, r) => s + f(r), 0) / Math.max(1, records.length)).toFixed(1);
  L.push('');
  L.push(`Sowing: ${DRAFT_PICKS} seeds | duel decks at the run's end: ${avgOf((r) => r.duelDeck)} cards (${avgOf((r) => r.finalDeck.length)} drafted + ${avgOf((r) => r.basicShrines)} basic shrines)`);
  L.push(
    `final decks: ${avg((d) => d.length)} cards, ${avg((d) => d.filter((c) => c.type === 'spirit').length)} spirits, ${avg((d) => d.filter((c) => c.type === 'rite').length)} rites, ${avg((d) => d.filter((c) => c.type === 'talisman').length)} talismans, ${avg((d) => d.filter((c) => c.type === 'shrine').length)} dual shrines, ${avg((d) => d.filter((c) => c.rarity === 'mythic').length)} mythics; on-plan top-2 ${pct(records.filter((r) => { const p = PLANS.find((x) => x.id === r.plan)!; return p.mono ? r.topElements[0] === p.elements[0] : p.elements.every((e) => r.topElements.includes(e)); }).length, records.length).trim()}`,
  );
  return { text: L.join('\n') + '\n', summary };
}

// ---------------------------------------------------------------------------
// Test entry
// ---------------------------------------------------------------------------

describe('run balance simulation', () => {
  it(`drafts and plays full runs for ${PLANS.length} element plans`, async () => {
    if (SHARD) {
      const [i, n] = SHARD.split('/').map(Number);
      writeFileSync(process.env.BAL_OUT!, JSON.stringify(runShard(i, n)));
      return;
    }
    const t0 = performance.now();
    let records: RunRecord[];
    if (WORKERS <= 1) {
      records = runShard(0, 1);
    } else {
      const dir = mkdtempSync(join(tmpdir(), 'lotus-balance-'));
      try {
        const outs = Array.from({ length: WORKERS }, (_, i) => join(dir, `shard-${i}.json`));
        await Promise.all(outs.map((out, i) => runChild(i, WORKERS, out)));
        records = outs.flatMap((out) => JSON.parse(readFileSync(out, 'utf8')) as RunRecord[]);
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
      initGameDb();
    }
    if (process.env.BAL_DEBUG)
      for (const r of records.slice(0, Number(process.env.BAL_DEBUG)))
        process.stdout.write(
          `${r.plan} seed ${r.seed}: ${r.won ? 'WON' : `lost, ${r.duelsWon} wins`} | ${r.duels.map((d) => `${d.pos}:${d.opp}${d.won ? '+' : '-'}`).join(' ')}\n  deck: ${r.finalDeck.map((id) => `${id}(${cardRating(card(id)).toFixed(1)})`).join(', ')}\n`,
        );
    const { text, summary } = report(records, (performance.now() - t0) / 1000);
    process.stdout.write(text);
    if (process.env.BAL_JSON) writeFileSync(process.env.BAL_JSON, JSON.stringify(summary, null, 1));
    expect(records.length).toBe(SEEDS * PLANS.length);
    const duels = records.flatMap((r) => r.duels);
    expect(duels.filter((d) => d.capped).length / Math.max(1, duels.length)).toBeLessThanOrEqual(0.01);
    // From P3 on (plan 8.1): real cards never reach the valve.
    expect(duels.reduce((x, d) => x + (d.faded ?? 0), 0)).toBe(0);
    // Plan 8.3 (WP-07): no AI decision fell back after an error or an illegal choice.
    expect(duels.reduce((x, d) => x + d.metrics.faults, 0)).toBe(0);
    const scored = duels.filter((d) => !d.capped);
    // The turn cap (R-T7) ends a duel as a forced loss for the player: held to the gate's capped
    // bound (<= 1%) as a hard check, and to 8.4's <= 0.5% as a target (P6b review).
    const turnCapShare = duels.filter((d) => d.endedBy === 'turnCap').length / Math.max(1, duels.length);
    expect(turnCapShare).toBeLessThanOrEqual(0.01);
    // 8.4's targets (WP-09 made them strict again after tuning). 8.4 is judged on the full sim
    // with its default options (48 seeds, every plan, all unlocks, a midrange player seat): there
    // a miss fails the sim. Other runs print their misses without failing (smaller samples and
    // other player styles are not what 8.4 measures), except the default quick sim, which keeps
    // its pair-average band (8.3, WP-07). BAL_STRICT=0 never fails, for exploratory full runs.
    const misses: string[] = [];
    const quickMisses: string[] = [];
    const fullSim = !QUICK && !process.env.BAL_SEEDS && !process.env.BAL_PLANS && UNLOCKS === 'all' && PLAYER_STYLE === 'midrange';
    const pctT = (x: number): string => `${(100 * x).toFixed(1)}%`;
    // Duel length (K2): the average, the duels lost at the turn cap and the action-capped ones.
    const avgTurns = scored.reduce((x, d) => x + d.turns, 0) / Math.max(1, scored.length);
    if (avgTurns > 24) misses.push(`average turns per duel ${avgTurns.toFixed(2)} (8.4: <= 24)`);
    if (turnCapShare > 0.005) misses.push(`turn-cap endings ${(100 * turnCapShare).toFixed(2)}% of duels (8.4's capped bound: <= 0.5%)`);
    const cappedShare = duels.filter((d) => d.capped).length / Math.max(1, duels.length);
    if (cappedShare > 0.005) misses.push(`action-capped duels ${(100 * cappedShare).toFixed(2)}% (8.4: <= 0.5%)`);
    // Self-play cost (K21): actions per duel and ms per decision.
    const actionsPerDuel = scored.reduce((x, d) => x + d.actions, 0) / Math.max(1, scored.length);
    if (actionsPerDuel > 130) misses.push(`self-play actions per duel ${actionsPerDuel.toFixed(1)} (8.4: <= 130)`);
    const msAll = scored.flatMap((d) => d.ms);
    const msPerDecision = msAll.reduce((a, b) => a + b, 0) / Math.max(1, msAll.length);
    if (msPerDecision > 4) misses.push(`ms per decision ${msPerDecision.toFixed(2)} (8.4: <= 4)`);
    const proxies = duels.flatMap((d) => (d.proxy ? [d.proxy] : []));
    if (proxies.length > 0) {
      // 8.4: AI-proxy wakes under Light sleep (R-A3a applies above 1.0), enemy-ability wakes, and
      // the order sheets of 8.4's row (the AI-proxy count, p90 <= 1).
      const t = proxyTotals(proxies);
      expect(t.wakesPerRound).toBeLessThanOrEqual(1.0);
      expect(t.abilityWakesPerRound).toBeLessThanOrEqual(0.15);
      expect(t.sheetsPerDuel).toBeLessThanOrEqual(0.3);
      const perDuel = proxies.map((x) => x.orderSheets).sort((a, b) => a - b);
      const p90 = perDuel[Math.min(perDuel.length - 1, Math.floor(perDuel.length * 0.9))] ?? 0;
      if (p90 > 1) misses.push(`AI-proxy order sheets p90 ${p90} (8.4: <= 1)`);
      const ruo = duels.filter((d) => d.proxy && d.opp === 'old_ruo').map((d) => d.proxy!);
      const ruoStakes = ruo.reduce((x, r) => x + r.stakePrompts, 0) / Math.max(1, ruo.length);
      if (ruoStakes > 0.5) misses.push(`Stake prompts per duel against Old Ruo ${ruoStakes.toFixed(2)} (8.4: <= 0.5)`);
    }
    // The player seat's order sheets over every run duel are reported beside the AI-proxy count
    // (K20): with R-G8 (b) as it stands they run above 0.3 (docs/BALANCE.md); widening R-G8 (b)
    // is an engine change (WP-14), so this line informs and never fails the sim.
    const sheets = scored.reduce((x, d) => x + d.metrics.choices.player.order, 0) / Math.max(1, scored.length);
    process.stdout.write(`\nplayer-seat order sheets over every run duel (K20, reported; 8.4's row is the AI-proxy count): ${sheets.toFixed(2)} per duel\n`);
    const pairs = PLANS.filter((p) => !p.mono).map((p) => summary.plans[p.id].runWin);
    const pairAvg = pairs.reduce((a, b) => a + b, 0) / Math.max(1, pairs.length);
    // 8.3 (WP-07): the default quick sim's pair-average run win against 22–50%.
    if (QUICK && !process.env.BAL_SEEDS && !process.env.BAL_PLANS && UNLOCKS === 'all' && PLAYER_STYLE === 'midrange') {
      if (pairAvg < 0.22 || pairAvg > 0.5) quickMisses.push(`pair-average run win ${pctT(pairAvg)} (quick band 22-50%)`);
    }
    if (fullSim) {
      // 8.4's balance rows, on the full sim.
      if (pairAvg < 0.3 || pairAvg > 0.45) misses.push(`pair-average run win ${pctT(pairAvg)} (8.4: 30-45%)`);
      for (const el of ELEMENTS) {
        const d = summary.elements[el].pairRunWin - pairAvg;
        if (Math.abs(d) > 0.06) misses.push(`element spread: ${el} ${d >= 0 ? '+' : ''}${(100 * d).toFixed(1)} pp (8.4: within 6)`);
      }
      const worst = Math.min(...pairs);
      if (worst < pairAvg / 2) misses.push(`worst pair ${pctT(worst)} (8.4: >= half the mean, ${pctT(pairAvg / 2)})`);
      const elite1 = summary.overall.slot[3];
      if (!(elite1 >= 0.45)) misses.push(`first elite ${pctT(elite1)} (8.4: >= 45%)`);
      const MIN_N = 60;
      const top = Object.entries(summary.cards).filter(([, c]) => c.n >= MIN_N).sort((a, b) => b[1].lift - a[1].lift)[0];
      if (top && top[1].lift > 0.2) misses.push(`card lift ${top[0]} +${(100 * top[1].lift).toFixed(1)} pp (8.4: <= +20)`);
    }
    const judged = fullSim && process.env.BAL_STRICT !== '0';
    if (misses.length > 0)
      process.stdout.write(`\n8.4 targets missed${judged ? '' : ' (reported only: 8.4 is judged on the default full sim)'}:\n  ${misses.join('\n  ')}\n`);
    if (quickMisses.length > 0) process.stdout.write(`\nquick sim band missed:\n  ${quickMisses.join('\n  ')}\n`);
    if (judged) expect(misses).toEqual([]);
    if (process.env.BAL_STRICT !== '0') expect(quickMisses).toEqual([]);
  }, TIMEOUT_MS);
});
