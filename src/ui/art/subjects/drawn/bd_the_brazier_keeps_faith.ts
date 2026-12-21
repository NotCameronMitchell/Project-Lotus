/** The Brazier Keeps Faith (Ember Spur talisman): an old dented iron brazier on three legs, its fire still high, a faded ribbon tied on. */
import type { SubjectDef } from '../types';

export const subject: SubjectDef = {
  id: 'bd_the_brazier_keeps_faith',
  version: 1,
  scale: 1.35,
  top: -50,
  draw(k) {
    let o = '';
    const iron = k.lg([[0, '#8a8098'], [0.5, '#4a4258'], [1, '#1e1828']], 0.1, 0, 0.9, 1);
    // three legs with clawed feet
    o += k.S('M-14,8L-22,42M14,8L22,42M0,10V40', '#2a2232', 3.4);
    o += k.S('M-25,43h6M19,43h6M-3,41h6', '#2a2232', 2.4);
    // the bowl, with a dent and rivets
    o += k.P('M-26,-12H26C26,4 16,12 0,12C-16,12 -26,4 -26,-12Z', iron, k.inked(1.6));
    o += k.P('M8,-2C12,0 14,4 12,8', 'none', ' stroke="#1e1828" stroke-width="1.2" opacity=".8"');
    o += k.C(-18, -6, 1.2, '#b8b0c8') + k.C(-8, -4, 1.2, '#b8b0c8') + k.C(4, -4, 1.2, '#b8b0c8') + k.C(16, -6, 1.2, '#b8b0c8');
    o += k.E(0, -12, 26, 5, '#2a1410', k.inked(1.4));
    o += k.E(0, -12, 22, 3.6, k.rg([[0, '#fff0a0'], [0.5, '#ff8a3a'], [1, '#a82a10']]));
    // the fire
    o += k.glowDisc(0, -30, 20, '#ffb347', 0.45, 4);
    o += k.flame(-10, -12, 22, 9) + k.flame(10, -12, 20, 8) + k.flame(0, -12, 34, 12);
    // a faded ribbon tied to one leg
    o += k.S('M-17,22C-12,22 -10,24 -8,28M-17,22C-20,26 -20,30 -22,34', '#e05a8a', 1.8, ' opacity=".85"');
    o += k.C(-17, 22, 1.8, '#e05a8a');
    o += k.rim('M-24,-8C-22,2 -14,8 -6,10', 1.3);
    o += k.C(-30, -30, 1.2, '#ffe08a') + k.C(24, -40, 1.4, '#ffc04a') + k.C(18, -50, 1, '#ffe08a');
    return o;
  },
};
