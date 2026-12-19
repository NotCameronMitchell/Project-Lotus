/** Midnight Inkstone (mythic talisman): a dark stone slab whose well holds a night sky, a brush resting across it and an ink stick beside. */
import { f } from '../../svg';
import type { SubjectDef } from '../types';

export const subject: SubjectDef = {
  id: 'pr_midnight_inkstone',
  version: 1,
  scale: 1.35,
  top: -34,
  draw(k) {
    let o = '';
    // the slab, seen from above at an angle: top face, then the front edge
    o += k.P('M-40,22L-30,-6H32L40,22Z', k.lg([[0, '#5a5878'], [1, '#22203a']], 0, 0, 1, 1), k.inked(1.6));
    o += k.P('M-40,22H40V32H-40Z', k.lg([[0, '#2a2840'], [1, '#100e1e']], 0, 0, 0, 1), k.inked(1.6));
    o += k.S('M-38,24H38', '#8a88a8', 0.8, ' opacity=".6"');
    // the well, holding a night sky
    o += k.P('M-22,16C-24,6 -18,-1 -6,-1H18C26,-1 30,6 28,16Z', '#0a0818', k.inked(1.1));
    o += k.P('M-20,14C-21,7 -16,2 -6,2H17C24,2 27,7 26,14Z', k.lg([[0, '#2a3a8a'], [1, '#0a0a2a']], 0, 0, 0, 1));
    o += k.P('M8,4.5a4,4 0 1,0 0,8a3,4 0 1,1 0,-8z', '#fff4c8');
    let stars = '';
    for (const [x, y] of [
      [-12, 6],
      [-4, 10],
      [18, 8],
      [-16, 11],
      [22, 12],
    ] as const)
      stars += `M${f(x)},${f(y)}h.1`;
    o += k.S(stars, '#ffffff', 1.4);
    // the ink stick, standing on the right
    o += k.P('M30,-26L38,-24L36,6L28,4Z', k.lg([[0, '#3a3a5a'], [1, '#14142a']], 0, 0, 1, 0), k.inked(1.2));
    o += k.trim('M30.6,-20L37.6,-18.4M29.2,-2L36.4,-0.4', 1);
    // the brush lying across the slab, its tip in the well
    o += k.P('M-34,-16L10,2L8.6,5.4L-35.6,-12.6Z', k.mat('wood', 0, 0, 0, 1), k.inked(1.1));
    o += k.trim('M-27,-13.2L-28.4,-9.8M-6,-4.6L-7.4,-1.2', 1.1);
    o += k.P('M10,2C14,3.6 18,6 20,9C16,9 11,7.6 8.6,5.4Z', '#1a1428', k.inked(0.8));
    // a drop of starlight rising off the ink
    o += k.C(0, -16, 4, k.rg([[0, '#ffffff', 0.95], [0.5, '#c8d0ff', 0.6], [1, '#8a9aff', 0]]));
    o += k.S('M0,-22v12M-6,-16h12', '#ffffff', 0.8, ' opacity=".8"');
    o += k.rim('M-39,20L-29.5,-5H30', 1.2);
    return o;
  },
};
