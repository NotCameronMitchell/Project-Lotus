/** Bone Wind-Chime (Shade Spur talisman): pale bone pieces hanging on cords from a ring, a paper strip below catching the breeze. */
import { f } from '../../svg';
import type { SubjectDef } from '../types';

export const subject: SubjectDef = {
  id: 'bd_bone_wind_chime',
  version: 1,
  scale: 1.35,
  top: -46,
  draw(k) {
    let o = '';
    // the hanging cord and the ring
    o += k.S('M0,-46V-34', '#6a5a7a', 1.2);
    o += k.E(0, -30, 22, 5, 'none', ` stroke="${k.ink}" stroke-width="3.6"`) + k.E(0, -30, 22, 5, 'none', ' stroke="#b8a8d0" stroke-width="2"');
    // bone pieces: five, at different lengths, swaying a little
    const pieces: ReadonlyArray<readonly [number, number, number]> = [
      [-18, -2, -0.08],
      [-9, 8, -0.04],
      [0, 2, 0],
      [9, 10, 0.05],
      [18, -4, 0.09],
    ];
    for (const [x, len, tilt] of pieces) {
      const top = -28 + (Math.abs(x) < 1 ? 2 : 0);
      const y0 = top + 4;
      const y1 = y0 + 18 + len;
      const dx = Math.sin(tilt) * (y1 - y0);
      o += k.S(`M${f(x)},${f(top)}L${f(x)},${f(y0)}`, '#6a5a7a', 0.8);
      o += k.P(
        `M${f(x - 2)},${f(y0)}C${f(x - 4.5)},${f(y0 - 1)} ${f(x - 4.5)},${f(y0 + 3)} ${f(x - 2)},${f(y0 + 3)}L${f(x - 1.6 + dx)},${f(y1 - 3)}C${f(x - 4.5 + dx)},${f(y1 - 3)} ${f(x - 4.5 + dx)},${f(y1 + 1)} ${f(x - 1.6 + dx)},${f(y1)}H${f(x + 1.6 + dx)}C${f(x + 4.5 + dx)},${f(y1 + 1)} ${f(x + 4.5 + dx)},${f(y1 - 3)} ${f(x + 1.6 + dx)},${f(y1 - 3)}L${f(x + 2)},${f(y0 + 3)}C${f(x + 4.5)},${f(y0 + 3)} ${f(x + 4.5)},${f(y0 - 1)} ${f(x + 2)},${f(y0)}Z`,
        k.mat('bone', 0, 0, 1, 0),
        k.inked(1),
      );
    }
    // the clapper and the paper strip (blank: no writing)
    o += k.S('M0,-28V18', '#6a5a7a', 0.8);
    o += k.C(0, 16, 3, k.mat('bone', 0, 0, 1, 1), k.inked(0.8));
    o += k.P('M-5,20H5L7,42L0,38L-6,43Z', k.lg([[0, '#f6f0ff'], [1, '#b8a8e0']], 0, 0, 1, 1), k.inked(1));
    o += k.S('M-3,26H3', '#8a7ab8', 1);
    // the breeze passing through, and a pale glow
    o += k.S('M-38,-14C-28,-18 -24,-10 -14,-14M14,6C24,2 30,10 40,4', '#c8b8f0', 1.2, ' opacity=".7"');
    o += k.E(0, -8, 26, 20, '#b8a8e8', ` opacity=".18" filter="${k.blur(4)}"`);
    return o;
  },
};
