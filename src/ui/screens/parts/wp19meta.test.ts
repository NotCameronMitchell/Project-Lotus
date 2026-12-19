/**
 * WP-19's meta helpers: the milestone chips and progress (FC-23, LR-20), the Thorn memory
 * (FC-24), the grow petals (AF-16), the keepsake (AF-15) and the deck's swipe down (FC-25).
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { CARDS, OPPONENTS, RELICS, initGameDb } from '../../../data';
import { ELEMENTS } from '../../../engine';
import { newMeta } from '../../../run/meta';
import type { GauntletSlot } from '../../../engine';
import { UNLOCKS, UPGRADES } from '../../../run/meta';
import { lockLine, lockLineShort, milestoneProgress, nearMilestones, winsToSeeds, winsToTier } from './milestones';
import type { RunLike } from './milestones';
import { defaultThorn, loadLastThorn, saveLastThorn, thornName, LAST_THORN_KEY } from './thornMemory';
import { GROW_FX, landsAt, petalPath, tweenValue } from './growFx';
import { keepsakeFor, loadKeepsake, saveKeepsake, KEEPSAKE_KEY, KEEPSAKE_LABEL } from './keepsake';
import { SWIPE_CLOSE, swipeCloses } from './swipeDown';

beforeAll(() => initGameDb());

/** A tiny in-memory Storage. */
function mem(): Pick<Storage, 'getItem' | 'setItem'> & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, String(v)) };
}

const slot = (tier: GauntletSlot['tier'], defeated = false) => ({ tier, defeated }) as unknown as GauntletSlot;

describe('milestones (FC-23, LR-20)', () => {
  const gauntlet = [slot('normal', true), slot('normal'), slot('elite'), slot('normal'), slot('boss')];

  it('counts the wins still needed to reach a tier this run', () => {
    expect(winsToTier(gauntlet, 1, 'elite')).toBe(2);
    expect(winsToTier(gauntlet, 1, 'boss')).toBe(4);
    expect(winsToTier(gauntlet, 1, 'normal')).toBe(1);
    expect(winsToTier([slot('normal')], 0, 'boss')).toBeNull();
    expect(winsToSeeds(0)).toBe(2);
    expect(winsToSeeds(3)).toBe(1);
  });

  it('shows progress only for locked milestones, from the meta stats outside a run', () => {
    const meta = newMeta();
    expect(milestoneProgress('elder_spirits', meta, null)).toMatchObject({ done: 0, need: 1, label: '0 of 1 elite beaten' });
    expect(milestoneProgress('thorn_1', meta, null)).toMatchObject({ done: 0, label: 'Win a run at Thorn 0' });
    expect(milestoneProgress('thorn_2', meta, null)).toMatchObject({ label: 'Unlock Thorn 1 first' });
    const owned = { ...meta, unlocks: ['elder_spirits'] } as typeof meta;
    expect(milestoneProgress('elder_spirits', owned, null)).toBeNull();
  });

  it('names no milestone chip outside a run, and at most two, nearest first, inside one', () => {
    const meta = newMeta();
    expect(nearMilestones(meta, null)).toEqual([]);
    const run = { stage: 'ladder', position: 1, difficulty: 0, gauntlet, deck: [] } as unknown as RunLike;
    const chips = nearMilestones(meta, run);
    expect(chips.length).toBeLessThanOrEqual(2);
    for (let i = 1; i < chips.length; i++) expect(chips[i]!.wins).toBeGreaterThanOrEqual(chips[i - 1]!.wins);
    expect(chips[0]).toMatchObject({ id: 'elder_spirits', wins: 2, text: '2 wins to Elder Spirits' });
  });

  it('gives every unlock a short lock line for the Herbarium tile, in plain words', () => {
    for (const u of UNLOCKS) {
      const line = lockLine(u.id);
      expect(line.length, u.id).toBeGreaterThan(5);
      expect(line.length, u.id).toBeLessThanOrEqual(40);
      expect(line, u.id).not.toMatch(/\.$/);
    }
    expect(lockLine('elder_spirits')).toBe('Beat an elite');
    expect(lockLine('thorn_3')).toBe('Win a run at Thorn 2');
    expect(lockLine('tide_seeds' as never)).toMatch(/^Win 2 duels in one run with /);
  });

  it('gives compact faces a one-line lock line that fits a 114 px face (P9 fix)', () => {
    for (const u of UNLOCKS) {
      const line = lockLineShort(u.id);
      expect(line.length, u.id).toBeGreaterThan(5);
      expect(line.length, u.id).toBeLessThanOrEqual(14);
    }
    expect(lockLineShort('bloom_seeds' as never)).toBe('Win 2 · Bloom');
    expect(lockLineShort('elder_spirits')).toBe('Beat an elite');
    // Every card unlock has a short line (a two-element card's badges alone can't say which Seeds).
    for (const c of CARDS) if (c.unlock) expect(lockLineShort(c.unlock), c.id).not.toBe('Locked');
  });
});

