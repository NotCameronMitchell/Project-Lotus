/**
 * Combat decisions: blocks (as the defender) and attacks (as the active player).
 *
 * Blocks: a fast heuristic (good blocks, value trades, chumps only against
 * lethal) used both for real decisions (as a seed for a simulated search) and
 * as the model of the defender when planning attacks.
 *
 * Attacks: evaluate candidate attacker subsets by simulating the declaration,
 * the defender's modelled blocks and the combat through the engine, then
 * scoring the resulting board. Always takes guaranteed lethal.
 */
import { canAttack, canBlock, couldBlock, findSpirit, getSpiritView, opponentOf } from '../engine';
import type { Action, DuelState, PlayerId } from '../engine';
import {
  evaluate,
  guaranteedDamage,
  lasting,
  spiritValue,
  STYLE_WEIGHTS,
  WIN_SCORE,
  type AttackerInfo,
  type BlockerInfo,
  type EvalCtx,
  type Weights,
} from './eval';
import { Budget, sim } from './sim';

/** Combat-relevant snapshot of a spirit (current stats, including this-turn buffs and damage). */
export interface Unit {
  uid: string;
  p: number;
  /** Remaining toughness (toughness - damage). */
  t: number;
  venom: boolean;
  overgrow: boolean;
  drift: boolean;
  /** Can block Drift attackers. */
  air: boolean;
  /** Deals its combat damage in the first step only. */
  quick: boolean;
  /** Deals combat damage in both steps. */
  twin: boolean;
  /** Can't be destroyed by damage or Blightsting. */
  ever: boolean;
  /** Pricks (1 damage) every spirit that deals it combat damage. */
  thorns: boolean;
  /** Damage it deals to the defending player if unblocked (Twofold: twice its power). */
  hit: number;
  /**
   * What losing it costs (for trade decisions): its lasting value, less for a
   * Perennial card (it returns to its owner's hand).
   */
  value: number;
}

export function unitOf(state: DuelState, uid: string): Unit {
  const v = getSpiritView(state, uid);
  const raw = findSpirit(state, uid)!;
  const l = lasting(v, raw);
  const counts = { friendly: state.players[v.owner].spirits.length, enemy: state.players[opponentOf(v.owner)].spirits.length };
  const kw = v.keywords;
  const twin = kw.includes('twinstrike');
  let value = spiritValue(v.def, l.p, l.t, l.kws, v.isToken, counts);
  if (!v.isToken && kw.includes('perennial')) value *= 0.55;
  return {
    uid,
    p: v.power,
    t: v.toughness - v.damage,
    venom: kw.includes('venom'),
    overgrow: kw.includes('overgrow'),
    drift: kw.includes('drift'),
    air: kw.includes('drift') || kw.includes('canopy'),
    quick: kw.includes('quickstrike') && !twin,
    twin,
    ever: kw.includes('everlasting'),
    thorns: kw.includes('thorns'),
    hit: twin ? 2 * v.power : v.power,
    value,
  };
}

export interface Clash {
  attackerDies: boolean;
  blockerDies: boolean;
  /** Overgrow damage that still reaches the defending player. */
  excess: number;
}

/**
 * Outcome of attacker `a` blocked by `b`, following the engine's damage steps:
 * with Quickstrike or Twofold in the fight, first-step strikers deal damage
 * first (a spirit that falls then deals nothing later), then the rest (and
 * Twofold again). Thorns pricks back 1 per damaging hit (its Blightsting applies);
 * Everlasting spirits don't fall to damage or Blightsting.
 */
export function clash(a: Unit, b: Unit): Clash {
  const aFirst = a.quick || a.twin;
  const bFirst = b.quick || b.twin;
  const split = aFirst || bFirst;
  let aDmg = 0;
  let bDmg = 0;
  let aVen = false;
  let bVen = false;
  let aAlive = true;
  let bAlive = true;
  let excess = 0;
  for (let step = split ? 1 : 0; step <= (split ? 2 : 0); step++) {
    const aDeals = aAlive && (step === 0 || (step === 1 ? aFirst : !a.quick));
    const bDeals = bAlive && aAlive && (step === 0 || (step === 1 ? bFirst : !b.quick));
    if (aDeals && a.p > 0) {
      if (bAlive) {
        let toB = a.p;
        if (a.overgrow) {
          const lethal = a.venom ? 1 : Math.max(0, b.t - bDmg);
          toB = Math.min(a.p, lethal);
          excess += a.p - toB;
        }
        if (toB > 0) {
          bDmg += toB;
          if (a.venom) bVen = true;
          if (b.thorns) {
            aDmg += 1;
            if (b.venom) aVen = true;
          }
        }
      } else if (a.overgrow) {
        excess += a.p;
      }
    }
    if (bDeals && b.p > 0) {
      aDmg += b.p;
      if (b.venom) aVen = true;
      if (a.thorns) {
        bDmg += 1;
        if (a.venom) bVen = true;
      }
    }
    if (bAlive && !b.ever && (bVen || bDmg >= b.t)) bAlive = false;
    if (aAlive && !a.ever && (aVen || aDmg >= a.t)) aAlive = false;
  }
  return { attackerDies: !aAlive, blockerDies: !bAlive, excess };
}

