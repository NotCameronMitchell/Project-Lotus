/**
 * Thickets and the Rake (plan 1.13, R-K4–R-K8) and the Glimpse (2.2, 5.6).
 *
 * - `lethalFor`, `rakeMatters`, `defaultRake` and `validRake` are pure queries on public state,
 *   used by combat damage, the human's Rake sheet, the Rake stop (R-A4) and the AI.
 * - `glimpseCombat` plays out, on a clone with a quiet context, what combat does if nobody adds
 *   anything more: the Bud (with an optional previewed trick on top), then both damage steps.
 */
import { castToBud, spurToBud, unfurlTop, assumedAnswer, answerChoice } from './bud';
import { cloneState } from './clone';
import { startDamage } from './combat';
import { getCardDef } from './db';
import { validateAction } from './duel';
import { Ctx } from './resolve';
import { opponentOf } from './types';
import type { Action, DuelState, GameEvent, PlayerId, RakeSplit } from './types';
import { computeStats, findSpirit, hasKeyword } from './views';

/** The blockers still blocking `attacker` (on the battlefield), in battlefield order (R-K3). */
export function currentBlockers(state: DuelState, attacker: string): string[] {
  const c = state.combat;
  if (!c || !findSpirit(state, attacker)) return [];
  const out: string[] = [];
  for (const s of state.players[opponentOf(state.active)].spirits) if (c.blocks[s.uid] === attacker) out.push(s.uid);
  return out;
}

/**
 * The damage that is lethal to `blocker` from `attacker` (R-K4): its toughness minus the damage
 * already marked, at least 1; 1 if the attacker has Blightsting. Everlasting doesn't change it.
 */
export function lethalFor(s: DuelState, blocker: string, attacker: string): number {
  const a = findSpirit(s, attacker);
  if (a && hasKeyword(a, getCardDef(a.defId), 'venom')) return 1;
  const b = findSpirit(s, blocker);
  if (!b) return 1;
  return Math.max(1, computeStats(s, b).toughness - b.damage);
}

const attackerPower = (s: DuelState, attacker: string): number => {
  const a = findSpirit(s, attacker);
  return a ? Math.max(0, computeStats(s, a).power) : 0;
};

const hasOvergrow = (s: DuelState, attacker: string): boolean => {
  const a = findSpirit(s, attacker);
  return !!a && hasKeyword(a, getCardDef(a.defId), 'overgrow');
};

/** R-K6: the attacker has two or more current blockers and can't kill them all. */
export function rakeMatters(s: DuelState, attacker: string): boolean {
  const blockers = currentBlockers(s, attacker);
  if (blockers.length < 2) return false;
  let sum = 0;
  for (const b of blockers) sum += lethalFor(s, b, attacker);
  return attackerPower(s, attacker) < sum;
}

interface BlockerInfo {
  uid: string;
  /** Battlefield index among the current blockers. */
  i: number;
  lethal: number;
  cost: number;
  nettle: boolean;
}

/** Exact subset search up to this many blockers (2^8 = 256 subsets); greedy by cost beyond (R-K7). */
const EXACT_LIMIT = 8;

/**
 * The best set of blockers to kill (R-K7 steps 1–2): among the subsets whose total lethal fits
 * the power, the highest total card cost, then more blockers killed, then fewer Nettle blockers
 * touched, then battlefield order (the earliest blockers). Returns indexes into `info`.
 */
function bestKillSet(info: readonly BlockerInfo[], power: number): number[] {
  const n = info.length;
  if (n > EXACT_LIMIT) {
    const order = info.slice().sort((a, b) => b.cost - a.cost || Number(a.nettle) - Number(b.nettle) || a.i - b.i);
    const out: number[] = [];
    let left = power;
    for (const b of order) {
      if (b.lethal <= left) {
        out.push(b.i);
        left -= b.lethal;
      }
    }
    return out.sort((x, y) => x - y);
  }
  let best: number[] = [];
  let bestCost = 0;
  let bestNettle = 0;
  for (let mask = 1; mask < 1 << n; mask++) {
    let lethal = 0;
    let cost = 0;
    let nettle = 0;
    const set: number[] = [];
    for (let k = 0; k < n; k++) {
      if (!(mask & (1 << k))) continue;
      lethal += info[k].lethal;
      cost += info[k].cost;
      if (info[k].nettle) nettle++;
      set.push(k);
    }
    if (lethal > power) continue;
    const better =
      cost !== bestCost
        ? cost > bestCost
        : set.length !== best.length
          ? set.length > best.length
          : nettle !== bestNettle
            ? nettle < bestNettle
            : earlier(set, best);
    if (better) {
      best = set;
      bestCost = cost;
      bestNettle = nettle;
    }
  }
  return best;
}

