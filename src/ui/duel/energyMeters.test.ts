import { beforeAll, describe, expect, it } from 'vitest';
import { initGameDb } from '../../data';
import type { DuelState, Element, PlayerState, ShrineInPlay, TalismanInPlay } from '../../engine';
import { energyMeters, readySources, spentPips, tailwindOf } from './energyMeters';

beforeAll(() => initGameDb());

let n = 0;
const shrine = (defId: string, exhausted = false): ShrineInPlay => ({ uid: `s${n++}`, defId, owner: 'player', exhausted }) as ShrineInPlay;
const talisman = (defId: string, exhausted = false): TalismanInPlay => ({ uid: `t${n++}`, defId, owner: 'player', exhausted }) as TalismanInPlay;
const ps = (shrines: ShrineInPlay[], talismans: TalismanInPlay[] = [], pool: Array<Element | 'any'> = []) =>
  ({ shrines, talismans, pool }) as Pick<PlayerState, 'shrines' | 'talismans' | 'pool'>;

describe('LR-09 energy meters', () => {
  it('one meter per element in wheel order, ready pips first', () => {
    const m = energyMeters(ps([shrine('shrine_ember'), shrine('shrine_tide', true), shrine('shrine_ember', true), shrine('shrine_shade')]));
    expect(m.map((x) => x.key).sort()).toEqual(['ember', 'shade', 'tide']);
    const ember = m.find((x) => x.key === 'ember')!;
    expect(ember.ready).toBe(1);
    expect(ember.total).toBe(2);
    expect(ember.pips.map((p) => p.on)).toEqual([true, false]);
    expect(ember.uids).toHaveLength(2);
    expect(ember.defId).toBe('shrine_ember');
    expect(m.find((x) => x.key === 'tide')!.pips.map((p) => p.on)).toEqual([false]);
  });

  it('a dual shrine gets its own meter, after the singles', () => {
    const m = energyMeters(ps([shrine('shrine_tide_shade'), shrine('shrine_tide')]));
    expect(m.map((x) => x.key)).toEqual(['tide', 'tide+shade']);
    expect(m[1].glyph.length).toBeGreaterThan(m[0].glyph.length);
    expect(m[1].name).toMatch(/ or /);
  });

  it('energy talismans join their element; an any-element talisman and the any pool share ✨', () => {
    const m = energyMeters(ps([shrine('shrine_tide')], [talisman('ti_pearl_compass', true), talisman('ta_fivefold_prism')], ['any', 'tide']));
    const tide = m.find((x) => x.key === 'tide')!;
    expect(tide.pips.map((p) => `${p.kind}:${p.on}`)).toEqual(['shrine:true', 'talisman:false', 'pool:true']);
    expect(tide.ready).toBe(2);
    expect(tide.pool).toBe(1);
    const any = m.find((x) => x.key === 'any')!;
    expect(any.glyph).toBe('✨');
    expect(any.pips.map((p) => p.kind)).toEqual(['talisman', 'pool']);
    expect(m[m.length - 1].key).toBe('any');
  });

  it('flashes the pips that just went out, never on a first look', () => {
    const before = energyMeters(ps([shrine('shrine_ember'), shrine('shrine_ember'), shrine('shrine_ember')]));
    const prev = readySources(before);
    expect(spentPips(new Map(), before).size).toBe(0);
    const after = energyMeters(ps([shrine('shrine_ember'), shrine('shrine_ember', true), shrine('shrine_ember', true)]));
    expect(spentPips(prev, after).get('ember')).toEqual([1, 2]);
    // Readying again flashes nothing.
    expect(spentPips(readySources(after), before).size).toBe(0);
  });
});

describe('LR-09 Tailwind chip', () => {
  const duel = (over: Partial<DuelState>, hand: string[], spirits: string[] = []): DuelState =>
    ({
      phase: 'main1',
      active: 'enemy',
      bud: [],
      players: {
        player: { hand: hand.map((defId, i) => ({ uid: `h${i}`, defId })), spirits: spirits.map((defId, i) => ({ uid: `p${i}`, defId, exhausted: false })), talismans: [] },
        enemy: { hand: [], spirits: [], talismans: [] },
      },
      ...over,
    }) as unknown as DuelState;

  it('shows ready energy on their turn while you hold a Windsown card', () => {
    expect(tailwindOf(duel({}, ['cinder_arrow']), 3)).toBe(3);
    expect(tailwindOf(duel({}, ['shrine_ember']), 3)).toBeNull();
    expect(tailwindOf(duel({}, ['cinder_arrow']), 0)).toBeNull();
  });

  it('hides in your own time (your main phase, nothing budding) and before the first turn', () => {
    expect(tailwindOf(duel({ active: 'player' }, ['cinder_arrow']), 2)).toBeNull();
    expect(tailwindOf(duel({ active: 'player', phase: 'combat' as DuelState['phase'] }, ['cinder_arrow']), 2)).toBe(2);
    expect(tailwindOf(duel({ phase: 'mulligan' }, ['cinder_arrow']), 2)).toBeNull();
  });
});
