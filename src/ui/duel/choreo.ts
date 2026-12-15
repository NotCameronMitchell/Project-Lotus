/**
 * Combat choreography (AF-01, plan 6.8): the pure part.
 *
 * - `combatSteps` finds the damage steps inside one action's events. A step is the run of
 *   `damage` events after a `damageStep` event (which tells them from effect damage and
 *   Nettle pricks). Two steps (Whipcrack or Shears in combat, R-K5) can follow each other
 *   with nothing budding between them; each has its own `damageStep` event. (For states
 *   without that event: the engine emits each step's hits pair by pair in attack order, an
 *   attacker's hits, then its blockers' hits, so the order restarting marks the second step.)
 * - `planStep` lays one step out as a single beat (AF-01: "each damage step plays as one
 *   beat"; damage in a step is simultaneous, R-K4): every attacker that deals damage winds
 *   up (lift 6 px, 150 ms), lunges at its blocker(s) or the portrait (120 ms, ease-in), the
 *   hits land together with hit-stop, flash and shake, then they recoil. A blocker that
 *   strikes an attacker that doesn't swing in this step jabs at it instead.
 * - Calm motion (6.8): no travel, no shake and no hit-stop: the swing is a 150 ms highlight.
 * - The lethal step plays at 0.5× (AF-09's finisher).
 */
import type { GameEvent, PlayerId, TargetRef } from '../../engine';
import { CALM_CROSSFADE_MS, hitStopMs, traumaFor } from '../feel/motion';

/** Wind-up: lift 6 px (6.8, AF-01). */
export const WINDUP_MS = 150;
/** Lunge to the blocker(s) or the portrait, ease-in. */
export const LUNGE_MS = 120;
/** Back to the row after the hit-stop. */
export const RECOIL_MS = 200;
/** How far the wind-up lifts. */
export const WINDUP_PX = 6;
/** The finisher's slow motion on the lethal hit (AF-09): 0.5× speed. */
export const LETHAL_SLOW = 2;

export interface CombatHit {
  /** Index of the event in the action's events. */
  ei: number;
  source: string;
  target: Extract<TargetRef, { kind: 'player' | 'spirit' }>;
  amount: number;
}

export interface CombatStep {
  hits: CombatHit[];
  /** First and last event index of the step. */
  first: number;
  last: number;
}

/** The combat as the action saw it: attackers in attack order, and blocks (blocker → attacker). */
export interface CombatShape {
  attackers: readonly string[];
  blocks: Readonly<Record<string, string>>;
}