/** `a` comes first in battlefield order: at the first index where the sets differ, `a`'s is smaller. */
function earlier(a: readonly number[], b: readonly number[]): boolean {
  for (let k = 0; k < Math.min(a.length, b.length); k++) if (a[k] !== b[k]) return a[k] < b[k];
  return a.length > b.length;
}

/**
 * The default Rake (R-K7), deterministic: lethal to the best kill set, then the leftover to the
 * defending player if Overgrow allows (every blocker has lethal), else on a blocker that is
 * already dying (non-Nettle first), else on the highest-cost survivor that isn't Nettle, else on
 * the highest-cost survivor. With no current blocker, all of the power goes to the player when
 * the attacker is unblocked or has Overgrow (R-K3), otherwise nowhere.
 */
export function defaultRake(s: DuelState, attacker: string): RakeSplit {
  const power = attackerPower(s, attacker);
  const blockers = currentBlockers(s, attacker);
  if (blockers.length === 0) {
    const blocked = !!s.combat?.blocked.includes(attacker);
    return { blockers: {}, toPlayer: !blocked || hasOvergrow(s, attacker) ? power : 0 };
  }
  const info: BlockerInfo[] = blockers.map((uid, i) => {
    const sp = findSpirit(s, uid)!;
    const def = getCardDef(sp.defId);
    return {
      uid,
      i,
      lethal: lethalFor(s, uid, attacker),
      cost: Math.max(0, def.cost.generic) + def.cost.pips.length,
      nettle: hasKeyword(sp, def, 'thorns'),
    };
  });
  const split: Record<string, number> = {};
  for (const b of info) split[b.uid] = 0;
  const kill = bestKillSet(info, power);
  let left = power;
  for (const k of kill) {
    split[info[k].uid] = info[k].lethal;
    left -= info[k].lethal;
  }
  let toPlayer = 0;
  if (left > 0) {
    const dying = new Set(kill);
    const survivors = info.filter((b) => !dying.has(b.i)).sort((a, b) => b.cost - a.cost || a.i - b.i);
    if (survivors.length === 0 && hasOvergrow(s, attacker)) toPlayer = left;
    else {
      const pick =
        kill.map((k) => info[k]).find((b) => !b.nettle) ??
        (kill.length > 0 ? info[kill[0]] : undefined) ??
        survivors.find((b) => !b.nettle) ??
        survivors[0];
      split[pick.uid] += left;
    }
  }
  return { blockers: split, toPlayer };
}

/**
 * Is a manual Rake still valid for `attacker` now (R-K8)? Every blocker it names is a current
 * blocker, every amount is a whole number ≥ 0, all of the current power is assigned, and damage
 * goes to the player only with Overgrow and once every current blocker has lethal (R-K4).
 */
export function validRake(s: DuelState, attacker: string, split: RakeSplit): boolean {
  if (!split || typeof split !== 'object' || !split.blockers || typeof split.blockers !== 'object') return false;
  const blockers = currentBlockers(s, attacker);
  if (blockers.length === 0) return false;
  const ok = (n: unknown): n is number => typeof n === 'number' && Number.isInteger(n) && n >= 0;
  if (!ok(split.toPlayer)) return false;
  let sum = split.toPlayer;
  for (const [uid, n] of Object.entries(split.blockers)) {
    if (!blockers.includes(uid) || !ok(n)) return false;
    sum += n;
  }
  if (sum !== attackerPower(s, attacker)) return false;
  if (split.toPlayer > 0) {
    if (!hasOvergrow(s, attacker)) return false;
    for (const b of blockers) if ((split.blockers[b] ?? 0) < lethalFor(s, b, attacker)) return false;
  }
  return true;
}

// ---------------------------------------------------------------------------
// The Glimpse (2.2)
// ---------------------------------------------------------------------------

/** What combat does if nobody adds anything more (2.2, 5.6). */
export interface GlimpseResult {
  /** Spirits on the battlefield now that fall (battlefield order of their first fall). */
  falls: string[];
  /** Damage dealt to each spirit on the battlefield now (combat damage, pricks and abilities). */
  damage: Record<string, number>;
  /** Each player's life change. */
  life: Record<PlayerId, number>;
  /** Spirits and players whose outcome a random pick decides (it differs between two public seeds). */
  uncertain: Array<string | PlayerId>;
}

/** A seed from public information only (like the AI's `planningView`, 4.1): the real RNG never shows. */
function publicSeed(turn: number, nextUid: number, salt: number): number {
  let h = (Math.imul(turn | 0, 0x9e3779b1) ^ Math.imul(nextUid | 0, 0x85ebca6b) ^ Math.imul(salt | 0, 0xc2b2ae35) ^ 0x2545f491) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d);
  h = Math.imul(h ^ (h >>> 15), 0x846ca68b);
  h ^= h >>> 16;
  return h >>> 0;
}

