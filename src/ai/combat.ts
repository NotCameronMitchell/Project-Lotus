/**
 * Combat decisions: blocks (as the defender) and attacks (as the active player).
 *
 * Blocks: a fast heuristic (good blocks, value trades, chumps only against
 * lethal) used both for real decisions (as a seed for a simulated search) and
 * as the model of the defender when planning attacks. v0.3 (plan 4.4): the real block
 * search then tries Thickets (join moves: up to 3 more blockers on an attacker the
 * assignment doesn't kill), scored by simulation; the attack planner's defender model stays
 * one-to-one for speed. The combat model splits an attacker's damage like the engine's
 * default Rake (R-K7). The AI never sets a Rake itself.
 *
 * Attacks: evaluate candidate attacker subsets by simulating the declaration,
 * the defender's modelled blocks and the combat through the engine, then
 * scoring the resulting board. Always takes guaranteed lethal.
 */
import { canAttack, canBlock, couldBlock, findSpirit, findTalisman, getCardDef, getSpiritView, opponentOf, spurOptions } from '../engine';
import type { Action, DuelState, Keyword, PlayerId } from '../engine';
import { TRICK_RISK } from './limits';
import {
  readyEnergy,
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
import { Budget, sim, simMeter } from './sim';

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
  /** Damage it deals to the defending player if unblocked (Shears: twice its power). */
  hit: number;
  /**
   * What losing it costs (for trade decisions): its lasting value, less for a
   * Perennial card (it returns to its owner's hand).
   */
  value: number;
  /** Total card cost (0 for tokens): what the default Rake kills first (R-K7). */
  cost?: number;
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
    cost: v.isToken ? 0 : v.def.cost.generic + v.def.cost.pips.length,
  };
}

export interface Clash {
  attackerDies: boolean;
  blockerDies: boolean;
  /** Overgrow damage that still reaches the defending player. */
  excess: number;
}

/** The outcome of an attacker blocked by a Thicket (plan 4.4): per blocker, in the order given. */
export interface ThicketClash {
  attackerDies: boolean;
  blockersDie: boolean[];
  /** Overgrow damage that still reaches the defending player. */
  excess: number;
}

/** Blockers beyond this are split greedily, as the engine's default Rake does (R-K7). */
const RAKE_EXACT = 8;

/**
 * The model of the engine's default Rake (R-K7) on units. Everlasting blockers can't be killed,
 * so they are in no kill set (K1-03). Among the others, the subset whose total lethal fits the
 * attacker's power with the highest total card cost (ties: more killed, fewer Nettle blockers,
 * earlier in the list) gets lethal; the rest goes to the player if Overgrow allows (every other
 * blocker got lethal, and more is left than the Everlasting blockers' lethal, which they take
 * first), else onto a dying blocker (non-Nettle first), else onto the costliest survivor with
 * neither Everlasting nor Nettle, else the costliest non-Nettle Everlasting blocker, else the
 * costliest Nettle survivor, then the costliest Nettle Everlasting blocker (K103-R2). Returns the
 * damage per blocker and to the player.
 */
