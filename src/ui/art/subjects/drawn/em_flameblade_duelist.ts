/** Flameblade Duelist (Ember): a duelist in a red coat and sash, a curved blade raised high with fire running along its edge, a ribbon in her tied-up hair. */
import type { SubjectDef } from '../types';
import { SKIN } from '../kit';

export const subject: SubjectDef = {
  id: 'em_flameblade_duelist',
  version: 2,
  scale: 1.15,
  top: -56,
  draw(k) {
    let o = '';
    const coat = k.lg([[0, '#ff8a6a'], [0.5, '#c23a30'], [1, '#7a2420']], 0.15, 0, 0.85, 1);
    // legs, a long step forward
    o += k.limb([[-4, 18], [-18, 42]], 8, 7, k.tones('#6a5260')) + k.limb([[6, 18], [16, 42]], 8, 7, k.tones('#5a4450'));
    o += k.E(-20, 43, 6, 2.2, '#1a1418', k.inked(1)) + k.E(18, 43, 6, 2.2, '#1a1418', k.inked(1));
    // the coat, flaring in the step
    o += k.P('M-12,-12C-16,4 -24,18 -26,28L-6,24L0,30L8,24L26,28C22,16 14,4 12,-12C4,-16 -4,-16 -12,-12Z', coat, k.inked(1.6));
    o += k.P('M-13,4H13L14,10H-14Z', '#f0c860', k.inked(1));
    o += k.P('M10,8l8,14l-4,1l-6,-12Z', '#f0c860', k.inked(0.8));
    o += k.coreShadow('M8,-12C14,-2 18,12 24,26L16,24C12,10 10,-2 8,-12Z', 0.22);
    // the far arm, out for balance
    o += k.limb([[10, -8], [20, -4], [28, -10]], 6.4, 5, coat, SKIN.warm, 3);
    // the blade, raised across the light side, burning along its edge
    o += k.glowDisc(-24, -34, 16, '#ffb040', 0.4, 3);
    o += k.S('M-8,-8C-18,-20 -28,-34 -34,-50', k.ink, 4) + k.S('M-8,-8C-18,-20 -28,-34 -34,-50', '#e8ecf4', 2.4);
    o += k.S('M-12,-16C-20,-26 -28,-38 -33,-48', '#ffffff', 0.8);
    for (const [x, y, h] of [[-16, -16, 10], [-24, -28, 11], [-30, -40, 9]] as const) o += k.flame(x - 3, y, h, h * 0.45);
    o += k.P('M-10,-6L-4,-12L-2,-10L-8,-4Z', k.mat('gold', 0, 0, 1, 1), k.inked(0.8));
    o += k.S('M-6,-6L-2,-2', '#4a1014', 2.6);
    // the near arm holding the hilt
    o += k.limb([[-10, -10], [-10, -2], [-6, -4]], 6.4, 5, coat, SKIN.warm, 3);
    // the head, left of centre, hair tied high with a ribbon
    o += k.P('M-12,-26C-14,-40 8,-42 8,-28C6,-34 -8,-34 -12,-26Z', '#2a1418', k.inked(1));
    o += k.head(-2, -26, 8.5, SKIN.warm, { eyes: 'open', mouth: 'flat' });
    o += k.S('M-8,-30L-4,-29M4,-30L0,-29', k.ink, 1.1);
    o += k.P('M-12,-30C-12,-38 6,-40 8,-30C2,-34 -6,-34 -12,-30Z', '#2a1418', k.inked(1));
    o += k.E(2, -40, 4, 5, '#2a1418', k.inked(1));
    o += k.P('M5,-40C12,-44 16,-38 20,-42C18,-36 12,-36 6,-38Z', '#f0c860', k.inked(0.7));
    o += k.rim('M-13,-10C-17,4 -23,16 -25,26', 1.3);
    o += k.backRim('M13,-10C16,4 22,16 25,27');
    return o;
  },
};
