/**
 * Sim measurements (plan 4.5, 2.5, 8.4): per-duel counters for the self-play and run sims, the
 * AI-proxy wake pass, and the shared report lines. Used only by sims and tests, never by the
 * game. Measuring changes no outcome: the meter only reads states, events and decision traces
 * (the engine's `onSay` hook decides nothing, 2.3).
 */
import { applyAction, canBlock, findSpirit, findTalisman, getCardDef, isWindsown, whoMustAct } from '../engine';
import type { Action, AiStyle, ApplyOptions, BudItem, DuelState, PlayerId, ResumeStep, StopPolicy } from '../engine';
import { chooseAiActionTraced, type AiTrace } from './index';

const RESUME_STEPS: readonly ResumeStep[] = ['draw', 'blocks', 'damage2', 'main2', 'cleanup'];

/** One duel's counters (both seats unless named per side). Plain data: it crosses worker processes as JSON. */
export interface DuelMetrics {
  turns: number;
  /** Every engine action either seat sent (2.5): `pass` and choice answers included. */
  actions: number;
  passes: number;
  /** `orderTriggers`, `aim` and `stake` answers. */
  answers: number;
  windsownCasts: number;
  handsownCasts: number;
  /** Items nipped; of them, rites of total cost ≥ 4 and abilities (Nips that hit an ability). */
  nips: number;
  nipsBigRite: number;
  nipsAbility: number;
  /** Attackers that got blockers, and those that got ≥ 2 (Thickets). */
  blockedAttackers: number;
  thicketAttackers: number;
  spurs: number;
  /** Spurs by the source card's element (`colorless` for none). */
  spursByElement: Record<string, number>;
  /** Abilities that budded. */
  abilityItems: number;
  /** Ability items that got a say on top of the Bud (each item once). */
  abilityMoments: number;
  /** Trigger-only says (R-P11) by their `resume` step. */
  triggerSays: Record<ResumeStep, number>;
  /** Choice answers by seat and kind. */
  choices: Record<PlayerId, { order: number; aim: number; stake: number }>;
  /** Ability items in the largest batch, and the most abilities budded in one turn. */
  largestBatch: number;
  mostInTurn: number;
  /** Stake answers that paid / declined (both seats are AI in the sims). */
  stakesPaid: number;
  stakesDeclined: number;
  /** Abilities faded by the 200-per-turn valve (R-G12): must stay 0 with real cards. */
  faded: number;
  /** AI decisions, their sims (decision trace) and faults (fallbacks after an error or illegal choice). */
  decisions: number;
  sims: number;
  faults: number;
}

export function emptyMetrics(): DuelMetrics {
  return {
    turns: 0,
    actions: 0,
    passes: 0,
    answers: 0,
    windsownCasts: 0,
    handsownCasts: 0,
    nips: 0,
    nipsBigRite: 0,
    nipsAbility: 0,
    blockedAttackers: 0,
    thicketAttackers: 0,
    spurs: 0,
    spursByElement: {},
    abilityItems: 0,
    abilityMoments: 0,
    triggerSays: { draw: 0, blocks: 0, damage2: 0, main2: 0, cleanup: 0 },
    choices: { player: { order: 0, aim: 0, stake: 0 }, enemy: { order: 0, aim: 0, stake: 0 } },
    largestBatch: 0,
    mostInTurn: 0,
    stakesPaid: 0,
    stakesDeclined: 0,
    faded: 0,
    decisions: 0,
    sims: 0,
    faults: 0,
  };
}

/**
 * Counts one duel. Feed it every applied action (`record`) and pass `onSay` in the action's
 * ApplyOptions so says inside an action (ability moments, trigger-only says) are seen too.
 */
export class DuelMeter {
  readonly m: DuelMetrics = emptyMetrics();
  private readonly kinds = new Map<string, BudItem['source']['kind']>();
  private readonly cards = new Map<string, string>();
  private readonly batches = new Map<string, number>();
  private readonly perTurn = new Map<number, number>();
  private readonly moments = new Set<string>();
  private readonly says = new Set<string>();

