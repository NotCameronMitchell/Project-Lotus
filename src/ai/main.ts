/**
 * Main-phase decisions: which shrine to play and which card (and target) to cast, or which
 * Spur to use (v0.3: main phases are free steps where Spurs can be used too, plan 4.1).
 */
import { canPayCost, ELEMENTS, findSpirit, findTalisman, getCardDef, getLegalActions, getPlayableShrines, getSpiritView, isWindsown, sourceElements } from '../engine';
import type { Action, CardDef, Cost, DuelState, Effect, Element, PlayerId, TargetRef } from '../engine';
import { hasPotentialAttacker, planAttackFromMain } from './combat';
import { evaluate, holdValue, totalCost, type EvalCtx } from './eval';
import { HOLD_BIAS, type Limits } from './limits';
import { Budget, sim } from './sim';

// ---------------------------------------------------------------------------
// Shrines
// ---------------------------------------------------------------------------

/** Can these energy sources (each a list of elements it may produce) pay `cost`? */
export function canPayWith(sources: readonly (readonly Element[])[], cost: Cost): boolean {
  const total = cost.generic + cost.pips.length;
  if (total === 0) return true;
  if (sources.length < total) return false;
  const used = new Array<boolean>(sources.length).fill(false);
  const left: Element[] = [];
  for (const e of cost.pips) {
    let found = -1;
    for (let i = 0; i < sources.length; i++) {
      if (!used[i] && sources[i].length === 1 && sources[i][0] === e) {
        found = i;
        break;
      }
    }
    if (found >= 0) used[found] = true;
    else left.push(e);
  }
  const multi: number[] = [];
  for (let i = 0; i < sources.length; i++) if (!used[i] && sources[i].length >= 2) multi.push(i);
  const assign = (k: number): boolean => {
    if (k === left.length) return true;
    for (const i of multi) {
      if (!used[i] && sources[i].includes(left[k])) {
        used[i] = true;
        if (assign(k + 1)) return true;
        used[i] = false;
      }
    }
    return false;
  };
  if (!assign(0)) return false;
  let free = 0;
  for (let i = 0; i < sources.length; i++) if (!used[i]) free++;
  return free >= cost.generic;
}

/** Largest total cost of a subset of `costs` payable together from `sources`. */
function bestSpend(sources: readonly (readonly Element[])[], costs: readonly Cost[]): number {
  const list = costs
    .filter((c) => c.generic + c.pips.length <= sources.length)
    .sort((a, b) => b.generic + b.pips.length - (a.generic + a.pips.length))
    .slice(0, 9);
  let best = 0;
  const dfs = (i: number, generic: number, pips: Element[], spent: number) => {
    if (spent > best) best = spent;
    if (i >= list.length || best >= sources.length) return;
    const c = list[i];
    const n = c.generic + c.pips.length;
    if (spent + n <= sources.length) {
      const np = pips.concat(c.pips);
      if (canPayWith(sources, { generic: generic + c.generic, pips: np })) dfs(i + 1, generic + c.generic, np, spent + n);
    }
    dfs(i + 1, generic, pips, spent);
  };
  dfs(0, 0, [], 0);
  return best;
}

