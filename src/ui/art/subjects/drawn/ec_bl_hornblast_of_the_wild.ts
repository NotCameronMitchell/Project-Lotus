/** Hornblast of the Wild (rite): an old curled horn wound with green vine, sounding one long note that blows a gust of leaves and petals out of its bell. */
import { f } from '../../svg';
import type { SubjectDef } from '../types';

export const subject: SubjectDef = {
  id: 'ec_bl_hornblast_of_the_wild',
  version: 1,
  scale: 1.4,
  top: -50,
  floats: true,
  draw(k) {
    let o = '';
    // the gust out of the bell: sound arcs, leaves and petals
    o += k.S('M30,-38C36,-30 36,-16 30,-8M37,-44C45,-32 45,-12 37,-2', '#f4ffd8', 1.6, ' opacity=".85"');
    o += k.leaf(30, -36, 42, -44, 3.6, k.tones('#5fb04a'));
    o += k.leaf(32, -20, 44, -16, 3.6, k.tones('#7ac060'));
    o += k.E(42, -30, 3, 1.8, '#ffb8d8', k.inked(0.6) + ' transform="rotate(-30 42 -30)"');
    o += k.E(38, -6, 2.6, 1.6, '#ffd8e6', k.inked(0.6) + ' transform="rotate(20 38 -6)"');
    // the horn: a tight curl, its wide bell at the upper right, its tip curling under
    const horn = k.spine([[22, -30], [6, -38], [-12, -34], [-26, -20], [-26, -4], [-14, 6], [-2, 2]], 15, 3.4, 9, 0.75);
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
    o += k.P(horn.band(horn.side(-1), horn.side(-1, 0.4)), k.ink, ' opacity=".2"');
    // the bell's mouth
    o += k.E(23, -30, 6, 15, k.rg([[0, '#fff8d8'], [0.6, '#c8a870'], [1, '#6a4a2a']]), k.inked(1.5) + ' transform="rotate(-20 23 -30)"');
    // the green vine winding round it (the accent)
    const vine = 'M12,-50C8,-38 4,-30 -4,-28C-12,-30 -18,-40 -26,-34C-36,-26 -38,-12 -28,-8C-20,-4 -36,6 -26,12';
    o += k.S(vine, '#2f7a32', 3) + k.S(vine, '#8ae05a', 1.4);
    o += k.leaf(-4, -28, -10, -18, 2.8, k.tones('#5fb04a')) + k.leaf(-28, -8, -38, -4, 2.8, k.tones('#5fb04a')) + k.leaf(-26, -34, -30, -44, 2.6, k.tones('#5fb04a'));
    // the bronze mouthpiece at the tip
    o += k.C(-1, 2, 3.2, k.mat('bronze', 0, 0, 1, 1), k.inked(1));
    o += k.rim(horn.side(1, 0.9).slice(6, 40).reduce((d, p, i) => d + (i ? 'L' : 'M') + `${f(p[0])},${f(p[1])}`, ''), 1.4);
    // sit it a little toward the curl so the bell stays inside the narrow small-card crop
    return k.g('translate(-5 0)', o);
  },
};
