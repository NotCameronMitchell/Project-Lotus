/** She Knows the Ford (Tide Spur): a river guide wading in to the shins, a long pole in hand, stepping stones around her. */
import type { SubjectDef } from '../types';
import { SKIN } from '../kit';

export const subject: SubjectDef = {
  id: 'bd_she_knows_the_ford',
  version: 1,
  scale: 1.1,
  top: -54,
  draw(k) {
    let o = '';
    const coat = k.lg([[0, '#8ad0e0'], [0.5, '#2a7a9a'], [1, '#123a4e']], 0.15, 0, 0.85, 1);
    // the pole, planted in the river
    o += k.S('M-26,44L-20,-46', '#6a4a2a', 3) + k.S('M-26,44L-20,-46', '#c8a070', 1);
    // legs into the water
    o += k.P('M-8,22L-10,40H-2L0,22ZM2,22L6,40H14L10,22Z', k.tones(SKIN.tan), k.inked(1.2));
    // the coat, hitched up to the knee
    o += k.robe(-18, 14, 18, coat, { hem: 26, flare: 0.6, trim: '#e8f6ff' });
    o += k.S('M-16,0H16', '#e8f6ff', 1.6, ' opacity=".8"');
    // arms: one on the pole, one pointing ahead to the next stone
    o += k.limb([[-12, -12], [-18, -6], [-21, -14]], 7, 5.5, coat, SKIN.tan, 3.2);
    o += k.limb([[12, -12], [22, -10], [32, -14]], 7, 5.5, coat, SKIN.tan, 3.2);
    // head, a wide straw hat, hair in a braid
    o += k.S('M6,-30C10,-24 10,-16 8,-10', '#2a1a14', 3);
    o += k.head(-2, -30, 9.5, SKIN.tan, { eyes: 'open', mouth: 'flat', eyeColor: '#1a2a3a' });
    o += k.P('M-22,-36C-12,-44 8,-44 18,-36C10,-38 -14,-38 -22,-36Z', k.mat('bone', 0, 0, 1, 1), k.inked(1.2));
    o += k.P('M-10,-38C-8,-46 4,-46 6,-38Z', k.mat('bone', 0, 0, 1, 1), k.inked(1.1));
    o += k.S('M-10,-38.5H6', '#c8302a', 1.4);
    // the ford around her shins: a pool of moving water with rings, and stepping stones
    o += k.E(2, 38, 26, 6, k.lg([[0, '#bff4ff', 0.85], [1, '#2a8ab0', 0.75]], 0, 0, 0, 1), k.inked(1.1));
    o += k.E(-6, 38, 7, 2, 'none', ' stroke="#ffffff" stroke-width="1" opacity=".9"') + k.E(10, 38.5, 7, 2, 'none', ' stroke="#ffffff" stroke-width="1" opacity=".9"');
    o += k.S('M-20,40q4,-1.5 8,0M14,41q4,-1.5 8,0', '#ffffff', 0.9, ' opacity=".8"');
    o += k.E(34, 40, 7, 3, k.mat('stone', 0, 0, 1, 1), k.inked(1)) + k.E(-34, 42, 6, 2.6, k.mat('stone', 0, 0, 1, 1), k.inked(1));
    o += k.rim('M-15,-8C-16,2 -17,14 -17,24', 1.2);
    return o;
  },
};