/** Pick the shrine to play: the one that best enables casting this turn, then next turn. */
export function chooseShrine(state: DuelState, me: PlayerId): string | null {
  const uids = getPlayableShrines(state, me);
  if (uids.length === 0) return null;
  const ps = state.players[me];
  // Energy sources: shrines and energy talismans (all of them next turn), plus this turn's pool.
  const ready: Array<readonly Element[]> = [];
  const all: Array<readonly Element[]> = [];
  for (const s of ps.shrines) {
    const els = getCardDef(s.defId).elements;
    all.push(els);
    if (!s.exhausted) ready.push(els);
  }
  for (const t of ps.talismans) {
    const els = sourceElements(getCardDef(t.defId));
    if (els.length === 0) continue;
    all.push(els);
    if (!t.exhausted) ready.push(els);
  }
  for (const e of ps.pool) ready.push(e === 'any' ? ELEMENTS : [e]);
  const spells: CardDef[] = [];
  for (const c of ps.hand) {
    const d = getCardDef(c.defId);
    if (d.type !== 'shrine') spells.push(d);
  }
  const demand: Record<Element, number> = { bloom: 0, tide: 0, shade: 0, ember: 0, stone: 0 };
  for (const d of spells) for (const e of d.cost.pips) demand[e] += 1;
  for (const c of ps.deck) {
    const d = getCardDef(c.defId);
    if (d.type !== 'shrine') for (const e of d.cost.pips) demand[e] += 0.15;
  }
  // Sources we already have per element (to value fixing a missing colour).
  const have: Record<Element, number> = { bloom: 0, tide: 0, shade: 0, ember: 0, stone: 0 };
  for (const els of all) for (const e of els) have[e]++;

  const costs = spells.map((d) => d.cost);
  let bestUid: string | null = null;
  let bestScore = -Infinity;
  const seen = new Set<string>();
  for (const uid of uids) {
    const defId = ps.hand.find((c) => c.uid === uid)!.defId;
    if (seen.has(defId)) continue;
    seen.add(defId);
    const def = getCardDef(defId);
    const readyNow = def.entersExhausted ? ready : [...ready, def.elements];
    const allNext = [...all, def.elements];
    const now = bestSpend(readyNow, costs);
    let next = 0;
    for (const d of spells) if (canPayWith(allNext, d.cost)) next += 1 + 0.15 * totalCost(d);
    let colour = 0;
    for (const e of def.elements) colour = Math.max(colour, demand[e] / (1 + have[e]));
    const score = 4 * now + 2 * next + 0.6 * colour + 0.15 * (def.elements.length - 1);
    if (score > bestScore + 1e-9) {
      bestScore = score;
      bestUid = uid;
    }
  }
  return bestUid;
}

// ---------------------------------------------------------------------------
// Casting
// ---------------------------------------------------------------------------

/** Keywords whose grant mostly matters in this turn's combat. */
const COMBAT_GRANTS = new Set(['drift', 'rooted', 'phantom', 'dread', 'quickstrike', 'twinstrike', 'everlasting', 'swift', 'overgrow', 'venom']);

/**
 * Cards whose value mostly shows up in this turn's combat (tricks, exhausting
 * blockers, Swift, anthems; with a Riteflare or riteCast spirit in play, every rite).
 */
function combatRelevant(def: CardDef, riteBoost: boolean): boolean {
  if (def.type === 'spirit' || def.type === 'talisman') {
    if (def.keywords?.includes('swift')) return true;
    for (const ab of def.abilities ?? []) {
      if (ab.kind === 'anthem') return true;
      if (ab.kind === 'trigger' && ab.on === 'arrive' && ab.effects.some(effectIsCombat)) return true;
    }
    return false;
  }
  if (riteBoost && def.type === 'rite') return true;
  return (def.effects ?? []).some(effectIsCombat) || (def.effects ?? []).some((e) => e.kind === 'destroy' || e.kind === 'damage' || e.kind === 'bounce');
}

function effectIsCombat(e: Effect): boolean {
  if (e.kind === 'buff') return e.duration === 'turn' || e.to !== 'self';
  if (e.kind === 'grantKeyword') return e.duration === 'turn' || COMBAT_GRANTS.has(e.keyword);
  return e.kind === 'exhaust';
}

/** All effects a card produces when cast (rite effects, or a spirit's/talisman's arrival triggers). */
export function castEffects(def: CardDef): Effect[] {
  if (def.type === 'rite') return def.effects ?? [];
  const out: Effect[] = [];
  for (const ab of def.abilities ?? []) if (ab.kind === 'trigger' && ab.on === 'arrive') out.push(...ab.effects);
  return out;
}

/**
 * Casts that mostly enable other casts this turn: floating energy, and free
 * energy talismans (they enter ready). Always followed by a look-ahead cast.
 */