const COMBAT_LINE = /^(Your|Enemy's) .+ deals \d+ damage to /;
const DAMAGE_LINE = / deals \d+ damage to |\(Nettle\)\.$/;

/**
 * Which damage events are combat damage. The engine announces each damage step with a
 * `damageStep` event, and the step's hits follow it as one run of `damage` events. Without
 * that event (a state from an older engine), the engine's log lines tell (one per damage
 * event, in order; see fx.ts `flaggedEvents`); when those can't be matched up either (a capped
 * log), a damage event whose source is in combat and that doesn't follow an unfurl counts.
 */
export function combatDamage(events: readonly GameEvent[], lines: readonly string[], shape: CombatShape): Set<number> {
  if (events.some((e) => e.type === 'damageStep')) {
    const out = new Set<number>();
    let inRun = false;
    events.forEach((e, i) => {
      if (e.type === 'damageStep') inRun = true;
      else if (e.type === 'damage' && inRun) {
        if (e.target.kind !== 'bud') out.add(i);
      } else inRun = false;
    });
    return out;
  }
  const idx: number[] = [];
  events.forEach((e, i) => {
    if (e.type === 'damage') idx.push(i);
  });
  const matched = lines.filter((l) => DAMAGE_LINE.test(l));
  const out = new Set<number>();
  if (idx.length > 0 && matched.length === idx.length) {
    idx.forEach((ei, k) => {
      if (COMBAT_LINE.test(matched[k])) out.add(ei);
    });
    return out;
  }
  // Fallback: structural. Effect damage always follows an `unfurled` (or a `prick`).
  const inCombat = new Set([...shape.attackers, ...Object.keys(shape.blocks)]);
  let afterUnfurl = false;
  events.forEach((e, i) => {
    if (e.type === 'unfurled' || e.type === 'prick') afterUnfurl = true;
    else if (e.type === 'passed' || e.type === 'windowOpened' || e.type === 'block' || e.type === 'attack') afterUnfurl = false;
    if (e.type === 'damage' && !afterUnfurl && e.source && inCombat.has(e.source) && e.target.kind !== 'bud') out.add(i);
  });
  return out;
}

/** Where a hit sits in the engine's step order: its pair (attack order) and its role. */
function orderOf(hit: CombatHit, shape: CombatShape): { pair: number; role: number } {
  const a = shape.attackers.indexOf(hit.source);
  if (a >= 0) return { pair: a, role: 0 };
  const of = shape.blocks[hit.source];
  return { pair: of !== undefined ? shape.attackers.indexOf(of) : Number.MAX_SAFE_INTEGER, role: 1 };
}

const targetKey = (t: CombatHit['target']): string => (t.kind === 'player' ? `p:${t.player}` : `s:${t.uid}`);

/**
 * The damage steps of an action (see the module comment). A `damageStep` event (or anything
 * else that isn't combat damage) ends the run, so two steps with nothing budding between them
 * stay two steps (R-K5); without the event, the hit order restarting tells them apart.
 */
export function combatSteps(events: readonly GameEvent[], flags: ReadonlySet<number>, shape: CombatShape): CombatStep[] {
  const steps: CombatStep[] = [];
  let cur: CombatStep | null = null;
  let last: { pair: number; role: number } | null = null;
  let seen = new Set<string>();
  const close = () => {
    if (cur && cur.hits.length) steps.push(cur);
    cur = null;
    last = null;
    seen = new Set();
  };
  events.forEach((e, ei) => {
    if (e.type !== 'damage' || !flags.has(ei) || !e.source || e.target.kind === 'bud') {
      // Anything else ends the run (zero-damage hits are never emitted).
      close();
      return;
    }
    const hit: CombatHit = { ei, source: e.source, target: e.target, amount: e.amount };
    const o = orderOf(hit, shape);
    const key = `${hit.source}>${targetKey(hit.target)}`;
    const restart = !!last && (o.pair < last.pair || (o.pair === last.pair && o.role < last.role) || seen.has(key));
    if (restart) close();
    if (!cur) cur = { hits: [], first: ei, last: ei };
    cur.hits.push(hit);
    cur.last = ei;
    seen.add(key);
    last = o;
  });
  close();
  return steps;
}

export interface Lunge {
  /** The spirit that swings. */
  uid: string;
  /** What it swings at: refKeys of its blocker(s) (the Thicket's fan) or the portrait. */
  to: string[];
  /** A blocker striking an attacker that doesn't swing in this step: a short jab. */
  jab: boolean;
}

export interface StepPlan {
  lunges: Lunge[];
  /** Damage per spirit and per player in this step (one combined number each, AF-02). */
  spiritDamage: Map<string, number>;
  playerDamage: Map<PlayerId, number>;
  /** ms from the step's start. */
  windup: number;
  lunge: number;
  /** When the hits land. */
  impact: number;
  /** Hit-stop after the impact (0 under calm motion). */
  stop: number;
  recoil: number;
  /** When the step's beat ends (its abilities bud after it). */
  end: number;
  /** Shake trauma at the impact (0 under calm motion or under 5 damage). */
  trauma: number;
  /** The largest single hit on a spirit, and the most damage a player takes (for the cue pitch). */
  maxSpiritHit: number;
  maxPlayerHit: number;
  /** Played at 0.5× (the lethal hit). */
  slow: boolean;
}

export interface PlanOptions {
  /** The JS duration factor (1, 0.5 fast; calm motion is `calm`). */
  speed: number;
  calm: boolean;
  /** The step ends the duel: the finisher's slow motion. */
  lethal: boolean;
}

/** Lay out one damage step (see the module comment). */
export function planStep(step: CombatStep, shape: CombatShape, { speed, calm, lethal }: PlanOptions): StepPlan {
  const spiritDamage = new Map<string, number>();
  const playerDamage = new Map<PlayerId, number>();
  const bySource = new Map<string, string[]>();
  let maxSpiritHit = 0;
  for (const h of step.hits) {
    if (h.target.kind === 'player') playerDamage.set(h.target.player, (playerDamage.get(h.target.player) ?? 0) + h.amount);
    else {
      spiritDamage.set(h.target.uid, (spiritDamage.get(h.target.uid) ?? 0) + h.amount);
      maxSpiritHit = Math.max(maxSpiritHit, h.amount);
    }
    const to = bySource.get(h.source) ?? [];
    const k = targetKey(h.target);
    if (!to.includes(k)) to.push(k);
    bySource.set(h.source, to);
  }
  const lunges: Lunge[] = [];
  for (const [uid, to] of bySource) {
    if (shape.attackers.includes(uid)) lunges.push({ uid, to, jab: false });
    else {
      const of = shape.blocks[uid];
      // A blocker jabs only when its attacker doesn't swing now (it would meet it mid-way).
      if (!of || !bySource.has(of)) lunges.push({ uid, to, jab: true });
    }
  }
  const maxPlayerHit = Math.max(0, ...playerDamage.values());
  const slow = lethal && !calm;
  const f = speed * (slow ? LETHAL_SLOW : 1);
  const ms = (n: number) => Math.round(n * f);
  const windup = calm ? 0 : ms(WINDUP_MS);
  const lunge = calm ? CALM_CROSSFADE_MS : ms(LUNGE_MS);
  const impact = windup + lunge;
  const stop = calm ? 0 : ms(hitStopMs(Math.max(maxSpiritHit, maxPlayerHit)));
  const recoil = calm ? 0 : ms(RECOIL_MS);
  const trauma = calm ? 0 : Math.max(traumaFor(maxPlayerHit, { lethal }), traumaFor(maxSpiritHit));
  return {
    lunges,
    spiritDamage,
    playerDamage,
    windup,
    lunge,
    impact,
    stop,
    recoil,
    end: impact + stop + recoil,
    trauma,
    maxSpiritHit,
    maxPlayerHit,
    slow,
  };
}

/**
 * Where a lunge goes (viewport px): from the swinger's centre toward the centre of its
 * targets, stopping where the edges meet (at least a third of the way). A jab goes 35%.
 */
export function lungeVector(
  from: { x: number; y: number; h: number },
  targets: ReadonlyArray<{ x: number; y: number; h: number }>,
  jab: boolean,
): { dx: number; dy: number } {
  if (targets.length === 0) return { dx: 0, dy: 0 };
  const tx = targets.reduce((n, t) => n + t.x, 0) / targets.length;
  const ty = targets.reduce((n, t) => n + t.y, 0) / targets.length;
  const th = Math.max(...targets.map((t) => t.h));
  const vx = tx - from.x;
  const vy = ty - from.y;
  const d = Math.hypot(vx, vy);
  if (d < 1) return { dx: 0, dy: 0 };
  const meet = jab ? d * 0.35 : Math.max(d * 0.34, d - 0.55 * (from.h + th));
  const k = Math.min(meet, d * 0.9) / d;
  return { dx: Math.round(vx * k), dy: Math.round(vy * k) };
}