  /** The engine's `onSay` hook: read-only, synchronous. */
  readonly onSay = (s: Readonly<DuelState>): void => {
    const top = s.bud[s.bud.length - 1];
    if (top && top.source.kind === 'trigger' && !this.moments.has(top.id)) {
      this.moments.add(top.id);
      this.m.abilityMoments++;
    }
    if (s.resume !== null) {
      const key = `${s.turn}|${s.phase}|${s.resume}`;
      if (!this.says.has(key)) {
        this.says.add(key);
        this.m.triggerSays[s.resume]++;
      }
    }
  };

  record(before: DuelState, who: PlayerId, a: Action, after: DuelState, trace?: AiTrace): void {
    const m = this.m;
    m.actions++;
    m.turns = after.turn;
    if (trace) {
      m.decisions++;
      m.sims += trace.sims;
      if (trace.fault) m.faults++;
    }
    switch (a.type) {
      case 'pass':
        m.passes++;
        break;
      case 'orderTriggers':
        m.answers++;
        m.choices[who].order++;
        break;
      case 'aim':
        m.answers++;
        m.choices[who].aim++;
        break;
      case 'stake':
        m.answers++;
        m.choices[who].stake++;
        if (a.pay) m.stakesPaid++;
        else m.stakesDeclined++;
        break;
      case 'spur': {
        m.spurs++;
        const perm = findSpirit(before, a.uid) ?? findTalisman(before, a.uid);
        const els = perm ? getCardDef(perm.defId).elements : [];
        for (const el of els.length > 0 ? els : ['colorless']) m.spursByElement[el] = (m.spursByElement[el] ?? 0) + 1;
        break;
      }
      case 'declareBlockers': {
        const per = new Map<string, number>();
        for (const att of Object.values(a.blocks)) per.set(att, (per.get(att) ?? 0) + 1);
        m.blockedAttackers += per.size;
        for (const n of per.values()) if (n >= 2) m.thicketAttackers++;
        break;
      }
      default:
        break;
    }
    let turn = before.turn;
    for (const ev of after.events) {
      switch (ev.type) {
        case 'turnStart':
          turn = ev.turn;
          break;
        case 'cast':
          if (isWindsown(getCardDef(ev.defId))) m.windsownCasts++;
          else m.handsownCasts++;
          break;
        case 'budAdded': {
          const item = ev.item;
          this.kinds.set(item.id, item.source.kind);
          if (item.source.kind === 'card') this.cards.set(item.id, item.source.card.defId);
          if (item.source.kind !== 'trigger') break;
          m.abilityItems++;
          const b = (this.batches.get(item.batch) ?? 0) + 1;
          this.batches.set(item.batch, b);
          if (b > m.largestBatch) m.largestBatch = b;
          const t = (this.perTurn.get(turn) ?? 0) + 1;
          this.perTurn.set(turn, t);
          if (t > m.mostInTurn) m.mostInTurn = t;
          break;
        }
        case 'nipped': {
          m.nips++;
          const kind = this.kinds.get(ev.id);
          if (kind === 'trigger') m.nipsAbility++;
          else if (kind === 'card') {
            const def = getCardDef(this.cards.get(ev.id) ?? ev.defId);
            if (def.type === 'rite' && def.cost.generic + def.cost.pips.length >= 4) m.nipsBigRite++;
          }
          break;
        }
        case 'triggerFaded':
          m.faded++;
          break;
        default:
          break;
      }
    }
  }
}

// ---------------------------------------------------------------------------
// The AI-proxy wake pass (plan 4.5)
// ---------------------------------------------------------------------------

/** Light sleep with no Slip in and no Till dawn: the stops the proxy pass plays the player seat with. */
export const LIGHT_SLEEP: StopPolicy = { wake: 'light', slipIn: false, tillDawn: false };