function enablesCasts(def: CardDef): boolean {
  if (def.type === 'talisman' && def.produces && def.produces.length > 0 && totalCost(def) === 0) return true;
  return castEffects(def).some((e) => e.kind === 'addEnergy');
}

const MIN_GAIN = 0.2;

/**
 * A Spur whose every effect lasts only this turn: a 'turn' buff (either sign) or a 'turn'
 * keyword grant. Such a Spur is worth only the fight it changes this turn, so it gets no
 * tempo credit for the energy it spends (WP-14, K1-01).
 */
export function tempOnlySpur(info: PlayInfo): boolean {
  return info.spur && info.effects.length > 0 && info.effects.every((e) => (e.kind === 'buff' || e.kind === 'grantKeyword') && e.duration === 'turn');
}

/** A temporary Spur that only helps (a pump or a protecting grant): it must win this turn's attack to be used in a main phase. */
function tempBoost(info: PlayInfo): boolean {
  return tempOnlySpur(info) && info.effects.every((e) => e.kind === 'grantKeyword' || (e.kind === 'buff' && e.power >= 0 && e.toughness >= 0));
}

/** The spirits a Spur action changes: its target and/or its own permanent (null: a wider selector). */
function spurSubjects(a: Action, info: PlayInfo): string[] | null {
  if (a.type !== 'spur') return null;
  const out: string[] = [];
  for (const e of info.effects) {
    const to = 'to' in e ? e.to : undefined;
    if (to === 'target') {
      if (a.target?.kind !== 'spirit') return null;
      out.push(a.target.uid);
    } else if (to === 'self') out.push(a.uid);
    else return null;
  }
  return out;
}

/**
 * A Spur that grants only keywords its subjects already have does nothing: never worth
 * a candidate (K1-01).
 */
function grantsNothingNew(state: DuelState, a: Action, info: PlayInfo): boolean {
  if (!info.spur || !info.effects.every((e) => e.kind === 'grantKeyword')) return false;
  const subjects = spurSubjects(a, info);
  if (!subjects) return false;
  for (const e of info.effects) {
    if (e.kind !== 'grantKeyword') return false;
    for (const uid of subjects) {
      if (!findSpirit(state, uid)) return false;
      if (!getSpiritView(state, uid).keywords.includes(e.keyword)) return false;
    }
  }
  return true;
}

/** The effects of a card that use its chosen target (rite effects, or a spirit's arrival trigger). */
function targetEffects(def: CardDef): Effect[] {
  return castEffects(def).filter((e) => 'to' in e && e.to === 'target');
}

export function isHarmful(e: Effect): boolean {
  switch (e.kind) {
    case 'damage':
    case 'destroy':
    case 'bounce':
    case 'exhaust':
      return true;
    case 'buff':
      return e.power + e.toughness < 0;
    default:
      return false;
  }
}

/**
 * Cheap pre-simulation ranking of a target (higher = try first): the target scorer of
 * `chooseCast`, for any list of effects that use the target (a card's, a Spur's or an
 * ability's). Harmful effects prefer enemy spirits they kill, helpful ones the biggest
 * friendly spirit; Everlasting shrugs off damage and destroy.
 */
export function rankTarget(state: DuelState, me: PlayerId, effs: readonly Effect[], t: TargetRef | undefined): number {
  if (!t) return 0;
  const harmful = effs.some(isHarmful);
  if (t.kind === 'player') return (t.player === me) === harmful ? -1000 : 1000;
  if (t.kind === 'bud') return 0;
  const v = getSpiritView(state, t.uid);
  const own = v.owner === me;
  let k = v.power + v.toughness + 0.5 * v.keywords.length;
  if (harmful) {
    if (own) k -= 100;
    // Everlasting spirits shrug off damage and destroy effects (bounce and exhaust still work).
    const ever = v.keywords.includes('everlasting');
    let dmg = 0;
    for (const e of effs) if (e.kind === 'damage') dmg += e.amount;
    const kills = !ever && (effs.some((e) => e.kind === 'destroy') || (dmg > 0 && v.toughness - v.damage <= dmg));
    if (kills) k += 50;
    if (ever && !effs.some((e) => e.kind === 'bounce' || e.kind === 'exhaust' || (e.kind === 'buff' && e.toughness < 0))) k -= 60;
  } else if (!own) {
    k -= 100;
  }
  return k;
}

