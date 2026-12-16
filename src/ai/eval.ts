/**
 * Board evaluation for the opponent AI: a single number scoring a DuelState
 * from one side's point of view (higher = better for `me`).
 *
 * Terms: non-linear life totals, lasting spirit value (stats, keywords,
 * abilities; "this turn" buffs ignored), talismans, energy sources (shrines and
 * energy talismans), cards in hand, the threat of the next attack (the
 * opponent's crack-back on my turn, my own follow-up attack on theirs) and
 * queued extra turns (turns don't always alternate). Style weights tune the balance.
 *
 * v0.3 (plan 4.3): held options (castable Windsown cards kept for the opponent's turn),
 * Spurs valued on their permanents, the opponent's attack still to come on their own turn,
 * and a dev assertion that only quiet states are scored (4.1).
 */
import { canPayCost, getCardDef, getSpiritViews, getValidTargets, isWindsown, opponentOf } from '../engine';
import type {
  Ability,
  AiStyle,
  CardDef,
  DuelState,
  Effect,
  Keyword,
  PlayerId,
  PlayerState,
  SpiritInPlay,
  SpiritView,
  TriggerKind,
} from '../engine';
import { AGGRO_HELD_FACTOR, HELD_OPTION } from './limits';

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

export interface BoardCounts {
  friendly: number;
  enemy: number;
}

/**
 * Rough value of a list of effects (used for triggered abilities and hold values).
 * `onSpirit`: the source is a spirit (a sacrifice never takes it); false for talismans.
 */
export function effectsValue(effects: readonly Effect[], counts: BoardCounts, onSpirit = true): number {
  let v = 0;
  for (const e of effects) v += effectValue(e, counts, onSpirit);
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

function effectValue(e: Effect, counts: BoardCounts, onSpirit = true): number {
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
      if (e.to === 'allSpirits') return 2 * (counts.enemy - counts.friendly);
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
      return e.to === 'opponent' ? 1.0 * e.amount : -0.8 * e.amount;
    case 'rampShrine':
      return 1.5;
    case 'recall':
      return 1.8;
    case 'addEnergy':
      // Floating energy lasts only this turn; repeated (dawn) energy is worth more via the trigger weight.
      return 0.55 * e.amount;
    case 'extraTurn':
      return 4;
    case 'wheel':
      // Depends entirely on the hands and Fallen piles at the time: simulated when cast.
      return 0;
    case 'sacrifice':
      // A cost: one of my (other) spirits falls, tokens first. A spirit's own ability never
      // takes that spirit; a talisman's takes any of mine, and with none now, one still to come.
      // (A recurring talisman sacrifice is priced higher: it keeps eating my spirits.)
      if (!onSpirit) return -2.4 * Math.max(1, Math.min(e.count, counts.friendly));
      return -1.6 * Math.min(e.count, Math.max(0, counts.friendly - 1));
    case 'search':
      return 1.7;
    case 'nip':
      // Only on Windsown Nip rites (from v0.3's content on); their value is realised by simulation when cast.
      return 0;
  }
}

/**
 * How much a triggered ability's effects are worth on a permanent, by trigger kind
 * (a rough "expected number of times it fires", relative to one cast).
 * Arrival abilities are not counted: their value is realised (and simulated) on cast.
 */
