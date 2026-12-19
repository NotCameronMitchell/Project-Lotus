/** Roll-Caller (Shade): a round-headed ghost with a trailing tail, lantern held high, reading names off a long roll in its other hand. */
import type { SubjectDef } from '../types';

export const subject: SubjectDef = {
  id: 'lanternbearer_ghost',
  version: 1,
  scale: 1.15,
  top: -50,
  floats: true,
  draw(k) {
    let o = '';
    const ghost = k.lg([[0, '#ffffff'], [0.5, '#d8e0f8'], [1, '#7a84b8']], 0.2, 0, 0.8, 1);
    // the roll, hanging down long
    o += k.P('M10,-2H22V36L19,33L16,37L13,34L10,36Z', k.lg([[0, '#fffaf0'], [1, '#d8ccb0']], 0, 0, 1, 0), k.inked(1));
    o += k.S('M13,4h6M13,9h5M13,14h6M13,19h4M13,24h6M13,29h5', '#6a5a7a', 1, ' stroke-dasharray="1.4 1.2"');
    o += k.E(16, -2, 7, 2.4, '#d8ccb0', k.inked(0.8));
    // the body: a round head flowing into a curling tail
    o += k.P('M-18,-26C-20,-42 -6,-48 2,-48C14,-48 22,-38 18,-22C16,-8 14,4 8,14C4,22 10,30 2,36C-2,26 -10,22 -10,12C-12,4 -16,-10 -18,-26Z', ghost, k.inked(1.6) + ' fill-opacity=".95"');
    o += k.coreShadow('M14,-36C22,-24 18,-6 10,10C14,-4 16,-20 14,-36Z', 0.18);
    // the face, left of centre, mouth open: calling a name
    o += k.E(-8, -30, 2.2, 3, '#2a2440') + k.E(2, -30, 2.2, 3, '#2a2440');
    o += k.C(-8.6, -31, 0.7, '#ffffff') + k.C(1.4, -31, 0.7, '#ffffff');
    o += k.E(-3, -22, 3, 3.6, '#3a2a4a', k.inked(0.8));
    o += k.C(-14, -25, 2.4, '#ff9ab0', ' opacity=".35"') + k.C(8, -25, 2.4, '#ff9ab0', ' opacity=".35"');
    // the arms: wisps, one holding the roll, one the lantern
    o += k.limb([[10, -14], [16, -8], [16, -4]], 6, 4, ghost);
    o += k.limb([[-14, -14], [-24, -24], [-28, -34]], 6, 4, ghost);
    o += k.S('M-28,-34V-38', k.ink, 1.2);
    o += k.glowDisc(-28, -28, 9, '#a8d0ff', 0.55, 2.2);
    o += k.P('M-33,-38H-23L-22,-22H-34Z', k.rg([[0, '#ffffff'], [0.6, '#b8dcff'], [1, '#5a7ac8']]), k.inked(1));
    o += k.P('M-34,-40H-22V-38H-34ZM-35,-22H-21V-20H-35Z', k.mat('bronze', 0, 0, 1, 1), k.inked(0.7));
    o += k.rim('M-17,-24C-19,-38 -8,-46 0,-47', 1.4);
    return o;
  },
};
