import { describe, expect, it } from 'vitest';
import { CARDS, cardSetOf } from '../../../data';
import { KEYWORD_INFO } from '../../../engine';
import type { CardDef } from '../../../engine';
import {
  activeFilterCount,
  cardMatches,
  clearSheetFilters,
  codexGroups,
  hasSpur,
  isHandsown,
  isWindsown,
  keywordOptions,
  NO_FILTERS,
  OWNED_OPTIONS,
  RARITY_OPTIONS,
  SET_OPTIONS,
  SOWN_LABEL,
  SPEED_OPTIONS,
  TYPE_OPTIONS,
} from './codexFilter';
import type { CodexFilters } from './codexFilter';
import { FACE_BUDGET_MS, FrameWork, MAX_FACES_PER_FRAME, progressiveCount, FIRST_SLOTS, SLOTS_PER_FRAME } from './nearScreen';

const ALL = CARDS.filter((c) => !c.token);
const pick = (f: Partial<CodexFilters>, unlocked: (c: CardDef) => boolean = () => true) =>
  ALL.filter((c) => cardMatches(c, { ...NO_FILTERS, ...f }, unlocked(c)));

describe('Herbarium filters (LR-14)', () => {
  it('no filter shows every card; the sheet count ignores the element row', () => {
    expect(pick({})).toHaveLength(ALL.length);
    expect(activeFilterCount(NO_FILTERS)).toBe(0);
    expect(activeFilterCount({ ...NO_FILTERS, element: 'tide' })).toBe(0);
    const busy: CodexFilters = { element: 'ember', type: 'rite', speed: 'windsown', rarity: 'rare', keyword: 'swift', spur: true, owned: 'locked', set: 'budding' };
    expect(activeFilterCount(busy)).toBe(7);
    expect(clearSheetFilters(busy)).toEqual({ ...NO_FILTERS, element: 'ember' });
  });

  it('Windsown is a Windsown rite or a spirit with Windsown; Handsown is every other rite', () => {
    const wind = pick({ speed: 'windsown' });
    const hand = pick({ speed: 'handsown' });
    expect(wind.length).toBeGreaterThan(0);
    expect(hand.length).toBeGreaterThan(0);
    expect(wind.some((c) => c.type === 'spirit')).toBe(true);
    for (const c of wind) expect(c.type === 'rite' ? c.speed === 'windsown' : (c.keywords ?? []).includes('windsown')).toBe(true);
    for (const c of hand) expect(c.type === 'rite' && c.speed !== 'windsown').toBe(true);
    const rites = pick({ type: 'rite' });
    expect(pick({ type: 'rite', speed: 'windsown' }).length + pick({ type: 'rite', speed: 'handsown' }).length).toBe(rites.length);
    expect(ALL.filter((c) => isWindsown(c) && isHandsown(c))).toEqual([]);
  });

  it('Spur, keyword, rarity, type and set filters each keep only matching cards', () => {
    const spurs = pick({ spur: true });
    expect(spurs.length).toBeGreaterThan(0);
    expect(spurs.every(hasSpur)).toBe(true);
    expect(spurs.every((c) => (c.abilities ?? []).some((a) => a.kind === 'spur'))).toBe(true);
    for (const k of ['swift', 'drift', 'canopy'] as const) {
      const got = pick({ keyword: k });
      expect(got.length).toBeGreaterThan(0);
      expect(got.every((c) => (c.keywords ?? []).includes(k))).toBe(true);
    }
    expect(pick({ rarity: 'mythic' }).every((c) => c.rarity === 'mythic')).toBe(true);
    expect(pick({ type: 'talisman' }).every((c) => c.type === 'talisman')).toBe(true);
    // Small Hours (plan 3.1): 17 cards, as the smoke run checks.
    expect(pick({ set: 'budding' })).toHaveLength(17);
    expect(pick({ set: 'budding' }).every((c) => cardSetOf(c.id) === 'budding')).toBe(true);
    // Filters combine (all must hold), and an element keeps its pairs.
    const tideRites = pick({ element: 'tide', type: 'rite' });
    expect(tideRites.every((c) => c.type === 'rite' && c.elements.includes('tide'))).toBe(true);
  });

  it('unlocked or locked splits the cards by the player’s unlocks', () => {
    const lockedIds = new Set(ALL.filter((c) => c.unlock).slice(0, 5).map((c) => c.id));
    const unlocked = (c: CardDef) => !lockedIds.has(c.id);
    expect(pick({ owned: 'locked' }, unlocked).map((c) => c.id).sort()).toEqual([...lockedIds].sort());
    expect(pick({ owned: 'unlocked' }, unlocked)).toHaveLength(ALL.length - lockedIds.size);
  });

  it('the sheet offers every keyword some card has (Windsown under speed), set names in order', () => {
    const kws = keywordOptions(ALL);
    expect(kws[0].value).toBe('all');
    expect(kws.map((o) => o.value)).not.toContain('windsown');
    for (const o of kws.slice(1)) {
      expect(ALL.some((c) => (c.keywords ?? []).includes(o.value as never))).toBe(true);
      expect(o.label).toBe(KEYWORD_INFO[o.value as keyof typeof KEYWORD_INFO].name);
    }
    expect(SET_OPTIONS.map((o) => o.label)).toEqual(['All sets', 'Echoes', 'Small Hours']);
    expect(SPEED_OPTIONS.map((o) => o.label)).toEqual(['Any', 'Windsown', 'Handsown']);
    expect(SOWN_LABEL).toBe('Sown');
  });

  // P6-PROD-03: 0b names this axis only through Windsown and Handsown; "speed" is the other
  // games' word for it.
  it('no Filter sheet label says "speed"', () => {
    const labels = [SOWN_LABEL, ...TYPE_OPTIONS, ...SPEED_OPTIONS, ...RARITY_OPTIONS, ...OWNED_OPTIONS, ...SET_OPTIONS, ...keywordOptions(ALL)].map((o) =>
      typeof o === 'string' ? o : o.label,
    );
    for (const l of labels) expect(l, l).not.toMatch(/speed/i);
  });

  it('labels follow 0b: at most 3 words and 12 characters', () => {
    const labels = [...TYPE_OPTIONS, ...SPEED_OPTIONS, ...RARITY_OPTIONS, ...OWNED_OPTIONS, ...SET_OPTIONS, ...keywordOptions(ALL)].map((o) => o.label);
    labels.push('Filter', 'Clear all', 'Done', 'With a Spur', SOWN_LABEL);
    for (const l of labels) {
      expect(l.length, l).toBeLessThanOrEqual(12);
      expect(l.split(/\s+/).length, l).toBeLessThanOrEqual(3);
    }
  });

  it('sections: one per element, then pairs, then colorless; every shown card once', () => {
    const groups = codexGroups(ALL, 'all');
    expect(groups.map((g) => g.key)).toEqual(['bloom', 'tide', 'shade', 'ember', 'stone', 'multi', 'colorless']);
    expect(groups.reduce((n, g) => n + g.cards.length, 0)).toBe(ALL.length);
    const tide = codexGroups(pick({ element: 'tide' }), 'tide');
    expect(tide.map((g) => g.title)).toEqual(['Tide', 'Tide pairs']);
  });
});

