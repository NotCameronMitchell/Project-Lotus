/**
 * WP-10 (plan 6.8, AF-01, AF-02, AF-07, AF-09): the combat choreography and its timeline.
 *
 * - `planStep`: one damage step as one beat: wind-up 150 ms, lunge 120 ms, the hit-stop by the
 *   biggest hit, recoil; calm motion drops travel, shake and hit-stop; the lethal step plays at 0.5×.
 * - `combatSteps`: the two damage steps of Whipcrack and Shears (R-K5), told apart in one action.
 * - `buildFx` on real engine actions (test card data): a Nettle prick buds after its step's beat;
 *   a say between blows holds the second step's wind-up until the Bud is empty; one combined life
 *   number per player per step, with a roll; falls dissolve after the hit-stop; the finisher.
 * - `fitTiles`: the row switch's hysteresis (two rows at ≥ 5, one at ≤ 3).
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { applyAction, whoMustAct } from '../../engine';
import type { Action, DuelState, GameEvent, StopPolicy } from '../../engine';
import { build, useTestDb } from '../../engine/testkit';
import type { BuildSpec } from '../../engine/testkit';
import { hitStopMs } from '../feel/motion';
import { combatSteps, LETHAL_SLOW, LUNGE_MS, lungeVector, planStep, RECOIL_MS, WINDUP_MS } from './choreo';
import type { CombatShape, CombatStep } from './choreo';
import { buildFx, FALL_DISSOLVE_MS, ROLL_MS } from './fx';
import type { BudFx, FxBatch, GhostFx, LifeNumFx, LungeFx, RollFx, ShakeFx } from './fx';
import { fitTiles } from './Field';

beforeAll(() => useTestDb());

const LIGHT: StopPolicy = { wake: 'light', slipIn: false, tillDawn: false };
const lots = (n = 10) => Array.from({ length: n }, (_, i) => ['shrine_ember', 'shrine_bloom', 'shrine_tide', 'shrine_shade', 'shrine_stone'][i % 5]);
const DECK = ['pebble', 'pebble', 'pebble', 'pebble', 'pebble', 'pebble'];

function duel(spec: BuildSpec): DuelState {
  return build({
    ...spec,
    player: { shrines: lots(), deck: DECK, ...spec.player },
    enemy: { shrines: lots(), deck: DECK, ...spec.enemy },
  });
}

interface Step {
  prev: DuelState;
  next: DuelState;
}

/** Your attack with every spirit of yours, the blocks given (blocker index → attacker index), then the say passed until main2. */
function playCombat(s: DuelState, blocks: Array<[number, number]> = []): Step[] {
  const out: Step[] = [];
  const act = (a: Action) => {
    const next = applyAction(s, a, { stops: LIGHT });
    out.push({ prev: s, next });
    s = next;
  };
  act({ type: 'goToCombat', player: 'player' });
  for (let i = 0; i < 4 && s.phase !== 'declareAttackers'; i++) act({ type: 'pass', player: whoMustAct(s)! });
  const attackers = s.players.player.spirits.map((x) => x.uid);
  act({ type: 'declareAttackers', player: 'player', attackers });
  if (s.phase === 'declareBlockers') {
    const bs = s.players.enemy.spirits.map((x) => x.uid);
    act({ type: 'declareBlockers', player: 'enemy', blocks: Object.fromEntries(blocks.map(([b, a]) => [bs[b], attackers[a]])) });
  }
  for (let i = 0; i < 10 && s.phase !== 'main2' && !s.winner; i++) act({ type: 'pass', player: whoMustAct(s)! });
  return out;
}

function fxOf({ prev, next }: Step, opts: { speed?: number; calm?: boolean } = {}): FxBatch {
  let id = 1;
  return buildFx(prev, next, { speed: opts.speed ?? 1, calm: opts.calm, enemyName: 'Old Ruo', nextId: () => id++ });
}

const items = <T>(batch: FxBatch, kind: string): T[] => batch.entries.filter((e) => e.kind === kind).map((e) => e.item as T);
const damageEvents = (events: readonly GameEvent[]) => events.filter((e) => e.type === 'damage');
const lastWithDamage = (steps: Step[]) => steps.filter((st) => damageEvents(st.next.events).length > 0);

