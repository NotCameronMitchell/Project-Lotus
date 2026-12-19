/** Blackpetal Kiss (rite): one dark plum petal drifting down with a crimson bead at its tip, and a pale flower bowing on its stem below it. */
import type { SubjectDef } from '../types';

export const subject: SubjectDef = {
  id: 'ec_sh_blackpetal_kiss',
  version: 1,
  scale: 1.4,
  top: -44,
  floats: true,
  draw(k) {
    let o = '';
    // the flower below, its stem bowed under the petal's weight
    const stem = 'M20,44C22,30 22,14 16,4C12,-2 6,0 4,6';
    o += k.S(stem, k.ink, 3.6) + k.S(stem, '#7ab86a', 2.2);
    o += k.leaf(20, 30, 32, 22, 4, k.tones('#6aa85a'));
    o += k.leaf(21, 20, 10, 14, 3.6, k.tones('#6aa85a'));
    // the flower hanging head-down, pale
    o += k.P('M-4,8C-6,16 -2,24 4,26C10,24 14,16 12,8C8,4 0,4 -4,8Z', k.lg([[0, '#ffffff'], [0.6, '#ece4f4'], [1, '#a898c0']], 0, 0, 1, 1), k.inked(1.3));
    o += k.S('M4,8C3,14 3,20 4,26M-2,10C-3,16 -1,22 1,25M10,10C11,16 9,22 7,25', '#a898c0', 0.7, ' opacity=".8"');
    o += k.P('M-2,6C0,2 8,2 10,6C6,8 2,8 -2,6Z', k.tones('#6aa85a'), k.inked(0.9));
    // a trail of shadow behind the falling petal
    o += k.S('M18,-40C10,-36 4,-32 0,-24', k.light, 1.2, ' opacity=".35" stroke-dasharray="2 3"');
    // the dark petal: plum, lifted so it holds against the night (STYLE rule 8)
    const petal = 'M-30,-4C-36,-18 -26,-36 -8,-40C4,-42 10,-32 6,-20C2,-8 -14,0 -30,-4Z';
    o += k.P(petal, k.lg([[0, '#c86aa8'], [0.45, '#7a2a6a'], [1, '#541e4e']], 0.1, 0, 0.9, 1), k.inked(1.6));
    o += k.S('M-28,-6C-20,-14 -10,-24 0,-34M-16,-14L-8,-16M-12,-22L-4,-26M-20,-10L-16,-18', '#e8a8d8', 0.8, ' opacity=".6"');
    o += k.coreShadow('M6,-22C2,-8 -14,0 -28,-4C-14,-6 -2,-12 6,-22Z', 0.22);
    o += k.rim('M-32,-8C-34,-20 -24,-34 -10,-38', 1.4);
    o += k.backRim('M4,-14C0,-6 -12,-1 -24,-2');
    // the crimson bead at its tip (the accent)
    o += k.C(-31, -1, 2.6, k.rg([[0, '#ffd0d8'], [0.4, '#ff3a5a'], [1, '#9a1030']], 0.4, 0.35, 0.6), k.inked(0.8));
    return o;
  },
};