// ---------------------------------------------------------------------------
// Blocks
// ---------------------------------------------------------------------------

interface BlockSetup {
  attackers: Unit[];
  blockers: Unit[];
  /** blocker uid -> attacker uids it can legally block */
  can: Map<string, Set<string>>;
  life: number;
}

function blockSetup(state: DuelState, defender: PlayerId): BlockSetup {
  const c = state.combat;
  const attackers = c ? c.attackers.filter((a) => findSpirit(state, a)).map((a) => unitOf(state, a)) : [];
  const can = new Map<string, Set<string>>();
  const blockers: Unit[] = [];
  for (const s of state.players[defender].spirits) {
    const set = new Set<string>();
    for (const a of attackers) if (canBlock(state, s.uid, a.uid)) set.add(a.uid);
    if (set.size > 0) {
      can.set(s.uid, set);
      blockers.push(unitOf(state, s.uid));
    }
  }
  return { attackers, blockers, can, life: state.players[defender].life };
}

/** Damage the defender takes with these blocks (combat damage only). */
function incomingDamage(setup: BlockSetup, blocks: Record<string, string>): number {
  const blockerOf = new Map<string, Unit>();
  for (const [b, a] of Object.entries(blocks)) {
    const bu = setup.blockers.find((x) => x.uid === b);
    if (bu) blockerOf.set(a, bu);
  }
  let dmg = 0;
  for (const a of setup.attackers) {
    const b = blockerOf.get(a.uid);
    dmg += b ? clash(a, b).excess : a.hit;
  }
  return dmg;
}

/** Node cap for the exhaustive lethal-rescue search. */
const RESCUE_NODES = 20000;

/**
 * Lethal rescue: search block assignments (each attacker gets at most one legal
 * blocker, each blocker blocks at most one attacker) for one that keeps combat
 * damage below `threshold`. Among surviving assignments, the best trade value
 * wins (attackers killed minus blockers lost); if none survives, the one with the
 * least damage. Exhaustive for small combats (pruned by damage), capped at
 * RESCUE_NODES visits on big boards. Scarce blockers (Drift-capable ones on
 * Drift attackers) are tried first, so the cap still finds sensible answers.
 */
export function rescueBlocks(setup: BlockSetup, threshold: number): Record<string, string> {
  const atk = setup.attackers.filter((a) => a.hit > 0).slice().sort((x, y) => y.hit - x.hit || y.value - x.value);
  const options = atk.map((a) => {
    const list: Array<{ b: Unit; dmg: number; val: number }> = [];
    for (const b of setup.blockers) {
      if (!setup.can.get(b.uid)!.has(a.uid)) continue;
      const o = clash(a, b);
      list.push({ b, dmg: o.excess, val: (o.attackerDies ? a.value : 0) - (o.blockerDies ? b.value : 0) });
    }
    // Most damage prevented first, then the best trade.
    list.sort((x, y) => x.dmg - y.dmg || y.val - x.val);
    return list;
  });
  const used = new Set<string>();
  const cur: Record<string, string> = {};
  let best: Record<string, string> = {};
  let bestDmg = Infinity;
  let bestVal = -Infinity;
  let nodes = 0;
  const survives = () => bestDmg < threshold;
  const go = (i: number, dmg: number, val: number): void => {
    if (++nodes > RESCUE_NODES) return;
    // Damage only grows: prune hopeless branches.
    if (survives() ? dmg >= threshold : dmg > bestDmg) return;
    if (i === atk.length) {
      const better = dmg < threshold ? !survives() || val > bestVal : dmg < bestDmg || (dmg === bestDmg && val > bestVal);
      if (better) {
        best = { ...cur };
        bestDmg = dmg;
        bestVal = val;
      }
      return;
    }
    const a = atk[i];
    for (const o of options[i]) {
      if (used.has(o.b.uid)) continue;
      used.add(o.b.uid);
      cur[o.b.uid] = a.uid;
      go(i + 1, dmg + o.dmg, val + o.val);
      delete cur[o.b.uid];
      used.delete(o.b.uid);
    }
    go(i + 1, dmg + a.hit, val);
  };
  go(0, 0, 0);
  return best;
}

