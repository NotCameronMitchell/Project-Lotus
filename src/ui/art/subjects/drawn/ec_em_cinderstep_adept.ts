/** Cinderstep Adept (Ember): a light-footed adept in a short orange robe, bowing over pressed palms while stepping barefoot across glowing cinders. */
import type { SubjectDef } from '../types';
import { SKIN } from '../kit';

export const subject: SubjectDef = {
  id: 'ec_em_cinderstep_adept',
  version: 1,
  scale: 1.4,
  top: -44,
  draw(k) {
    let o = '';
    const robe = k.lg([[0, '#ffd27a'], [0.5, '#e0702a'], [1, '#6a1e10']], 0.15, 0, 0.85, 1);
    // the cinders underfoot
    for (const [x, y, r] of [[-24, 42, 3], [-14, 43, 2.6], [-4, 42, 3.2], [8, 43, 2.4], [18, 42, 3], [28, 43, 2.4]] as const) {
      o += k.E(x, y, r * 1.4, r * 0.7, k.rg([[0, '#fff0a0'], [0.5, '#ff7a2a'], [1, '#5a1a10']]), k.inked(0.6));
    }
    o += k.S('M-20,38c-1,-3 1,-5 0,-8M12,38c1,-3 -1,-5 0,-8', '#ffb04a', 1, ' opacity=".7"');
    // legs: one planted, one stepping light
    o += k.limb([[-4, 16], [-8, 40]], 6, 5, k.tones(SKIN.tan));
    o += k.limb([[6, 16], [14, 28], [18, 36]], 6, 5, k.tones(SKIN.tan));
    // the short robe, bowed forward
    o += k.P('M-14,-8C-18,4 -16,16 -12,20H14C16,14 16,2 10,-10C2,-14 -8,-12 -14,-8Z', robe, k.inked(1.5));
    o += k.P('M-14,6H14V10H-14Z', '#2a1a14', k.inked(0.8));
    o += k.coreShadow('M8,-10C14,0 16,12 14,20H8C10,10 10,0 8,-10Z', 0.2);
    // the head bowed low over pressed palms, left of centre
    o += k.head(-10, -12, 8, SKIN.tan, { eyes: 'closed', mouth: 'flat' });
    o += k.P('M-18.4,-14C-18,-22 -2,-22 -1.6,-14C-6,-18 -14,-18 -18.4,-14Z', '#2a1a14', k.inked(0.9));
    o += k.limb([[-6, -4], [-14, 2], [-20, -4]], 6, 4.6, robe);
    o += k.P('M-22,-12C-24,-6 -22,-2 -20,-2C-18,-2 -16,-6 -18,-12Z', k.tones(SKIN.tan), k.inked(0.9));
    o += k.rim('M-15,-6C-18,4 -16,14 -12,19', 1.2);
    return o;
  },
};