export interface ProxyMetrics {
  /** Rounds played (turns / 2). */
  rounds: number;
  /** Every stop for the player seat: says it holds (`priority === 'player'`) plus block steps with no legal block. */
  wakes: number;
  /** Of those: says with an enemy ability on top (R-A3's two ability rows). */
  abilityWakes: number;
  /** Of those: block steps entered with no legal block (only `blockStepWakes` put the player there). */
  blockWakes: number;
  /** Choices the player seat got (counted apart from wakes): order sheets, re-aims, Stake prompts. */
  orderSheets: number;
  aims: number;
  stakePrompts: number;
  capped: boolean;
}

/**
 * Replays a duel from `start` with real stops on the player seat (plan 4.5): the engine stops
 * for that seat exactly where `shouldWake`, `rakeStop` or `blockStepWakes` would stop a human,
 * ability moments included, and the AI then decides for it. Counts the stops. Separate from the
 * balance pass, so the balance numbers are unaffected.
 */
export function proxyPass(start: DuelState, styles: Record<PlayerId, AiStyle>, maxActions = 6000): ProxyMetrics {
  const out: ProxyMetrics = { rounds: 0, wakes: 0, abilityWakes: 0, blockWakes: 0, orderSheets: 0, aims: 0, stakePrompts: 0, capped: false };
  const opts: ApplyOptions = { stops: LIGHT_SLEEP };
  let s = start;
  let actions = 0;
  while (s.phase !== 'ended') {
    if (actions >= maxActions) {
      out.capped = true;
      break;
    }
    const who = whoMustAct(s);
    if (!who) break;
    s = applyAction(s, chooseAiActionTraced(s, who, styles[who]).action, opts);
    actions++;
    if (s.phase === 'ended') break;
    const choice = s.choices[0];
    if (choice) {
      if (choice.player === 'player') {
        if (choice.kind === 'order') out.orderSheets++;
        else if (choice.kind === 'aim') out.aims++;
        else out.stakePrompts++;
      }
      continue;
    }
    if (s.priority === 'player') {
      out.wakes++;
      const top = s.bud[s.bud.length - 1];
      if (top && top.source.kind === 'trigger' && top.controller === 'enemy') out.abilityWakes++;
    } else if (s.priority === null && s.phase === 'declareBlockers' && s.active === 'enemy' && !anyLegalBlock(s)) {
      out.wakes++;
      out.blockWakes++;
    }
  }
  out.rounds = s.turn / 2;
  return out;
}

function anyLegalBlock(s: DuelState): boolean {
  const atk = s.combat?.attackers ?? [];
  for (const b of s.players.player.spirits) for (const a of atk) if (canBlock(s, b.uid, a)) return true;
  return false;
}

// ---------------------------------------------------------------------------
// Report lines (both sims)
// ---------------------------------------------------------------------------

const avg = (xs: readonly number[]): number => (xs.length === 0 ? 0 : xs.reduce((a, b) => a + b, 0) / xs.length);
const pctOf = (n: number, d: number): string => (d === 0 ? '-' : `${((100 * n) / d).toFixed(1)}%`);
const at = (sorted: readonly number[], q: number): number => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * q))] ?? 0;

