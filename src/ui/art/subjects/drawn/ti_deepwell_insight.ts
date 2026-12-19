/** Deepwell Insight (rite): a wooden stave bucket hauled up out of a stone well on its rope, brimming with glowing water and one bright pearl. */
import type { SubjectDef } from '../types';

export const subject: SubjectDef = {
  id: 'ti_deepwell_insight',
  version: 2, // R2-ART-01: marks its main read, which the scene keeps clear of the cost pips
  scale: 1.45,
  top: -48,
  floats: true,
  head: [[-24, -33, 24, 19]],
  draw(k) {
    let o = '';
    // the well's stone rim below
    o += k.E(0, 38, 26, 6, k.mat('stone', 0, 0, 1, 1), k.inked(1.4));
    o += k.E(0, 37.2, 19, 3.6, k.lg([[0, '#2a5a7a'], [1, '#1a3a54']], 0, 0, 0, 1), k.inked(1));
    // the rope from above
    o += k.S('M0,-48V-30', '#8a6a3a', 2.8) + k.S('M0,-48V-30', '#d8b878', 1.3, ' stroke-dasharray="1.6 1.6"');
    let b = '';
    // the bail (rope handle)
    b += k.S('M-18,-8C-16,-22 16,-22 18,-8', '#8a6a3a', 2.2);
    // drips falling back down the well
    b += k.C(-8, 26, 1.4, '#c8f8ff', k.inked(0.5)) + k.C(6, 30, 1.2, '#c8f8ff') + k.C(-2, 22, 1, '#ffffff');
    // the bucket: wooden staves, two hoops
    b += k.P('M-18,-8H18L14,18H-14Z', k.mat('wood', 0.1, 0, 0.9, 1), k.inked(1.6));
    b += k.S('M-10,-8L-8,18M-3,-8V18M4,-8L3,18M11,-8L8,18', '#3a160e', 0.8, ' opacity=".55"');
    b += k.P('M-17.4,-3H17.4L17,0H-17Z', k.mat('bronze', 0, 0, 0, 1), k.inked(0.8));
    b += k.P('M-15.4,10H15.4L15,13H-15Z', k.mat('bronze', 0, 0, 0, 1), k.inked(0.8));
    b += k.coreShadow('M10,-8H18L14,18H8Z', 0.22);
    // the water at its brim, glowing (the accent), and the pearl of insight
    b += k.E(0, -8, 18, 4.4, k.rg([[0, '#ffffff'], [0.4, '#8ff0ff'], [1, '#2a8ab0']]), k.inked(1.3));
    b += k.C(0, -14, 10, k.rg([[0, '#ffffff', 0.8], [0.5, '#c8fbff', 0.35], [1, '#c8fbff', 0]]));
    b += k.C(1, -11, 3.2, k.rg([[0, '#ffffff'], [0.6, '#f0f4ff'], [1, '#a8c8e8']], 0.35, 0.35, 0.7), k.inked(0.8));
    b += k.C(-6, -16, 1, '#ffffff') + k.C(8, -18, 1.2, '#ffffff');
    b += k.rim('M-17,-6L-13,16', 1.3);
    o += k.g('translate(0 -4) scale(1.3)', b);
    return o;
  },
};
