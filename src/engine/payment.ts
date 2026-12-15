/**
 * Energy & auto-payment. Energy comes from three places:
 *  - the floating pool (addEnergy effects; emptied at end of turn): an element
 *    entry pays like a basic shrine, an 'any' entry like a source of every element;
 *  - ready shrines and ready energy talismans ("sources"): each exhausts for 1
 *    energy of one of its elements (a talisman producing all five pays any pip).
 * The pool is spent before sources unless keeping a pool entry (and exhausting a
 * source instead) leaves more of the other hand cards payable (planPlayerPayment).
 *
 * Existence (canPayCost, and the fallback planner):
 *  1. pays pips with basic (single-element) matching shrines first,
 *  2. pays any remaining pips with multi-element shrines (backtracking search),
 *  3. pays generic with the remaining shrines.
 * Using basics for pips first is always safe (exchange argument), so this finds
 * a payment whenever one exists.
 *
 * Choice (planPayment with the other hand cards' costs): shrines with the same
 * element set are interchangeable, so the planner enumerates how many shrines of
 * each kind to spend and keeps the payment that leaves the most other hand cards
 * payable (then the most total cost of them), and among equals spends the least
 * useful shrines: duals are kept, and an element's value is its hand demand
 * divided by how many ready shrines can still produce it.
 */
import { getCardDef } from './db';
import { ELEMENTS } from './types';
import type { CardInstance, Cost, DuelState, Element, PlayerId, PlayerState, ShrineInPlay, TalismanInPlay } from './types';
import { sourceElements } from './views';
import type { EnergySummary } from './views';

/** Anything that exhausts for energy: a shrine or an energy talisman. */
export interface EnergySource {
  uid: string;
  defId: string;
  exhausted: boolean;
}

const elementsOf = (s: EnergySource): readonly Element[] => sourceElements(getCardDef(s.defId));

export type Demand = Record<Element, number>;

const zeroDemand = (): Demand => ({ bloom: 0, tide: 0, shade: 0, ember: 0, stone: 0 });

/**
 * Total pips per element over the spirits/rites/talismans in `hand`, or over a list of
 * costs (the planner's look-ahead, plan R-B8, which may hold Spur costs too).
 */
export function handDemand(hand: readonly CardInstance[] | readonly Cost[]): Demand {
  const d = zeroDemand();
  for (const c of hand) {
    if ('pips' in c) {
      for (const e of c.pips) d[e]++;
      continue;
    }
    const def = getCardDef(c.defId);
    if (def.type === 'shrine') continue;
    for (const e of def.cost.pips) d[e]++;
  }
  return d;
}

/** Costs of the spirits/rites/talismans in `hand` (for planPayment's look-ahead). */
export function handCosts(hand: readonly CardInstance[]): Cost[] {
  const out: Cost[] = [];
  for (const c of hand) {
    const def = getCardDef(c.defId);
    if (def.type !== 'shrine') out.push(def.cost);
  }
  return out;
}

/** Shrines grouped by element set: shrines of one kind are interchangeable. */
interface ShrineKind {
  els: readonly Element[];
  /** Floating pool entries (kept apart from sources with the same elements, so pool use can be preferred). */
  pool: boolean;
  /** Indexes into the ready list, in battlefield order. */
  idx: number[];
}

function groupKinds(els: readonly (readonly Element[])[], isPool?: readonly boolean[]): ShrineKind[] {
  const byKey = new Map<string, ShrineKind>();
  const out: ShrineKind[] = [];
  els.forEach((e, i) => {
    const pool = !!isPool?.[i];
    const key = `${pool ? 'p' : 's'}:${[...e].sort().join('|')}`;
    let k = byKey.get(key);
    if (!k) {
      k = { els: e, pool, idx: [] };
      byKey.set(key, k);
      out.push(k);
    }
    k.idx.push(i);
  });
  return out;
}