describe('the Thorn picker remembers the last choice (FC-24)', () => {
  it('saves and loads the last Thorn', () => {
    const s = mem();
    saveLastThorn(2, s);
    expect(s.data.get(LAST_THORN_KEY)).toBe('2');
    expect(loadLastThorn(s)).toBe(2);
  });

  it('starts on the last Thorn while it is open, else the highest open one below it', () => {
    expect(defaultThorn(null, [0, 1, 2])).toBe(0);
    expect(defaultThorn(2, [0, 1, 2])).toBe(2);
    expect(defaultThorn(3, [0, 1])).toBe(1);
    expect(defaultThorn(1, [])).toBe(0);
    expect(thornName(0)).toBe('Gentle garden');
    expect(thornName(4)).toBe('Thorn 4');
  });
});

describe('the grow petals and the counter (AF-16)', () => {
  it('flies each petal from the seed to the bloom, fading in and out', () => {
    const a = { x: 10, y: 400 };
    const b = { x: 200, y: 100 };
    for (let i = 0; i < GROW_FX.petals; i++) {
      const k = petalPath(a, b, i);
      expect(k[0]).toMatchObject({ opacity: 0, offset: 0 });
      expect(k[k.length - 1]).toMatchObject({ opacity: 0, offset: 1 });
      expect(String(k[k.length - 1]!.transform)).toContain('translate(190.0px, -300.0px)');
    }
    // Neighbouring petals bow to opposite sides.
    expect(petalPath(a, b, 0)[2]!.transform).not.toBe(petalPath(a, b, 1)[2]!.transform);
    expect(landsAt(0.5)).toBe(landsAt(1) / 2);
  });

  it('counts the balance down eased, ending exactly on the new value', () => {
    expect(tweenValue(140, 40, 0)).toBe(140);
    expect(tweenValue(140, 40, 1)).toBe(40);
    expect(tweenValue(140, 40, 2)).toBe(40);
    expect(tweenValue(140, 40, 0.5)).toBeLessThan(90);
  });
});

describe('the keepsake (AF-15)', () => {
  const run = { seed: 7, position: 3, deck: ['shrine_ember', 'ember_flick', 'mistveil_swan', 'shrine_tide'] };

  it('keeps the best play of the final duel when it is this run’s', () => {
    const s = mem();
    saveKeepsake({ seed: 7, position: 3, defId: 'ember_flick' }, s);
    expect(s.data.has(KEEPSAKE_KEY)).toBe(true);
    expect(keepsakeFor(run, loadKeepsake(s))).toEqual({ defId: 'ember_flick', from: 'best' });
  });

  it('else the newest card the run took that is not a shrine', () => {
    expect(keepsakeFor(run, null)).toEqual({ defId: 'mistveil_swan', from: 'newest' });
    expect(keepsakeFor(run, { seed: 8, position: 3, defId: 'ember_flick' })).toEqual({ defId: 'mistveil_swan', from: 'newest' });
    expect(keepsakeFor({ ...run, deck: ['shrine_ember'] }, null)).toBeNull();
  });

  it('has its own name, not the Keepsake upgrade or any other name in the game (0b.5, 0b.6)', () => {
    const label = KEEPSAKE_LABEL.toLowerCase();
    expect(KEEPSAKE_LABEL.length).toBeLessThanOrEqual(12);
    expect(KEEPSAKE_LABEL.split(' ').length).toBeLessThanOrEqual(3);
    const names = [...UPGRADES, ...UNLOCKS, ...RELICS, ...OPPONENTS, ...CARDS].map((x) => x.name.toLowerCase());
    expect(names).not.toContain(label);
    expect(names.filter((n) => n.includes('keepsake'))).toEqual(['keepsake']);
    const words = label.split(' ');
    const reserved = ['bud', 'spur', 'thicket', 'rake', 'rustle', 'brink', 'dusk', 'glimpse', 'tailwind', 'nip', 'stake', 'windsown', 'handsown', 'unfurl', 'petal', 'keepsake'];
    for (const w of [...reserved, ...ELEMENTS]) expect(words, w).not.toContain(w);
  });
});

describe('the deck overlay closes by a swipe down (FC-25)', () => {
  it('closes on a long drag or a quick flick, and springs back otherwise', () => {
    expect(swipeCloses(SWIPE_CLOSE.far + 1, 2000)).toBe(true);
    expect(swipeCloses(40, 50)).toBe(true);
    expect(swipeCloses(40, 400)).toBe(false);
    expect(swipeCloses(SWIPE_CLOSE.flick, 1)).toBe(false);
    expect(swipeCloses(-200, 100)).toBe(false);
  });
});
