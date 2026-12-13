import { beforeAll, describe, expect, it } from 'vitest';
import {
  applyAction,
  canPayCost,
  getCastableCards,
  getEnergy,
  getLegalActions,
  getPlayableShrines,
  validateAction,
} from './index';
import type { Cost, DuelState, ShrineInPlay } from './index';
import { getCardDef } from './db';
import { planPayment } from './payment';
import { Rng } from './rng';
import { build, castCard, uidIn, useTestDb } from './testkit';

beforeAll(useTestDb);

const cast = castCard;

const readyIds = (s: DuelState) => s.players.player.shrines.filter((x) => !x.exhausted).map((x) => x.defId);

describe('energy & auto-pay', () => {
  it('getEnergy counts ready shrines, duals as flexible', () => {
    const s = build({
      player: { shrines: ['shrine_ember', 'shrine_ember', { defId: 'shrine_bloom', exhausted: true }, 'dual_bloom_tide', 'shrine_stone'] },
    });
    expect(getEnergy(s, 'player')).toEqual({
      byElement: { bloom: 0, tide: 0, shade: 0, ember: 2, stone: 1 },
      flexible: 1,
      total: 4,
      pool: 0,
      talismans: 0,
    });
    expect(getEnergy(s, 'enemy').total).toBe(0);
  });

  it('prefers basic shrines for pips and keeps duals ready', () => {
    let s = build({ player: { hand: ['cinder_pup'], shrines: ['dual_ember_stone', 'shrine_ember', 'shrine_bloom'] } });
    s = cast(s, 'cinder_pup');
    expect(readyIds(s)).toEqual(['dual_ember_stone']);
  });

  it('uses a dual shrine for a pip only when needed', () => {
    let s = build({ player: { hand: ['dual_cost'], shrines: ['dual_bloom_tide', 'shrine_bloom'] } });
    expect(canPayCost(s, 'player', { generic: 1, pips: ['bloom', 'tide'] })).toBe(false);
    expect(getCastableCards(s, 'player')).toEqual([]);
    s = build({ player: { hand: ['dual_cost'], shrines: ['dual_bloom_tide', 'shrine_bloom', 'shrine_stone', 'shrine_ember'] } });
    expect(canPayCost(s, 'player', { generic: 1, pips: ['bloom', 'tide'] })).toBe(true);
    s = cast(s, 'dual_cost');
    expect(s.players.player.shrines.filter((x) => x.exhausted)).toHaveLength(3);
    expect(s.players.player.shrines.find((x) => x.defId === 'dual_bloom_tide')!.exhausted).toBe(true);
    expect(s.players.player.shrines.find((x) => x.defId === 'shrine_bloom')!.exhausted).toBe(true);
  });

  it('finds a payment that needs backtracking across duals', () => {
    // Ember+Stone pips; the Ember/Stone dual must pay Stone, the Shade/Ember dual pays Ember.
    let s = build({ player: { hand: ['twin_flame'], shrines: ['dual_ember_stone', 'dual_shade_ember'] } });
    expect(canPayCost(s, 'player', { generic: 0, pips: ['ember', 'stone'] })).toBe(true);
    s = cast(s, 'twin_flame');
    expect(readyIds(s)).toEqual([]);
    expect(s.players.player.spirits.map((x) => x.defId)).toEqual(['twin_flame']);
  });

  it('cannot pay missing pips even with enough total energy', () => {
    const s = build({ player: { hand: ['ember_pair'], shrines: ['shrine_ember', 'dual_bloom_tide', 'shrine_stone'] } });
    expect(canPayCost(s, 'player', { generic: 0, pips: ['ember', 'ember'] })).toBe(false);
    expect(validateAction(s, { type: 'cast', player: 'player', uid: uidIn(s, 'player', 'hand', 'ember_pair') })).toMatch(/energy/i);
  });

  it('pays generic with the shrines least useful to the rest of the hand', () => {
    // Pebble costs 1 generic; Cinder Pup (Ember) stays in hand, so Tide pays.
    let s = build({ player: { hand: ['pebble', 'cinder_pup'], shrines: ['shrine_ember', 'shrine_tide'] } });
    s = cast(s, 'pebble');
    expect(readyIds(s)).toEqual(['shrine_ember']);
    // With a Tide card in hand instead, Ember pays.
    s = build({ player: { hand: ['pebble', 'mist_heron'], shrines: ['shrine_ember', 'shrine_tide'] } });
    s = cast(s, 'pebble');
    expect(readyIds(s)).toEqual(['shrine_tide']);
    // A dual is kept over an unneeded basic.
    s = build({ player: { hand: ['pebble'], shrines: ['dual_bloom_tide', 'shrine_stone'] } });
    s = cast(s, 'pebble');
    expect(readyIds(s)).toEqual(['dual_bloom_tide']);
    // ...but spent before a basic the hand needs.
    s = build({ player: { hand: ['pebble', 'hearth_ram'], shrines: ['dual_bloom_tide', 'shrine_stone'] } });
    s = cast(s, 'pebble');
    expect(readyIds(s)).toEqual(['shrine_stone']);
  });

  it("doesn't spend the only shrine of an element another hand card needs", () => {
    // Pebble {1} with Twin Flame {Ember, Stone} in hand: an Ember pays, the lone Stone stays.
    let s = build({ player: { hand: ['pebble', 'twin_flame'], shrines: ['shrine_stone', 'shrine_ember', 'shrine_ember'] } });
    s = cast(s, 'pebble');
    expect(readyIds(s).sort()).toEqual(['shrine_ember', 'shrine_stone']);
    expect(getCastableCards(s, 'player')).toEqual([uidIn(s, 'player', 'hand', 'twin_flame')]);
    // Cinder Pup {1 Ember} with Rally {Stone} and Spark Hare {Ember}: all three fit into S,E,E,E.
    s = build({ player: { hand: ['cinder_pup', 'rally', 'spark_hare'], shrines: ['shrine_stone', 'shrine_ember', 'shrine_ember', 'shrine_ember'] } });
    s = cast(s, 'cinder_pup');
    expect(getCastableCards(s, 'player')).toHaveLength(2);
    s = cast(s, 'rally');
    s = cast(s, 'spark_hare');
    expect(readyIds(s)).toEqual([]);
  });

  it('weighs demand against supply: lopsided demand keeps the scarce element', () => {
    // 5 Tide + 2 Bloom; Big Generic {4} with two Mist Herons {1 Tide} and a Moss Bear {2 Bloom} in hand.
    let s = build({
      player: {
        hand: ['big_generic', 'mist_heron', 'mist_heron', 'moss_bear'],
        shrines: ['shrine_tide', 'shrine_tide', 'shrine_tide', 'shrine_tide', 'shrine_tide', 'shrine_bloom', 'shrine_bloom'],
      },
    });
    s = cast(s, 'big_generic');
    expect(readyIds(s).filter((x) => x === 'shrine_bloom')).toHaveLength(2);
    expect(getCastableCards(s, 'player')).toHaveLength(3);
  });

  it('brute force: finds a payment iff one exists, and keeps the most other cards payable', () => {
    const kinds = ['shrine_bloom', 'shrine_tide', 'shrine_ember', 'shrine_stone', 'dual_bloom_tide', 'dual_ember_stone', 'dual_shade_ember'];
    const costIds = ['cinder_pup', 'moss_bear', 'twin_flame', 'dual_cost', 'ember_pair', 'stone_ember', 'pebble', 'mist_heron', 'rally', 'big_generic', 'night_asp', 'big_oak'];
    const costOf = (id: string): Cost => getCardDef(id).cost;
    const subsets = (n: number): number[][] => {
      const out: number[][] = [];
      for (let m = 0; m < 1 << n; m++) {
        const set: number[] = [];
        for (let i = 0; i < n; i++) if (m & (1 << i)) set.push(i);
        out.push(set);
      }
      return out;
    };
    /** Exact check: can these shrine element lists pay the cost? */
    const exact = (els: string[][], cost: Cost): boolean => {
      const total = cost.generic + cost.pips.length;
      if (els.length < total) return false;
      const used = new Array<boolean>(els.length).fill(false);
      const go = (k: number): boolean => {
        if (k === cost.pips.length) return true;
        for (let i = 0; i < els.length; i++) {
          if (!used[i] && els[i].includes(cost.pips[k])) {
            used[i] = true;
            if (go(k + 1)) return true;
            used[i] = false;
          }
        }
        return false;
      };
      return go(0);
    };
    const rng = new Rng(4242);
    for (let iter = 0; iter < 400; iter++) {
      const n = 2 + rng.int(6);
      const shrines: ShrineInPlay[] = [];
      for (let i = 0; i < n; i++) shrines.push({ uid: `s${i}`, defId: rng.pick(kinds), owner: 'player', exhausted: false });
      const els = shrines.map((x) => getCardDef(x.defId).elements as string[]);
      const cost = costOf(rng.pick(costIds));
      const others = [costOf(rng.pick(costIds)), costOf(rng.pick(costIds)), costOf(rng.pick(costIds))].slice(0, 1 + rng.int(3));
      const total = cost.generic + cost.pips.length;
      // Brute force over every set of `total` shrines that can pay.
      let exists = false;
      let bestOthers = -1;
      for (const set of subsets(n)) {
        if (set.length !== total || !exact(set.map((i) => els[i]), cost)) continue;
        exists = true;
        const rest = els.filter((_, i) => !set.includes(i));
        bestOthers = Math.max(bestOthers, others.filter((o) => exact(rest, o)).length);
      }
      const plan = planPayment(shrines, cost, null, others);
      expect(plan !== null).toBe(exists);
      if (!plan) continue;
      expect(plan).toHaveLength(total);
      expect(exact(plan.map((x) => getCardDef(x.defId).elements as string[]), cost)).toBe(true);
      const rest = els.filter((_, i) => !plan.includes(shrines[i]));
      expect(others.filter((o) => exact(rest, o)).length).toBe(bestOthers);
    }
  });

  it('ignores exhausted shrines; zero-cost cards need no shrines', () => {
    const s = build({ player: { hand: ['cinder_pup', 'free_draw'], shrines: [{ defId: 'shrine_ember', exhausted: true }, 'shrine_bloom'] } });
    expect(canPayCost(s, 'player', { generic: 1, pips: ['ember'] })).toBe(false);
    expect(canPayCost(s, 'player', { generic: 0, pips: [] })).toBe(true);
    expect(getCastableCards(s, 'player')).toEqual([uidIn(s, 'player', 'hand', 'free_draw')]);
  });

  it('pays generic costs with any shrines', () => {
    let s = build({ player: { hand: ['big_generic'], shrines: ['shrine_ember', 'dual_bloom_tide', 'shrine_stone', 'shrine_shade'] } });
    s = cast(s, 'big_generic');
    expect(readyIds(s)).toEqual([]);
  });
});