/** The round-2 and 4.5 report lines for a set of duels (capped duels already left out by the caller). */
export function metricsLines(ms: readonly DuelMetrics[], decisionMs?: readonly number[]): string[] {
  const n = Math.max(1, ms.length);
  const sum = (f: (m: DuelMetrics) => number): number => ms.reduce((x, m) => x + f(m), 0);
  const per = (f: (m: DuelMetrics) => number): string => (sum(f) / n).toFixed(2);
  const L: string[] = [];
  const acts = ms.map((m) => m.actions).sort((a, b) => a - b);
  L.push(
    `self-play actions/duel (2.5: every action, pass and choice answers included; target <= 130): avg ${avg(acts).toFixed(1)}, ` +
      `median ${at(acts, 0.5)}, p95 ${at(acts, 0.95)}, max ${acts.at(-1) ?? 0} | avg turns ${per((m) => m.turns)}`,
  );
  if (decisionMs && decisionMs.length > 0) {
    const t = decisionMs.slice().sort((a, b) => a - b);
    L.push(
      `ms per decision (target <= 4): avg ${avg(t).toFixed(2)}, median ${at(t, 0.5).toFixed(2)}, p95 ${at(t, 0.95).toFixed(2)}, p99 ${at(t, 0.99).toFixed(2)}, max ${(t.at(-1) ?? 0).toFixed(1)} | ` +
        `sims per decision ${(sum((m) => m.sims) / Math.max(1, sum((m) => m.decisions))).toFixed(1)}, AI faults ${sum((m) => m.faults)}`,
    );
  }
  L.push(
    `casts per duel: Windsown ${per((m) => m.windsownCasts)}, Handsown ${per((m) => m.handsownCasts)} | Nips per duel ${per((m) => m.nips)} ` +
      `(rites of cost >= 4: ${pctOf(sum((m) => m.nipsBigRite), sum((m) => m.nips))}, abilities: ${sum((m) => m.nipsAbility)} in all) | ` +
      `Thicket rate ${pctOf(sum((m) => m.thicketAttackers), sum((m) => m.blockedAttackers))} of blocked attackers`,
  );
  const els = new Set<string>();
  for (const m of ms) for (const k of Object.keys(m.spursByElement)) els.add(k);
  L.push(
    `Spurs per duel ${per((m) => m.spurs)}: ${[...els].sort().map((e) => `${e} ${per((m) => m.spursByElement[e] ?? 0)}`).join(', ') || 'none'}`,
  );
  L.push(
    `abilities per duel: items ${per((m) => m.abilityItems)}, moments ${per((m) => m.abilityMoments)} | trigger-only says per duel: ` +
      RESUME_STEPS.map((k) => `${k} ${per((m) => m.triggerSays[k])}`).join(', ') +
      ` | largest batch ${Math.max(0, ...ms.map((m) => m.largestBatch))}, most abilities in one turn ${Math.max(0, ...ms.map((m) => m.mostInTurn))}`,
  );
  const side = (p: PlayerId): string =>
    `order ${per((m) => m.choices[p].order)}, aim ${per((m) => m.choices[p].aim)}, stake ${per((m) => m.choices[p].stake)}`;
  const sheets = ms.map((m) => m.choices.player.order).sort((a, b) => a - b);
  L.push(
    `choices per duel: player seat ${side('player')}; enemy seat ${side('enemy')} | player-seat order sheets p90 ${at(sheets, 0.9)}, max ${sheets.at(-1) ?? 0} | ` +
      `Stake pay rate ${pctOf(sum((m) => m.stakesPaid), sum((m) => m.stakesPaid + m.stakesDeclined))} (${sum((m) => m.stakesPaid + m.stakesDeclined)} asked)`,
  );
  return L;
}

/**
 * Decision time by the row that decided (the decision trace), slowest first: where the time
 * goes, for WP-09's budget tuning. `rows` and `ms` are parallel.
 */
export function rowTimeLines(rows: readonly string[], ms: readonly number[]): string[] {
  const by = new Map<string, number[]>();
  rows.forEach((r, i) => {
    const l = by.get(r);
    if (l) l.push(ms[i]);
    else by.set(r, [ms[i]]);
  });
  const cells = [...by.entries()]
    .map(([r, l]) => {
      const t = l.slice().sort((a, b) => a - b);
      return { r, n: t.length, avg: avg(t), p95: at(t, 0.95), max: t.at(-1) ?? 0 };
    })
    .sort((a, b) => b.max - a.max)
    .map((c) => `${c.r} ${c.n}× avg ${c.avg.toFixed(2)} p95 ${c.p95.toFixed(1)} max ${c.max.toFixed(1)}`);
  return [`ms per decision by row (n, avg, p95, max): ${cells.join(' | ')}`];
}

