/** Ashcloak Zealot (Ember): a zealot wrapped in a grey ash-dusted cloak and face cloth, only fierce eyes showing, a smouldering censer swung on a chain. */
import type { SubjectDef } from '../types';
import { SKIN } from '../kit';

export const subject: SubjectDef = {
  id: 'em_ashcloak_zealot',
  version: 1,
  scale: 1.15,
  top: -50,
  draw(k) {
    let o = '';
    const cloak = k.lg([[0, '#b8b0b0'], [0.5, '#6a6262'], [1, '#2a2424']], 0.15, 0, 0.85, 1);
    // the cloak, ragged at the hem, embers in its folds
    o += k.robe(-18, 13, 21, cloak, { flare: 0.6, wave: true });
    o += k.C(-8, 30, 1.2, '#ff8a3a') + k.C(6, 22, 1, '#ffb04a') + k.C(12, 36, 1.2, '#ff6a2a');
    o += k.P('M-14,-6H14V0H-14Z', '#8a2a1a', k.inked(0.9));
    // the far arm
    o += k.limb([[10, -14], [18, -4], [14, 6]], 7, 5.4, cloak, SKIN.tan, 3);
    // the censer: swung out on its chain to the light side, smoke trailing
    o += k.limb([[-10, -14], [-20, -18], [-26, -24]], 7, 5.4, cloak, SKIN.tan, 3);
    o += k.S('M-26,-24L-36,-6', '#3a3030', 1.2, ' stroke-dasharray="1.6 1"');
    o += k.glowDisc(-37, 0, 8, '#ff8a3a', 0.5, 2);
    o += k.P('M-43,-4H-31C-31,4 -34,8 -37,8C-40,8 -43,4 -43,-4Z', k.mat('bronze', 0, 0, 1, 1), k.inked(1.1));
    o += k.P('M-42,-4C-42,-9 -32,-9 -32,-4Z', k.mat('bronze', 0, 0, 1, 1), k.inked(0.9));
    o += k.S('M-40,0h6M-39,3h4', '#ffb04a', 1.2);
    o += k.S('M-38,-10C-42,-16 -36,-20 -40,-28C-44,-34 -38,-40 -42,-46', '#b8b0b0', 2, ' opacity=".55"');
    // the hood and face cloth, only the eyes showing; left of centre
    o += k.P('M-15,-14C-19,-30 -11,-44 -1,-46C10,-44 16,-30 12,-14C6,-18 -8,-18 -15,-14Z', cloak, k.inked(1.5));
    o += k.P('M-10,-32C-10,-38 6,-38 6,-32V-24C2,-20 -6,-20 -10,-24Z', '#3a3030', k.inked(1));
    o += k.P('M-9,-31H5V-27H-9Z', k.tones(SKIN.tan));
    o += k.E(-5, -29, 1.6, 1.2, '#ffb04a', k.inked(0.4)) + k.E(1, -29, 1.6, 1.2, '#ffb04a', k.inked(0.4));
    o += k.S('M-8,-31.5l4,1M4,-31.5l-4,1', k.ink, 0.9);
    o += k.rim('M-15,-12C-19,6 -21,24 -21,42', 1.3);
    return o;
  },
};
