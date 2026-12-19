/** Warbanner of the Pyre (talisman): a tall red field banner on a pole, a gold flame crest on the cloth, planted in a small pyre of crossed logs. */
import type { SubjectDef } from '../types';

export const subject: SubjectDef = {
  id: 'ta_warbanner_of_the_pyre',
  version: 1,
  scale: 1.15,
  top: -56,
  draw(k) {
    let o = '';
    const pole = k.mat('wood', 0, 0, 1, 0);
    // the pole and the top bar
    o += k.P('M-22,-54H-17V40H-22Z', pole, k.inked(1.2));
    o += k.P('M-24,-52H22V-48H-24Z', pole, k.inked(1.1));
    o += k.C(-19.5, -56, 3, k.mat('gold', 0, 0, 1, 1), k.inked(0.9));
    // the cloth: tied to the pole by loops, its free edge lifting in the heat
    const cloth = k.lg([[0, '#ff7a5a'], [0.5, '#c8322a'], [1, '#6a1418']], 0, 0, 1, 1);
    o += k.P('M-17,-48H20C24,-36 18,-24 24,-10C20,2 24,12 22,20L12,16L2,22L-8,16L-17,20Z', cloth, k.inked(1.5));
    for (const y of [-40, -26, -12, 4]) o += k.P(`M-21,${y}h6v4h-6Z`, '#f0c860', k.inked(0.7));
    // the crest: a gold flame inside a ring
    o += k.C(3, -18, 13, 'none', ' stroke="#f0c860" stroke-width="2"');
    o += k.P('M3,-30C9,-24 12,-18 9,-11C7,-7 -1,-7 -3,-11C-6,-17 -2,-20 0,-24C1,-20 3,-19 4,-21C5,-24 4,-27 3,-30Z', k.mat('gold', 0.3, 0, 0.7, 1), k.inked(0.9));
    o += k.coreShadow('M14,-46C20,-34 14,-22 20,-10C16,2 20,12 18,18L12,16C16,8 12,-4 16,-14C10,-26 16,-36 14,-46Z', 0.2);
    // the pyre at the foot: crossed logs and a low fire
    o += k.glowDisc(-18, 30, 16, '#ffb040', 0.4, 3);
    o += k.flame(-26, 36, 14, 7) + k.flame(-12, 36, 17, 8);
    const log = k.mat('wood', 0, 0, 0, 1);
    o += k.P('M-42,40L2,30L4,35L-40,45Z', log, k.inked(1.1));
    o += k.P('M-40,30L4,42L2,46L-42,35Z', log, k.inked(1.1));
    o += k.E(3, 32.5, 2.2, 2.6, '#e8b878', k.inked(0.8)) + k.E(3, 44, 2.2, 2.6, '#e8b878', k.inked(0.8));
    o += k.rim('M-22,-48V30', 1.1);
    return o;
  },
};
