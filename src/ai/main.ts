/**
 * Main-phase decisions: which shrine to play and which card (and target) to cast.
 */
import { ELEMENTS, getCardDef, getLegalActions, getPlayableShrines, getSpiritView, sourceElements } from '../engine';
import type { Action, CardDef, Cost, DuelState, Effect, Element, PlayerId, TargetRef } from '../engine';
import { hasPotentialAttacker, planAttackFromMain } from './combat';
import { evaluate, totalCost, type EvalCtx } from './eval';
import type { Limits } from './limits';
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
function castEffects(def: CardDef): Effect[] {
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

/** The effects of a card that use its chosen target (rite effects, or a spirit's arrival trigger). */
function targetEffects(def: CardDef): Effect[] {
  return castEffects(def).filter((e) => 'to' in e && e.to === 'target');
}

function isHarmful(e: Effect): boolean {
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

/** Cheap pre-simulation ranking of a target (higher = try first). */
function targetRank(state: DuelState, me: PlayerId, def: CardDef, t: TargetRef | undefined): number {
  if (!t) return 0;
  const effs = targetEffects(def);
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

/**
 * Legal casts in the order to simulate them: copies of the same card are
 * dropped (they have the same outcomes), each card's targets are ranked
 * most-promising first, and cards are interleaved round-robin (every card's
 * best target, then every card's second target, ...). So on a crowded board a
 * limited budget still scores every card instead of only the first ones in hand.
 */
export function castOrder(state: DuelState, me: PlayerId): Action[] {
  const groups = new Map<string, Array<{ a: Action; rank: number }>>();
  const firstUid = new Map<string, string>();
  const hand = state.players[me].hand;
  for (const a of getLegalActions(state, me)) {
    if (a.type !== 'cast') continue;
    const card = hand.find((c) => c.uid === a.uid);
    if (!card) continue;
    const uid0 = firstUid.get(card.defId);
    if (uid0 === undefined) firstUid.set(card.defId, a.uid);
    else if (uid0 !== a.uid) continue;
    const def = getCardDef(card.defId);
    let g = groups.get(card.defId);
    if (!g) groups.set(card.defId, (g = []));
    g.push({ a, rank: targetRank(state, me, def, a.target) });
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
 */
function energySpender(state: DuelState, me: PlayerId): (s: DuelState) => number {
  const ps0 = state.players[me];
  const ready = new Set<string>();
  for (const x of ps0.shrines) if (!x.exhausted) ready.add(x.uid);
  for (const x of ps0.talismans) if (!x.exhausted) ready.add(x.uid);
  const pool0 = ps0.pool.length;
  return (s) => {
    const ps = s.players[me];
    let n = pool0 - ps.pool.length;
    for (const x of ps.shrines) if (x.exhausted && ready.has(x.uid)) n++;
    for (const x of ps.talismans) if (x.exhausted && ready.has(x.uid)) n++;
    return n;
  };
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
  const spent = energySpender(state, me);
  const score = (s: DuelState): number => evaluate(s, ctx) + ctx.w.tempo * spent(s);
  const base = score(state);

  interface Cand {
    action: Action;
    state: DuelState;
    s1: number;
    best: number;
    def: CardDef;
  }
  const cands: Cand[] = [];
  for (let i = 0; i < casts.length; i++) {
    const a = casts[i];
    if (budget.exhausted) break;
    if (i >= distinct && budget.left <= reserve) break;
    const s = sim(state, a, budget);
    if (!s) continue;
    const uid = (a as { uid: string }).uid;
    const def = getCardDef(state.players[me].hand.find((c) => c.uid === uid)!.defId);
    const v = score(s);
    cands.push({ action: a, state: s, s1: v, best: v, def });
  }
  if (cands.length === 0) return null;
  // Winning immediately beats everything.
  for (const c of cands) if (c.state.phase === 'ended' && c.state.winner === me) return c.action;

  // Shallow look-ahead: best follow-up cast from the top candidates, and always
  // after an energy card (floating energy is only worth the cast it enables).
  const order = cands.map((_, i) => i).sort((x, y) => cands[y].s1 - cands[x].s1 || x - y);
  const topK = order.slice(0, 6);
  const ahead = order.filter((i) => enablesCasts(cands[i].def));
  for (const i of topK) if (!ahead.includes(i)) ahead.push(i);
  for (const i of ahead) {
    const c = cands[i];
    if (c.state.phase === 'ended') continue;
    const follow = castOrder(c.state, me);
    for (const b of follow) {
      if (budget.left < 20) break;
      const s2 = sim(c.state, b, budget);
      if (!s2) continue;
      const v = score(s2);
      if (v > c.best) c.best = v;
    }
  }

  // Main 1: account for how a cast changes the best attack this turn.
  if (state.phase === 'main1' && budget.left > 40) {
    const gainOf = (s: DuelState): number => {
      if (!hasPotentialAttacker(s, me)) return 0;
      const plan = planAttackFromMain(s, ctx, new Budget(6 * limits.gainEvals), limits.gainEvals, 1);
      budget.used += 3;
      return plan ? Math.max(0, plan.value - plan.baseline) : 0;
    };
    const rescore = new Set<number>(topK.slice(0, 2));
    // Riteflare and "whenever you cast a rite" spirits make every rite a combat trick.
    const riteBoost = state.players[me].spirits.some((x) => {
      const v = getSpiritView(state, x.uid);
      return v.keywords.includes('kindle') || (v.def.abilities ?? []).some((ab) => ab.kind === 'trigger' && ab.on === 'riteCast');
    });
    order.forEach((i) => {
      if (rescore.size < limits.rescore && combatRelevant(cands[i].def, riteBoost)) rescore.add(i);
    });
    const anyAttacker = hasPotentialAttacker(state, me) || [...rescore].some((i) => hasPotentialAttacker(cands[i].state, me));
    if (anyAttacker) {
      const g0 = gainOf(state);
      for (const i of rescore) {
        if (budget.left < 25) break;
        const c = cands[i];
        if (c.state.phase === 'ended') continue;
        const g = gainOf(c.state);
        // Removal etc. already shows its value statically; only add the change in attack potential.
        c.best += Math.min(g - g0, 60);
      }
    }
  }

  let best: Cand | null = null;
  for (const i of order) {
    const c = cands[i];
    if (!best || c.best > best.best + 1e-9) best = c;
  }
  if (!best || best.best <= base + MIN_GAIN) return null;
  return best.action;
}
