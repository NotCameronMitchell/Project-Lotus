/** Sister Seafoam (Tide): a robed sister with her eyes shut, chanting, each word rising from her as a bubble, her hands lifted to wake them. */
import type { SubjectDef } from '../types';
import { SKIN } from '../kit';

export const subject: SubjectDef = {
  id: 'ti_foamcaller_mystic',
  version: 1,
  scale: 1.1,
  top: -54,
  draw(k) {
    let o = '';
    const robe = k.lg([[0, '#e8f8ff'], [0.5, '#6aa8c8'], [1, '#1a3a5a']], 0.15, 0, 0.85, 1);
    // the robe with a wave hem
    o += k.robe(-16, 12, 20, robe, { flare: 0.5, wave: true, trim: '#e8ffff' });
    o += k.S('M-14,24C-6,20 6,20 14,24', '#e8ffff', 0.9, ' opacity=".7"');
    // both hands lifted, open
    o += k.limb([[-10, -12], [-20, -16], [-22, -26]], 6.4, 5, robe, SKIN.fair, 3);
    o += k.limb([[10, -12], [18, -18], [18, -28]], 6.4, 5, robe, SKIN.fair, 3);
    // the hood and head, left of centre, singing
    o += k.P('M-14,-14C-18,-28 -12,-40 -2,-42C8,-40 14,-28 10,-14C4,-18 -8,-18 -14,-14Z', k.lg([[0, '#b8e0f0'], [1, '#2a5a7a']], 0, 0, 1, 1), k.inked(1.4));
    o += k.head(-2, -28, 8, SKIN.fair, { eyes: 'closed', mouth: 'open' });
    // the bubbles: her words, rising and growing
    for (const [x, y, r] of [[0, -42, 2], [6, -48, 3], [-4, -52, 3.6], [-26, -32, 2.4], [-30, -42, 3.2], [22, -34, 2.6], [26, -44, 3.6], [14, -54, 2.2]] as const) {
      o += k.C(x, y, r, k.rg([[0, '#ffffff', 0.1], [0.8, '#c8f8ff', 0.35], [1, '#e8ffff', 0.9]]), ' stroke="#2a8ab0" stroke-width=".7"');
      o += k.C(x - r * 0.35, y - r * 0.35, r * 0.25, '#ffffff');
    }
    o += k.rim('M-15,-12C-18,6 -20,26 -20,42', 1.3);
    return o;
  },
};