/**
 * Heuristic blocks: good blocks first (blocker survives, or a value trade),
 * then chump blocks only while the remaining damage would be lethal. If that
 * still leaves lethal damage coming, an exhaustive rescue search is tried.
 */
export function heuristicBlocks(
  setup: BlockSetup,
  w: Weights,
  opts: { trades: boolean; chumpAll?: boolean; margin?: number } = { trades: true },
): Record<string, string> {
  const blocks: Record<string, string> = {};
  const used = new Set<string>();
  // Score every legal (attacker, blocker) pair, then assign the best pairs first.
  const pairs: Array<{ a: Unit; b: Unit; score: number }> = [];
  for (const a of setup.attackers) {
    for (const b of setup.blockers) {
      if (!setup.can.get(b.uid)!.has(a.uid)) continue;
      const o = clash(a, b);
      const prevented = a.hit - o.excess;
      let score: number;
      if (!o.blockerDies) {
        // A free block that prevents nothing and kills nothing is pointless.
        if (!o.attackerDies && prevented <= 0) continue;
        score = (o.attackerDies ? a.value + 2 : 0) + 0.5 * prevented + 0.05 * b.t - 0.01 * b.value;
      } else if (o.attackerDies && opts.trades && a.value >= b.value * w.tradeFactor) {
        score = a.value - b.value + 0.5 * prevented;
      } else {
        continue;
      }
      pairs.push({ a, b, score });
    }
  }
  pairs.sort((x, y) => y.score - x.score);
  const blockedA = new Set<string>();
  for (const p of pairs) {
    if (used.has(p.b.uid) || blockedA.has(p.a.uid)) continue;
    blocks[p.b.uid] = p.a.uid;
    used.add(p.b.uid);
    blockedA.add(p.a.uid);
  }
  // Chump while lethal (or always, with chumpAll), biggest unblocked attackers first.
  const margin = opts.margin ?? 0;
  const blockedAttackers = () => new Set(Object.values(blocks));
  for (let guard = 0; guard < setup.attackers.length; guard++) {
    const dmg = incomingDamage(setup, blocks);
    if (!opts.chumpAll && dmg < setup.life - margin) break;
    if (dmg <= 0) break;
    const ba = blockedAttackers();
    const open = setup.attackers.filter((a) => !ba.has(a.uid) && a.hit > 0).sort((x, y) => y.hit - x.hit || y.value - x.value);
    let assigned = false;
    for (const a of open) {
      let best: Unit | null = null;
      for (const b of setup.blockers) {
        if (used.has(b.uid) || !setup.can.get(b.uid)!.has(a.uid)) continue;
        // Keep Drift-capable blockers for Drift attackers when possible.
        const key = b.value + (b.air && !a.drift ? 1.5 : 0);
        const bestKey = best ? best.value + (best.air && !a.drift ? 1.5 : 0) : Infinity;
        if (key < bestKey) best = b;
      }
      if (best) {
        blocks[best.uid] = a.uid;
        used.add(best.uid);
        assigned = true;
        break;
      }
    }
    if (!assigned) break;
  }
  if (!opts.chumpAll) {
    const threshold = setup.life - margin;
    const dmg = incomingDamage(setup, blocks);
    if (dmg >= threshold && dmg > 0) {
      const rescue = rescueBlocks(setup, threshold);
      if (incomingDamage(setup, rescue) < dmg) return rescue;
    }
  }
  return blocks;
}

/** Blocks the defender model uses when the AI plans its attacks (no simulation). */
export function modelBlocks(state: DuelState, defender: PlayerId, w: Weights = STYLE_WEIGHTS.midrange): Record<string, string> {
  return heuristicBlocks(blockSetup(state, defender), w, { trades: true });
}

const blocksKey = (b: Record<string, string>): string =>
  Object.keys(b)
    .sort()
    .map((k) => `${k}>${b[k]}`)
    .join(',');

