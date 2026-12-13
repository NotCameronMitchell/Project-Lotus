/**
 * Board evaluation for the opponent AI: a single number scoring a DuelState
 * from one side's point of view (higher = better for `me`).
 *
 * Terms: non-linear life totals, lasting spirit value (stats, keywords,
 * abilities; "this turn" buffs ignored), shrines, cards in hand, and the
 * threat of the next attack (the opponent's crack-back on my turn, my own
 * follow-up attack on theirs). Style weights tune the balance.
 */
import { getCardDef, getSpiritViews, opponentOf } from '../engine';
import type { AiStyle, CardDef, DuelState, Effect, Keyword, PlayerId, SpiritInPlay, SpiritView } from '../engine';

export interface Weights {
  /** Weight of my own life score. */
  myLife: number;
  /** Weight of the opponent's life score (aggro: high). */
  oppLife: number;
  /** Weight of spirits on the battlefield. */
  board: number;
  /** Weight of cards in hand. */
  cards: number;
  /** How much the opponent's guaranteed next-turn damage worries me (fraction of the life loss). */
  crack: number;
  /** How much my guaranteed next-turn damage is worth while it's the opponent's turn. */
  press: number;
  /** Bonus per energy spent this turn (tempo). */
  tempo: number;
  /** Blocks: trade when attacker value >= blocker value * tradeFactor. */
  tradeFactor: number;
}

export const STYLE_WEIGHTS: Record<AiStyle, Weights> = {
  aggro: { myLife: 0.8, oppLife: 1.35, board: 0.95, cards: 0.85, crack: 0.25, press: 0.35, tempo: 0.3, tradeFactor: 1.2 },
  midrange: { myLife: 1.0, oppLife: 1.0, board: 1.0, cards: 1.0, crack: 0.4, press: 0.3, tempo: 0.25, tradeFactor: 1.0 },
  control: { myLife: 1.15, oppLife: 0.8, board: 1.1, cards: 1.2, crack: 0.55, press: 0.2, tempo: 0.2, tradeFactor: 0.85 },
};

/** Evaluation context: whose perspective, which weights, which hand cards we may value by identity. */
export interface EvalCtx {
  me: PlayerId;
  style: AiStyle;
  w: Weights;
  /** Uids of cards that were in my hand when the decision started (others are unknown draws). */
  knownHand: ReadonlySet<string>;
}

export function makeCtx(state: DuelState, me: PlayerId, style: AiStyle): EvalCtx {
  return {
    me,
    style,
    w: STYLE_WEIGHTS[style] ?? STYLE_WEIGHTS.midrange,
    knownHand: new Set(state.players[me].hand.map((c) => c.uid)),
  };
}

export const WIN_SCORE = 100000;
/** Value of a card in hand whose identity we don't know (opponent's hand, fresh draws). */
const GENERIC_CARD = 2.1;

// ---------------------------------------------------------------------------
// Life
// ---------------------------------------------------------------------------

/**
 * Non-linear life value: the marginal worth of a life point rises as life
 * gets low (0.45 above 14, 0.85 down to 8, 1.6 down to 4, 2.6 below that).
 */
const LIFE_STEPS: ReadonlyArray<readonly [number, number]> = [
  [4, 2.6],
  [8, 1.6],
  [14, 0.85],
];
export function lifeScore(life: number): number {
  if (life <= 0) return 3 * life;
  let v = 0;
  let prev = 0;
  for (const [cap, slope] of LIFE_STEPS) {
    if (life <= cap) return v + (life - prev) * slope;
    v += (cap - prev) * slope;
    prev = cap;
  }
  return v + (life - prev) * 0.45;
}

/**
 * The opponent's life from my side: damage is progress toward a kill, so the
 * curve is flatter (0.75 per point when high, 1.6 near death).
 */
const OPP_LIFE_STEPS: ReadonlyArray<readonly [number, number]> = [
  [4, 1.6],
  [8, 1.2],
  [14, 0.9],
];
export function oppLifeScore(life: number): number {
  if (life <= 0) return 2 * life;
  let v = 0;
  let prev = 0;
  for (const [cap, slope] of OPP_LIFE_STEPS) {
    if (life <= cap) return v + (life - prev) * slope;
    v += (cap - prev) * slope;
    prev = cap;
  }
  return v + (life - prev) * 0.75;
}