export function modelRake(power: number, lethal: readonly number[], blockers: readonly Unit[], overgrow: boolean): { split: number[]; toPlayer: number } {
  const n = blockers.length;
  const split = new Array<number>(n).fill(0);
  if (power <= 0 || n === 0) return { split, toPlayer: 0 };
  const cost = (i: number) => blockers[i].cost ?? 0;
  const mortal = blockers.map((_, i) => i).filter((i) => !blockers[i].ever);
  const ever = blockers.map((_, i) => i).filter((i) => blockers[i].ever);
  const m = mortal.length;
  let chosen: number[] = [];
  if (m <= RAKE_EXACT) {
    let bestKey: number[] | null = null;
    for (let mask = 0; mask < 1 << m; mask++) {
      let need = 0;
      let c = 0;
      let k = 0;
      let thorns = 0;
      const idx: number[] = [];
      for (let j = 0; j < m; j++) {
        if (!(mask & (1 << j))) continue;
        const i = mortal[j];
        need += lethal[i];
        c += cost(i);
        k++;
        if (blockers[i].thorns) thorns++;
        idx.push(i);
      }
      if (need > power) continue;
      // Higher cost, more killed, fewer Nettle, then the earliest blockers.
      const key = [c, k, -thorns, ...idx.map((i) => -i)];
      let better = bestKey === null;
      if (bestKey) {
        for (let j = 0; j < Math.max(key.length, bestKey.length); j++) {
          const a = key[j] ?? -Infinity;
          const b = bestKey[j] ?? -Infinity;
          if (a !== b) {
            better = a > b;
            break;
          }
        }
      }
      if (better) {
        bestKey = key;
        chosen = idx;
      }
    }
  } else {
    let left = power;
    const order = mortal.slice().sort((x, y) => cost(y) - cost(x) || Number(blockers[x].thorns) - Number(blockers[y].thorns) || x - y);
    for (const i of order) {
      if (lethal[i] <= left) {
        chosen.push(i);
        left -= lethal[i];
      }
    }
  }
  let left = power;
  for (const i of chosen) {
    split[i] = lethal[i];
    left -= lethal[i];
  }
  let toPlayer = 0;
  if (left > 0) {
    const everLethal = ever.reduce((t, i) => t + lethal[i], 0);
    if (overgrow && chosen.length === m && left > everLethal) {
      for (const i of ever) split[i] = lethal[i];
      toPlayer = left - everLethal;
    } else {
      const byNettleThenCost = (x: number, y: number) => Number(blockers[x].thorns) - Number(blockers[y].thorns) || cost(y) - cost(x) || x - y;
      const dying = chosen.slice().sort((x, y) => Number(blockers[x].thorns) - Number(blockers[y].thorns) || x - y)[0];
      const survivors = mortal.filter((i) => !chosen.includes(i)).sort(byNettleThenCost);
      const lasting = ever.slice().sort(byNettleThenCost);
      // A survivor without Nettle, then an Everlasting blocker without Nettle, then the Nettle ones (K103-R2).
      const calm = (i: number) => !blockers[i].thorns;
      const pick = dying ?? survivors.find(calm) ?? lasting.find(calm) ?? survivors[0] ?? lasting[0];
      if (pick !== undefined) split[pick] += left;
    }
  }
  return { split, toPlayer };
}

/**
 * Outcome of attacker `a` blocked by the Thicket `bs` (plan 4.4), following the engine's
 * damage steps: with Whipcrack or Shears in the fight, first-step strikers deal damage first
 * (a spirit that falls then deals nothing later), then the rest (and Shears again, re-split
 * among the survivors). The attacker's damage is split by the default Rake (`modelRake`); the
 * blockers' damage is summed. Nettle pricks back 1 per damaging hit (its Blightsting applies);
 * Everlasting spirits don't fall to damage or Blightsting.
 */