interface Run {
  fell: Set<string>;
  falls: string[];
  damage: Map<string, number>;
  life: Record<PlayerId, number>;
  random: boolean;
}

/** One playout on a clone seeded with `seed`. */
function playout(s: DuelState, preview: Action | undefined, seed: number): Run {
  const st = cloneState(s);
  st.rng = seed;
  const ctx = new Ctx(st, { assumePass: 'both' });
  ctx.quiet = true;
  const startLife = { player: st.players.player.life, enemy: st.players.enemy.life };
  const present = new Set<string>();
  for (const p of ['player', 'enemy'] as const) for (const sp of st.players[p].spirits) present.add(sp.uid);

  // Open choices take their assumed answers (R-P10).
  for (let guard = 0; st.choices.length > 0 && guard < 64; guard++) answerChoice(ctx, assumedAnswer(st, st.choices[0]));
  // 1. The previewed trick goes on top, exactly as if cast now.
  if (preview && (preview.type === 'cast' || preview.type === 'spur') && validateAction(st, preview) === null) {
    if (preview.type === 'cast') castToBud(ctx, preview.player, preview.uid, preview.target);
    else spurToBud(ctx, preview.player, preview.uid, preview.index, preview.target);
  }
  // 2. The whole Bud unfurls, top first, with assumed answers; abilities resolve at once.
  for (let guard = 0; st.bud.length > 0 && st.phase !== 'ended' && guard < 1000; guard++) {
    unfurlTop(ctx);
    for (let g = 0; st.choices.length > 0 && g < 64; g++) answerChoice(ctx, assumedAnswer(st, st.choices[0]));
  }
  // 3. Blocks as declared (at declareBlockers: the planned ones), then both damage steps.
  if (st.phase !== 'ended' && st.combat) {
    const c = st.combat;
    if (s.phase === 'declareBlockers') {
      const blocked = new Set(Object.values(c.blocks));
      c.blocked = c.attackers.filter((a) => blocked.has(a));
    }
    startDamage(ctx);
  }

  const run: Run = { fell: new Set(), falls: [], damage: new Map(), life: { player: 0, enemy: 0 }, random: ctx.rng.state !== seed };
  for (const e of st.events as GameEvent[]) {
    if (e.type === 'spiritFell' && present.has(e.uid) && !run.fell.has(e.uid)) {
      run.fell.add(e.uid);
      run.falls.push(e.uid);
    } else if (e.type === 'damage' && e.target.kind === 'spirit' && present.has(e.target.uid)) {
      run.damage.set(e.target.uid, (run.damage.get(e.target.uid) ?? 0) + e.amount);
    }
  }
  run.life = { player: st.players.player.life - startLife.player, enemy: st.players.enemy.life - startLife.enemy };
  return run;
}

/**
 * The Glimpse (2.2): what combat does if nobody adds anything more. Only during declareBlockers
 * (reading the blocks in `s`, the planned ones applied by the UI to a copy) and Brink, never in a
 * trigger-only say (`resume` set): otherwise the result is empty. `preview` is an optional cast
 * or Spur (the trick being dragged), budding on top. Pure: `s` is never touched, and the duel's
 * RNG is never read (the playout is seeded from turn and `nextUid`; with any random pick, a
 * second public seed marks every differing outcome `uncertain`).
 */
export function glimpseCombat(s: DuelState, preview?: Action): GlimpseResult {
  if (s.resume !== null || (s.phase !== 'declareBlockers' && s.phase !== 'brink') || !s.combat) {
    return { falls: [], damage: {}, life: { player: 0, enemy: 0 }, uncertain: [] };
  }
  const a = playout(s, preview, publicSeed(s.turn, s.nextUid, 1));
  const uncertain: Array<string | PlayerId> = [];
  if (a.random) {
    const b = playout(s, preview, publicSeed(s.turn, s.nextUid, 2));
    const uids = new Set<string>([...a.fell, ...b.fell, ...a.damage.keys(), ...b.damage.keys()]);
    for (const p of ['player', 'enemy'] as const) {
      for (const sp of s.players[p].spirits) {
        if (!uids.has(sp.uid)) continue;
        if (a.fell.has(sp.uid) !== b.fell.has(sp.uid) || (a.damage.get(sp.uid) ?? 0) !== (b.damage.get(sp.uid) ?? 0)) uncertain.push(sp.uid);
      }
    }
    for (const p of ['player', 'enemy'] as const) if (a.life[p] !== b.life[p]) uncertain.push(p);
  }
  const damage: Record<string, number> = {};
  for (const [uid, n] of a.damage) damage[uid] = n;
  return { falls: a.falls, damage, life: a.life, uncertain };
}
