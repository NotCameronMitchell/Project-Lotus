/** Gourdflame Specter (Shade and Ember): a bottle gourd with round eyes and a wavy smile cut into it, a flame burning inside and spilling out of the top, worn as the head of a drifting cloak of smoke. */
import type { SubjectDef } from '../types';

export const subject: SubjectDef = {
  id: 'mu_gourdflame_specter',
  version: 2,
  scale: 1.15,
  top: -56,
  floats: true,
  draw(k) {
    let o = '';
    const smoke = k.lg([[0, '#9f8ebd'], [0.5, '#60527e'], [1, '#392f4f']], 0.15, 0, 0.85, 1);
    // the cloak of smoke, tattered and drifting
    o += k.P('M-18,-4C-28,10 -26,28 -20,40L-14,34L-8,42L-2,34L4,42L10,34L16,40C22,26 22,10 16,-4C8,-10 -10,-10 -18,-4Z', smoke, k.inked(1.5));
    o += k.limb([[-14, 0], [-26, 8], [-34, 4]], 6, 3.6, smoke);
    o += k.limb([[14, 0], [24, 10], [28, 20]], 6, 3.6, smoke);
    o += k.coreShadow('M10,-4C20,8 20,26 14,38L10,34C14,22 14,8 10,-4Z', 0.22);
    // the gourd: a round lower bulb and a smaller upper one
    const gourd = k.lg([[0, '#ffd890'], [0.5, '#d88a3a'], [1, '#6a3414']], 0.2, 0, 0.8, 1);
    o += k.glowDisc(-1, -18, 16, '#ffb040', 0.4, 3);
    o += k.E(-1, -16, 15, 13, gourd, k.inked(1.6));
    o += k.E(-1, -34, 8, 7, gourd, k.inked(1.4));
    o += k.P('M-5,-30C-6,-26 4,-26 3,-30Z', '#d88a3a');
    o += k.S('M-12,-24C-14,-16 -12,-8 -8,-4M10,-24C12,-16 10,-8 6,-4', '#a85a22', 0.9, ' opacity=".7"');
    // the carved face, lit from inside, left of centre
    const lit = k.rg([[0, '#fffbe0'], [0.6, '#ffc04a'], [1, '#e0602a']]);
    o += k.E(-8, -20, 2.6, 3.2, lit, k.inked(0.8)) + k.E(2, -20, 2.6, 3.2, lit, k.inked(0.8));
    o += k.P('M-10,-11C-7,-8 -5,-12 -3,-9C-1,-6 1,-11 4,-9C2,-6 -1,-5 -3,-6C-6,-5 -9,-7 -10,-11Z', lit, k.inked(0.8));
    // the flame spilling from the open top, a little stalk curling aside
    o += k.flame(-1, -40, 16, 6);
    o += k.S('M3,-40C8,-44 10,-48 7,-50', '#4a6a2a', 1.4);
    o += k.leaf(7, -42, 15, -46, 2.4);
    o += k.rim('M-15,-20C-14,-26 -9,-29 -4,-29', 1.3);
    o += k.backRim('M16,-2C21,10 21,26 16,38');
    return o;
  },
};
