/** Barrowlight Necromancer (Shade): a gaunt hooded caller before a grassy burial mound, a green lantern on his tall staff and little ghost lights circling him. */
import type { SubjectDef } from '../types';
import { SKIN } from '../kit';

export const subject: SubjectDef = {
  id: 'ec_sh_barrowlight_necromancer',
  version: 2,
  scale: 1.15,
  top: -56,
  draw(k) {
    let o = '';
    const green = '#8affc0';
    // the barrow behind: a grassy mound with a stone door
    o += k.P('M4,44C6,24 18,14 32,14C44,14 50,28 50,44Z', k.lg([[0, '#7a9a7a'], [1, '#34503e']], 0, 0, 0, 1), k.inked(1.3));
    o += k.P('M24,44V32C24,26 36,26 36,32V44Z', '#0e0a16', k.inked(1.1));
    o += k.P('M22,30C22,22 38,22 38,30L35,30C35,25 25,25 25,30Z', k.mat('stone', 0, 0, 1, 1), k.inked(0.9));
    o += k.glowDisc(30, 38, 5, green, 0.45, 1.6);
    // the staff, held out on the light side, and its lantern
    o += k.S('M-26,44L-24,-40', k.ink, 3.4) + k.S('M-26,44L-24,-40', '#5a4a3a', 2);
    o += k.S('M-24,-40C-20,-46 -14,-46 -14,-40', k.ink, 1.4);
    o += k.glowDisc(-14, -30, 10, green, 0.5, 2.6);
    o += k.P('M-19,-36H-9L-8,-24H-20Z', k.rg([[0, '#f0fff6'], [0.6, green], [1, '#2a8a5a']]), k.inked(1.1));
    o += k.P('M-20,-38H-8V-36H-20ZM-21,-24H-7V-22H-21Z', k.mat('bronze', 0, 0, 1, 1), k.inked(0.7));
    // the robe, long and narrow
    const robe = k.lg([[0, '#9f8dc1'], [0.5, '#64587e'], [1, '#463c5c']], 0.15, 0, 0.85, 1);
    o += k.robe(-18, 11, 18, robe, { flare: 0.4, wave: true, trim: '#8a7ab8' });
    // the near arm gripping the staff
    o += k.limb([[-8, -14], [-18, -8], [-24, -10]], 7, 5.5, robe, SKIN.ghost, 3.2);
    // the hood and a pale face with glowing eyes, left of centre
    o += k.P('M-14,-14C-18,-30 -12,-46 0,-48C12,-46 16,-32 12,-14C6,-18 -8,-18 -14,-14Z', robe, k.inked(1.4));
    o += k.head(-1, -30, 8, SKIN.ghost, { eyes: 'glow', eyeColor: green, mouth: 'flat', blush: false });
    o += k.P('M-10,-34C-8,-42 6,-42 8,-34C4,-38 -6,-38 -10,-34Z', '#100a1e');
    // the ghost lights circling
    for (const [x, y, r] of [[16, -36, 3.2], [22, -14, 2.6], [10, -52, 2.2], [-36, -16, 2.4]] as const) {
      o += k.C(x, y, r * 1.8, green, ' opacity=".22"') + k.C(x, y, r, '#e8fff2', k.inked(0.5));
      o += k.S(`M${x + r * 0.7},${y + r * 0.4}q${r * 1.4},${r} ${r * 2.4},${r * 0.2}`, '#e8fff2', r * 0.7, ' opacity=".6"');
    }
    o += k.rim('M-12,-16C-16,-28 -12,-42 -2,-47', 1.3);
    o += k.backRim('M2,-47C11,-44 15,-32 12,-16M11,-10C14,6 17,24 17,41');
    return o;
  },
};