const TRIGGER_WEIGHT: Record<TriggerKind, number> = {
  arrive: 0,
  dawn: 1.5,
  fall: 0.6,
  strike: 0.5,
  attack: 0.4,
  riteCast: 0.7,
  allyArrive: 0.7,
  allyFall: 0.5,
};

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
  if (has('quickstrike')) v += 0.3 + 0.45 * p;
  if (has('twinstrike')) v += 0.4 + 0.95 * p;
  if (has('ward')) v += 0.5 + 0.12 * (p + Math.min(t, 6));
  if (has('everlasting')) v += 1.0 + 0.35 * (p + Math.min(t, 6));
  if (has('phantom') && !rooted) v += 0.4 + 0.75 * p;
  if (has('dread') && !rooted && !has('phantom')) v += 0.2 + 0.3 * p;
  if (has('thorns')) v += 0.35 + 0.08 * Math.min(t, 6);
  if (has('kindle')) v += 0.6;
  if (has('perennial') && !isToken) v += 0.9 + 0.15 * (p + Math.min(t, 6));
  // Windsown (plan 4.3): it can arrive as a surprise blocker.
  if (has('windsown')) v += 0.4;
  if (rooted) v -= 0.9 * p;
  if (def.abilities) {
    for (const ab of def.abilities) {
      if (ab.kind === 'anthem') {
        v += 0.6 * (ab.power + ab.toughness);
        continue;
      }
      if (ab.kind === 'spur') {
        v += spurValue(ab, counts);
        continue;
      }
      if (ab.kind !== 'trigger') continue;
      if ((ab.on === 'strike' && (p <= 0 || rooted)) || (ab.on === 'attack' && rooted)) continue;
      const wt = TRIGGER_WEIGHT[ab.on];
      if (wt > 0) v += wt * effectsValue(ab.effects, counts);
    }
  }
  if (isToken) v -= 0.3;
  return Math.max(0.2, v);
}

/** Talismans never leave play, so their triggers fire more often than a spirit's. */
const TALISMAN_TRIGGER_BONUS = 1.6;

/**
 * Lasting value of a Spur on a permanent (plan 4.3): about half of what one use does, since it
 * can be used once a round and exhausts its card, less its energy and life cost. Never negative:
 * a Spur is never forced.
 */
export function spurValue(ab: Extract<Ability, { kind: 'spur' }>, counts: BoardCounts): number {
  const energy = ab.cost.generic + ab.cost.pips.length;
  return Math.max(0, 0.5 * effectsValue(ab.effects, counts) - 0.15 * energy - 0.2 * (ab.life ?? 0));
}

/**
 * Lasting value of a talisman on the battlefield (energy is counted separately,
 * as an energy source). Talismans never leave play, so their abilities keep paying.
 */
export function talismanValue(def: CardDef, counts: BoardCounts): number {
  let v = def.produces && def.produces.length > 0 ? 0.2 : 0.5;
  for (const ab of def.abilities ?? []) {
    if (ab.kind === 'anthem') {
      // The current boost already shows in my spirits' stats; this is the value for spirits to come.
      v += 0.6 * (ab.power + ab.toughness) + 0.25 * (ab.power + ab.toughness) * Math.min(4, counts.friendly);
      continue;
    }
    if (ab.kind === 'spur') {
      // Talismans never leave play and never block, so their Spurs are a little more reliable.
      v += 1.2 * spurValue(ab, counts);
      continue;
    }
    if (ab.kind !== 'trigger') continue;
    const wt = TRIGGER_WEIGHT[ab.on];
    if (wt > 0) v += TALISMAN_TRIGGER_BONUS * wt * effectsValue(ab.effects, counts, false);
  }
  // A talisman that keeps sacrificing my spirits can be worth less than nothing.
  const costly = (def.abilities ?? []).some((ab) => ab.kind === 'trigger' && ab.effects.some((e) => e.kind === 'sacrifice'));
  return costly ? v : Math.max(0.2, v);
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
  // Talismans: a permanent engine is worth casting whenever energy is spare (holding it forever is worth nothing).
  if (def.type === 'talisman') return def.produces && def.produces.length > 0 ? 1.2 + 0.25 * c : 0.5 + 0.15 * c;
  // Rites: removal is worth saving for a real target; an extra turn for a turn that uses it.
  let premium = 0;
  const hitsSpirits = def.target ? def.target.kinds.includes('spirit') && def.target.side !== 'friendly' : false;
  for (const e of def.effects ?? []) {
    if (e.kind === 'destroy') premium = Math.max(premium, e.to === 'target' ? (hitsSpirits ? 2.5 : 0) : 3);
    else if (e.kind === 'damage' && e.to === 'target' && hitsSpirits) premium = Math.max(premium, Math.min(2.5, 0.5 * e.amount));
    else if (e.kind === 'damage' && e.to === 'allEnemySpirits') premium = Math.max(premium, 2.5);
    else if (e.kind === 'bounce' && e.to === 'target' && hitsSpirits) premium = Math.max(premium, 1.0);
    else if (e.kind === 'extraTurn') premium = Math.max(premium, 2.0);
  }
  return 1.0 + 0.3 * c + premium;
}

