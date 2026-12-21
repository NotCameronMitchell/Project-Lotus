/** The One Who Waters (Bloom): a small round gardener in a wide straw hat, tipping a wooden ladle over a potted sprout. */
import type { SubjectDef } from '../types';
import { SKIN } from '../kit';

export const subject: SubjectDef = {
  id: 'shrine_gardener',
  version: 1,
  scale: 1.15,
  top: -44,
  draw(k) {
    let o = '';
    const robe = k.lg([[0, '#9ad88a'], [0.5, '#4f8a4a'], [1, '#22462a']], 0.15, 0, 0.85, 1);
    // the pot and sprout, out on the shade side
    o += k.P('M22,44L20,30H40L38,44Z', k.mat('lacquer', 0, 0, 1, 1), k.inked(1.3));
    o += k.P('M18,27H42V31H18Z', k.tones('#c8603a'), k.inked(1.1));
    o += k.S('M30,27C30,20 28,16 31,10', '#4f9a4a', 1.6);
    o += k.leaf(31, 10, 22, 6, 3.6) + k.leaf(30, 18, 39, 14, 3.6) + k.leaf(31, 10, 37, 3, 3);
    // the body
    o += k.robe(-14, 12, 20, robe, { hem: 44, flare: 0.6, trim: '#e8f0b8' });
    o += k.P('M-12,0H10V6H-12Z', '#e8c898', k.inked(0.9));
    // the ladle: a long handle from both hands out over the pot, its cup tipped; the water falling
    o += k.S('M-6,-4L30,-14', k.ink, 3.2) + k.S('M-6,-4L30,-14', '#c89058', 1.9);
    o += k.P('M27,-20H37L36,-11C34,-8 30,-8 29,-11Z', k.mat('wood', 0, 0, 1, 1), k.inked(1.1) + ' transform="rotate(34 32 -15)"');
    o += k.S('M35,-8C35,2 33,10 31,24M38,-7C39,2 38,12 36,22', '#bff6ff', 1.6, ' opacity=".95"');
    o += k.C(30, 27, 1.3, '#e0fbff') + k.C(36, 25, 1.1, '#e0fbff') + k.C(33, 20, 0.9, '#e0fbff');
    // the far arm, holding the handle further out
    o += k.limb([[6, -8], [10, -4], [12, -8]], 7, 5, robe, SKIN.warm, 3);
    // the head under the hat, left of centre
    o += k.head(-4, -22, 9, SKIN.warm, { eyes: 'smile', mouth: 'smile' });
    o += k.P('M-30,-26C-20,-34 -14,-44 -4,-44C6,-44 12,-34 22,-26C10,-28 -18,-28 -30,-26Z', k.lg([[0, '#f6e2a8'], [0.6, '#d8b060'], [1, '#8a6a2a']], 0.2, 0, 0.8, 1), k.inked(1.4));
    o += k.S('M-20,-29C-12,-30 4,-30 12,-29', '#a8823a', 0.9);
    // the near arm steadying the ladle
    o += k.limb([[-12, -8], [-12, 2], [-4, -4]], 7, 5, robe, SKIN.warm, 3);
    o += k.rim('M-13,-6C-18,8 -20,28 -20,42', 1.3);
    return o;
  },
};