describe('planStep: one damage step as one beat (AF-01, 6.8)', () => {
  const shape: CombatShape = { attackers: ['a1', 'a2'], blocks: { b1: 'a1', b2: 'a1' } };
  const step = (hits: Array<[string, string, number]>): CombatStep => ({
    hits: hits.map(([source, to, amount], ei) => ({
      ei,
      source,
      amount,
      target: to === 'enemy' || to === 'player' ? { kind: 'player', player: to } : { kind: 'spirit', uid: to },
    })),
    first: 0,
    last: hits.length - 1,
  });

  it('winds up 150 ms, lunges 120 ms, holds the hit-stop of the biggest hit, then recoils', () => {
    const p = planStep(step([['a2', 'enemy', 3]]), shape, { speed: 1, calm: false, lethal: false });
    expect([p.windup, p.lunge]).toEqual([WINDUP_MS, LUNGE_MS]);
    expect(p.impact).toBe(WINDUP_MS + LUNGE_MS);
    expect(p.stop).toBe(hitStopMs(3));
    expect(p.recoil).toBe(RECOIL_MS);
    expect(p.end).toBe(p.impact + p.stop + p.recoil);
    expect(p.lunges).toEqual([{ uid: 'a2', to: ['p:enemy'], jab: false }]);
    expect([...p.playerDamage]).toEqual([['enemy', 3]]);
    expect(p.slow).toBe(false);
  });

  it('a Thicket: the attacker lunges at the fan; its blockers strike back without a lunge of their own', () => {
    const p = planStep(
      step([
        ['a1', 'b1', 2],
        ['a1', 'b2', 1],
        ['b1', 'a1', 1],
        ['b2', 'a1', 2],
      ]),
      shape,
      { speed: 1, calm: false, lethal: false },
    );
    expect(p.lunges).toEqual([{ uid: 'a1', to: ['s:b1', 's:b2'], jab: false }]);
    // One combined number per spirit (AF-02).
    expect(p.spiritDamage.get('a1')).toBe(3);
    expect(p.maxSpiritHit).toBe(2);
  });

  it('a blocker striking an attacker that does not swing in this step jabs at it', () => {
    const p = planStep(step([['b1', 'a1', 2]]), shape, { speed: 1, calm: false, lethal: false });
    expect(p.lunges).toEqual([{ uid: 'b1', to: ['s:a1'], jab: true }]);
  });

  it('calm motion: no wind-up travel, no hit-stop, no recoil and no shake; a 150 ms highlight instead', () => {
    const p = planStep(step([['a2', 'enemy', 9]]), shape, { speed: 1, calm: true, lethal: true });
    expect([p.windup, p.lunge, p.stop, p.recoil, p.trauma]).toEqual([0, 150, 0, 0, 0]);
    expect(p.slow).toBe(false);
  });

  it('the lethal step plays at 0.5× (AF-09); Fast animations halve it', () => {
    const slow = planStep(step([['a2', 'enemy', 4]]), shape, { speed: 1, calm: false, lethal: true });
    expect(slow.slow).toBe(true);
    expect(slow.windup).toBe(WINDUP_MS * LETHAL_SLOW);
    expect(slow.lunge).toBe(LUNGE_MS * LETHAL_SLOW);
    const fast = planStep(step([['a2', 'enemy', 4]]), shape, { speed: 0.5, calm: false, lethal: false });
    expect(fast.windup).toBe(WINDUP_MS / 2);
  });

  it('shakes only for big hits (trauma), more for the lethal one', () => {
    const small = planStep(step([['a2', 'enemy', 1]]), shape, { speed: 1, calm: false, lethal: false });
    const big = planStep(step([['a2', 'enemy', 6]]), shape, { speed: 1, calm: false, lethal: false });
    const lethal = planStep(step([['a2', 'enemy', 6]]), shape, { speed: 1, calm: false, lethal: true });
    expect(small.trauma).toBe(0);
    expect(big.trauma).toBeGreaterThan(0);
    expect(lethal.trauma).toBeGreaterThanOrEqual(big.trauma);
  });
});

