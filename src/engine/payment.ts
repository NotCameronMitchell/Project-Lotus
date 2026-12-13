/**
 * Energy & auto-payment. Each ready shrine produces 1 energy of one of its
 * elements.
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
import type { CardInstance, Cost, DuelState, Element, PlayerId, ShrineInPlay } from './types';
import type { EnergySummary } from './views';

export type Demand = Record<Element, number>;

const zeroDemand = (): Demand => ({ bloom: 0, tide: 0, shade: 0, ember: 0, stone: 0 });

/** Total pips per element over the spirits/rites in `hand`. */
export function handDemand(hand: readonly CardInstance[]): Demand {
  const d = zeroDemand();
  for (const c of hand) {
    const def = getCardDef(c.defId);
    if (def.type === 'shrine') continue;
    for (const e of def.cost.pips) d[e]++;
  }
  return d;
}

/** Costs of the spirits/rites in `hand` (for planPayment's look-ahead). */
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
  /** Indexes into the ready list, in battlefield order. */
  idx: number[];
}

function groupKinds(els: readonly (readonly Element[])[]): ShrineKind[] {
  const byKey = new Map<string, ShrineKind>();
  const out: ShrineKind[] = [];
  els.forEach((e, i) => {
    const key = [...e].sort().join('|');
    let k = byKey.get(key);
    if (!k) {
      k = { els: e, idx: [] };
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
export function planPayment(
  shrines: readonly ShrineInPlay[],
  cost: Cost,
  demand: Demand | null,
  others?: readonly Cost[],
): ShrineInPlay[] | null {
  const pips = cost.pips;
  const generic = Math.max(0, cost.generic);
  const total = generic + pips.length;
  if (total === 0) return [];
  const ready: ShrineInPlay[] = [];
  for (const s of shrines) if (!s.exhausted) ready.push(s);
  if (ready.length < total) return null;

  const els = ready.map((s) => getCardDef(s.defId).elements);
  const kinds = groupKinds(els);
  const avail = kinds.map((k) => k.idx.length);
  if (!payableWithCounts(kinds, avail, cost)) return null;

  const supply = zeroDemand();
  for (const e of els) for (const x of e) supply[x]++;
  const value = kinds.map((k) => kindValue(k.els, demand, supply));
  const others2 = others ?? [];

  // Enumerate spend vectors (how many of each kind), best first by score.
  let best: number[] | null = null;
  let bestN = -1;
  let bestCost = -1;
  let bestSpent = Infinity;
  let visited = 0;
  const c = new Array<number>(kinds.length).fill(0);
  const rem = new Array<number>(kinds.length).fill(0);
  const evaluate = (): void => {
    if (!payableWithCounts(kinds, c, cost)) return;
    // Only vectors that can actually pay (the pips must fit inside the chosen shrines).
    let n = 0;
    let tc = 0;
    if (others2.length > 0) {
      for (let j = 0; j < kinds.length; j++) rem[j] = avail[j] - c[j];
      for (const o of others2) {
        if (payableWithCounts(kinds, rem, o)) {
          n++;
          tc += Math.max(0, o.generic) + o.pips.length;
        }
      }
    }
    let spent = 0;
    for (let j = 0; j < kinds.length; j++) spent += c[j] * value[j];
    const better =
      n > bestN || (n === bestN && (tc > bestCost || (tc === bestCost && spent < bestSpent - 1e-9)));
    if (better) {
      best = c.slice();
      bestN = n;
      bestCost = tc;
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

  const used = new Array<boolean>(ready.length).fill(false);
  const chosen = best as number[] | null;
  if (complete && chosen) {
    chosen.forEach((n, j) => {
      for (let k = 0; k < n; k++) used[kinds[j].idx[k]] = true;
    });
  } else if (!greedyPay(els, cost, (i) => value[kinds.findIndex((k) => k.idx.includes(i))], used)) {
    return null;
  }
  const out: ShrineInPlay[] = [];
  for (let i = 0; i < ready.length; i++) if (used[i]) out.push(ready[i]);
  return out;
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

export function canPayCost(state: DuelState, player: PlayerId, cost: Cost): boolean {
  const pips = cost.pips;
  const total = Math.max(0, cost.generic) + pips.length;
  if (total === 0) return true;
  const els: Element[][] = [];
  for (const s of state.players[player].shrines) if (!s.exhausted) els.push(getCardDef(s.defId).elements);
  if (els.length < total) return false;
  return greedyPay(els, cost, () => 0, new Array<boolean>(els.length).fill(false));
}

export function getEnergy(state: DuelState, player: PlayerId): EnergySummary {
  const byElement = zeroDemand();
  let flexible = 0;
  let total = 0;
  for (const s of state.players[player].shrines) {
    if (s.exhausted) continue;
    total++;
    const els = getCardDef(s.defId).elements;
    if (els.length === 1) byElement[els[0]]++;
    else if (els.length > 1) flexible++;
  }
  return { byElement, flexible, total };
}
