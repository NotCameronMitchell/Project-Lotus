/** Oath of the Terraces (rite): a low hill cut into broad stepped paddies that mirror the sky, a small stone lantern lit on the first step. */
import { f } from '../../svg';
import type { SubjectDef } from '../types';

export const subject: SubjectDef = {
  id: 'oath_of_the_terraces',
  version: 1,
  scale: 1.35,
  top: -26,
  floats: true,
  draw(k) {
    let o = '';
    // the hill: low and wide, stepped up the left, a long slope down the right
    o += k.P('M-48,42V30H-34V18H-20V6H-6V-6C4,-14 20,-14 30,-4C40,8 46,24 48,42Z', k.lg([[0, '#c8d890'], [0.5, '#7a9a4a'], [1, '#4a6a34']], 0.1, 0, 0.9, 1), k.inked(1.7));
    o += k.coreShadow('M30,-4C40,8 46,24 48,42H38C38,24 34,8 30,-4Z', 0.2);
    // the terraces wrap round the hill, top to bottom: a broad paddy of sky-coloured water, its stone wall below
    const water = k.lg([[0, '#ffffff'], [0.45, '#b8ecf4'], [1, '#6ab8c8']], 0, 0, 1, 1);
    const wall = k.mat('stone', 0, 0, 0, 1);
    const right = (y: number) => 30 + ((y + 4) / 46) * 18;
    for (const [y, xl] of [
      [-6, -6],
      [6, -20],
      [18, -34],
      [30, -48],
    ] as const) {
      const xr = right(y) - 3;
      const w = xr - xl;
      const front = `M${f(xl)},${f(y + 1)}C${f(xl + w * 0.35)},${f(y + 7)} ${f(xl + w * 0.7)},${f(y + 6)} ${f(xr)},${f(y)}`;
      o += k.P(`${front}V${f(y + 3)}C${f(xl + w * 0.7)},${f(y + 9)} ${f(xl + w * 0.35)},${f(y + 10)} ${f(xl)},${f(y + 4)}Z`, wall, k.inked(1));
      o += k.P(`${front}C${f(xl + w * 0.7)},${f(y - 6)} ${f(xl + w * 0.3)},${f(y - 6)} ${f(xl)},${f(y + 1)}Z`, water, k.inked(1));
      // the sky's light on the water, and a row of young rice along the far edge
      o += k.S(`M${f(xl + w * 0.3)},${f(y + 1)}H${f(xl + w * 0.55)}`, '#ffffff', 1.2, ' opacity=".9"');
      o += k.S(`M${f(xl + w * 0.15)},${f(y - 1.6)}C${f(xl + w * 0.4)},${f(y - 3.6)} ${f(xl + w * 0.62)},${f(y - 3.6)} ${f(xl + w * 0.85)},${f(y - 2.4)}`, '#3f8a3a', 1.8, ' stroke-dasharray="1 1.8"');
    }
    // the small stone lantern on the first step, lit (the accent)
    o += k.C(-41, 20, 9, k.rg([[0, '#fff2b0', 0.8], [0.6, '#ffd060', 0.25], [1, '#ffd060', 0]]));
    o += k.P('M-43,30H-39V25H-43Z', k.mat('stone', 0, 0, 1, 0), k.inked(0.8));
    o += k.P('M-45,25H-37V19H-45Z', k.mat('stone', 0, 0, 1, 0), k.inked(0.8));
    o += k.P('M-43.4,23.8H-38.6V20.2H-43.4Z', '#ffd060');
    o += k.P('M-47,19L-41,14L-35,19Z', k.mat('stone', 0, 0, 1, 1), k.inked(0.9));
    o += k.rim('M-47,30H-35M-33,18H-21M-19,6H-7M-5,-6C4,-12 16,-13 24,-9', 1.3);
    return o;
  },
};