/** Choose blocks for `me` (the defender) by scoring simulated combats. */
export function chooseBlocks(state: DuelState, me: PlayerId, ctx: EvalCtx, budget: Budget): Record<string, string> {
  const setup = blockSetup(state, me);
  if (setup.blockers.length === 0 || setup.attackers.length === 0) return {};
  const w = ctx.w;
  const tried = new Map<string, number>();
  let best: Record<string, string> = {};
  let bestV = -Infinity;
  const consider = (b: Record<string, string>): number => {
    const key = blocksKey(b);
    const known = tried.get(key);
    if (known !== undefined) return known;
    if (budget.exhausted && tried.size > 0) return -Infinity;
    const s = sim(state, { type: 'declareBlockers', player: me, blocks: b }, budget);
    let v = s ? evaluate(s, ctx) : -Infinity;
    // Every loss scores the same; prefer the one with the most life left, so the
    // local search can climb through losing states toward a survivable block.
    if (s && s.phase === 'ended' && s.winner !== me) v += 0.01 * s.players[me].life;
    tried.set(key, v);
    if (v > bestV) {
      bestV = v;
      best = b;
    }
    return v;
  };

  consider(heuristicBlocks(setup, w, { trades: true }));
  consider(heuristicBlocks(setup, w, { trades: false }));
  consider({});
  consider(heuristicBlocks(setup, w, { trades: true, margin: 4 }));
  consider(heuristicBlocks(setup, w, { trades: true, chumpAll: true }));
  if (bestV <= -WIN_SCORE / 2) consider(rescueBlocks(setup, setup.life));

  // Local search: reassign one attacker's blocker at a time.
  for (let pass = 0; pass < 2 && !budget.exhausted; pass++) {
    let improved = false;
    for (const a of setup.attackers) {
      const options: Array<string | null> = [null];
      for (const b of setup.blockers) if (setup.can.get(b.uid)!.has(a.uid)) options.push(b.uid);
      for (const opt of options) {
        if (budget.exhausted) break;
        const next: Record<string, string> = {};
        for (const [b, x] of Object.entries(best)) if (x !== a.uid && b !== opt) next[b] = x;
        if (opt) next[opt] = a.uid;
        const before = bestV;
        consider(next);
        if (bestV > before + 1e-9) improved = true;
      }
    }
    if (!improved) break;
  }
  return best;
}

// ---------------------------------------------------------------------------
// Attacks
// ---------------------------------------------------------------------------

export interface AttackPlan {
  attackers: string[];
  /** Evaluation (ctx.me's perspective) after the simulated combat. */
  value: number;
  /** Evaluation after declaring no attack. */
  baseline: number;
}

/** Guaranteed combat damage if these attackers attack into all ready enemy blockers. */
function guaranteedAttackDamage(state: DuelState, me: PlayerId, attackers: readonly string[]): number {
  const atk: AttackerInfo[] = attackers.map((uid) => {
    const u = unitOf(state, uid);
    const kw = getSpiritView(state, uid).keywords;
    return { p: u.hit, drift: u.drift, overgrow: u.overgrow, phantom: kw.includes('phantom'), dread: kw.includes('dread') ? u.p : 0 };
  });
  const blk: BlockerInfo[] = [];
  for (const s of state.players[opponentOf(me)].spirits) {
    if (s.exhausted) continue;
    const u = unitOf(state, s.uid);
    blk.push({ air: u.air, t: u.t, p: u.p });
  }
  return guaranteedDamage(atk, blk);
}

/**
 * Plan an attack from a state in 'declareAttackers' (active player = ctx.me).
 * `maxEvals` caps the number of subsets simulated.
 */
