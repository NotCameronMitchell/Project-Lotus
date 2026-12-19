/** Countess of the Unlit Hall (Shade): a tall pale noblewoman in a high-collared dark gown, holding up a candelabra whose candles have never been lit, a folded fan in her other hand. */
import type { SubjectDef } from '../types';
import { SKIN } from '../kit';

export const subject: SubjectDef = {
  id: 'ec_sh_countess_of_the_unlit_hall',
  version: 1,
  scale: 1.15,
  top: -56,
  draw(k) {
    let o = '';
    const gown = k.lg([[0, '#8a5a8a'], [0.45, '#3a1a3e'], [1, '#12061a']], 0.15, 0, 0.85, 1);
    // the high collar behind her head
    o += k.P('M-16,-24C-22,-36 -18,-48 -10,-50L-6,-30ZM10,-24C16,-36 12,-48 4,-50L0,-30Z', k.lg([[0, '#c8a8d8'], [1, '#4a2a5a']], 0, 0, 1, 1), k.inked(1.2));
    // the gown, wide at the hem
    o += k.robe(-20, 11, 26, gown, { flare: 0.9, trim: '#c8a8e8' });
    o += k.S('M-4,-18V40M-4,-6l-6,10M-4,-6l6,10', '#c8a8e8', 0.7, ' opacity=".6"');
    o += k.C(-4, -16, 2, '#c8323a', k.inked(0.6));
    // the far arm with a folded fan
    o += k.limb([[8, -16], [16, -4], [12, 4]], 6, 4.6, gown, SKIN.ghost, 2.6);
    o += k.P('M12,4L22,-4L24,-2L14,6Z', '#2a1a2e', k.inked(0.8));
    // the near arm raising the candelabra on the light side
    o += k.limb([[-14, -16], [-24, -20], [-28, -30]], 6, 4.6, gown, SKIN.ghost, 2.6);
    const silver = k.mat('silver', 0, 0, 1, 1);
    o += k.P('M-30,-30H-26V-40H-30Z', silver, k.inked(0.8));
    o += k.S('M-40,-42C-40,-36 -16,-36 -16,-42', k.ink, 2.6) + k.S('M-40,-42C-40,-36 -16,-36 -16,-42', '#c8ccd8', 1.4);
    for (const x of [-40, -28, -16]) {
      o += k.P(`M${x - 2},-42H${x + 2}V-${x === -28 ? 54 : 50}H${x - 2}Z`, k.lg([[0, '#fffaf0'], [1, '#c8b8a0']], 0, 0, 1, 0), k.inked(0.8));
      o += k.S(`M${x},-${x === -28 ? 54 : 50}v-2`, '#2a1a14', 0.9);
    }
    // the pale face, left of centre, dark hair swept up
    o += k.head(-3, -30, 8, SKIN.ghost, { eyes: 'closed', mouth: 'flat', blush: false });
    o += k.S('M-5,-24.6Q-3,-23.6 -1,-24.6', '#a8323a', 1.3);
    o += k.P('M-11.6,-32C-12,-42 6,-42 5.6,-32C2,-38 -8,-38 -11.6,-32Z', '#1a0a1e', k.inked(0.9));
    o += k.E(-3, -42, 5, 4, '#1a0a1e', k.inked(0.9));
    o += k.C(-3, -46, 1.6, '#c8323a', k.inked(0.4));
    o += k.rim('M-19,-14C-22,6 -25,26 -25,42', 1.3);
    return o;
  },
};