export function thicketClash(a: Unit, bs: readonly Unit[]): ThicketClash {
  const aFirst = a.quick || a.twin;
  const split = aFirst || bs.some((b) => b.quick || b.twin);
  const n = bs.length;
  let aDmg = 0;
  let aVen = false;
  let aAlive = true;
  const bDmg = new Array<number>(n).fill(0);
  const bVen = new Array<boolean>(n).fill(false);
  const bAlive = new Array<boolean>(n).fill(true);
  let excess = 0;
  for (let step = split ? 1 : 0; step <= (split ? 2 : 0); step++) {
    const aDeals = aAlive && (step === 0 || (step === 1 ? aFirst : !a.quick));
    const dealers = bs.map((b, i) => bAlive[i] && aAlive && (step === 0 || (step === 1 ? b.quick || b.twin : !b.quick)));
    if (aDeals && a.p > 0) {
      const alive = bs.map((_, i) => i).filter((i) => bAlive[i]);
      if (alive.length === 0) {
        // Blocked, with every blocker gone: only Overgrow reaches the player (R-K3).
        if (a.overgrow) excess += a.p;
      } else {
        const lethal = alive.map((i) => (a.venom ? 1 : Math.max(1, bs[i].t - bDmg[i])));
        const r = modelRake(a.p, lethal, alive.map((i) => bs[i]), a.overgrow);
        excess += r.toPlayer;
        alive.forEach((i, j) => {
          const d = r.split[j];
          if (d <= 0) return;
          bDmg[i] += d;
          if (a.venom) bVen[i] = true;
          if (bs[i].thorns) {
            aDmg += 1;
            if (bs[i].venom) aVen = true;
          }
        });
      }
    }
    bs.forEach((b, i) => {
      if (!dealers[i] || b.p <= 0) return;
      aDmg += b.p;
      if (b.venom) aVen = true;
      if (a.thorns) {
        bDmg[i] += 1;
        if (a.venom) bVen[i] = true;
      }
    });
    bs.forEach((b, i) => {
      if (bAlive[i] && !b.ever && (bVen[i] || bDmg[i] >= b.t)) bAlive[i] = false;
    });
    if (aAlive && !a.ever && (aVen || aDmg >= a.t)) aAlive = false;
  }
  return { attackerDies: !aAlive, blockersDie: bAlive.map((x) => !x), excess };
}

/** Outcome of attacker `a` blocked by `b` alone: a one-blocker Thicket. */
export function clash(a: Unit, b: Unit): Clash {
  const r = thicketClash(a, [b]);
  return { attackerDies: r.attackerDies, blockerDies: r.blockersDie[0], excess: r.excess };
}

// ---------------------------------------------------------------------------
// Public combat tricks (WP-14, K1-02)
// ---------------------------------------------------------------------------

/** Keyword grants that change a fight's outcome (and never a block's legality). */
const TRICK_GRANTS: ReadonlySet<Keyword> = new Set<Keyword>(['everlasting', 'quickstrike', 'twinstrike', 'venom', 'overgrow', 'thorns']);

/**
 * A usable Spur that changes a fight: every effect a buff, or a combat keyword grant, on its
 * target (or on its own spirit). Spurs, readiness and energy are public, so the AI may plan
 * around them (unlike hidden Windsown cards, plan 4.4).
 */
export interface CombatTrick {
  uid: string;
  index: number;
  dp: number;
  dt: number;
  grants: Keyword[];
  /** Helps its own side (a pump or a grant) rather than shrinking an enemy. */
  helpful: boolean;
  /** The spirits it may change. */
  targets: ReadonlySet<string>;
}

/** At most this many tricks of one side are weighed per combat (K1-02: a cap for the budget). */
const MAX_TRICKS = 2;

/**
 * `side`'s ready Spurs with combat effects whose cost it can pay from ready energy now:
 * public information only (permanents, readiness and energy; never a hand).
 */
