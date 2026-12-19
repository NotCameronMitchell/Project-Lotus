/** Dusk Debt-Collector (Shade): a tall cloaked collector under a wide hat, eyes glinting in its shadow, an abacus in one hand and a long unrolled tally in the other. */
import type { SubjectDef } from '../types';
import { SKIN } from '../kit';

export const subject: SubjectDef = {
  id: 'ec_sh_dusk_debt_collector',
  version: 2,
  scale: 1.15,
  top: -54,
  draw(k) {
    let o = '';
    const cloak = k.lg([[0, '#9f8ec0'], [0.5, '#645884'], [1, '#463c5e']], 0.15, 0, 0.85, 1);
    // the tally: a long paper unrolling to the ground on the shade side, marked with rows of dots
    o += k.P('M14,-6C22,4 16,20 24,30C28,36 34,40 40,42L36,44C28,42 20,36 16,30C10,20 16,6 10,-4Z', '#f2ecdc', k.inked(1.1));
    o += k.S('M14,2l3,0M15,8l3,0M14,14l4,0M16,20l3,0M19,26l4,0M23,32l4,0M28,37l4,0', '#5a4a6a', 1.2, ' stroke-dasharray="1 1.6"');
    o += k.E(10, -6, 3.4, 2, '#d8ccb0', k.inked(0.8));
    // the cloak
    o += k.robe(-18, 13, 22, cloak, { flare: 0.5, wave: true, trim: '#9a8ac8' });
    o += k.C(-10, 10, 3, k.mat('bronze', 0, 0, 1, 1), k.inked(0.8));
    o += k.glowDisc(-10, 16, 4, '#ffd060', 0.5, 1.4);
    o += k.P('M-13,12H-7L-8,20H-12Z', '#ffd27a', k.inked(0.8));
    // the far arm holding the tally
    o += k.limb([[10, -14], [14, -8], [10, -4]], 7, 5.4, cloak, SKIN.ash, 3);
    // the near arm holding up the abacus
    o += k.limb([[-10, -14], [-20, -10], [-26, -18]], 7, 5.4, cloak, SKIN.ash, 3);
    o += k.P('M-44,-34H-20V-18H-44Z', 'none', k.inked(1));
    o += k.P('M-44,-34H-20V-31H-44ZM-44,-21H-20V-18H-44ZM-44,-34H-41V-18H-44ZM-23,-34H-20V-18H-23Z', k.mat('wood', 0, 0, 1, 1), k.inked(0.8));
    o += k.S('M-41,-28H-23M-41,-24.5H-23', '#5a4a3a', 0.7);
    for (const [y, xs] of [[-28, [-38, -35, -28]], [-24.5, [-38, -31, -28, -25]]] as const) for (const x of xs) o += k.E(x, y, 1.6, 1.3, '#c8423a', k.inked(0.4));
    // the head in the hat's shadow, left of centre
    o += k.head(-2, -30, 8.4, SKIN.ash, { eyes: 'glow', eyeColor: '#ffd060', mouth: 'flat', blush: false });
    o += k.P('M-10.6,-31C-10,-38 6,-38 6.6,-31C2,-34 -6,-34 -10.6,-31Z', '#140e24', ' opacity=".7"');
    o += k.P('M-28,-34C-18,-40 14,-40 24,-34C14,-36 -18,-36 -28,-34Z', k.lg([[0, '#6e6290'], [1, '#2e2642']], 0, 0, 0, 1), k.inked(1.3));
    o += k.P('M-12,-37C-12,-48 8,-48 8,-37Z', k.lg([[0, '#6e6290'], [1, '#342a4a']], 0, 0, 0, 1), k.inked(1.2));
    o += k.P('M-12,-39H8V-37H-12Z', '#9a8ac8');
    o += k.rim('M-17,-14C-20,4 -22,24 -22,42', 1.3);
    o += k.backRim('M13,-10C16,6 20,24 21,41');
    return o;
  },
};