export function planAttack(
  state: DuelState,
  ctx: EvalCtx,
  budget: Budget,
  maxEvals: number,
  verifyCount = 4,
  crackCheck = 0,
): AttackPlan {
  const me = ctx.me;
  const opp = opponentOf(me);
  const eligible = state.players[me].spirits.filter((s) => canAttack(state, s.uid)).map((s) => s.uid);
  const order = new Map(eligible.map((u, i) => [u, i]));
  const memo = new Map<string, number>();
  const sets = new Map<string, string[]>();
  let evals = 0;
  const defW = STYLE_WEIGHTS.midrange;

  const run = (set: readonly string[]): number => {
    const sorted = set.slice().sort((x, y) => order.get(x)! - order.get(y)!);
    const key = sorted.join(',');
    const known = memo.get(key);
    if (known !== undefined) return known;
    if (evals >= maxEvals && memo.size > 0) return -Infinity;
    evals++;
    sets.set(key, sorted);
    let v = -Infinity;
    const s1 = sim(state, { type: 'declareAttackers', player: me, attackers: sorted }, budget);
    if (s1) {
      let s2: DuelState | null = s1;
      if (s1.phase === 'declareBlockers') {
        const blocks = modelBlocks(s1, opp, defW);
        s2 = sim(s1, { type: 'declareBlockers', player: opp, blocks }, budget) ?? sim(s1, { type: 'declareBlockers', player: opp, blocks: {} }, budget);
      }
      if (s2) v = evaluate(s2, ctx);
    }
    memo.set(key, v);
    return v;
  };

  const baseline = run([]);
  if (eligible.length === 0) return { attackers: [], value: baseline, baseline };

  // Always take guaranteed lethal (counting life their Lifebond blockers could gain).
  let lifebondGain = 0;
  for (const s of state.players[opp].spirits) {
    if (s.exhausted) continue;
    const v = getSpiritView(state, s.uid);
    if (v.keywords.includes('lifebond')) lifebondGain += v.power;
  }
  if (guaranteedAttackDamage(state, me, eligible) >= state.players[opp].life + lifebondGain) {
    return { attackers: eligible, value: WIN_SCORE, baseline };
  }

  let best: string[] = [];
  let bestV = baseline;
  const consider = (set: string[]) => {
    const v = run(set);
    if (v > bestV + 1e-9) {
      bestV = v;
      best = set;
    }
  };

  // "Safe" attackers: no ready enemy blocker can kill them without losing an equal or better spirit.
  const enemyReady = state.players[opp].spirits.filter((s) => !s.exhausted).map((s) => unitOf(state, s.uid));
  const units = eligible.map((u) => unitOf(state, u));
  const safe = units
    .filter((a) =>
      enemyReady.every((b) => {
        if (!couldBlock(state, b.uid, a.uid)) return true;
        const o = clash(a, b);
        return !o.attackerDies || (o.blockerDies && b.value >= a.value * 0.9);
      }),
    )
    .map((u) => u.uid);

  consider(eligible.slice());
  if (safe.length > 0) consider(safe);
  // All but the best defenders (keep blockers home against a crack-back).
  const byDefense = units.slice().sort((x, y) => y.t + y.p * 0.5 - (x.t + x.p * 0.5));
  for (let k = 1; k <= Math.min(2, units.length - 1); k++) {
    const keep = new Set(byDefense.slice(0, k).map((u) => u.uid));
    consider(eligible.filter((u) => !keep.has(u)));
  }
  for (const u of eligible) consider([u]);

  // Hill-climb: toggle single attackers.
  for (let pass = 0; pass < 3 && evals < maxEvals; pass++) {
    let improved = false;
    for (const u of eligible) {
      if (evals >= maxEvals) break;
      const next = best.includes(u) ? best.filter((x) => x !== u) : [...best, u];
      const before = bestV;
      consider(next);
      if (bestV > before + 1e-9) improved = true;
    }
    if (!improved) break;
  }

  // The defender model may be too optimistic: re-check the best candidates
  // against a searched defence (from the defender's point of view) until the
  // best one has been verified.
  const verified = new Set<string>();
  if (verifyCount > 0 && best.length > 0) {
    const defCtx: EvalCtx = { me: opp, style: 'midrange', w: defW, knownHand: new Set() };
    for (let i = 0; i < verifyCount && !budget.exhausted; i++) {
      let topKey = '';
      let topV = -Infinity;
      for (const [k, v] of memo) {
        if (v > topV + 1e-9) {
          topV = v;
          topKey = k;
        }
      }
      if (topKey === '' || verified.has(topKey)) break;
      verified.add(topKey);
      const set = sets.get(topKey)!;
      const s1 = sim(state, { type: 'declareAttackers', player: me, attackers: set }, budget);
      if (!s1 || s1.phase !== 'declareBlockers') continue;
      const blocks = chooseBlocks(s1, opp, defCtx, new Budget(Math.min(30, Math.max(1, budget.left))));
      budget.used += 1;
      const s2 = sim(s1, { type: 'declareBlockers', player: opp, blocks }, budget);
      if (s2) memo.set(topKey, Math.min(topV, evaluate(s2, ctx)));
    }
    best = [];
    bestV = -Infinity;
    for (const [k, v] of memo) {
      if (v > bestV + 1e-9) {
        bestV = v;
        best = sets.get(k) ?? [];
      }
    }
  }

  // Two-ply check: among the finalists (and not attacking), simulate the
  // opponent's swing back and pick the plan that leaves me best off after it.
  // A modelled win only skips it once it held up against a searched defence.
  const bestKey = best.slice().sort((x, y) => order.get(x)! - order.get(y)!).join(',');
  const winVerified = bestV >= WIN_SCORE / 2 && verified.has(bestKey);
  if (crackCheck > 0 && best.length > 0 && !winVerified) {
    const ranked = [...memo.entries()]
      .filter(([k, v]) => k !== '' && v > -Infinity)
      .sort((x, y) => y[1] - x[1])
      .slice(0, crackCheck)
      .map(([k]) => k);
    ranked.push('');
    let finalKey = '';
    let finalV = -Infinity;
    for (const k of ranked) {
      if (budget.left < 40) break;
      const set = sets.get(k) ?? [];
      const v = afterCrackBack(state, set, ctx, budget);
      if (v > finalV + 1e-9) {
        finalV = v;
        finalKey = k;
      }
    }
    if (finalV > -Infinity) {
      best = sets.get(finalKey) ?? [];
      bestV = memo.get(finalKey) ?? bestV;
    }
  }
  const sorted = best.slice().sort((x, y) => order.get(x)! - order.get(y)!);
  return { attackers: sorted, value: bestV, baseline };
}