export function publicCombatTricks(state: DuelState, side: PlayerId): CombatTrick[] {
  const out: CombatTrick[] = [];
  const seen = new Set<string>();
  for (const o of spurOptions(state, side)) {
    const perm = findSpirit(state, o.uid) ?? findTalisman(state, o.uid);
    if (!perm) continue;
    const ab = getCardDef(perm.defId).abilities?.[o.index];
    if (!ab || ab.kind !== 'spur' || ab.effects.length === 0) continue;
    let dp = 0;
    let dt = 0;
    const grants: Keyword[] = [];
    let to: string | null = null;
    let ok = true;
    for (const e of ab.effects) {
      const eto: string | null = 'to' in e ? (e.to ?? null) : null;
      if (eto !== 'target' && eto !== 'self') ok = false;
      else if (to !== null && to !== eto) ok = false;
      else if (e.kind === 'buff') {
        dp += e.power;
        dt += e.toughness;
      } else if (e.kind === 'grantKeyword' && TRICK_GRANTS.has(e.keyword)) grants.push(e.keyword);
      else ok = false;
      if (!ok) break;
      to = eto;
    }
    if (!ok || (dp === 0 && dt === 0 && grants.length === 0)) continue;
    const helpful = dp >= 0 && dt >= 0;
    if (!helpful && (dp > 0 || dt > 0 || grants.length > 0)) continue;
    const targets = new Set<string>(to === 'self' ? [o.uid] : o.targets.flatMap((t) => (t.kind === 'spirit' ? [t.uid] : [])));
    if (targets.size === 0) continue;
    // Copies of one Spur on one card do the same thing: weigh one.
    const key = `${perm.defId}:${o.index}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ uid: o.uid, index: o.index, dp, dt, grants, helpful, targets });
    if (out.length >= MAX_TRICKS) break;
  }
  return out;
}

/** A unit as a trick leaves it. */
function tricked(u: Unit, tr: CombatTrick): Unit {
  const twin = u.twin || tr.grants.includes('twinstrike');
  const p = Math.max(0, u.p + tr.dp);
  return {
    ...u,
    p,
    t: u.t + tr.dt,
    twin,
    quick: (u.quick || tr.grants.includes('quickstrike')) && !twin,
    ever: u.ever || tr.grants.includes('everlasting'),
    venom: u.venom || tr.grants.includes('venom'),
    overgrow: u.overgrow || tr.grants.includes('overgrow'),
    thorns: u.thorns || tr.grants.includes('thorns'),
    hit: twin ? 2 * p : p,
  };
}

/** The state with a trick's effect on `target` (its cost is not paid: only the fight is scored). */
function withTrick(state: DuelState, tr: CombatTrick, target: string): DuelState | null {
  const sp = findSpirit(state, target);
  if (!sp) return null;
  const ps = state.players[sp.owner];
  const spirits = ps.spirits.map((x) =>
    x.uid === target ? { ...x, tempPower: x.tempPower + tr.dp, tempToughness: x.tempToughness + tr.dt, tempKeywords: [...x.tempKeywords, ...tr.grants] } : x,
  );
  return { ...state, players: { ...state.players, [sp.owner]: { ...ps, spirits } } };
}

/** Value the trick user (`user`) gains from a fight's outcome change: kills made and losses saved. */
function fightSwing(a: Unit, team: readonly Unit[], before: ThicketClash, after: ThicketClash, userAttacks: boolean): number {
  let g = 0;
  const aSign = userAttacks ? 1 : -1;
  if (before.attackerDies && !after.attackerDies) g += aSign * a.value;
  if (!before.attackerDies && after.attackerDies) g -= aSign * a.value;
  team.forEach((b, i) => {
    if (before.blockersDie[i] && !after.blockersDie[i]) g -= aSign * b.value;
    if (!before.blockersDie[i] && after.blockersDie[i]) g += aSign * b.value;
  });
  return g;
}

/**
 * The defender's best public trick against these attackers (K1-02): a block it makes good,
 * from the modelled blocks with one blocker (re)assigned, and the trick's target. Null when
 * no trick turns a block into a kill.
 */
function defenderTrick(setup: BlockSetup, tricks: readonly CombatTrick[], blocks: Record<string, string>): { blocks: Record<string, string>; trick: CombatTrick; target: string } | null {
  const by = blockersByAttacker(setup, blocks);
  let best: { blocks: Record<string, string>; trick: CombatTrick; target: string } | null = null;
  let bestG = 0;
  for (const tr of tricks) {
    for (const a of setup.attackers) {
      const team0 = (by.get(a.uid) ?? []).slice();
      for (const b of setup.blockers) {
        if (!setup.can.get(b.uid)!.has(a.uid)) continue;
        const target = tr.helpful ? b.uid : a.uid;
        if (!tr.targets.has(target)) continue;
        const team = team0.some((x) => x.uid === b.uid) ? team0 : [...team0, b];
        const before = thicketClash(a, team);
        const after = tr.helpful ? thicketClash(a, team.map((x) => (x.uid === b.uid ? tricked(x, tr) : x))) : thicketClash(tricked(a, tr), team);
        if (!after.attackerDies) continue;
        // A new block counts its own cost too: before the trick, b wasn't in this fight.
        let g = fightSwing(a, team, before, after, false);
        if (!team0.some((x) => x.uid === b.uid)) g = (before.attackerDies ? 0 : a.value) - team.reduce((n, x, i) => n + (after.blockersDie[i] ? x.value : 0), 0);
        if (g > bestG + 1e-9) {
          bestG = g;
          const next: Record<string, string> = {};
          for (const [k, x] of Object.entries(blocks)) if (k !== b.uid) next[k] = x;
          next[b.uid] = a.uid;
          best = { blocks: next, trick: tr, target };
        }
      }
    }
  }
  return best;
}

/**
 * The attacker's best public trick at Brink against these blocks (K1-02): a pump on one of
 * its attackers or a shrink on a blocker. Null when none changes a fight in its favour.
 */
function attackerTrick(setup: BlockSetup, tricks: readonly CombatTrick[], blocks: Record<string, string>): { trick: CombatTrick; target: string } | null {
  const by = blockersByAttacker(setup, blocks);
  let best: { trick: CombatTrick; target: string } | null = null;
  let bestG = 0;
  for (const tr of tricks) {
    for (const a of setup.attackers) {
      const team = by.get(a.uid);
      if (!team) {
        // Unblocked: a pump only adds face damage, which counts near a kill (the sim decides).
        if (tr.helpful && tr.dp > 0 && tr.targets.has(a.uid) && tr.dp > bestG) {
          bestG = tr.dp;
          best = { trick: tr, target: a.uid };
        }
        continue;
      }
      const before = thicketClash(a, team);
      if (tr.helpful) {
        if (!tr.targets.has(a.uid)) continue;
        const g = fightSwing(a, team, before, thicketClash(tricked(a, tr), team), true);
        if (g > bestG + 1e-9) {
          bestG = g;
          best = { trick: tr, target: a.uid };
        }
      } else {
        for (const b of team) {
          if (!tr.targets.has(b.uid)) continue;
          const g = fightSwing(a, team, before, thicketClash(a, team.map((x) => (x.uid === b.uid ? tricked(x, tr) : x))), true);
          if (g > bestG + 1e-9) {
            bestG = g;
            best = { trick: tr, target: b.uid };
          }
        }
      }
    }
  }
  return best;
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

/** Each attacker's blockers in these blocks (a Thicket when there are several). */
function blockersByAttacker(setup: BlockSetup, blocks: Record<string, string>): Map<string, Unit[]> {
  const out = new Map<string, Unit[]>();
  for (const [b, a] of Object.entries(blocks)) {
    const bu = setup.blockers.find((x) => x.uid === b);
    if (!bu) continue;
    const list = out.get(a);
    if (list) list.push(bu);
    else out.set(a, [bu]);
  }
  return out;
}

/** Damage the defender takes with these blocks (combat damage only). */
function incomingDamage(setup: BlockSetup, blocks: Record<string, string>): number {
  const by = blockersByAttacker(setup, blocks);
  let dmg = 0;
  for (const a of setup.attackers) {
    const bs = by.get(a.uid);
    dmg += bs ? thicketClash(a, bs).excess : a.hit;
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
  // The search runs on plain arrays (it can visit RESCUE_NODES nodes per call): each option as
  // its blocker's index in setup.blockers, `used` per blocker index, and `pick[i]` the blocker
  // index attacker i has on the current path (-1: unblocked). The order of visits, the node
  // count and the result are those of a search on uid strings.
  const blockerAt = new Map(setup.blockers.map((b, k) => [b.uid, k]));
  const optB = options.map((list) => list.map((o) => blockerAt.get(o.b.uid)!));
  const optDmg = options.map((list) => list.map((o) => o.dmg));
  const optVal = options.map((list) => list.map((o) => o.val));
  const used = new Uint8Array(setup.blockers.length);
  const pick = new Int32Array(atk.length).fill(-1);
  let best: Record<string, string> = {};
  let bestDmg = Infinity;
  let bestVal = -Infinity;
  let nodes = 0;
  const go = (i: number, dmg: number, val: number): void => {
    if (++nodes > RESCUE_NODES) return;
    // Damage only grows: prune hopeless branches.
    const survives = bestDmg < threshold;
    if (survives ? dmg >= threshold : dmg > bestDmg) return;
    if (i === atk.length) {
      const better = dmg < threshold ? !survives || val > bestVal : dmg < bestDmg || (dmg === bestDmg && val > bestVal);
      if (better) {
        // Keys in attacker order: the order in which the path set them.
        best = {};
        for (let j = 0; j < atk.length; j++) if (pick[j] >= 0) best[setup.blockers[pick[j]].uid] = atk[j].uid;
        bestDmg = dmg;
        bestVal = val;
      }
      return;
    }
    const ob = optB[i];
    const od = optDmg[i];
    const ov = optVal[i];
    for (let j = 0; j < ob.length; j++) {
      const b = ob[j];
      if (used[b]) continue;
      used[b] = 1;
      pick[i] = b;
      go(i + 1, dmg + od[j], val + ov[j]);
      pick[i] = -1;
      used[b] = 0;
    }
    go(i + 1, dmg + atk[i].hit, val);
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
  // The attacker's public Spurs (K1-02): each block set also faces its best one at Brink.
  const tricks = publicCombatTricks(state, opponentOf(me));
  const consider = (b: Record<string, string>): number => {
    const key = blocksKey(b);
    const known = tried.get(key);
    if (known !== undefined) return known;
    if (budget.exhausted && tried.size > 0) return -Infinity;
    const s = sim(state, { type: 'declareBlockers', player: me, blocks: b }, budget);
    let v = s ? evaluate(s, ctx) : -Infinity;
    if (s && tricks.length > 0 && !(s.phase === 'ended' && s.winner !== me)) {
      const t = attackerTrick(setup, tricks, b);
      const st = t ? withTrick(state, t.trick, t.target) : null;
      const s3 = st ? sim(st, { type: 'declareBlockers', player: me, blocks: b }, budget) : null;
      if (s3) v = Math.min(v, evaluate(s3, ctx));
    }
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

  // Thickets (plan 4.4): join moves. An attacker the current assignment doesn't kill may get
  // up to 3 more blockers, one at a time: the free blockers the model says help most are
  // each scored by simulation, and the best is kept while it improves the score.
  const byValue = setup.attackers.slice().sort((x, y) => y.value - x.value);
  for (const a of byValue) {
    // First the smallest killing Thicket the model finds: free blockers join by rank until the
    // attacker dies (at most MAX_JOINS more). Single joins alone can't reach it when each one
    // is a chump on its own (a 5/5 against a 3/3 and a 2/2).
    if (!budget.exhausted) {
      const team = (blockersByAttacker(setup, best).get(a.uid) ?? []).slice();
      if (team.length === 0 || !thicketClash(a, team).attackerDies) {
        const next = { ...best };
        let free = setup.blockers.filter((b) => best[b.uid] === undefined && setup.can.get(b.uid)!.has(a.uid));
        for (let added = 0; added < MAX_JOINS && free.length > 0; added++) {
          const pick = free.reduce((x, y) => (joinRank(a, team, y) > joinRank(a, team, x) ? y : x));
          team.push(pick);
          next[pick.uid] = a.uid;
          free = free.filter((b) => b !== pick);
          if (team.length >= 2 && thicketClash(a, team).attackerDies) {
            consider(next);
            break;
          }
        }
      }
    }
    for (let added = 0; added < MAX_JOINS && !budget.exhausted; added++) {
      const current = blockersByAttacker(setup, best).get(a.uid) ?? [];
      if (current.length > 0 && thicketClash(a, current).attackerDies) break;
      const free = setup.blockers.filter((b) => best[b.uid] === undefined && setup.can.get(b.uid)!.has(a.uid));
      if (free.length === 0) break;
      const ranked = free
        .map((b) => ({ b, k: joinRank(a, current, b) }))
        .sort((x, y) => y.k - x.k)
        .slice(0, JOIN_TRIES);
      const before = bestV;
      const base = best;
      for (const { b } of ranked) {
        if (budget.exhausted) break;
        consider({ ...base, [b.uid]: a.uid });
      }
      if (!(bestV > before + 1e-9)) break;
    }
  }
  return best;
}

/** At most this many blockers join one attacker's Thicket (plan 4.4). */
const MAX_JOINS = 3;
/** Free blockers scored by simulation per join move. */
const JOIN_TRIES = 2;

/** Model rank of adding `b` to the attacker's blockers: a kill first, then the fewest losses. */
function joinRank(a: Unit, current: readonly Unit[], b: Unit): number {
  const with_ = [...current, b];
  const r = thicketClash(a, with_);
  let lost = 0;
  r.blockersDie.forEach((d, i) => {
    if (d) lost += with_[i].value;
  });
  return (r.attackerDies ? 100 + a.value : 0) - lost + 0.1 * b.p;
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

/**
 * Attackers in a close trade under these (modelled) blocks: either side's damage is within 1
 * of the other's toughness, so one trick could turn it (plan 4.4).
 */
function closeTrades(state: DuelState, blocks: Record<string, string>): number {
  let n = 0;
  const seen = new Set<string>();
  for (const [b, a] of Object.entries(blocks)) {
    if (seen.has(a) || !findSpirit(state, a) || !findSpirit(state, b)) continue;
    const au = unitOf(state, a);
    const bu = unitOf(state, b);
    if (Math.abs(bu.p - au.t) <= 1 || Math.abs(au.p - bu.t) <= 1) {
      seen.add(a);
      n++;
    }
  }
  return n;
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
  const trickEnergy = state.players[opp].hand.length > 0 ? readyEnergy(state, opp) : 0;
  // The defender's public Spurs (K1-02): each attack also faces the block its best one makes good.
  const tricks = publicCombatTricks(state, opp);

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
      let close = 0;
      let blocks: Record<string, string> | null = null;
      let setup: BlockSetup | null = null;
      if (s1.phase === 'declareBlockers') {
        // modelBlocks, with the setup kept for the trick check below.
        setup = blockSetup(s1, opp);
        blocks = heuristicBlocks(setup, defW, { trades: true });
        close = closeTrades(s1, blocks);
        s2 = sim(s1, { type: 'declareBlockers', player: opp, blocks }, budget) ?? sim(s1, { type: 'declareBlockers', player: opp, blocks: {} }, budget);
      }
      if (s2) v = evaluate(s2, ctx);
      if (s2 && blocks && setup && tricks.length > 0 && !(s2.phase === 'ended' && s2.winner === me)) {
        const t = defenderTrick(setup, tricks, blocks);
        const st = t ? withTrick(s1, t.trick, t.target) : null;
        const s3 = st && t ? sim(st, { type: 'declareBlockers', player: opp, blocks: t.blocks }, budget) : null;
        if (s3) v = Math.min(v, evaluate(s3, ctx));
      }
      // Playing around tricks (plan 4.4): each energy they leave ready is a small risk per
      // attacker in a close trade, while they hold cards (counts and energy are public).
      if (s2 && s2.phase !== 'ended' && close > 0 && trickEnergy > 0) v -= TRICK_RISK * trickEnergy * close;
    }
    memo.set(key, v);
    return v;
  };

  const baseline = run([]);
  if (eligible.length === 0) return { attackers: [], value: baseline, baseline };

  // Always take guaranteed lethal (counting life their Heartsap blockers could gain).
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

  // "Safe" attackers: no ready enemy blocker can kill them without losing an equal or better
  // spirit, and (Thickets, plan 4.4) no pair of their potential blockers, nor a triple when
  // they have 4 or more ready spirits, has total power at least the attacker's toughness.
  const enemyReady = state.players[opp].spirits.filter((s) => !s.exhausted).map((s) => unitOf(state, s.uid));
  const units = eligible.map((u) => unitOf(state, u));
  const gang = enemyReady.length >= 4 ? 3 : 2;
  const safe = units
    .filter((a) => {
      const can = enemyReady.filter((b) => couldBlock(state, b.uid, a.uid));
      const single = can.every((b) => {
        const o = clash(a, b);
        return !o.attackerDies || (o.blockerDies && b.value >= a.value * 0.9);
      });
      if (!single) return false;
      if (a.ever || can.length < 2) return true;
      const powers = can.map((b) => b.p).sort((x, y) => y - x);
      let sum = 0;
      for (let i = 0; i < Math.min(gang, powers.length); i++) sum += powers[i];
      return sum < a.t;
    })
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

// ---------------------------------------------------------------------------
// The attack plan memo (WP-09, sim wall time)
// ---------------------------------------------------------------------------

/**
 * The full-size attack plan of the last main-1 combat check (`decideMain`), kept for the
 * `declareAttackers` decision that follows it. That decision used to plan the same attack again
 * on the same state: about a fifth of all AI time in self-play. It is a pure memo: the plan is
 * reused only when every input is the same (the state's fingerprint, the side, the style, the
 * known hand and the limits), so the AI chooses exactly what it chose before. Any difference
 * (the opponent cast something at Rustle, a card was drawn) misses and plans afresh. One entry,
 * so it holds no history; a worker or a sim process each have their own.
 */
let planMemo: { key: string; plan: AttackPlan; sims: number } | null = null;

/** Hits and misses of the memo (tests and sims read them; no decision does). */
export const planMemoStats = { hits: 0, misses: 0 };

/** Everything `planAttack` reads, as one string: the state without its events and log (they are output, never read). */
function planKey(state: DuelState, ctx: EvalCtx, budget: number, maxEvals: number, verifyCount: number, crackCheck: number): string {
  const st = JSON.stringify(state, (k, v) => (k === 'events' || k === 'log' ? undefined : v));
  return `${ctx.me}|${ctx.style}|${[...ctx.knownHand].sort().join(',')}|${budget}|${maxEvals}|${verifyCount}|${crackCheck}|${st}`;
}

/**
 * `planAttack` with a fresh budget of `budget` sims, through the one-entry memo. Use it only
 * where the inputs repeat: the main-1 combat check and the attack decision right after it.
 */
export function planAttackMemo(
  state: DuelState,
  ctx: EvalCtx,
  budget: number,
  maxEvals: number,
  verifyCount: number,
  crackCheck: number,
): AttackPlan {
  const key = planKey(state, ctx, budget, maxEvals, verifyCount, crackCheck);
  if (planMemo && planMemo.key === key) {
    planMemoStats.hits++;
    // The decision trace still counts the sims the plan took (plan 4.5): the same position
    // gives the same answer and the same sim count, whichever call made the plan.
    simMeter.calls += planMemo.sims;
    const p = planMemo.plan;
    return { attackers: p.attackers.slice(), value: p.value, baseline: p.baseline };
  }
  planMemoStats.misses++;
  const before = simMeter.calls;
  const plan = planAttack(state, ctx, new Budget(budget), maxEvals, verifyCount, crackCheck);
  planMemo = { key, plan: { attackers: plan.attackers.slice(), value: plan.value, baseline: plan.baseline }, sims: simMeter.calls - before };
  return plan;
}

/** Forget the memo (tests). */
export function clearPlanMemo(): void {
  planMemo = null;
}

/**
 * The main-1 combat check: `planAttackFromMain` at full size, through the memo, so the
 * `declareAttackers` decision that follows finds the same plan (same limits, so both agree).
 */
export function planAttackFromMainMemo(
  state: DuelState,
  ctx: EvalCtx,
  budget: number,
  maxEvals: number,
  verifyCount: number,
  crackCheck: number,
): AttackPlan | null {
  if (state.phase !== 'main1' || state.active !== ctx.me) return null;
  const s = sim(state, { type: 'goToCombat', player: ctx.me } as Action);
  if (!s) return null;
  return planAttackMemo(s, ctx, budget, maxEvals, verifyCount, crackCheck);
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
