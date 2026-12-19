/** Pebblefist Initiate (Stone): a young initiate in a belted training robe, mid-punch, her fist wrapped in cord and studded with river pebbles. */
import type { SubjectDef } from '../types';
import { SKIN } from '../kit';

export const subject: SubjectDef = {
  id: 'st_pebblefist_initiate',
  version: 1,
  scale: 1.15,
  top: -46,
  draw(k) {
    let o = '';
    const gi = k.lg([[0, '#ffffff'], [0.5, '#e0dcd0'], [1, '#8a8478']], 0.15, 0, 0.85, 1);
    // legs in a long front stance
    o += k.P('M-4,14L-22,40H-12L2,18ZM6,14L18,40H28L14,14Z', gi, k.inked(1.4));
    o += k.E(-17, 42, 6, 2, k.tones(SKIN.warm), k.inked(0.9)) + k.E(23, 42, 6, 2, k.tones(SKIN.warm), k.inked(0.9));
    // the jacket and belt
    o += k.P('M-12,-14C-14,-2 -12,10 -10,16H12C14,10 14,-2 12,-14C4,-18 -4,-18 -12,-14Z', gi, k.inked(1.5));
    o += k.S('M-6,-15L2,0L8,-14', '#8a8478', 1);
    o += k.P('M-12,6H12V10H-12Z', '#4a4a5a', k.inked(0.9));
    o += k.P('M4,8l-2,10l3,0l2,-9ZM6,8l6,9l2,-2l-5,-7Z', '#4a4a5a', k.inked(0.7));
    o += k.coreShadow('M8,-14C14,-6 14,6 12,16H6C10,6 10,-4 8,-14Z', 0.18);
    // the far arm drawn back to the hip
    o += k.limb([[10, -12], [18, -2], [10, 2]], 7, 5.4, gi, SKIN.warm, 3.4);
    // the punching arm, straight out to the light side, the pebble fist
    o += k.limb([[-10, -12], [-22, -12], [-34, -12]], 7, 6, gi);
    o += k.C(-38, -12, 5.4, k.tones(SKIN.warm), k.inked(1.1));
    o += k.S('M-36,-17V-7M-33,-16V-8', '#c8a070', 1.4);
    for (const [x, y] of [[-41, -15], [-42, -11], [-40, -7.6]] as const) o += k.C(x, y, 1.6, k.mat('stone', 0, 0, 1, 1), k.inked(0.4));
    o += k.S('M-46,-18l-4,-2M-47,-12h-5M-46,-6l-4,2', k.light, 1.2, ' opacity=".8"');
    // the head, left of centre, hair tied back, determined
    o += k.head(-2, -24, 8.4, SKIN.warm, { eyes: 'open', mouth: 'flat' });
    o += k.S('M-8,-28L-4,-27M4,-28L0,-27', k.ink, 1.1);
    o += k.P('M-10.6,-26C-11,-35 7,-35 6.6,-26C2,-31 -6,-31 -10.6,-26Z', '#2a1a14', k.inked(0.9));
    o += k.C(8, -30, 3, '#2a1a14', k.inked(0.8));
    o += k.P('M-10,-28.6C-4,-31 2,-31 6.4,-28.6L6,-27C0,-29 -4,-29 -10,-27Z', '#c8322a');
    o += k.rim('M-13,-12C-14,0 -12,10 -10,15', 1.2);
    return o;
  },
};