/**
 * Evaluate (from ctx.me's side) the board after: my attack with `attackers`
 * (defender blocks searched), my turn ending, and the opponent's best attack
 * back (planned with the same model, my blocks searched). Casts in between are
 * ignored. Used to keep enough defenders home.
 */
function afterCrackBack(state: DuelState, attackers: string[], ctx: EvalCtx, budget: Budget): number {
  const me = ctx.me;
  const opp = opponentOf(me);
  const defCtx: EvalCtx = { me: opp, style: 'midrange', w: STYLE_WEIGHTS.midrange, knownHand: new Set() };
  let s: DuelState | null = sim(state, { type: 'declareAttackers', player: me, attackers }, budget);
  if (!s) return -Infinity;
  if (s.phase === 'declareBlockers') {
    const blocks = chooseBlocks(s, opp, defCtx, new Budget(20));
    budget.used += 1;
    s = sim(s, { type: 'declareBlockers', player: opp, blocks }, budget);
    if (!s) return -Infinity;
  }
  if (s.phase === 'ended') return evaluate(s, ctx);
  const s1 = sim(s, { type: 'endTurn', player: me }, budget);
  if (!s1) return evaluate(s, ctx);
  if (s1.phase !== 'main1' || !hasPotentialAttacker(s1, opp)) return evaluate(s1, ctx);
  const s2 = sim(s1, { type: 'goToCombat', player: opp }, budget);
  if (!s2) return evaluate(s1, ctx);
  const plan = planAttack(s2, defCtx, budget, 14, 0, 0);
  if (plan.attackers.length === 0) return evaluate(s1, ctx);
  let s3 = sim(s2, { type: 'declareAttackers', player: opp, attackers: plan.attackers }, budget);
  if (!s3) return evaluate(s1, ctx);
  if (s3.phase === 'declareBlockers') {
    const blocks = chooseBlocks(s3, me, ctx, new Budget(20));
    budget.used += 1;
    s3 = sim(s3, { type: 'declareBlockers', player: me, blocks }, budget);
    if (!s3) return evaluate(s1, ctx);
  }
  return evaluate(s3, ctx);
}

/** Plan an attack from a main1 state (simulates goToCombat first). */
export function planAttackFromMain(
  state: DuelState,
  ctx: EvalCtx,
  budget: Budget,
  maxEvals: number,
  verifyCount = 4,
  crackCheck = 0,
): AttackPlan | null {
  if (state.phase !== 'main1' || state.active !== ctx.me) return null;
  // Not charged to the budget, so the plan matches a later planAttack on the real combat state.
  const s = sim(state, { type: 'goToCombat', player: ctx.me } as Action);
  if (!s) return null;
  return planAttack(s, ctx, budget, maxEvals, verifyCount, crackCheck);
}

/** Whether any of `me`'s spirits could attack right now. */
export function hasPotentialAttacker(state: DuelState, me: PlayerId): boolean {
  if (state.active !== me) return false;
  for (const s of state.players[me].spirits) if (canAttack(state, s.uid)) return true;
  return false;
}