function shrineScore(n: number): number {
  // Marginal value of the i-th energy source: early ones matter most.
  let v = 0;
  for (let i = 0; i < n; i++) v += i < 4 ? 2.4 : i < 6 ? 1.8 : i < 8 ? 1.0 : 0.4;
  return v;
}

/** Number of energy sources a player has (shrines plus energy-producing talismans). */
export function sourceCount(ps: PlayerState): number {
  let n = ps.shrines.length;
  for (const t of ps.talismans) {
    const d = getCardDef(t.defId);
    if (d.produces && d.produces.length > 0) n++;
  }
  return n;
}

// ---------------------------------------------------------------------------
// Guaranteed damage (each blocker stops one attacker; Drift needs Drift/Canopy,
// Phantom can't be blocked, Looming needs a blocker with at least its power)
// ---------------------------------------------------------------------------

export interface AttackerInfo {
  /** Damage it deals to the defending player if unblocked (Shears: twice its power). */
  p: number;
  drift: boolean;
  overgrow: boolean;
  /** Phantom: can't be blocked. */
  phantom?: boolean;
  /** Looming: the power a blocker needs (its own power); 0/undefined = no restriction. */
  dread?: number;
}

export interface BlockerInfo {
  /** Can block Drift attackers. */
  air: boolean;
  t: number;
  /** Current power (for Looming). */
  p?: number;
}

/**
 * Minimum damage the attackers deal if the defender blocks optimally to
 * prevent damage (chump blocks allowed). Exact for the Drift/Canopy rule and
 * Phantom; Looming attackers count as unblockable when no blocker is strong
 * enough, otherwise as ordinary attackers (an approximation).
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
    if (a.phantom) continue;
    if (a.dread && a.dread > 0) {
      let ok = false;
      for (const b of blockers) if ((b.p ?? 0) >= a.dread && (!a.drift || b.air)) ok = true;
      if (!ok) continue;
    }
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
  /** Spirits and talismans. */
  board: number;
  /** Energy sources (shrines and energy talismans). */
  sources: number;
  /** Next-turn attackers (lasting stats, not Rooted). */
  attackers: AttackerInfo[];
  /** Currently ready potential blockers. */
  readyBlockers: BlockerInfo[];
  /** Spirits that could attack right now (ready, not Rooted, not arrived this turn unless Swift), current stats. */
  readyAttackers: AttackerInfo[];
}