/** A Spur's ability (the `index`-th ability of its permanent's card), or null. */
export function spurAbility(state: DuelState, uid: string, index: number): Extract<NonNullable<CardDef['abilities']>[number], { kind: 'spur' }> | null {
  const perm = findSpirit(state, uid) ?? findTalisman(state, uid);
  if (!perm) return null;
  const ab = getCardDef(perm.defId).abilities?.[index];
  return ab && ab.kind === 'spur' ? ab : null;
}

/** What a cast or Spur action plays: the card (or the Spur's card), its effects, and whether it is a Spur. */
export interface PlayInfo {
  def: CardDef;
  /** A rite's effects, a spirit's or talisman's arrival effects, or the Spur's effects. */
  effects: Effect[];
  spur: boolean;
  /** A Windsown card (never a Spur). */
  windsown: boolean;
}

export function playInfo(state: DuelState, me: PlayerId, a: Action): PlayInfo | null {
  if (a.type === 'cast') {
    const card = state.players[me].hand.find((c) => c.uid === a.uid);
    if (!card) return null;
    const def = getCardDef(card.defId);
    return { def, effects: castEffects(def), spur: false, windsown: isWindsown(def) };
  }
  if (a.type === 'spur') {
    const perm = findSpirit(state, a.uid) ?? findTalisman(state, a.uid);
    const ab = spurAbility(state, a.uid, a.index);
    if (!perm || !ab) return null;
    return { def: getCardDef(perm.defId), effects: ab.effects, spur: true, windsown: false };
  }
  return null;
}

/**
 * Legal casts and Spurs in the order to simulate them: copies of the same card (or the same
 * Spur on two copies of a card) are dropped (they have the same outcomes), each one's targets
 * are ranked most-promising first, and they are interleaved round-robin (every card's best
 * target, then every card's second target, ...). So on a crowded board a limited budget
 * still scores every card instead of only the first ones in hand.
 */
export function castOrder(state: DuelState, me: PlayerId): Action[] {
  const groups = new Map<string, Array<{ a: Action; rank: number }>>();
  const firstUid = new Map<string, string>();
  const hand = state.players[me].hand;
  for (const a of getLegalActions(state, me)) {
    let key: string;
    let effs: Effect[];
    let target: TargetRef | undefined;
    if (a.type === 'cast') {
      const card = hand.find((c) => c.uid === a.uid);
      if (!card) continue;
      key = card.defId;
      effs = targetEffects(getCardDef(card.defId));
      target = a.target;
    } else if (a.type === 'spur') {
      const perm = findSpirit(state, a.uid) ?? findTalisman(state, a.uid);
      const ab = spurAbility(state, a.uid, a.index);
      if (!perm || !ab) continue;
      key = `spur:${perm.defId}:${a.index}`;
      effs = ab.effects.filter((e) => 'to' in e && e.to === 'target');
      target = a.target;
    } else {
      continue;
    }
    const uid0 = firstUid.get(key);
    if (uid0 === undefined) firstUid.set(key, a.uid);
    else if (uid0 !== a.uid) continue;
    let g = groups.get(key);
    if (!g) groups.set(key, (g = []));
    g.push({ a, rank: rankTarget(state, me, effs, target) });
  }
  const lists = [...groups.values()].map((g) => g.sort((x, y) => y.rank - x.rank).map((x) => x.a));
  const out: Action[] = [];
  for (let r = 0; ; r++) {
    let any = false;
    for (const l of lists) {
      if (r < l.length) {
        out.push(l[r]);
        any = true;
      }
    }
    if (!any) break;
  }
  return out;
}