describe('combatSteps: the steps of one action (R-K5)', () => {
  const shape: CombatShape = { attackers: ['a1'], blocks: { b1: 'a1' } };
  const dmg = (source: string, uid: string, amount: number): GameEvent => ({ type: 'damage', source, target: { kind: 'spirit', uid }, amount });

  it('the hit order restarting marks the second step', () => {
    const events = [dmg('a1', 'b1', 2), dmg('a1', 'b1', 2), dmg('b1', 'a1', 1)];
    const steps = combatSteps(events, new Set([0, 1, 2]), shape);
    expect(steps.map((s) => s.hits.map((h) => h.ei))).toEqual([[0], [1, 2]]);
  });

  it('anything between two runs of hits ends the step; effect damage is no step', () => {
    const events: GameEvent[] = [dmg('a1', 'b1', 2), { type: 'unfurled', id: 'x', player: 'enemy', defId: 'zap' } as GameEvent, dmg('b1', 'a1', 1)];
    expect(combatSteps(events, new Set([0]), shape).map((s) => s.hits.length)).toEqual([1]);
  });
});

describe('lungeVector', () => {
  it('stops where the edges meet, at least a third of the way; a jab goes 35%', () => {
    expect(lungeVector({ x: 0, y: 200, h: 80 }, [{ x: 0, y: 0, h: 80 }], false)).toEqual({ dx: 0, dy: -112 });
    expect(lungeVector({ x: 0, y: 100, h: 80 }, [{ x: 0, y: 0, h: 80 }], false)).toEqual({ dx: 0, dy: -34 });
    expect(lungeVector({ x: 0, y: 200, h: 80 }, [{ x: 0, y: 0, h: 80 }], true)).toEqual({ dx: 0, dy: -70 });
    expect(lungeVector({ x: 0, y: 0, h: 80 }, [], false)).toEqual({ dx: 0, dy: 0 });
  });
});

