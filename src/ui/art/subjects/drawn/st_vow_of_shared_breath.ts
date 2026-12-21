/** Vow of Shared Breath (rite): a bronze censer on three feet, two ribbons of breath rising from its embers and braiding into one. */
import type { SubjectDef } from '../types';

export const subject: SubjectDef = {
  id: 'st_vow_of_shared_breath',
  version: 2, // R2-ART-01: marks its main read, which the scene keeps clear of the cost pips
  scale: 1.4,
  top: -46,
  floats: true,
  head: [[-14, -46, 14, 6], [-30, 2, 30, 26]],
  draw(k) {
    let o = '';
    // two breaths rising, braided: one cool (in), one warm (out)
    const a = k.spine([[-3, 6], [-13, -6], [4, -18], [-9, -30], [1, -42]], 3.4, 1.6, 8, 1);
    const b = k.spine([[3, 6], [13, -6], [-4, -18], [9, -30], [-1, -42]], 3.4, 1.6, 8, 1);
    o += k.P(b.outline(), k.lg([[0, '#ffe8b8'], [1, '#ffc878']], 0, 1, 0, 0), k.inked(1) + ' opacity=".92"');
    o += k.P(a.outline(), k.lg([[0, '#f4fbff'], [1, '#b8d8f0']], 0, 1, 0, 0), k.inked(1) + ' opacity=".92"');
    o += k.C(0, -43, 2.6, '#fff4d8', k.inked(0.8));
    // the censer's legs
    o += k.P('M-15,24L-19,40H-14L-10,26ZM15,24L19,40H14L10,26ZM-2,28L-2,42H2L2,28Z', k.mat('bronze', 0, 0, 1, 1), k.inked(1.2));
    // handles
    o += k.P('M-22,8C-28,8 -30,16 -24,18L-22,15C-25,14 -25,11 -21,11Z', k.mat('bronze', 0, 0, 1, 1), k.inked(1));
    o += k.P('M22,8C28,8 30,16 24,18L22,15C25,14 25,11 21,11Z', k.mat('bronze', 0, 0, 1, 1), k.inked(1));
    // the bowl
    o += k.P('M-22,8C-22,26 22,26 22,8Z', k.mat('bronze', 0.1, 0, 0.9, 1), k.inked(1.6));
    o += k.S('M-20,15C-8,20 8,20 20,15', '#f6d690', 1, ' opacity=".7"');
    o += k.coreShadow('M12,10C20,12 20,20 12,24C16,20 16,14 12,10Z', 0.25);
    // the mouth, with the embers glowing (the accent)
    o += k.E(0, 8, 22, 5, '#5a2a14', k.inked(1.3));
    o += k.E(0, 8.6, 16, 3, k.rg([[0, '#fff2b0'], [0.45, '#ff9a3a'], [1, '#c8401a']]));
    o += k.rim('M-21,10C-21,16 -18,21 -12,23', 1.3);
    return o;
  },
};