function summarize(state: DuelState, p: PlayerId): SideSummary {
  const views = getSpiritViews(state, p);
  const ps = state.players[p];
  const raws = ps.spirits;
  const counts: BoardCounts = { friendly: raws.length, enemy: state.players[opponentOf(p)].spirits.length };
  const out: SideSummary = { board: 0, sources: ps.shrines.length, attackers: [], readyBlockers: [], readyAttackers: [] };
  for (let i = 0; i < views.length; i++) {
    const v = views[i];
    const raw = raws[i];
    const l = lasting(v, raw);
    if (l.t <= 0) continue;
    out.board += spiritValue(v.def, l.p, l.t, l.kws, raw.isToken, counts);
    const rooted = l.kws.includes('rooted');
    if (!rooted && l.p > 0) {
      out.attackers.push({
        p: l.kws.includes('twinstrike') ? 2 * l.p : l.p,
        drift: l.kws.includes('drift'),
        overgrow: l.kws.includes('overgrow'),
        phantom: l.kws.includes('phantom'),
        dread: l.kws.includes('dread') ? l.p : 0,
      });
    }
    if (!raw.exhausted) out.readyBlockers.push({ air: l.kws.includes('drift') || l.kws.includes('canopy'), t: l.t, p: l.p });
    const kw = v.keywords;
    if (!raw.exhausted && v.power > 0 && !kw.includes('rooted') && (!raw.arrivedThisTurn || kw.includes('swift'))) {
      out.readyAttackers.push({
        p: kw.includes('twinstrike') ? 2 * v.power : v.power,
        drift: kw.includes('drift'),
        overgrow: kw.includes('overgrow'),
        phantom: kw.includes('phantom'),
        dread: kw.includes('dread') ? v.power : 0,
      });
    }
  }
  for (const t of ps.talismans) {
    const d = getCardDef(t.defId);
    if (d.produces && d.produces.length > 0) out.sources++;
    out.board += talismanValue(d, counts);
  }
  return out;
}

/** Draws from an empty deck until wilting kills: the k-th such draw costs `wiltCount + k` life. */
export function wiltDraws(life: number, wiltCount: number): number {
  let n = 0;
  let lost = 0;
  while (lost < life && n < 60) {
    n++;
    lost += wiltCount + n;
  }
  return n;
}

/** Dawn draws until wilting kills this side, the cards left in its deck included. */
export const wiltClock = (ps: PlayerState): number => ps.deck.length + wiltDraws(ps.life, ps.wiltCount);

/**
 * The wilt race (WP-14, K1-04), from `me`'s side, once either deck is empty: +1 if the
 * opponent wilts to death first, -1 if I do, 0 while both decks hold cards. The inactive
 * side draws next (the active side drew at its Dawn), so it loses a tie.
 */
export function wiltRace(state: DuelState, me: PlayerId): -1 | 0 | 1 {
  const mine = state.players[me];
  const theirs = state.players[opponentOf(me)];
  if (mine.deck.length > 0 && theirs.deck.length > 0) return 0;
  const cm = wiltClock(mine);
  const co = wiltClock(theirs);
  const iDrawFirst = state.active !== me;
  return (iDrawFirst ? cm <= co : cm < co) ? -1 : 1;
}

/**
 * Weight per life point in the wilt race: the side that wilts first can only win by damage,
 * so each point of the opponent's life costs it this much more; the side that wilts last only
 * needs to survive, so each point of its own life is worth this much more.
 */
export const RACE_WEIGHT = 2;

/** Weight of the attack an extra turn gives (it is certain to come, unlike a crack-back threat). */
const EXTRA_TURN_PRESS = 0.7;

/**
 * Value of the extra turn `side` has queued, from `side`'s point of view: its
 * spirits all ready again for an attack into the other side's currently ready
 * blockers, plus a draw, a shrine drop and refreshed energy for its hand.
 */
function extraTurnValue(w: Weights, side: SideSummary, other: SideSummary, ps: PlayerState, otherLife: number, lifeOf: (life: number) => number, lethal: number): number {
  let v = w.cards * GENERIC_CARD * 0.8 + 0.3 * Math.min(side.sources, 2 * ps.hand.length) + (ps.hand.length > 0 ? 0.4 : 0);
  const dmg = guaranteedDamage(side.attackers, other.readyBlockers);
  if (dmg > 0) {
    v += EXTRA_TURN_PRESS * (lifeOf(otherLife) - lifeOf(otherLife - dmg));
    if (dmg >= otherLife) v += lethal;
  }
  return v;
}

/**
 * A state `evaluate` may score (plan 4.1): the duel is over, or nothing is budding, no choice is
 * open and no trigger-only say is running. Simulations (`assumePass: 'both'`) always return one.
 */
