import { describe, expect, it } from 'vitest';
import { NAME_FLOOR_PX, duplicateIndex, tileNameFit, wrapLines } from './tileName';

describe('LR-06 tile name band', () => {
  it('keeps a short name on one line at the tile size', () => {
    const f = tileNameFit('Elk', 96);
    expect(f.lines).toBe(1);
    expect(f.px).toBeCloseTo(13, 0);
    expect(f.cut).toBe(false);
  });

  it('wraps a longer name to two lines rather than cutting it', () => {
    for (const [name, w] of [
      ['Pillar Sage', 56],
      ['Mirrorlake Sovereign', 96],
      ['Mistveil Swan', 64],
    ] as const) {
      const f = tileNameFit(name, w);
      expect(f.lines).toBe(2);
      expect(f.cut).toBe(false);
      expect(f.px).toBeGreaterThanOrEqual(NAME_FLOOR_PX);
      expect(f.band).toBeGreaterThanOrEqual(Math.ceil(2 * f.px * 1.08));
    }
  });

  it('never goes under the 12 px floor; a name too long even then is cut', () => {
    for (const w of [56, 64, 80, 104]) {
      for (const name of ['Widowmother of the Hollow', 'Someone Brought Matches', 'Masquer of Stolen Dreams', 'Mistveil Swan']) {
        expect(tileNameFit(name, w).px).toBeGreaterThanOrEqual(NAME_FLOOR_PX);
      }
    }
    expect(tileNameFit('Widowmother of the Hollow', 56).cut).toBe(true);
    expect(tileNameFit('Mistveil Swan', 104).cut).toBe(false);
  });

  it('wraps by words, breaking only a word longer than a line', () => {
    expect(wrapLines('Pillar Sage', 11)).toBe(1);
    expect(wrapLines('Pillar Sage', 8)).toBe(2);
    expect(wrapLines('Lanternbearer', 6)).toBe(3);
    expect(wrapLines('The Fish That Got Away', 9)).toBe(3);
    expect(wrapLines('Pale Lantern-Drinker', 13)).toBe(2);
    expect(wrapLines('Pale Lantern-Drinker', 9)).toBe(3);
  });
});

describe('LR-06 duplicate index dot', () => {
  it('numbers twins in board order and leaves single cards alone', () => {
    const idx = duplicateIndex([
      { uid: 'a', defId: 'sage' },
      { uid: 'b', defId: 'swan' },
      { uid: 'c', defId: 'sage' },
      { uid: 'd', defId: 'sage' },
    ]);
    expect([...idx.entries()]).toEqual([
      ['a', 1],
      ['c', 2],
      ['d', 3],
    ]);
    expect(idx.has('b')).toBe(false);
  });
});