/** Can `cost` be paid with counts[k] shrines of each kind? */
function payableWithCounts(kinds: readonly ShrineKind[], counts: readonly number[], cost: Cost): boolean {
  const generic = Math.max(0, cost.generic);
  let avail = 0;
  for (const n of counts) avail += n;
  if (avail < generic + cost.pips.length) return false;
  if (cost.pips.length === 0) return true;
  const rem = counts.slice();
  const left: Element[] = [];
  for (const e of cost.pips) {
    let k = -1;
    for (let j = 0; j < kinds.length; j++) {
      if (rem[j] > 0 && kinds[j].els.length === 1 && kinds[j].els[0] === e) {
        k = j;
        break;
      }
    }
    if (k >= 0) rem[k]--;
    else left.push(e);
  }
  if (left.length === 0) return true;
  const assign = (i: number): boolean => {
    if (i === left.length) return true;
    for (let j = 0; j < kinds.length; j++) {
      if (rem[j] > 0 && kinds[j].els.length >= 2 && kinds[j].els.includes(left[i])) {
        rem[j]--;
        if (assign(i + 1)) return true;
        rem[j]++;
      }
    }
    return false;
  };
  return assign(0);
}

/** How valuable it is to keep a shrine of this kind ready (higher = spend later). */
function kindValue(els: readonly Element[], demand: Demand | null, supply: Demand): number {
  let u = Math.max(0, els.length - 1) * 0.5;
  if (demand) for (const e of els) u += demand[e] / Math.max(1, supply[e]);
  return u;
}

/** Upper bound on enumerated spend vectors before falling back to the greedy planner. */
const SEARCH_CAP = 4000;

/**
 * Choose which shrines pay `cost`. Returns the shrines to exhaust, or null if
 * the cost can't be paid. `demand` (pips needed by other hand cards) and
 * `others` (the other hand cards' costs) only affect which shrines are chosen,
 * never whether payment is possible.
 */
export function planPayment<T extends EnergySource>(
  shrines: readonly T[],
  cost: Cost,
  demand: Demand | null,
  others?: readonly Cost[],
): T[] | null {
  const total = Math.max(0, cost.generic) + cost.pips.length;
  if (total === 0) return [];
  const ready: T[] = [];
  const els: Array<readonly Element[]> = [];
  for (const s of shrines) {
    if (s.exhausted) continue;
    const e = elementsOf(s);
    if (e.length === 0) continue;
    ready.push(s);
    els.push(e);
  }
  const used = planUnits(els, null, cost, demand, others ?? []);
  if (!used) return null;
  const out: T[] = [];
  for (let i = 0; i < ready.length; i++) if (used[i]) out.push(ready[i]);
  return out;
}

/**
 * The planner on energy units (each pays 1 energy of one of its elements).
 * `isPool[i]` marks floating pool entries: on otherwise equal plans the pool is
 * spent first, but a pool entry is kept (and a ready source spent instead) when
 * that leaves more of the other hand cards payable. Returns the units used.
 */