// ---------------------------------------------------------------------------
// Card / spirit value
// ---------------------------------------------------------------------------

export const totalCost = (def: CardDef): number => def.cost.generic + def.cost.pips.length;

interface BoardCounts {
  friendly: number;
  enemy: number;
}

/** Rough value of a list of effects (used for triggered abilities and hold values). */
export function effectsValue(effects: readonly Effect[], counts: BoardCounts): number {
  let v = 0;
  for (const e of effects) v += effectValue(e, counts);
  return v;
}

function selectorCount(to: string, counts: BoardCounts): number {
  switch (to) {
    case 'allFriendlySpirits':
      return Math.max(1, counts.friendly);
    case 'otherFriendlySpirits':
      return Math.max(1, counts.friendly - 1);
    case 'allEnemySpirits':
      return Math.max(1, counts.enemy);
    case 'allSpirits':
      return counts.enemy - counts.friendly;
    default:
      return 1;
  }
}

function effectValue(e: Effect, counts: BoardCounts): number {
  switch (e.kind) {
    case 'damage':
      if (e.to === 'you') return -0.9 * e.amount;
      if (e.to === 'self') return -0.5 * e.amount;
      if (e.to === 'opponent') return 1.0 * e.amount;
      if (e.to === 'allSpirits') return 0.6 * e.amount * (counts.enemy - counts.friendly);
      if (e.to === 'allEnemySpirits') return 1.2 * e.amount * Math.max(1, counts.enemy);
      return 1.1 * e.amount;
    case 'heal':
      return e.to === 'you' ? 0.6 * e.amount : 0.2 * e.amount;
    case 'draw':
      return 2.0 * e.amount;
    case 'discard':
      return 1.8 * e.amount;
    case 'buff': {
      const per = 1.3 * e.power + 0.75 * e.toughness;
      const n = selectorCount(e.to, counts);
      const sign = e.to === 'allEnemySpirits' || e.to === 'randomEnemySpirit' ? -1 : 1;
      return sign * per * n * (e.duration === 'permanent' ? 1 : 0.25);
    }
    case 'grantKeyword':
      return (e.duration === 'permanent' ? 0.8 : 0.2) * Math.abs(selectorCount(e.to, counts));
    case 'destroy':
      return e.to === 'allEnemySpirits' ? 4 * Math.max(1, counts.enemy) : 4;
    case 'bounce':
      return 2.5;
    case 'exhaust':
      return 0.5;
    case 'summon':
      return 2.0 * e.count;
    case 'drain':
      return 1.8 * e.amount;
    case 'loseLife':
      return -0.8 * e.amount;
    case 'rampShrine':
      return 1.5;
    case 'recall':
      return 1.8;
  }
}

/** Lasting value of a spirit body with the given (lasting) stats & keywords. */
export function spiritValue(def: CardDef, p: number, t: number, kws: readonly Keyword[], isToken: boolean, counts: BoardCounts): number {
  if (t <= 0) return 0;
  const has = (k: Keyword) => kws.includes(k);
  const rooted = has('rooted');
  let v = 0.8 + 1.3 * p + 0.75 * (Math.min(t, 5) + 0.5 * Math.max(0, t - 5));
  if (has('drift')) v += 0.3 + 0.6 * p;
  if (has('canopy')) v += 0.4;
  if (has('overgrow')) v += 0.25 * p;
  if (has('venom')) v += p > 0 ? 1.8 : 0.6;
  if (has('lifebond')) v += 0.5 * p;
  if (has('vigil') && !rooted) v += 0.35 * p;
  if (rooted) v -= 0.9 * p;
  if (def.abilities) {
    for (const ab of def.abilities) {
      if (ab.kind === 'anthem') {
        v += 0.6 * (ab.power + ab.toughness);
        continue;
      }
      switch (ab.on) {
        case 'dawn':
          v += 1.5 * effectsValue(ab.effects, counts);
          break;
        case 'fall':
          v += 0.6 * effectsValue(ab.effects, counts);
          break;
        case 'strike':
          if (p > 0 && !rooted) v += 0.5 * effectsValue(ab.effects, counts);
          break;
        case 'attack':
          if (!rooted) v += 0.4 * effectsValue(ab.effects, counts);
          break;
        case 'arrive':
          break;
      }
    }
  }
  if (isToken) v -= 0.3;
  return Math.max(0.2, v);
}

