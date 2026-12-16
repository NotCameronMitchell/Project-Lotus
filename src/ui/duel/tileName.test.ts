import { describe, expect, it } from 'vitest';
import { CARDS } from '../../data';
import { MIN_SQUEEZE, NAME_FLOOR_PX, THREE_LINE_MAX_W, duplicateIndex, nameRoom, textWidth, tileNameFit, wrapWords } from './tileName';

describe('LR-06 tile name band', () => {
  it('keeps a short name on one line at the tile size', () => {
    const f = tileNameFit('Elk', 96);
    expect(f.lines).toEqual(['Elk']);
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
      expect(f.lines).toHaveLength(2);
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

  it('wraps by words only: a word wider than a line takes a line of its own', () => {
    const room = nameRoom(70);
    expect(wrapWords('Pillar Sage', 200, 12)).toEqual(['Pillar Sage']);
    expect(wrapWords('Pillar Sage', room, 12)).toEqual(['Pillar', 'Sage']);
    expect(wrapWords('Lanternbearer', 30, 12)).toEqual(['Lanternbearer']);
    expect(wrapWords('The Fish That Got Away', nameRoom(104), 12)).toEqual(['The Fish That', 'Got Away']);
    expect(wrapWords('Pale Lantern-Drinker', 200, 12)).toEqual(['Pale Lantern-Drinker']);
    expect(wrapWords('Pale Lantern-Drinker', room, 12)).toEqual(['Pale', 'Lantern-', 'Drinker']);
  });
});

// P6-PROD-01: names were broken inside words ("Firecrack/er…") and cut on common boards.
describe('LR-06 tile names never break inside a word', () => {
  const NAMES = CARDS.filter((c) => c.type === 'spirit').map((c) => c.name);
  const WIDTHS = [56, 64, 70, 76, 82, 90, 104];
  const rejoin = (lines: readonly string[]) => lines.reduce((a, l) => (a === '' ? l : a.endsWith('-') ? a + l : `${a} ${l}`), '');

  it('every spirit name, at every tile width, splits only at spaces and hyphens', () => {
    expect(NAMES.length).toBeGreaterThan(150);
    for (const w of WIDTHS) {
      for (const name of NAMES) {
        const f = tileNameFit(name, w);
        expect(rejoin(f.lines), `${name} at ${w}`).toBe(name.replace(/\s+/g, ' '));
        for (const line of f.lines) expect(line).toBe(line.trim());
        expect(f.px).toBeGreaterThanOrEqual(NAME_FLOOR_PX);
        expect(f.lines.length).toBeLessThanOrEqual(w < THREE_LINE_MAX_W ? 3 : 2);
        expect(f.squeeze.length).toBe(f.lines.length);
        for (const k of f.squeeze) expect(k).toBeGreaterThanOrEqual(MIN_SQUEEZE);
        // A name shown whole fits every line in the band (squeezed at most to MIN_SQUEEZE).
        if (!f.cut) for (const [i, line] of f.lines.entries()) expect(textWidth(line, f.px) * f.squeeze[i], `${name} at ${w}`).toBeLessThanOrEqual(nameRoom(w) + 0.01);
        // A cut name keeps the art: two lines at most, the last ending in the ellipsis.
        if (f.cut) expect(f.lines.length).toBeLessThanOrEqual(2);
        if (f.lines.length > 1) expect(f.band).toBeGreaterThanOrEqual(Math.ceil(f.lines.length * f.px * 1.08));
      }
    }
  });

  it('a third line only on a small tile, and only when it shows the whole name', () => {
    expect(tileNameFit('Pale Lantern-Drinker', 70)).toMatchObject({ lines: ['Pale', 'Lantern-', 'Drinker'], cut: false });
    expect(tileNameFit('Pale Lantern-Drinker', 64)).toMatchObject({ lines: ['Pale', 'Lantern-', 'Drinker'], cut: false });
    expect(tileNameFit('The Fish That Got Away', 82)).toMatchObject({ lines: ['The Fish', 'That Got', 'Away'], cut: false });
    expect(tileNameFit('The Fish That Got Away', 104)).toMatchObject({ lines: ['The Fish That', 'Got Away'], cut: false });
    for (const w of [56, 64, 70, 76, 82, 90, 104]) {
      for (const name of NAMES) {
        const f = tileNameFit(name, w);
        if (f.lines.length === 3) expect(f.cut).toBe(false);
      }
    }
  });

  it('a long word ends in a clean ellipsis on its own line, never in a broken word', () => {
    const f = tileNameFit('Widowmother of the Hollow', 70);
    expect(f.cut).toBe(true);
    expect(f.lines[0]).toBe('Widowmother');
    expect(tileNameFit('Firecracker Macaque', 64)).toMatchObject({ lines: ['Firecracker', 'Macaque'], cut: true });
  });

  it('shows most names whole on the tiles of a 5-spirit row (70 px at 390, 64 px at 360)', () => {
    const whole = (w: number) => NAMES.filter((n) => !tileNameFit(n, w).cut).length / NAMES.length;
    // Before P6-PROD-01: 45% at 70 px, 26% at 64 px, 65% at 82 px.
    expect(whole(70)).toBeGreaterThan(0.7);
    expect(whole(64)).toBeGreaterThan(0.45);
    expect(whole(82)).toBeGreaterThan(0.9);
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