export function scorable(state: DuelState): boolean {
  return state.phase === 'ended' || (state.bud.length === 0 && state.choices.length === 0 && state.resume === null);
}

/** Dev builds and tests check that only quiet states are scored (plan 4.1); production skips the check. */
const CHECK_QUIET = import.meta.env?.DEV ?? false;

/** Phases of a turn before its attack: on the opponent's turn, their attack is still to come. */
const BEFORE_ATTACK: ReadonlySet<DuelState['phase']> = new Set(['main1', 'rustle', 'declareAttackers']);

/** Score `state` from ctx.me's perspective. Higher is better. Only quiet states (dev assertion, plan 4.1). */
export function evaluate(state: DuelState, ctx: EvalCtx): number {
  if (CHECK_QUIET && !scorable(state)) throw new Error('evaluate: only quiet states are scored (plan 4.1)');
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
  v += shrineScore(ms.sources) - shrineScore(os.sources);

  let hand = 0;
  for (const c of mine.hand) hand += ctx.knownHand.has(c.uid) ? holdValue(getCardDef(c.defId)) : GENERIC_CARD;
  v += w.cards * (hand - theirs.hand.length * GENERIC_CARD);

  // Wilting looms when the deck runs out.
  if (mine.deck.length < 3) v -= (3 - mine.deck.length) * 0.8;
  if (theirs.deck.length < 3) v += (3 - theirs.deck.length) * 0.8;
  // ...and once a deck is empty, the wilt clocks decide who must press (K1-04).
  const race = wiltRace(state, me);
  if (race < 0) v -= RACE_WEIGHT * w.oppLife * Math.max(0, theirs.life);
  else if (race > 0) v += RACE_WEIGHT * w.myLife * Math.max(0, mine.life);

  const myLifeScaled = (life: number) => w.myLife * lifeScore(life);
  const oppLifeScaled = (life: number) => w.oppLife * oppLifeScore(life);
  if (state.active === me) {
    // An extra turn of mine comes before the opponent's crack-back.
    const extra = mine.extraTurns > 0;
    if (extra) v += extraTurnValue(w, ms, os, mine, theirs.life, oppLifeScaled, 15 * w.oppLife);
    // The opponent attacks next: my exhausted spirits can't block. With cards in
    // hand they may add a hasty attacker (or burn), so assume one hidden attacker.
    let atk = os.attackers;
    if (theirs.hand.length > 0 && os.sources >= 2) {
      atk = atk.concat([{ p: Math.min(3, 1 + (os.sources >> 1)), drift: false, overgrow: false }]);
    }
    const dmg = guaranteedDamage(atk, ms.readyBlockers);
    if (dmg > 0) {
      const f = extra ? 0.4 : 1;
      v -= f * w.crack * w.myLife * (lifeScore(mine.life) - lifeScore(mine.life - dmg));
      if (dmg >= mine.life) v -= f * 30 * w.myLife;
    }
  } else if (theirs.extraTurns > 0) {
    // The opponent goes again before I attack.
    v -= extraTurnValue(w, os, ms, theirs, mine.life, myLifeScaled, 30 * w.myLife);
  } else {
    // I attack next: their exhausted spirits stay exhausted through my turn.
    const dmg = guaranteedDamage(ms.attackers, os.readyBlockers);
    if (dmg > 0) {
      v += w.press * w.oppLife * (oppLifeScore(theirs.life) - oppLifeScore(theirs.life - dmg));
      if (dmg >= theirs.life) v += 15 * w.oppLife;
    }
  }
  if (state.active === opp) {
    // v0.3: answers on the opponent's turn (plan 4.2). Before their attack, it is still coming:
    // only their spirits that can attack now, into my ready blockers (a Spur or a cast that
    // exhausts my blocker now shows its cost). With cards and energy they may add one more.
    if (BEFORE_ATTACK.has(state.phase)) {
      let atk = os.readyAttackers;
      if (theirs.hand.length > 0 && os.sources >= 2) atk = atk.concat([{ p: Math.min(3, 1 + (os.sources >> 1)), drift: false, overgrow: false }]);
      const dmg = guaranteedDamage(atk, ms.readyBlockers);
      if (dmg > 0) {
        v -= w.crack * w.myLife * (lifeScore(mine.life) - lifeScore(mine.life - dmg));
        if (dmg >= mine.life) v -= 30 * w.myLife;
      }
    }
    v += heldOptions(state, ctx);
  }
  return v;
}

