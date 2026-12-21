/** Hornblast of the Wild (rite): an old horn in a long low arc, wound with green vine, its bell raised on the left, sounding one long note that blows a gust of leaves and petals out of it. */
import { f } from '../../svg';
import type { SubjectDef } from '../types';

export const subject: SubjectDef = {
  id: 'ec_bl_hornblast_of_the_wild',
  version: 2, // R2-ART-01: a long low arc with a smaller bell on the left, clear of the cost pips on the smallest faces
  scale: 1.3,
  top: -26,
  floats: true,
  // the bell and the gust out of it (R2-ART-01); the drawing is moved 6 right below, so these are too
  head: [
    [-40, -24, -8, 22],
  ],
  draw(k) {
    let o = '';
    // the gust out of the bell: sound arcs, leaves and petals blown up and to the left
    o += k.S('M-36,-4C-34,-14 -26,-22 -16,-22M-44,-8C-42,-22 -30,-32 -16,-30', '#f4ffd8', 1.6, ' opacity=".85"');
    o += k.leaf(-38, -10, -46, -22, 3.4, k.tones('#5fb04a'));
    o += k.leaf(-26, -22, -30, -34, 3.2, k.tones('#7ac060'));
    o += k.E(-46, -6, 3, 1.8, '#ffb8d8', k.inked(0.6) + ' transform="rotate(-30 -46 -6)"');
    o += k.E(-18, -30, 2.6, 1.6, '#ffd8e6', k.inked(0.6) + ' transform="rotate(20 -18 -30)"');
    // the horn: its bell raised on the left, a long low arc to its tip rising on the right
    const horn = k.spine([[-26, 4], [-14, 16], [2, 20], [16, 16], [26, 6], [30, -4]], 12, 3, 9, 0.8);
    o += k.P(horn.outline(), k.lg([[0, '#fffaf0'], [0.5, '#e4d0a8'], [1, '#9a7a4a']], 0.1, 0, 0.9, 1), k.inked(1.8));
    // ridges across the horn
    let ridges = '';
    for (let i = 4; i < horn.pts.length - 4; i += 4) {
      const [x, y] = horn.pts[i];
      const [nx, ny] = horn.nor[i];
      const r = horn.rad(i) * 0.95;
      ridges += `M${f(x + nx * r)},${f(y + ny * r)}L${f(x - nx * r)},${f(y - ny * r)}`;
    }
    o += k.S(ridges, '#9a7a4a', 1, ' opacity=".7"');
    o += k.P(horn.band(horn.side(1), horn.side(1, 0.4)), k.ink, ' opacity=".2"');
    // the bell's mouth, facing up and to the left
    o += k.E(-27, 3, 5, 13.5, k.rg([[0, '#fff8d8'], [0.6, '#c8a870'], [1, '#6a4a2a']]), k.inked(1.5) + ' transform="rotate(45 -27 3)"');
    // the green vine winding round it (the accent)
    const vine = 'M-16,4C-12,22 -4,10 2,14C8,26 12,10 18,10C24,18 28,6 30,0';
    o += k.S(vine, '#2f7a32', 3) + k.S(vine, '#8ae05a', 1.4);
    o += k.leaf(2, 14, 4, 26, 2.8, k.tones('#5fb04a')) + k.leaf(18, 10, 24, 2, 2.8, k.tones('#5fb04a')) + k.leaf(-12, 14, -18, 24, 2.6, k.tones('#5fb04a'));
    // the bronze mouthpiece at the tip
    o += k.C(30, -4, 3, k.mat('bronze', 0, 0, 1, 1), k.inked(1));
    o += k.rim(horn.side(-1, 0.9).slice(4, 40).reduce((d, p, i) => d + (i ? 'L' : 'M') + `${f(p[0])},${f(p[1])}`, ''), 1.4);
    // sit it a little to the right so the gust stays inside the narrow small-card crop
    return k.g('translate(6 0)', o);
  },
};