/** Lasting stats of a spirit (without "this turn" buffs/keywords). */
export function lasting(view: SpiritView, raw: SpiritInPlay): { p: number; t: number; kws: Keyword[] } {
  const p = Math.max(0, view.power - raw.tempPower);
  const t = view.toughness - raw.tempToughness;
  let kws = view.keywords;
  if (raw.tempKeywords.length > 0) {
    kws = [];
    for (const k of view.def.keywords ?? []) if (!kws.includes(k)) kws.push(k);
    for (const k of raw.permKeywords) if (!kws.includes(k)) kws.push(k);
  }
  return { p, t, kws };
}

/** Value of keeping a card in hand (an estimate of what it will do later). */
export function holdValue(def: CardDef): number {
  const c = totalCost(def);
  if (def.type === 'shrine') return 1.0;
  if (def.type === 'spirit') return 1.4 + 0.3 * c;
  // Rites: removal is worth saving for a real target.
  let premium = 0;
  const hitsSpirits = def.target ? def.target.kinds.includes('spirit') && def.target.side !== 'friendly' : false;
  for (const e of def.effects ?? []) {
    if (e.kind === 'destroy') premium = Math.max(premium, e.to === 'target' ? (hitsSpirits ? 2.5 : 0) : 3);
    else if (e.kind === 'damage' && e.to === 'target' && hitsSpirits) premium = Math.max(premium, Math.min(2.5, 0.5 * e.amount));
    else if (e.kind === 'damage' && e.to === 'allEnemySpirits') premium = Math.max(premium, 2.5);
    else if (e.kind === 'bounce' && e.to === 'target' && hitsSpirits) premium = Math.max(premium, 1.0);
  }
  return 1.0 + 0.3 * c + premium;
}

function shrineScore(n: number): number {
  // Marginal value of the i-th shrine: early shrines matter most.
  let v = 0;
  for (let i = 0; i < n; i++) v += i < 4 ? 2.4 : i < 6 ? 1.8 : i < 8 ? 1.0 : 0.4;
  return v;
}

// ---------------------------------------------------------------------------
// Guaranteed damage (each blocker stops one attacker; Drift needs Drift/Canopy)
// ---------------------------------------------------------------------------

export interface AttackerInfo {
  p: number;
  drift: boolean;
  overgrow: boolean;
}

export interface BlockerInfo {
  /** Can block Drift attackers. */
  air: boolean;
  t: number;
}

/**
 * Minimum damage the attackers deal if the defender blocks optimally to
 * prevent damage (chump blocks allowed). Exact for the Drift/Canopy rule.
 */
export function guaranteedDamage(attackers: readonly AttackerInfo[], blockers: readonly BlockerInfo[]): number {
  let total = 0;
  if (attackers.length === 0) return 0;
  let maxT = 0;
  let air = 0;
  for (const b of blockers) {
    if (b.t > maxT) maxT = b.t;
    if (b.air) air++;
  }
  const ground = blockers.length - air;
  const normal: number[] = [];
  const drift: number[] = [];
  for (const a of attackers) {
    total += a.p;
    const prevented = a.overgrow ? Math.min(a.p, maxT) : a.p;
    (a.drift ? drift : normal).push(prevented);
  }
  if (blockers.length === 0) return total;
  normal.sort((x, y) => y - x);
  drift.sort((x, y) => y - x);
  const pre = (arr: number[], k: number): number => {
    let s = 0;
    for (let i = 0; i < k && i < arr.length; i++) s += arr[i];
    return s;
  };
  let best = 0;
  for (let d = 0; d <= Math.min(air, drift.length); d++) {
    const blocked = pre(drift, d) + pre(normal, ground + air - d);
    if (blocked > best) best = blocked;
  }
  return Math.max(0, total - best);
}