/** The AI-proxy wake lines (plan 4.5, 8.4). */
export function proxyLines(ps: readonly ProxyMetrics[], label = 'all duels'): string[] {
  const done = ps.filter((p) => !p.capped);
  const rounds = done.reduce((x, p) => x + p.rounds, 0);
  const sum = (f: (p: ProxyMetrics) => number): number => done.reduce((x, p) => x + f(p), 0);
  const perRound = (f: (p: ProxyMetrics) => number): string => (rounds === 0 ? '-' : (sum(f) / rounds).toFixed(3));
  const perDuel = (f: (p: ProxyMetrics) => number): string => (sum(f) / Math.max(1, done.length)).toFixed(2);
  const sheets = done.map((p) => p.orderSheets).sort((a, b) => a - b);
  return [
    `AI-proxy pass (${label}; ${done.length} duels, ${rounds.toFixed(0)} rounds, Light sleep): wakes per round ${perRound((p) => p.wakes)} (target <= 1.0), ` +
      `of which enemy-ability wakes ${perRound((p) => p.abilityWakes)} (target <= 0.15) and empty block steps ${perRound((p) => p.blockWakes)} | ` +
      `per duel: order sheets ${perDuel((p) => p.orderSheets)} (p90 ${at(sheets, 0.9)}, target <= 0.3), re-aims ${perDuel((p) => p.aims)}, Stake prompts ${perDuel((p) => p.stakePrompts)}` +
      (ps.length > done.length ? ` | capped ${ps.length - done.length}` : ''),
  ];
}

/** Totals for gates: wakes per round, enemy-ability wakes per round and order sheets per duel. */
export function proxyTotals(ps: readonly ProxyMetrics[]): { wakesPerRound: number; abilityWakesPerRound: number; sheetsPerDuel: number } {
  const done = ps.filter((p) => !p.capped);
  const rounds = done.reduce((x, p) => x + p.rounds, 0) || 1;
  return {
    wakesPerRound: done.reduce((x, p) => x + p.wakes, 0) / rounds,
    abilityWakesPerRound: done.reduce((x, p) => x + p.abilityWakes, 0) / rounds,
    sheetsPerDuel: done.reduce((x, p) => x + p.orderSheets, 0) / Math.max(1, done.length),
  };
}

/** Duels at least this long count toward the long tail (P6b review: 50 and 70 turns, against TURN_CAP 80). */
export const LONG_DUEL_TURNS = [50, 70] as const;

export interface TurnSpread {
  n: number;
  avg: number;
  p50: number;
  p90: number;
  p95: number;
  p99: number;
  max: number;
  /** Share of duels with at least 50 / 70 turns (LONG_DUEL_TURNS). */
  atLeast50: number;
  atLeast70: number;
}

/**
 * The spread of duel lengths in turns (both sims; P6b review). The average alone hid a tail
 * of 50-80-turn duels that the 40-card decks brought, some ending at the turn-80 cap (R-T7).
 * Percentiles are nearest-rank on the sorted list (index floor(n × q)), as the sims' other ones.
 */
export function turnSpread(turns: readonly number[]): TurnSpread {
  const t = [...turns].sort((a, b) => a - b);
  const n = t.length;
  const at = (q: number): number => (n ? t[Math.min(n - 1, Math.floor(n * q))] : 0);
  const share = (k: number): number => (n ? t.filter((x) => x >= k).length / n : 0);
  return {
    n,
    avg: n ? t.reduce((a, b) => a + b, 0) / n : 0,
    p50: at(0.5),
    p90: at(0.9),
    p95: at(0.95),
    p99: at(0.99),
    max: n ? t[n - 1] : 0,
    atLeast50: share(LONG_DUEL_TURNS[0]),
    atLeast70: share(LONG_DUEL_TURNS[1]),
  };
}

/** One report line for `turnSpread`. */
export function turnSpreadLine(label: string, x: TurnSpread): string {
  const p = (v: number) => `${(100 * v).toFixed(1)}%`;
  return (
    `${label}: avg ${x.avg.toFixed(2)}, p50 ${x.p50}, p90 ${x.p90}, p95 ${x.p95}, p99 ${x.p99}, max ${x.max} | ` +
    `>= ${LONG_DUEL_TURNS[0]} turns ${p(x.atLeast50)}, >= ${LONG_DUEL_TURNS[1]} turns ${p(x.atLeast70)} (${x.n} duels)`
  );
}
