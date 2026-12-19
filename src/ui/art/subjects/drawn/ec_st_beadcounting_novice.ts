/** Beadcounting Novice (Stone): a young novice with a shaved head and an ochre robe, eyes shut, a long loop of stone beads passing through her fingers. */
import type { SubjectDef } from '../types';
import { SKIN } from '../kit';

export const subject: SubjectDef = {
  id: 'ec_st_beadcounting_novice',
  version: 1,
  scale: 1.1,
  top: -40,
  draw(k) {
    let o = '';
    const robe = k.lg([[0, '#f0c880'], [0.5, '#c8843a'], [1, '#5a3218']], 0.15, 0, 0.85, 1);
    const under = k.tones('#8a8270');
    // the robe, with a grey under-robe at the neck and a sash across
    o += k.robe(-12, 12, 20, robe, { flare: 0.5 });
    o += k.P('M-6,-14L0,-6L6,-14Z', under, k.inked(0.9));
    o += k.P('M-12,-10L12,14L10,18L-14,-6Z', k.tones('#7a4a2a'), k.inked(0.9));
    // the bead loop, hanging from both hands
    const beads: Array<[number, number]> = [];
    for (let i = 0; i <= 16; i++) {
      const t = i / 16;
      const a = Math.PI * t;
      beads.push([-8 + Math.cos(a) * -10 + 10 * t * 0, 2 + Math.sin(a) * 18]);
    }
    o += k.S(k.polyline(beads), '#5a4a3a', 0.8);
    for (const [x, y] of beads) o += k.C(x, y, 2, k.rg([[0, '#e8e2d8'], [0.6, '#a39a90'], [1, '#625a54']], 0.35, 0.35, 0.6), k.inked(0.5));
    o += k.C(-8, 22, 2.8, '#c8423a', k.inked(0.6));
    o += k.S('M-8,24.6l-1.4,6M-8,24.6l1.4,6M-8,24.6l0,6', '#c8423a', 0.9);
    // hands together at the chest, the beads running between them
    o += k.limb([[-10, -8], [-16, 2], [-18, 2]], 7, 5.4, robe, SKIN.warm, 3.2);
    o += k.limb([[10, -8], [6, 2], [2, 2]], 7, 5.4, robe, SKIN.warm, 3.2);
    // the head, a touch left, shaved and calm
    o += k.head(-3, -22, 9.5, SKIN.warm, { eyes: 'closed', mouth: 'flat' });
    o += k.P('M-12.4,-25C-12,-34 6,-34 6.4,-25C2,-30 -8,-30 -12.4,-25Z', '#8a6a5a', ' opacity=".35"');
    o += k.C(-11.6, -21, 2.2, k.tones(SKIN.warm), k.inked(0.8)) + k.C(5.6, -21, 2.2, k.tones(SKIN.warm), k.inked(0.8));
    o += k.rim('M-11,-10C-16,6 -19,26 -19,42', 1.3);
    return o;
  },
};