/**
 * Held options (plan 4.3): while it is the opponent's turn, each Windsown card I hold and could
 * cast is worth a share of its value (energy left up has value); a held card that would win
 * on its own (face damage ≥ their life) is worth a lot more. Nips need something to nip: they
 * count while affordable, and The Bell Left Unrung (Spurs and abilities only) only while the
 * opponent controls a card with an ability or a Spur. Only my own known hand is read.
 */
export function heldOptions(state: DuelState, ctx: EvalCtx): number {
  const me = ctx.me;
  const mine = state.players[me];
  if (mine.hand.length === 0) return 0;
  const opp = opponentOf(me);
  const oppLife = state.players[opp].life;
  let v = 0;
  let lethal = false;
  for (const c of mine.hand) {
    if (!ctx.knownHand.has(c.uid)) continue;
    const def = getCardDef(c.defId);
    if (!isWindsown(def) || !canPayCost(state, me, def.cost)) continue;
    if (def.type === 'rite' && def.target) {
      if (def.target.kinds.includes('bud')) {
        const abilitiesOnly = (def.target.budTypes ?? []).every((t) => t === 'spur' || t === 'trigger');
        if (abilitiesOnly && !controlsAbility(state, opp)) continue;
      } else if (getValidTargets(state, me, c.uid).length === 0) {
        continue;
      }
    }
    v += holdValue(def);
    if (faceDamage(def) >= oppLife) lethal = true;
  }
  return HELD_OPTION * (ctx.style === 'aggro' ? AGGRO_HELD_FACTOR : 1) * v + (lethal ? 15 * ctx.w.oppLife : 0);
}

/** Damage and life loss a card deals the opponent by itself (burn to the face, drains). */
export function faceDamage(def: CardDef): number {
  let n = 0;
  const toPlayer = def.target ? def.target.kinds.includes('player') && def.target.side !== 'friendly' : false;
  for (const e of def.effects ?? []) {
    if (e.kind === 'damage' && (e.to === 'opponent' || (e.to === 'target' && toPlayer))) n += e.amount;
    else if (e.kind === 'loseLife' && e.to === 'opponent') n += e.amount;
    else if (e.kind === 'drain') n += e.amount;
  }
  return n;
}

/** Does `p` control a card whose ability could bud, or a Spur (what The Bell Left Unrung can nip)? */
function controlsAbility(state: DuelState, p: PlayerId): boolean {
  const ps = state.players[p];
  for (const x of [...ps.spirits, ...ps.talismans]) {
    const d = getCardDef(x.defId);
    if ((d.abilities ?? []).some((ab) => ab.kind === 'trigger' || ab.kind === 'spur')) return true;
    if ((d.keywords ?? []).some((k) => k === 'kindle' || k === 'perennial' || k === 'thorns')) return true;
  }
  return false;
}

/** Number of ready energy sources (shrines and energy talismans) plus floating pool energy. */
export function readyEnergy(state: DuelState, p: PlayerId): number {
  const ps = state.players[p];
  let n = ps.pool.length;
  for (const s of ps.shrines) if (!s.exhausted) n++;
  for (const t of ps.talismans) {
    if (t.exhausted) continue;
    const d = getCardDef(t.defId);
    if (d.produces && d.produces.length > 0) n++;
  }
  return n;
}