// ---------------------------------------------------------------------------
// Evaluation
// ---------------------------------------------------------------------------

interface SideSummary {
  board: number;
  /** Next-turn attackers (lasting stats, not Rooted). */
  attackers: AttackerInfo[];
  /** Currently ready potential blockers. */
  readyBlockers: BlockerInfo[];
}

function summarize(state: DuelState, p: PlayerId): SideSummary {
  const views = getSpiritViews(state, p);
  const raws = state.players[p].spirits;
  const counts: BoardCounts = { friendly: raws.length, enemy: state.players[opponentOf(p)].spirits.length };
  const out: SideSummary = { board: 0, attackers: [], readyBlockers: [] };
  for (let i = 0; i < views.length; i++) {
    const v = views[i];
    const raw = raws[i];
    const l = lasting(v, raw);
    if (l.t <= 0) continue;
    out.board += spiritValue(v.def, l.p, l.t, l.kws, raw.isToken, counts);
    const rooted = l.kws.includes('rooted');
    if (!rooted && l.p > 0) out.attackers.push({ p: l.p, drift: l.kws.includes('drift'), overgrow: l.kws.includes('overgrow') });
    if (!raw.exhausted) out.readyBlockers.push({ air: l.kws.includes('drift') || l.kws.includes('canopy'), t: l.t });
  }
  return out;
}

/** Score `state` from ctx.me's perspective. Higher is better. */
export function evaluate(state: DuelState, ctx: EvalCtx): number {
  const me = ctx.me;
  if (state.phase === 'ended') return state.winner === me ? WIN_SCORE - state.turn : -WIN_SCORE + state.turn;
  const w = ctx.w;
  const opp = opponentOf(me);
  const mine = state.players[me];
  const theirs = state.players[opp];

  let v = w.myLife * lifeScore(mine.life) - w.oppLife * oppLifeScore(theirs.life);

  const ms = summarize(state, me);
  const os = summarize(state, opp);
  v += w.board * (ms.board - os.board);
  v += shrineScore(mine.shrines.length) - shrineScore(theirs.shrines.length);

  let hand = 0;
  for (const c of mine.hand) hand += ctx.knownHand.has(c.uid) ? holdValue(getCardDef(c.defId)) : GENERIC_CARD;
  v += w.cards * (hand - theirs.hand.length * GENERIC_CARD);

  // Wilting looms when the deck runs out.
  if (mine.deck.length < 3) v -= (3 - mine.deck.length) * 0.8;
  if (theirs.deck.length < 3) v += (3 - theirs.deck.length) * 0.8;

  if (state.active === me) {
    // The opponent attacks next: my exhausted spirits can't block. With cards in
    // hand they may add a hasty attacker (or burn), so assume one hidden attacker.
    let atk = os.attackers;
    if (theirs.hand.length > 0 && theirs.shrines.length >= 2) {
      atk = atk.concat([{ p: Math.min(3, 1 + (theirs.shrines.length >> 1)), drift: false, overgrow: false }]);
    }
    const dmg = guaranteedDamage(atk, ms.readyBlockers);
    if (dmg > 0) {
      v -= w.crack * w.myLife * (lifeScore(mine.life) - lifeScore(mine.life - dmg));
      if (dmg >= mine.life) v -= 30 * w.myLife;
    }
  } else {
    // I attack next: their exhausted spirits stay exhausted through my turn.
    const dmg = guaranteedDamage(ms.attackers, os.readyBlockers);
    if (dmg > 0) {
      v += w.press * w.oppLife * (oppLifeScore(theirs.life) - oppLifeScore(theirs.life - dmg));
      if (dmg >= theirs.life) v += 15 * w.oppLife;
    }
  }
  return v;
}

/** Number of ready shrines (energy available now). */
export function readyEnergy(state: DuelState, p: PlayerId): number {
  let n = 0;
  for (const s of state.players[p].shrines) if (!s.exhausted) n++;
  return n;
}
