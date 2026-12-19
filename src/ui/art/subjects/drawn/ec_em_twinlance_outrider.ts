/** Twinlance Outrider (Ember): a rider on a fire-maned horse at full gallop, a lance in each hand, both points forward. */
import type { SubjectDef } from '../types';
import { SKIN } from '../kit';

export const subject: SubjectDef = {
  id: 'ec_em_twinlance_outrider',
  version: 1,
  scale: 1.15,
  top: -52,
  draw(k) {
    let o = '';
    const coat = k.tones('#9a5a3a');
    const leg = (x0: number, y0: number, x1: number, y1: number, x2: number, y2: number, far = false) =>
      k.limb([[x0, y0], [x1, y1], [x2, y2]], 7, 3.6, far ? k.tones('#6a3a24') : coat) + k.E(x2, y2 + 0.6, 3.2, 2, '#2a1a14', k.inked(0.6));
    // far legs
    o += leg(-14, 14, -24, 28, -32, 40, true) + leg(18, 14, 28, 26, 38, 34, true);
    // the tail of fire
    o += k.P('M24,2C36,0 42,8 44,18C38,12 32,12 26,10Z', k.mat('ember', 0, 0, 1, 1), k.inked(1));
    // the body
    o += k.E(4, 8, 24, 11, coat, k.inked(1.6));
    o += k.coreShadow('M14,0C26,2 30,12 22,18C18,10 16,6 14,0Z', 0.22);
    // near legs, stretched in the gallop
    o += leg(-10, 14, -20, 30, -32, 36) + leg(16, 14, 22, 30, 30, 40);
    // the neck and head, out front and low on the light side
    o += k.P('M-16,4C-22,-6 -28,-12 -32,-16L-22,-22C-16,-14 -10,-4 -6,2Z', coat, k.inked(1.4));
    o += k.P('M-30,-24C-38,-24 -46,-18 -46,-14C-44,-10 -36,-12 -30,-12C-26,-14 -24,-20 -30,-24Z', coat, k.inked(1.4));
    o += k.P('M-28,-24l-2,-6l4,4Z', coat, k.inked(0.9));
    o += k.dotEye(-34, -19, 1.4);
    o += k.C(-44, -14, 0.8, k.ink);
    // the mane of fire along the neck
    o += k.flame(-26, -18, 10, 4) + k.flame(-20, -10, 10, 4) + k.flame(-14, -2, 9, 4);
    // the saddle cloth and rider
    o += k.P('M-6,-2H16L18,8H-8Z', '#c8322a', k.inked(1.1));
    o += k.trim('M-8,6H18', 1.2);
    o += k.limb([[4, 0], [-2, 12]], 6, 5, '#3a2a24');
    o += k.P('M-4,-26C-6,-16 -4,-6 -2,0H12C12,-8 12,-18 8,-26Z', k.lg([[0, '#ff9a6a'], [0.5, '#b83a2a'], [1, '#4a1014']], 0.15, 0, 0.85, 1), k.inked(1.4));
    // two lances: one high, one low, both forward
    o += k.S('M14,-30L-48,-44', k.ink, 3) + k.S('M14,-30L-48,-44', '#c89058', 1.6);
    o += k.P('M-46,-44L-56,-47L-47,-41Z', k.mat('silver', 0, 0, 1, 1), k.inked(0.8));
    o += k.S('M18,-14L-46,-30', k.ink, 3) + k.S('M18,-14L-46,-30', '#c89058', 1.6);
    o += k.P('M-44,-30L-54,-33L-45,-27Z', k.mat('silver', 0, 0, 1, 1), k.inked(0.8));
    o += k.P('M-40,-42l2,6l2,-5ZM-38,-28l2,6l2,-5Z', '#ffb04a', k.inked(0.5));
    o += k.limb([[-2, -22], [-8, -30]], 5, 4, k.tones('#b83a2a'), SKIN.tan, 2.6);
    o += k.limb([[8, -20], [0, -18]], 5, 4, k.tones('#b83a2a'), SKIN.tan, 2.6);
    // the rider's head, a crest on the helm
    o += k.head(2, -34, 6.6, SKIN.tan, { eyes: 'open', mouth: 'flat' });
    o += k.P('M-5,-36C-5,-44 9,-44 9,-36Z', k.mat('bronze', 0, 0, 1, 1), k.inked(1));
    o += k.P('M2,-43C6,-50 12,-50 14,-46C10,-46 6,-44 4,-42Z', '#ffb04a', k.inked(0.7));
    o += k.rim('M-30,-22C-38,-22 -44,-18 -45,-15', 1.1);
    return o;
  },
};