function planUnits(
  els: readonly (readonly Element[])[],
  isPool: readonly boolean[] | null,
  cost: Cost,
  demand: Demand | null,
  others: readonly Cost[],
): boolean[] | null {
  const total = Math.max(0, cost.generic) + cost.pips.length;
  if (total === 0) return new Array<boolean>(els.length).fill(false);
  if (els.length < total) return null;

  const kinds = groupKinds(els, isPool ?? undefined);
  const avail = kinds.map((k) => k.idx.length);
  if (!payableWithCounts(kinds, avail, cost)) return null;

  const supply = zeroDemand();
  for (const e of els) for (const x of e) supply[x]++;
  const value = kinds.map((k) => kindValue(k.els, demand, supply));

  // Enumerate spend vectors (how many of each kind), best first by score.
  let best: number[] | null = null;
  let bestN = -1;
  let bestCost = -1;
  let bestPool = -1;
  let bestSpent = Infinity;
  let visited = 0;
  const c = new Array<number>(kinds.length).fill(0);
  const rem = new Array<number>(kinds.length).fill(0);
  const evaluate = (): void => {
    if (!payableWithCounts(kinds, c, cost)) return;
    // Only vectors that can actually pay (the pips must fit inside the chosen shrines).
    let n = 0;
    let tc = 0;
    if (others.length > 0) {
      for (let j = 0; j < kinds.length; j++) rem[j] = avail[j] - c[j];
      for (const o of others) {
        if (payableWithCounts(kinds, rem, o)) {
          n++;
          tc += Math.max(0, o.generic) + o.pips.length;
        }
      }
    }
    let spent = 0;
    let pool = 0;
    for (let j = 0; j < kinds.length; j++) {
      spent += c[j] * value[j];
      if (kinds[j].pool) pool += c[j];
    }
    const better =
      n > bestN ||
      (n === bestN &&
        (tc > bestCost ||
          (tc === bestCost && (pool > bestPool || (pool === bestPool && spent < bestSpent - 1e-9)))));
    if (better) {
      best = c.slice();
      bestN = n;
      bestCost = tc;
      bestPool = pool;
      bestSpent = spent;
    }
  };
  const rec = (j: number, left: number): boolean => {
    if (++visited > SEARCH_CAP) return false;
    if (j === kinds.length - 1) {
      if (left <= avail[j]) {
        c[j] = left;
        evaluate();
      }
      c[j] = 0;
      return true;
    }
    for (let k = Math.min(avail[j], left); k >= 0; k--) {
      c[j] = k;
      if (!rec(j + 1, left - k)) return false;
    }
    c[j] = 0;
    return true;
  };
  const complete = rec(0, total);

  const used = new Array<boolean>(els.length).fill(false);
  const chosen = best as number[] | null;
  if (complete && chosen) {
    chosen.forEach((n, j) => {
      for (let k = 0; k < n; k++) used[kinds[j].idx[k]] = true;
    });
    return used;
  }
  // Too many combinations: greedy, spending pool entries first.
  const kindOf = new Array<number>(els.length).fill(0);
  kinds.forEach((k, j) => {
    for (const i of k.idx) kindOf[i] = j;
  });
  const valueOf = (i: number): number => value[kindOf[i]] - (kinds[kindOf[i]].pool ? 1000 : 0);
  return greedyPay(els, cost, valueOf, used) ? used : null;
}

/** The greedy planner (basics for pips, duals by backtracking, generic least valuable first). Fills `used`. */
function greedyPay(els: readonly (readonly Element[])[], cost: Cost, valueOf: (i: number) => number, used: boolean[]): boolean {
  const pips = cost.pips;
  const generic = Math.max(0, cost.generic);
  let leftover: Element[] | null = null;
  if (pips.length > 0) {
    const need = zeroDemand();
    for (const e of pips) need[e]++;
    for (const e of ELEMENTS) {
      let n = need[e];
      if (n === 0) continue;
      for (let i = 0; i < els.length && n > 0; i++) {
        if (!used[i] && els[i].length === 1 && els[i][0] === e) {
          used[i] = true;
          n--;
        }
      }
      for (let k = 0; k < n; k++) (leftover ??= []).push(e);
    }
  }
  if (leftover) {
    const left = leftover;
    const multi: number[] = [];
    for (let i = 0; i < els.length; i++) if (!used[i] && els[i].length >= 2) multi.push(i);
    if (multi.length < left.length) return false;
    multi.sort((a, b) => valueOf(a) - valueOf(b));
    const assign = (k: number): boolean => {
      if (k === left.length) return true;
      const e = left[k];
      for (const i of multi) {
        if (!used[i] && els[i].includes(e)) {
          used[i] = true;
          if (assign(k + 1)) return true;
          used[i] = false;
        }
      }
      return false;
    };
    if (!assign(0)) return false;
  }
  if (generic > 0) {
    const rest: number[] = [];
    for (let i = 0; i < els.length; i++) if (!used[i]) rest.push(i);
    if (rest.length < generic) return false;
    rest.sort((a, b) => valueOf(a) - valueOf(b));
    for (let k = 0; k < generic; k++) used[rest[k]] = true;
  }
  return true;
}

// ---------------------------------------------------------------------------
// Player-level payment: the pool and shrines & energy talismans together
// ---------------------------------------------------------------------------

/** A player's energy sources (shrines, then energy talismans), ready or not, in battlefield order. */
export function energySources(ps: PlayerState): Array<ShrineInPlay | TalismanInPlay> {
  if (ps.talismans.length === 0) return ps.shrines;
  const out: Array<ShrineInPlay | TalismanInPlay> = ps.shrines.slice();
  for (const t of ps.talismans) if (sourceElements(getCardDef(t.defId)).length > 0) out.push(t);
  return out;
}

