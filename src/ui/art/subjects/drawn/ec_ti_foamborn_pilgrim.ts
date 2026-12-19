/** Foamborn Pilgrim (Tide): a small pilgrim in a wide straw hat with a belled staff, her white robe breaking into sea foam at the hem as she drifts along. */
import type { SubjectDef } from '../types';
import { SKIN } from '../kit';

export const subject: SubjectDef = {
  id: 'ec_ti_foamborn_pilgrim',
  version: 1,
  scale: 1.1,
  top: -46,
  draw(k) {
    let o = '';
    const robe = k.lg([[0, '#ffffff'], [0.5, '#d8eef4'], [1, '#6a9ab0']], 0.15, 0, 0.85, 1);
    // the staff, on the light side, a little bell at the top
    o += k.S('M-24,40L-22,-34', k.ink, 3) + k.S('M-24,40L-22,-34', '#a8784a', 1.8);
    o += k.S('M-22,-34C-18,-38 -14,-36 -15,-32', k.ink, 1.1);
    o += k.P('M-18,-32C-18,-36 -12,-36 -12,-32L-11,-29H-19Z', k.mat('gold', 0, 0, 1, 1), k.inked(0.8));
    // the robe, its hem breaking into foam
    o += k.robe(-14, 11, 18, robe, { hem: 28, flare: 0.5 });
    o += k.P('M-12,-2H12V3H-12Z', '#4a8ab0', k.inked(0.8));
    for (const [x, y, r] of [[-16, 30, 4], [-8, 32, 4.6], [0, 30, 4], [8, 33, 4.4], [15, 30, 3.6], [-12, 37, 3], [4, 38, 3.2], [12, 38, 2.4], [-4, 42, 2.2], [-18, 40, 1.8], [18, 40, 1.6]] as const) {
      o += k.C(x, y, r, k.rg([[0, '#ffffff'], [0.7, '#e8f8ff'], [1, '#a8d8e8']], 0.35, 0.35, 0.65), ' stroke="#4a8ab0" stroke-width=".8"');
    }
    // arms: the near one on the staff
    o += k.limb([[-10, -10], [-18, -2], [-22, -6]], 6.4, 5, robe, SKIN.fair, 3);
    o += k.limb([[10, -10], [14, 0], [10, 4]], 6.4, 5, robe, SKIN.fair, 3);
    // the head under a wide hat, left of centre, with a little wave crest on the hat
    o += k.head(-3, -22, 8, SKIN.fair, { eyes: 'smile', mouth: 'smile' });
    o += k.P('M-26,-25C-16,-34 -10,-42 -3,-42C4,-42 10,-34 20,-25C8,-28 -14,-28 -26,-25Z', k.lg([[0, '#f6e2a8'], [0.6, '#d8b060'], [1, '#8a6a2a']], 0.2, 0, 0.8, 1), k.inked(1.3));
    o += k.S('M-8,-36C-6,-40 -2,-40 0,-37C2,-40 6,-40 6,-36', '#4a8ab0', 1.2);
    o += k.S('M-4,-18C-8,-14 -10,-8 -12,-4M-2,-18C2,-14 4,-10 6,-6', '#8a6a2a', 0.8);
    o += k.rim('M-13,-8C-16,4 -18,16 -18,26', 1.2);
    return o;
  },
};