describe('the combat timeline (AF-01, AF-02)', () => {
  it('unblocked attackers: one combined life number per step, a roll, and the second step after the first', () => {
    // Quick Blade (Whipcrack) and Twin Blade (Shears): step 1 both (2 + 2), step 2 the Twin Blade (2).
    const s0 = duel({ player: { spirits: ['quick_blade', 'twin_blade'] }, enemy: { spirits: [] } });
    const [st] = lastWithDamage(playCombat(s0));
    const batch = fxOf(st);
    const nums = items<LifeNumFx>(batch, 'lifeNums');
    expect(nums.map((n) => [n.player, n.amount, n.cls])).toEqual([
      ['enemy', -4, 'dmg'],
      ['enemy', -2, 'dmg'],
    ]);
    const rolls = items<RollFx>(batch, 'rolls');
    expect(rolls.map((r) => [r.from, r.to, r.duration])).toEqual([
      [20, 16, ROLL_MS],
      [16, 14, ROLL_MS],
    ]);
    const lunges = items<LungeFx>(batch, 'lunges');
    const first = lunges.filter((l) => l.delay === lunges[0].delay);
    const second = lunges.filter((l) => l.delay !== lunges[0].delay);
    expect(first.map((l) => l.to)).toEqual([['p:enemy'], ['p:enemy']]);
    expect(second).toHaveLength(1);
    // The first step's beat has ended (wind-up, lunge, stop, recoil) before the second winds up.
    const l0 = first[0];
    expect(second[0].delay).toBeGreaterThanOrEqual(l0.delay + l0.windup + l0.lunge + l0.stop + l0.recoil);
    // The numbers land at each step's impact.
    expect(nums[0].delay).toBe(l0.delay + l0.windup + l0.lunge);
    expect(batch.cues.filter((c) => c.id === 'combat.hit.player')).toHaveLength(2);
  });

  it('Nettle: the prick buds after its step\'s beat; a say between blows holds the second step until the Bud is empty', () => {
    // Twin Blade (2/2, Shears) blocked by Thorn Hedge (1/4, Nettle); you hold Zap, so the say opens between blows.
    const s0 = duel({ player: { spirits: ['twin_blade'], hand: ['zap'] }, enemy: { spirits: ['thorn_hedge'] } });
    const steps = lastWithDamage(playCombat(s0, [[0, 0]]));
    expect(steps).toHaveLength(2);
    // Step 1: the Blade hits the Hedge; the prick buds after the beat.
    const b1 = fxOf(steps[0]);
    const [lunge1] = items<LungeFx>(b1, 'lunges');
    expect(lunge1).toMatchObject({ to: [expect.stringMatching(/^s:/)], jab: false });
    const beatEnd = lunge1.delay + lunge1.windup + lunge1.lunge + lunge1.stop + lunge1.recoil;
    const ability = b1.cues.find((c) => c.id === 'bud.ability');
    expect(ability).toBeTruthy();
    expect(ability!.at).toBeGreaterThanOrEqual(beatEnd);
    const budded = items<BudFx>(b1, 'buds').filter((b) => b.kind !== 'peel');
    for (const b of budded) expect(b.delay).toBeGreaterThanOrEqual(beatEnd);
    // Step 2 (after you pass): the prick unfurls first; the second step winds up only once it has played.
    const b2 = fxOf(steps[1]);
    const peel = b2.entries.find((e) => e.kind === 'buds' && (e.item as BudFx).kind === 'peel');
    expect(peel).toBeTruthy();
    const lunges2 = items<LungeFx>(b2, 'lunges');
    expect(lunges2.length).toBeGreaterThan(0);
    for (const l of lunges2) expect(l.delay).toBeGreaterThanOrEqual(peel!.end);
    // Both fall after the hit-stop and dissolve (450 ms), with a mote to the 🥀 counter.
    const l2 = lunges2[0];
    const falls = items<GhostFx>(b2, 'ghosts');
    expect(falls).toHaveLength(2);
    for (const g of falls) {
      expect(g.delay).toBeGreaterThanOrEqual(l2.delay + l2.windup + l2.lunge + l2.stop);
      expect(g.dissolve).toBe(FALL_DISSOLVE_MS);
    }
    expect(b2.cues.filter((c) => c.id.startsWith('spirit.fall.'))).toHaveLength(2);
  });

  it('calm motion: no shake, no hit-stop and no travel; the numbers and rolls still show', () => {
    const s0 = duel({ player: { spirits: ['thorn_boar'] }, enemy: { spirits: [] } });
    const [st] = lastWithDamage(playCombat(s0));
    const normal = fxOf(st);
    expect(items<ShakeFx>(normal, 'shakes').length).toBe(1);
    const calm = fxOf(st, { calm: true });
    expect(items<ShakeFx>(calm, 'shakes')).toEqual([]);
    const [l] = items<LungeFx>(calm, 'lunges');
    expect(l).toMatchObject({ calm: true, windup: 0, stop: 0, recoil: 0 });
    expect(items<LifeNumFx>(calm, 'lifeNums').map((n) => n.amount)).toEqual([-5]);
    expect(items<RollFx>(calm, 'rolls').map((r) => r.duration)).toEqual([0]);
  });

  it('the lethal hit plays slow and the finisher follows it (AF-09)', () => {
    const s0 = duel({ player: { spirits: ['thorn_boar'] }, enemy: { spirits: [], life: 3 } });
    const steps = playCombat(s0);
    const last = steps[steps.length - 1];
    expect(last.next.winner).toBe('player');
    const batch = fxOf(last);
    const [l] = items<LungeFx>(batch, 'lunges');
    expect(l.windup).toBe(WINDUP_MS * LETHAL_SLOW);
    const [fin] = items<{ kind: string; delay: number }>(batch, 'finish');
    expect(fin.kind).toBe('win');
    expect(fin.delay).toBeGreaterThanOrEqual(l.delay + l.windup + l.lunge);
    expect(batch.cues.some((c) => c.id === 'duel.win')).toBe(true);
    expect(batch.gameOverAt).not.toBeNull();
    // Life shows 0, never below (AF-08).
    const rolls = items<RollFx>(batch, 'rolls');
    expect(rolls[rolls.length - 1].to).toBe(-2);
  });
});

describe('fitTiles: the row switch has hysteresis (AF-07)', () => {
  it('one row becomes two only at 5 spirits, and two go back to one only at 3', () => {
    expect(fitTiles(4, 390, 300, 1).rows).toBe(1);
    expect(fitTiles(5, 390, 300, 1).rows).toBe(2);
    expect(fitTiles(4, 390, 300, 2).rows).toBe(2);
    expect(fitTiles(3, 390, 300, 2).rows).toBe(1);
  });

  it('a row that no longer fits still switches at once; from 5 up the count and size alone decide', () => {
    expect(fitTiles(4, 200, 300, 1).rows).toBe(2);
    expect(fitTiles(5, 390, 180, 2).rows).toBe(1);
  });
});
