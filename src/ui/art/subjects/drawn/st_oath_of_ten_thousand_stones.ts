/** Oath of Ten Thousand Stones (rite): a tall cairn of balanced stones bound with a red cord, a ring of pilgrims' pebbles at its foot. */
import type { SubjectDef } from '../types';

export const subject: SubjectDef = {
  id: 'st_oath_of_ten_thousand_stones',
  version: 2, // R2-ART-01: marks its main read, which the scene keeps clear of the cost pips
  scale: 1.35,
  top: -44,
  floats: true,
  // the cairn's three top stones and the corded one under them (R2-ART-01)
  head: [
    [-10, -32, 12, -2],
    [-16, -2, 12, 12],
  ],
  draw(k) {
    let o = '';
    const stone = (x: number, y: number, rx: number, ry: number, base = '#a39a90') => {
      let s = k.E(x, y, rx, ry, k.tones(base, 0.1, 0, 0.9, 1), k.inked(1.5));
      s += k.coreShadow(`M${x + rx * 0.2},${y + ry * 0.9}C${x + rx * 0.8},${y + ry * 0.7} ${x + rx},${y} ${x + rx * 0.9},${y - ry * 0.4}C${x + rx * 0.7},${y + ry * 0.3} ${x + rx * 0.4},${y + ry * 0.6} ${x + rx * 0.2},${y + ry * 0.9}Z`, 0.24);
      s += k.rim(`M${x - rx * 0.9},${y - ry * 0.1}C${x - rx * 0.8},${y - ry * 0.8} ${x - rx * 0.3},${y - ry} ${x + rx * 0.1},${y - ry}`, 1.1, 0.75);
      return s;
    };
    // the pilgrims' pebbles around the foot
    const pebbles: Array<[number, number, number, string]> = [
      [-36, 40, 4, '#b8aa98'],
      [-28, 43, 3.4, '#8a8478'],
      [30, 41, 4.4, '#b8b0a4'],
      [38, 38, 3, '#9a9488'],
      [22, 44, 3, '#a89e90'],
      [-20, 44, 2.6, '#c0b4a2'],
    ];
    for (const [x, y, r, c] of pebbles) o += k.E(x, y, r, r * 0.72, k.tones(c), k.inked(1));
    // the cairn, bottom to top
    o += stone(0, 34, 24, 10);
    o += stone(3, 19, 18, 8, '#b0a698');
    o += stone(-2, 5, 14, 7, '#9a9286');
    o += stone(1, -8, 11, 6, '#b8ae9e');
    o += stone(-1, -19, 8, 5, '#a8a092');
    o += stone(0, -28, 5, 3.6, '#c0b6a6');
    // moss on the shoulders
    o += k.P('M-10,-11C-8,-14 -4,-14 -2,-13C0,-15 4,-14 5,-12C2,-11 -6,-10 -10,-11Z', k.tones('#7ab060'), k.inked(0.8));
    o += k.P('M-18,14C-16,11 -10,11 -8,12C-5,10 0,11 1,13C-6,14 -12,15 -18,14Z', k.tones('#7ab060'), k.inked(0.8));
    // the red cord bound round the middle stone (the accent), its tails hanging
    o += k.S('M-14,7C-6,11 6,11 12,7', '#d8402a', 2.4);
    o += k.S('M-14,7C-6,11 6,11 12,7', '#ff8a6a', 0.8, ' opacity=".7"');
    o += k.C(-12, 8, 2, '#d8402a', k.inked(0.8));
    o += k.S('M-12,9C-14,14 -13,18 -15,22M-11,9C-10,14 -11,18 -9,21', '#d8402a', 1.4);
    return o;
  },
};