/**
 * Energy spent since `state` (the tempo term): ready energy sources that are now
 * exhausted, plus floating energy used up (energy added to the pool and left
 * unspent counts against it: it empties at end of turn).
 * v0.3 (plan 4.3): energy left up for a Windsown card in hand counts as used, so keeping
 * energy for an answer on the opponent's turn is never scored as wasted tempo.
 */
function energySpender(state: DuelState, me: PlayerId, ctx: EvalCtx): (s: DuelState) => number {
  const ps0 = state.players[me];
  const ready = new Set<string>();
  for (const x of ps0.shrines) if (!x.exhausted) ready.add(x.uid);
  for (const x of ps0.talismans) if (!x.exhausted) ready.add(x.uid);
  const pool0 = ps0.pool.length;
  const cap = ready.size + pool0;
  return (s) => {
    const ps = s.players[me];
    let n = pool0 - ps.pool.length;
    for (const x of ps.shrines) if (x.exhausted && ready.has(x.uid)) n++;
    for (const x of ps.talismans) if (x.exhausted && ready.has(x.uid)) n++;
    return Math.min(cap, n + heldForWindsown(s, me, ctx));
  };
}

/** The most energy a Windsown card in my (known) hand still castable in `s` needs: energy held for it. */
function heldForWindsown(s: DuelState, me: PlayerId, ctx: EvalCtx): number {
  let held = 0;
  for (const c of s.players[me].hand) {
    if (!ctx.knownHand.has(c.uid)) continue;
    const def = getCardDef(c.defId);
    if (!isWindsown(def)) continue;
    const n = totalCost(def);
    if (n > held && canPayCost(s, me, def.cost)) held = n;
  }
  return held;
}

/**
 * The best cast action for `me`, or null if nothing beats doing nothing.
 * Scores each legal cast (one per target) by simulating it, with a shallow
 * look-ahead for a follow-up cast, a tempo bonus for energy spent and (in
 * main 1) the change in the best attack it enables.
 */