/** One way to spend the pool on a cost: the pool indexes used and what is left for sources. */
interface PoolSplit {
  used: number[];
  rest: Cost;
  /** Pips paid by 'any' entries (to prefer covering scarce elements). */
  covered: Element[];
}

/** Distinct sub-multisets of size k of `items` (as element lists). */
function subMultisets(items: readonly Element[], k: number): Element[][] {
  const counts: number[] = ELEMENTS.map((e) => items.filter((x) => x === e).length);
  const out: Element[][] = [];
  const pick: Element[] = [];
  const rec = (j: number, left: number): void => {
    if (left === 0) {
      out.push(pick.slice());
      return;
    }
    if (j === ELEMENTS.length) return;
    for (let n = Math.min(counts[j], left); n >= 0; n--) {
      for (let i = 0; i < n; i++) pick.push(ELEMENTS[j]);
      rec(j + 1, left - n);
      pick.length -= n;
    }
  };
  rec(0, k);
  return out;
}

/**
 * Ways to spend the pool on `cost` (pool first): element entries pay matching pips,
 * 'any' entries pay remaining pips (every distinct choice of which pips when there
 * are fewer 'any' entries than pips left), then leftovers pay generic (element
 * entries before 'any'). Always at least one split.
 */
function poolSplits(pool: ReadonlyArray<Element | 'any'>, cost: Cost): PoolSplit[] {
  const used = new Array<boolean>(pool.length).fill(false);
  const remaining: Element[] = [];
  for (const e of cost.pips) {
    let k = -1;
    for (let i = 0; i < pool.length; i++) {
      if (!used[i] && pool[i] === e) {
        k = i;
        break;
      }
    }
    if (k >= 0) used[k] = true;
    else remaining.push(e);
  }
  const anyIdx: number[] = [];
  for (let i = 0; i < pool.length; i++) if (pool[i] === 'any') anyIdx.push(i);
  const k = Math.min(anyIdx.length, remaining.length);
  const choices = k === remaining.length ? [remaining.slice()] : subMultisets(remaining, k);
  const out: PoolSplit[] = [];
  for (const covered of choices) {
    const u = used.slice();
    for (let j = 0; j < k; j++) u[anyIdx[j]] = true;
    const restPips = remaining.slice();
    for (const e of covered) restPips.splice(restPips.indexOf(e), 1);
    let generic = Math.max(0, cost.generic);
    for (let i = 0; i < pool.length && generic > 0; i++) {
      if (!u[i] && pool[i] !== 'any') {
        u[i] = true;
        generic--;
      }
    }
    for (let i = 0; i < pool.length && generic > 0; i++) {
      if (!u[i]) {
        u[i] = true;
        generic--;
      }
    }
    const idx: number[] = [];
    for (let i = 0; i < pool.length; i++) if (u[i]) idx.push(i);
    out.push({ used: idx, rest: { generic, pips: restPips }, covered });
  }
  return out;
}

/** Can ready sources (element lists) pay `cost`? */
function sourcesCanPay(els: readonly (readonly Element[])[], cost: Cost): boolean {
  const total = Math.max(0, cost.generic) + cost.pips.length;
  if (total === 0) return true;
  if (els.length < total) return false;
  return greedyPay(els, cost, () => 0, new Array<boolean>(els.length).fill(false));
}

function readySourceElements(ps: PlayerState): Array<readonly Element[]> {
  const els: Array<readonly Element[]> = [];
  for (const s of ps.shrines) if (!s.exhausted) els.push(getCardDef(s.defId).elements);
  for (const t of ps.talismans) {
    if (t.exhausted) continue;
    const e = sourceElements(getCardDef(t.defId));
    if (e.length > 0) els.push(e);
  }
  return els;
}

/** How `ps` pays a cost: pool entries spent (indexes into ps.pool) and sources to exhaust. */
export interface PaymentPlan {
  pool: number[];
  sources: Array<ShrineInPlay | TalismanInPlay>;
}

