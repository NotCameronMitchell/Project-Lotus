import { beforeAll, describe, expect, it } from 'vitest';
import { initGameDb } from '../../data';
import { getEnergy, isSick, spurOptions } from '../../engine';
import type { DuelState, Element, PlayerState, ShrineInPlay, TalismanInPlay } from '../../engine';
import { build } from '../../engine/testkit';
import { energyMeters, readySources, spentPips, tailwindOf } from './energyMeters';
import { spurGems } from './logic';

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
      choices: [],
      priority: null,
      players: {
        player: { life: 20, hand: hand.map((defId, i) => ({ uid: `h${i}`, defId })), spirits: spirits.map((defId, i) => ({ uid: `p${i}`, defId, exhausted: false })), talismans: [] },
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

  // P6-RULES-01: the chip must never promise a Spur the rules forbid (R-S9 sickness, R-S8 life).
  describe('the Spur half', () => {
    const scene = (spirit: { defId: string; arrivedThisTurn?: boolean; permKeywords?: string[] }, life = 20) => {
      const base = build({
        active: 'enemy',
        phase: 'main1',
        turn: 3,
        player: { life, hand: [], shrines: ['shrine_bloom', 'shrine_bloom', 'shrine_shade'], deck: ['shrine_bloom'], spirits: [spirit as never] },
        enemy: { hand: [], shrines: ['shrine_tide'], deck: ['shrine_tide'], spirits: ['mistveil_swan'] },
      });
      // The player holds the say in the enemy's Rustle.
      return { ...base, phase: 'rustle', priority: 'player', passedBy: 'enemy' } as DuelState;
    };
    const quietEnemyTurn = (s: DuelState): DuelState => ({ ...s, phase: 'main1', priority: null, passedBy: null } as DuelState);

    it('a sick spirit with a Spur gives no Tailwind (you hold the say)', () => {
      const s = scene({ defId: 'everbud_sapling', arrivedThisTurn: true });
      const sap = s.players.player.spirits[0].uid;
      expect(isSick(s, sap)).toBe(true);
      expect(spurOptions(s, 'player')).toEqual([]);
      expect(spurGems(s).get(sap)?.state).toBe('sick');
      expect(tailwindOf(s, getEnergy(s, 'player').total)).toBeNull();
    });

    it('a sick spirit with a Spur gives no Tailwind (nobody holds the say)', () => {
      const s = quietEnemyTurn(scene({ defId: 'everbud_sapling', arrivedThisTurn: true }));
      expect(tailwindOf(s, 3)).toBeNull();
    });

    it('Swift, or a spirit that arrived on an earlier turn, brings the Tailwind back', () => {
      const swift = scene({ defId: 'everbud_sapling', arrivedThisTurn: true, permKeywords: ['swift'] });
      expect(isSick(swift, swift.players.player.spirits[0].uid)).toBe(false);
      expect(spurGems(swift).get(swift.players.player.spirits[0].uid)?.state).toBe('ready');
      expect(tailwindOf(swift, 3)).toBe(3);
      const settled = scene({ defId: 'everbud_sapling' });
      expect(tailwindOf(settled, 3)).toBe(3);
      expect(tailwindOf(quietEnemyTurn(settled), 3)).toBe(3);
    });

    it('a Spur whose life cost you cannot pay gives no Tailwind', () => {
      // The Wick-Trimmer: "Spur, lose 2 life: Draw a card." Life must stay above the cost.
      expect(tailwindOf(scene({ defId: 'bd_the_wick_trimmer' }, 3), 3)).toBe(3);
      expect(tailwindOf(quietEnemyTurn(scene({ defId: 'bd_the_wick_trimmer' }, 3)), 3)).toBe(3);
      expect(tailwindOf(scene({ defId: 'bd_the_wick_trimmer' }, 2), 3)).toBeNull();
      expect(tailwindOf(quietEnemyTurn(scene({ defId: 'bd_the_wick_trimmer' }, 2)), 3)).toBeNull();
    });

    it('an exhausted Spur source gives no Tailwind', () => {
      const s = quietEnemyTurn(scene({ defId: 'everbud_sapling' }));
      s.players.player.spirits[0].exhausted = true;
      expect(tailwindOf(s, 3)).toBeNull();
    });
  });
});