export function chooseCast(state: DuelState, ctx: EvalCtx, budget: Budget, limits: Limits): Action | null {
  const me = ctx.me;
  const casts = castOrder(state, me);
  if (casts.length === 0) return null;
  const distinct = new Set(casts.map((a) => (a as { uid: string }).uid)).size;
  // Keep part of the budget for the look-ahead once every card has been scored once.
  const reserve = Math.max(30, Math.round(budget.limit * 0.35));
  const spent = energySpender(state, me, ctx);
  const score = (s: DuelState): number => evaluate(s, ctx) + ctx.w.tempo * spent(s);
  const base = score(state);

  interface Cand {
    action: Action;
    state: DuelState;
    s1: number;
    best: number;
    info: PlayInfo;
    /** A temporary helpful Spur (K1-01): used in main 1 only for an attack it improves. */
    boost: boolean;
    /** Whether that attack gain has been checked and passed. */
    boostOk: boolean;
  }
  // Temporary helpful Spurs are never worth it in main 2, or in main 1 without an attack (K1-01).
  const boostsAllowed = state.phase === 'main1';
  const spent0 = spent(state);
  const cands: Cand[] = [];
  for (let i = 0; i < casts.length; i++) {
    const a = casts[i];
    if (budget.exhausted) break;
    if (i >= distinct && budget.left <= reserve) break;
    const info = playInfo(state, me, a);
    if (!info) continue;
    const boost = tempBoost(info);
    if (boost && !boostsAllowed) continue;
    if (grantsNothingNew(state, a, info)) continue;
    const s = sim(state, a, budget);
    if (!s) continue;
    let v = score(s);
    // A Spur that lasts only this turn earns no tempo credit for its own energy (K1-01).
    if (tempOnlySpur(info)) v -= ctx.w.tempo * Math.max(0, spent(s) - spent0);
    cands.push({ action: a, state: s, s1: v, best: v, info, boost, boostOk: false });
  }
  if (cands.length === 0) return null;
  // Winning immediately beats everything.
  for (const c of cands) if (c.state.phase === 'ended' && c.state.winner === me) return c.action;

  // Shallow look-ahead: best follow-up cast from the top candidates, and always
  // after an energy card (floating energy is only worth the cast it enables).
  const order = cands.map((_, i) => i).sort((x, y) => cands[y].s1 - cands[x].s1 || x - y);
  const topK = order.slice(0, 6);
  const ahead = order.filter((i) => !cands[i].info.spur && enablesCasts(cands[i].info.def));
  for (const i of topK) if (!ahead.includes(i)) ahead.push(i);
  for (const i of ahead) {
    const c = cands[i];
    if (c.state.phase === 'ended') continue;
    const follow = castOrder(c.state, me);
    // The temporary Spur's own energy earns no tempo credit after a follow-up either.
    const noCredit = tempOnlySpur(c.info) ? ctx.w.tempo * Math.max(0, spent(c.state) - spent0) : 0;
    for (const b of follow) {
      if (budget.left < 20) break;
      const s2 = sim(c.state, b, budget);
      if (!s2) continue;
      const v = score(s2) - noCredit;
      if (v > c.best) c.best = v;
    }
  }

  // Main 1: account for how a cast changes the best attack this turn.
  if (state.phase === 'main1' && budget.left > 40) {
    const planOf = (s: DuelState): { gain: number; attackers: readonly string[] } => {
      if (!hasPotentialAttacker(s, me)) return { gain: 0, attackers: [] };
      const plan = planAttackFromMain(s, ctx, new Budget(6 * limits.gainEvals), limits.gainEvals, 1);
      budget.used += 3;
      return plan ? { gain: Math.max(0, plan.value - plan.baseline), attackers: plan.attackers } : { gain: 0, attackers: [] };
    };
    const rescore = new Set<number>(topK.slice(0, 2));
    // Riteflare and "whenever you cast a rite" spirits make every rite a combat trick.
    const riteBoost = state.players[me].spirits.some((x) => {
      const v = getSpiritView(state, x.uid);
      return v.keywords.includes('kindle') || (v.def.abilities ?? []).some((ab) => ab.kind === 'trigger' && ab.on === 'riteCast');
    });
    order.forEach((i) => {
      const info = cands[i].info;
      const relevant = info.spur ? info.effects.some((e) => effectIsCombat(e) || e.kind === 'damage' || e.kind === 'destroy') : combatRelevant(info.def, riteBoost);
      if (rescore.size < limits.rescore && relevant) rescore.add(i);
    });
    const anyAttacker = hasPotentialAttacker(state, me) || [...rescore].some((i) => hasPotentialAttacker(cands[i].state, me));
    if (anyAttacker) {
      const g0 = planOf(state).gain;
      for (const i of rescore) {
        if (budget.left < 25) break;
        const c = cands[i];
        if (c.state.phase === 'ended') continue;
        const { gain: g, attackers } = planOf(c.state);
        // Removal etc. already shows its value statically; only add the change in attack potential.
        c.best += Math.min(g - g0, 60);
        if (c.boost && g - g0 > MIN_GAIN) {
          // ...and a temporary pump or grant counts only when what it changes attacks (K1-01).
          const subjects = spurSubjects(c.action, c.info);
          c.boostOk = attackers.length > 0 && (subjects === null || subjects.some((u) => attackers.includes(u)));
        }
      }
    }
  }

  // Hold bias (plan 4.2): a Windsown card is cast in the main phase only if it beats holding
  // it by more than 15% of its value; otherwise it is kept for a window on the opponent's turn.
  const net = (c: Cand): number => c.best - (c.info.windsown ? HOLD_BIAS * holdValue(c.info.def) : 0);
  let best: Cand | null = null;
  for (const i of order) {
    const c = cands[i];
    // A temporary pump or grant whose attack gain was not shown is left for the AI's own
    // windows (Brink, the block step: respond.ts), where a real fight is on (K1-01).
    if (c.boost && !c.boostOk) continue;
    if (!best || net(c) > net(best) + 1e-9) best = c;
  }
  if (!best || net(best) <= base + MIN_GAIN) return null;
  return best.action;
}
