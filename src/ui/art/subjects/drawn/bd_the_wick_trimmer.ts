/** The Wick-Trimmer (Shade Spur): a tall hooded woman with long iron wick shears, trimming the flame of the candle she carries. */
import type { SubjectDef } from '../types';
import { SKIN } from '../kit';

export const subject: SubjectDef = {
  id: 'bd_the_wick_trimmer',
  version: 2,
  scale: 1.1,
  top: -56,
  draw(k) {
    let o = '';
    const cloak = k.lg([[0, '#9d8ccc'], [0.5, '#624f8f'], [1, '#3a2d5c']], 0.15, 0, 0.85, 1);
    // the long cloak
    o += k.robe(-26, 14, 24, cloak, { flare: 0.8, trim: '#b8a8e8' });
    // the candle in her left hand (on the light side)
    o += k.limb([[-12, -18], [-22, -8], [-26, -14]], 7, 5.5, cloak, SKIN.ash, 3.2);
    o += k.P('M-30,-18H-22V-36H-30Z', k.lg([[0, '#fffaf0'], [1, '#c8b8a0']], 0, 0, 1, 0), k.inked(1));
    o += k.P('M-30,-36C-30,-32 -28,-32 -28,-28', '#fffaf0', ' stroke="#c8b8a0" stroke-width=".6"');
    o += k.E(-26, -18, 6, 2, k.mat('bronze', 0, 0, 1, 1), k.inked(0.9));
    o += k.glowDisc(-26, -42, 7, '#ffd060', 0.5, 2.4);
    o += k.flame(-26, -36, 8, 3.4);
    // the hood and a pale face, eyes down on her work
    o += k.P('M-12,-20C-16,-34 -12,-50 2,-52C14,-50 18,-36 14,-20C8,-24 -6,-24 -12,-20Z', cloak, k.inked(1.4));
    o += k.head(1, -34, 8, SKIN.ghost, { eyes: 'closed', mouth: 'flat', blush: false });
    o += k.P('M-8,-38C-6,-46 8,-46 10,-38C6,-42 -4,-42 -8,-38Z', '#160e30');
    // the shears in her right hand, reaching across her body to the wick
    o += k.limb([[12, -18], [4, -20], [-8, -26]], 7, 5.5, cloak, SKIN.ash, 3.2);
    o += k.P('M-10,-29L-25,-39L-23.6,-36.8Z', k.mat('silver', 0, 0, 1, 1), k.inked(0.8)) + k.P('M-10,-29L-26,-35.4L-24.4,-33.6Z', k.mat('silver', 0, 0, 1, 1), k.inked(0.8));
    o += k.C(-6, -24, 3, 'none', ` stroke="${k.ink}" stroke-width="2.6"`) + k.C(-6, -24, 3, 'none', ' stroke="#d8dce8" stroke-width="1.4"');
    o += k.C(-10, -22, 3, 'none', ` stroke="${k.ink}" stroke-width="2.6"`) + k.C(-10, -22, 3, 'none', ' stroke="#d8dce8" stroke-width="1.4"');
    o += k.rim('M-11,-22C-14,-32 -11,-44 -1,-50', 1.3);
    o += k.backRim('M4,-51C14,-48 18,-36 14,-21M15,-17C19,0 23,24 23,42');
    return o;
  },
};
