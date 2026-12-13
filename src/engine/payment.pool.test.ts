/**
 * Floating pool + sources planned together (MECH-01): the pool is spent first,
 * except when keeping a pool entry (and exhausting a ready shrine instead) keeps
 * another hand card castable. Uses the real card database.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { initGameDb } from '../data';
import { applyAction, canPayCost, getCastableCards, planCostPayment } from './index';
import type { Cost, DuelState, Element } from './index';
import { ELEMENTS } from './types';
import { Rng } from './rng';
import { getCardDef } from './db';
import { build, castCard, uidIn } from './testkit';

beforeAll(() => initGameDb());

const castable = (s: DuelState) => getCastableCards(s, 'player').map((u) => s.players.player.hand.find((c) => c.uid === u)!.defId);
const readyShrines = (s: DuelState) => s.players.player.shrines.filter((x) => !x.exhausted).map((x) => x.defId);

describe('pool planning keeps energy other hand cards need', () => {
  it('pays a generic cost with ready shrines to keep a floating Bloom for Morning Nectar', () => {
    let s = build({
      player: {
        hand: ['ec_mu_smoulderbark_pine', 'ec_mu_seafire_pearl', 'bl_morning_nectar'],
        shrines: ['shrine_ember', 'shrine_ember', 'shrine_ember', 'shrine_bloom'],
      },
    });
    s = castCard(s, 'ec_mu_smoulderbark_pine');
    expect([...s.players.player.pool].sort()).toEqual(['bloom', 'ember']);
    expect(castable(s).sort()).toEqual(['bl_morning_nectar', 'ec_mu_seafire_pearl']);
    s = castCard(s, 'ec_mu_seafire_pearl');
    // The floating Ember goes first (pool before shrines), then a shrine; Bloom stays.
    expect(s.players.player.pool).toEqual(['bloom']);
    expect(readyShrines(s)).toEqual(['shrine_ember']);
    expect(castable(s)).toEqual(['bl_morning_nectar']);
    s = castCard(s, 'bl_morning_nectar');
    expect(s.players.player.pool).toEqual(['bloom', 'bloom']);
  });

  it("spends 'any' energy last on generic costs when a hand card needs a pip the shrines can't make", () => {
    // Starpetal Offering: three 'any'. Fivefold Prism (3) is then paid partly with a Bloom
    // shrine instead of all three 'any' (which left nothing to pay a Tide pip), so both
    // Tide cards stay castable.
    let s = build({
      player: {
        hand: ['pr_starpetal_offering', 'ta_fivefold_prism', 'ti_shallows_scrying', 'ti_pearl_compass'],
        shrines: ['shrine_bloom', 'shrine_bloom'],
      },
    });
    s = castCard(s, 'pr_starpetal_offering');
    expect(s.players.player.pool).toEqual(['any', 'any', 'any']);
    s = castCard(s, 'ta_fivefold_prism');
    expect(s.players.player.pool).toContain('any');
    expect(s.players.player.pool.length + readyShrines(s).length).toBe(2);
    expect(castable(s).sort()).toEqual(['ti_pearl_compass', 'ti_shallows_scrying']);
  });

  it('still spends the pool first when nothing else in hand cares', () => {
    let s = build({ player: { hand: ['ec_mu_seafire_pearl'], shrines: ['shrine_ember', 'shrine_ember'], pool: ['bloom', 'any'] } });
    s = castCard(s, 'ec_mu_seafire_pearl');
    expect(s.players.player.pool).toEqual([]);
    expect(readyShrines(s)).toEqual(['shrine_ember', 'shrine_ember']);
  });

  it('the planner and canPayCost agree, and every plan is a valid payment (random cases)', () => {
    const rng = new Rng(4242);
    const sourceIds = [
      'shrine_bloom',
      'shrine_tide',
      'shrine_shade',
      'shrine_ember',
      'shrine_stone',
      'ec_mu_seafire_pearl',
      'ta_fivefold_prism',
      'ti_pearl_compass',
    ];
    const dualIds = ['shrine_bloom_tide', 'shrine_ember_stone', 'shrine_tide_shade', 'shrine_bloom_shade'];
    const pick = <T,>(xs: readonly T[]): T => xs[rng.int(xs.length)];
    for (let n = 0; n < 1500; n++) {
      const shrines: string[] = [];
      const talismans: string[] = [];
      const ns = rng.int(6);
      for (let i = 0; i < ns; i++) {
        const id = pick([...sourceIds, ...dualIds]);
        if (getCardDef(id).type === 'talisman') talismans.push(id);
        else shrines.push(id);
      }
      const pool: Array<Element | 'any'> = [];
      const np = rng.int(4);
      for (let i = 0; i < np; i++) pool.push(rng.int(3) === 0 ? 'any' : pick(ELEMENTS));
      const pips: Element[] = [];
      const npips = rng.int(4);
      for (let i = 0; i < npips; i++) pips.push(pick(ELEMENTS));
      const cost: Cost = { generic: rng.int(4), pips };
      const hand = ['bl_morning_nectar', 'ti_shallows_scrying', 'ec_mu_smoulderbark_pine'].filter(() => rng.int(2) === 0);
      const s = build({ player: { shrines, talismans, pool, hand } });
      const plan = planCostPayment(s, 'player', cost);
      expect(plan !== null).toBe(canPayCost(s, 'player', cost));
      if (!plan) continue;
      // Validate: the chosen units can pay the pips (matching) and the total.
      const units: Array<readonly Element[]> = [
        ...plan.pool.map((i) => (pool[i] === 'any' ? ELEMENTS : [pool[i] as Element])),
        ...plan.sources.map((x) => {
          const d = getCardDef(x.defId);
          return d.type === 'talisman' ? d.produces! : d.elements;
        }),
      ];
      expect(units.length).toBe(cost.generic + pips.length);
      expect(plan.sources.every((x) => !x.exhausted)).toBe(true);
      const left = pips.slice();
      const assign = (k: number, usedU: boolean[]): boolean => {
        if (k === left.length) return true;
        for (let u = 0; u < units.length; u++) {
          if (!usedU[u] && units[u].includes(left[k])) {
            usedU[u] = true;
            if (assign(k + 1, usedU)) return true;
            usedU[u] = false;
          }
        }
        return false;
      };
      expect(assign(0, units.map(() => false))).toBe(true);
    }
  });

  it('casting spends exactly what planCostPayment previews', () => {
    const s = build({
      player: {
        hand: ['ec_mu_seafire_pearl', 'bl_morning_nectar'],
        shrines: ['shrine_ember', 'shrine_ember'],
        pool: ['bloom', 'ember'],
      },
    });
    const uid = uidIn(s, 'player', 'hand', 'ec_mu_seafire_pearl');
    const plan = planCostPayment(s, 'player', getCardDef('ec_mu_seafire_pearl').cost, uid)!;
    const after = applyAction(s, { type: 'cast', player: 'player', uid });
    expect(after.players.player.pool).toEqual(s.players.player.pool.filter((_, i) => !plan.pool.includes(i)));
    expect(after.players.player.pool).toEqual(['bloom']);
    const exhausted = after.players.player.shrines.filter((x) => x.exhausted).map((x) => x.uid);
    expect(plan.sources.map((x) => x.uid).sort()).toEqual(exhausted.sort());
  });
});