describe('Herbarium drawing (PF-02)', () => {
  it('slots render progressively: a first batch, then more per frame', () => {
    expect(progressiveCount(364, 0)).toBe(FIRST_SLOTS);
    expect(progressiveCount(364, 1)).toBe(FIRST_SLOTS + SLOTS_PER_FRAME);
    expect(progressiveCount(17, 0)).toBe(17);
    expect(progressiveCount(364, 100)).toBe(364);
  });

  it('faces draw a few per frame, sized from the last batch; slots grow only in frames with no face', async () => {
    const frames: Array<() => void> = [];
    let t = 0;
    const work = new FrameWork((cb) => frames.push(cb), () => t);
    const drawn: string[] = [];
    for (let i = 0; i < 10; i++) work.addFace(() => drawn.push(`f${i}`));
    work.addBackground(() => drawn.push('slots'));
    const cancel = work.addFace(() => drawn.push('cancelled'));
    cancel();
    expect(frames).toHaveLength(1);

    // The first frame draws one face (the one-off costs), and it took 4 ms.
    frames.shift()!();
    t = 4;
    await Promise.resolve();
    expect(drawn).toEqual(['f0']);
    expect(work.facesPerFrame).toBe(Math.floor(FACE_BUDGET_MS / 4));

    frames.shift()!();
    t = 4 + 30; // a slow batch: 3 faces in 30 ms
    await Promise.resolve();
    expect(drawn).toEqual(['f0', 'f1', 'f2', 'f3']);
    expect(work.facesPerFrame).toBe(1);

    // Cheap batches grow to the cap.
    work.adapt(1, 0.5);
    expect(work.facesPerFrame).toBe(MAX_FACES_PER_FRAME);
    frames.shift()!();
    await Promise.resolve();
    expect(drawn.filter((d) => d.startsWith('f'))).toHaveLength(10);
    expect(drawn).not.toContain('slots');
    frames.shift()!();
    expect(drawn.at(-1)).toBe('slots');
    expect(drawn).not.toContain('cancelled');
    expect(frames).toHaveLength(0);
    expect(work.pending).toBe(0);
  });
});