/**
 * Plan paying `cost` for player state `ps`. Floating pool entries and ready
 * sources are planned together (an element entry acts like a basic shrine, an
 * 'any' entry like a source of every element): the plan keeps the most of the
 * `lookahead` costs payable, then spends the pool before sources, then the
 * least useful energy. So the pool is spent first unless keeping some of it
 * (and exhausting a shrine instead) keeps another play payable.
 * `lookahead` is built by the caller (plan R-B8): on the payer's own turn the
 * other hand cards' costs (`handCosts`), on the opponent's turn only the
 * Windsown cards in hand and the payer's Spurs. Null if unpayable.
 */
export function planPlayerPayment(ps: PlayerState, cost: Cost, lookahead: readonly Cost[]): PaymentPlan | null {
  const total = Math.max(0, cost.generic) + cost.pips.length;
  if (total === 0) return { pool: [], sources: [] };
  const sources = energySources(ps);
  const demand = handDemand(lookahead);
  const others = lookahead;
  if (ps.pool.length === 0) {
    const plan = planPayment(sources, cost, demand, others);
    return plan ? { pool: [], sources: plan } : null;
  }
  const els: Array<readonly Element[]> = [];
  const isPool: boolean[] = [];
  const ref: number[] = [];
  ps.pool.forEach((e, i) => {
    els.push(e === 'any' ? ELEMENTS : [e]);
    isPool.push(true);
    ref.push(i);
  });
  sources.forEach((s, i) => {
    if (s.exhausted) return;
    const e = elementsOf(s);
    if (e.length === 0) return;
    els.push(e);
    isPool.push(false);
    ref.push(i);
  });
  const used = planUnits(els, isPool, cost, demand, others);
  if (!used) return null;
  const plan: PaymentPlan = { pool: [], sources: [] };
  for (let i = 0; i < els.length; i++) {
    if (!used[i]) continue;
    if (isPool[i]) plan.pool.push(ref[i]);
    else plan.sources.push(sources[ref[i]]);
  }
  return plan;
}

/**
 * Plan paying `amount` generic energy pool first (a Stake, plan R-N3 step 5): the pool's
 * element entries, then its 'any' entries, then ready sources chosen by the planner with
 * the `lookahead` costs (R-B8; empty for an assumed player, R-N3 step 3). Null if unpayable.
 */
export function planPoolFirst(ps: PlayerState, amount: number, lookahead: readonly Cost[]): PaymentPlan | null {
  if (amount <= 0) return { pool: [], sources: [] };
  const pool: number[] = [];
  for (let i = 0; i < ps.pool.length && pool.length < amount; i++) if (ps.pool[i] !== 'any') pool.push(i);
  for (let i = 0; i < ps.pool.length && pool.length < amount; i++) if (ps.pool[i] === 'any') pool.push(i);
  pool.sort((a, b) => a - b);
  const rest = amount - pool.length;
  if (rest === 0) return { pool, sources: [] };
  const plan = planPayment(energySources(ps), { generic: rest, pips: [] }, handDemand(lookahead), lookahead);
  return plan ? { pool, sources: plan } : null;
}

export function canPayCost(state: DuelState, player: PlayerId, cost: Cost): boolean {
  const total = Math.max(0, cost.generic) + cost.pips.length;
  if (total === 0) return true;
  const ps = state.players[player];
  const els = readySourceElements(ps);
  if (ps.pool.length === 0) return sourcesCanPay(els, cost);
  if (els.length + ps.pool.length < total) return false;
  for (const sp of poolSplits(ps.pool, cost)) if (sourcesCanPay(els, sp.rest)) return true;
  return false;
}

export function getEnergy(state: DuelState, player: PlayerId): EnergySummary {
  const ps = state.players[player];
  const byElement = zeroDemand();
  let flexible = 0;
  let total = 0;
  let talismans = 0;
  const add = (els: readonly Element[]): void => {
    total++;
    if (els.length === 1) byElement[els[0]]++;
    else flexible++;
  };
  for (const s of ps.shrines) if (!s.exhausted) add(getCardDef(s.defId).elements);
  for (const t of ps.talismans) {
    if (t.exhausted) continue;
    const els = sourceElements(getCardDef(t.defId));
    if (els.length === 0) continue;
    talismans++;
    add(els);
  }
  for (const e of ps.pool) {
    total++;
    if (e === 'any') flexible++;
    else byElement[e]++;
  }
  return { byElement, flexible, total, pool: ps.pool.length, talismans };
}