describe('playing shrines', () => {
  it('allows one shrine per turn, resets at the next turn', () => {
    let s = build({ player: { hand: ['shrine_ember', 'shrine_bloom'], deck: ['pebble', 'pebble'] }, enemy: { deck: ['pebble'] } });
    expect(getPlayableShrines(s, 'player')).toHaveLength(2);
    s = applyAction(s, { type: 'playShrine', player: 'player', uid: uidIn(s, 'player', 'hand', 'shrine_ember') });
    expect(s.players.player.shrines.map((x) => x.defId)).toEqual(['shrine_ember']);
    expect(s.players.player.shrines[0].exhausted).toBe(false);
    expect(s.players.player.shrinePlayedThisTurn).toBe(true);
    expect(s.events).toEqual([{ type: 'shrinePlayed', player: 'player', uid: s.players.player.shrines[0].uid, defId: 'shrine_ember' }]);
    expect(getPlayableShrines(s, 'player')).toEqual([]);
    const second = { type: 'playShrine' as const, player: 'player' as const, uid: uidIn(s, 'player', 'hand', 'shrine_bloom') };
    expect(validateAction(s, second)).toMatch(/already/);
    expect(getLegalActions(s, 'player').some((a) => a.type === 'playShrine')).toBe(false);
    // Also in main 2 of the same turn.
    s = applyAction(s, { type: 'goToCombat', player: 'player' });
    s = applyAction(s, { type: 'declareAttackers', player: 'player', attackers: [] });
    expect(s.phase).toBe('main2');
    expect(validateAction(s, second)).not.toBeNull();
    s = applyAction(s, { type: 'endTurn', player: 'player' });
    s = applyAction(s, { type: 'endTurn', player: 'enemy' });
    expect(s.players.player.shrinePlayedThisTurn).toBe(false);
    expect(validateAction(s, second)).toBeNull();
  });

  it('shrines with entersExhausted enter exhausted', () => {
    let s = build({ player: { hand: ['dual_bloom_tide'] } });
    s = applyAction(s, { type: 'playShrine', player: 'player', uid: uidIn(s, 'player', 'hand', 'dual_bloom_tide') });
    expect(s.players.player.shrines[0].exhausted).toBe(true);
  });

  it('shrines are only played in main phases and cannot be cast', () => {
    const s = build({ phase: 'declareAttackers', player: { hand: ['shrine_ember', 'pebble'] } });
    expect(validateAction(s, { type: 'playShrine', player: 'player', uid: uidIn(s, 'player', 'hand', 'shrine_ember') })).not.toBeNull();
    const m = build({ player: { hand: ['shrine_ember', 'pebble'], shrines: ['shrine_ember'] } });
    expect(validateAction(m, { type: 'cast', player: 'player', uid: uidIn(m, 'player', 'hand', 'shrine_ember') })).not.toBeNull();
    expect(validateAction(m, { type: 'playShrine', player: 'player', uid: uidIn(m, 'player', 'hand', 'pebble') })).not.toBeNull();
    expect(getCastableCards(m, 'player')).toEqual([uidIn(m, 'player', 'hand', 'pebble')]);
  });

  it('refreshes shrines at dawn', () => {
    let s = build({ player: { hand: ['cinder_pup'], shrines: ['shrine_ember', 'shrine_ember'], deck: ['pebble'] }, enemy: { deck: ['pebble'] } });
    s = cast(s, 'cinder_pup');
    expect(getEnergy(s, 'player').total).toBe(0);
    s = applyAction(s, { type: 'endTurn', player: 'player' });
    expect(getEnergy(s, 'player').total).toBe(0); // only the active player refreshes
    s = applyAction(s, { type: 'endTurn', player: 'enemy' });
    expect(getEnergy(s, 'player').total).toBe(2);
  });
});
