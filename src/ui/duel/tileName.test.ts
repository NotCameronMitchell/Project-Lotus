import { describe, expect, it } from 'vitest';
import { CARDS } from '../../data';
import { compoundSplit } from './compound';
import {
  MIN_SQUEEZE,
  NAME_FLOOR_PX,
  PLAQUE_FACE,
  PLAQUE_PX,
  THREE_LINE_MAX_W,
  duplicateIndex,
  nameRoom,
  plaqueNameFit,
  plaqueRoom,
  textWidth,
  tileNameFit,
  wrapWords,
} from './tileName';

/** The lines as they show: a compound's join with its hyphen. */
const shownLines = (f: { lines: string[]; hy: boolean[] }) => f.lines.map((l, i) => (f.hy[i] ? `${l}-` : l));
/** The lines rejoined: no space after a hyphen of the name's own or at a compound's join. */
const rejoin = (f: { lines: string[]; hy: boolean[] }) =>
  f.lines.reduce((a, l, i) => (i === 0 ? l : f.hy[i - 1] || a.endsWith('-') ? a + l : `${a} ${l}`), '');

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
    expect(tileNameFit('Barrowlight Necromancer', 70).cut).toBe(true);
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
  it('every spirit name, at every tile width, splits only at spaces, hyphens and compound joins', () => {
    expect(NAMES.length).toBeGreaterThan(150);
    for (const w of WIDTHS) {
      for (const name of NAMES) {
        const f = tileNameFit(name, w);
        expect(rejoin(f), `${name} at ${w}`).toBe(name.replace(/\s+/g, ' '));
        for (const line of f.lines) expect(line).toBe(line.trim());
        expect(f.hy.length).toBe(f.lines.length);
        // A join's hyphen falls only where compound.ts allows one.
        for (const [i, line] of f.lines.entries()) {
          if (!f.hy[i]) continue;
          const word = line.split(' ').pop()! + f.lines[i + 1].split(' ')[0];
          expect(compoundSplit(word), `${name} at ${w}`).toBe(line.split(' ').pop()!.length);
        }
        expect(f.px).toBeGreaterThanOrEqual(NAME_FLOOR_PX);
        expect(f.lines.length).toBeLessThanOrEqual(w < THREE_LINE_MAX_W ? 3 : 2);
        expect(f.squeeze.length).toBe(f.lines.length);
        for (const k of f.squeeze) expect(k).toBeGreaterThanOrEqual(MIN_SQUEEZE);
        // A name shown whole fits every line in the band (squeezed at most to MIN_SQUEEZE).
        if (!f.cut) for (const [i, line] of shownLines(f).entries()) expect(textWidth(line, f.px) * f.squeeze[i], `${name} at ${w}`).toBeLessThanOrEqual(nameRoom(w) + 0.01);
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

  it('a long one-word compound breaks at its join with a hyphen, never elsewhere', () => {
    expect(tileNameFit('Knotwood', 70)).toMatchObject({ lines: ['Knotwood'], cut: false });
    expect(tileNameFit('Knotwood', 56)).toMatchObject({ lines: ['Knot', 'wood'], hy: [true, false], cut: false });
    expect(shownLines(tileNameFit('Gardenheart Vessel', 64))).toEqual(['Garden-', 'heart', 'Vessel']);
    expect(shownLines(tileNameFit('Firecracker Macaque', 64))).toEqual(['Fire-', 'cracker', 'Macaque']);
    expect(tileNameFit('Firecracker Macaque', 64).cut).toBe(false);
    expect(shownLines(tileNameFit('Barrowden Rat', 64))).toEqual(['Barrow-', 'den Rat']);
    // A name that fits by words never takes a hyphen.
    expect(tileNameFit('Mistveil Swan', 64).hy).toEqual([false, false]);
  });

  it('a name still too long is cut with a clean ellipsis, showing as much as a join allows', () => {
    const f = tileNameFit('Widowmother of the Hollow', 64);
    expect(f.cut).toBe(true);
    expect(shownLines(f)).toEqual(['Widow-', 'mother of the Hollow']);
    expect(rejoin(f)).toBe('Widowmother of the Hollow');
    const g = tileNameFit('Barrowlight Necromancer', 64);
    expect(g.cut).toBe(true);
    expect(g.lines).toHaveLength(2);
  });

  it('shows most names whole on the tiles of a 5-spirit row (70 px at 390, 64 px at 360)', () => {
    const whole = (w: number) => NAMES.filter((n) => !tileNameFit(n, w).cut).length / NAMES.length;
    // Before P6-PROD-01: 45% at 70 px, 26% at 64 px, 65% at 82 px; after it (words only) 76%
    // and 51%. With compounds broken at their joins (Drop 1 stop list): 96% and 87%.
    expect(whole(70)).toBeGreaterThan(0.94);
    expect(whole(64)).toBeGreaterThan(0.85);
    expect(whole(82)).toBeGreaterThan(0.98);
  });
});

describe('Drop 1 stop list: compound joins', () => {
  it('breaks a compound at its join, the longest listed tail first', () => {
    const at = (w: string) => {
      const i = compoundSplit(w);
      return i < 0 ? w : `${w.slice(0, i)}-${w.slice(i)}`;
    };
    expect(at('Knotwood')).toBe('Knot-wood');
    expect(at('Sparkfall')).toBe('Spark-fall');
    expect(at('Widowmother')).toBe('Widow-mother');
    expect(at('Firecracker')).toBe('Fire-cracker');
    expect(at('Thousandroot')).toBe('Thousand-root');
    expect(at('Gravegarden')).toBe('Grave-garden');
    expect(at('Trailfinder’s')).toBe('Trail-finder’s');
    expect(at('Peakwarden')).toBe('Peak-warden');
  });

  it('leaves alone words that are not compounds, short words and hyphenated words', () => {
    for (const w of ['Warden', 'Garden', 'Sauropod', 'Sparrow', 'Tomorrow', 'Necromancer', 'Salamander', 'Wisp', 'Lantern-Drinker', 'Umbravore,', 'Interruption']) {
      expect(compoundSplit(w), w).toBe(-1);
    }
  });

  it('keeps three letters each side of every join in the card list', () => {
    for (const c of CARDS) {
      for (const w of c.name.split(/\s+/)) {
        const i = compoundSplit(w);
        if (i < 0) continue;
        expect(i, w).toBeGreaterThanOrEqual(3);
        expect(w.replace(/(?:['’]s)?[,.!?;:]*$/, '').length - i, w).toBeGreaterThanOrEqual(3);
      }
    }
  });
});

describe('Drop 1 stop list: the hand plaque name', () => {
  const NAMES = CARDS.map((c) => c.name);
  // The hand card is 64 px at 360x640 and 84 px at 390x844 (DuelBoard handW).
  const WIDTHS = [60, 64, 72, 84];

  it('breaks only between words or at a compound join, in at most two lines', () => {
    for (const w of WIDTHS) {
      for (const name of NAMES) {
        const f = plaqueNameFit(name, w);
        expect(rejoin(f), `${name} at ${w}`).toBe(name.replace(/\s+/g, ' '));
        expect(f.lines.length).toBeLessThanOrEqual(2);
        expect(f.squeeze.length).toBe(f.lines.length);
        for (const k of f.squeeze) expect(k).toBeGreaterThanOrEqual(MIN_SQUEEZE);
        if (!f.cut) for (const [i, line] of shownLines(f).entries()) expect(textWidth(line, PLAQUE_PX, PLAQUE_FACE) * f.squeeze[i], `${name} at ${w}`).toBeLessThanOrEqual(plaqueRoom(w) + 0.01);
      }
    }
  });

  it('sets the names that broke mid-word at 360x640 at their joins', () => {
    expect(shownLines(plaqueNameFit('Knotwood', 84))).toEqual(['Knotwood']);
    expect(shownLines(plaqueNameFit('Knotwood', 64))).toEqual(['Knot-', 'wood']);
    expect(shownLines(plaqueNameFit('Barrowden Rat', 64))).toEqual(['Barrow-', 'den Rat']);
    const spark = plaqueNameFit('Sparkfall Drizzle', 64);
    expect(spark.cut).toBe(false);
    expect(shownLines(spark)).toEqual(['Sparkfall', 'Drizzle']);
  });

  it('the display face runs wider than the tile face', () => {
    expect(textWidth('Sparkfall Drizzle', 12, PLAQUE_FACE)).toBeGreaterThan(textWidth('Sparkfall Drizzle', 12) * 0.95);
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
