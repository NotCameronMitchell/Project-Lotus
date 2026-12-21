/**
 * Lamp-Bound Bargainer (Shade, mythic): a hooded ink-wash spirit rising from the lid of a celadon
 * lamp-censer on three short legs, a sealed bargain held up in one hand, the other open in offer.
 * Close 2 CONTENT-06: redrawn (v3) away from a famous film's lamp spirit: no purple skin, topknot,
 * pointed ears, folded arms or gold sauce-boat oil lamp.
 */
import type { SubjectDef } from '../types';

export const subject: SubjectDef = {
  id: 'pr_lamp_bound_bargainer',
  version: 3,
  scale: 1.14,
  top: -50,
  /** the hood and face; it stays clear of the md cost pips (P9-ART-02) */
  head: [[-27, -54, 9, -21]],
  draw(k) {
    let o = '';
    const smoke = k.lg([[0, '#e2f0ec'], [0.45, '#86aeac'], [1, '#26424c']], 0.2, 0, 0.8, 1);
    const cloth = k.lg([[0, '#5a4a8a'], [1, '#1c1438']], 0.3, 0, 0.7, 1);
    const skin = '#a8c8c2';
    // the lamp-censer on the ground: a round celadon bowl on three short legs, a pierced lid,
    // its small flame showing through a window in the bowl
    const glaze = k.mat('glaze', 0, 0, 1, 0.9);
    o += k.P('M4,40L2,45L7,45L8,41Z', glaze, k.inked(1)) + k.P('M24,41L25,45L30,45L28,40Z', glaze, k.inked(1));
    o += k.P('M0,32C0,44 32,44 32,32Z', glaze, k.inked(1.3));
    o += k.P('M12,34.5C12,31 20,31 20,34.5V39.5H12Z', '#2a1408', k.inked(0.8));
    o += k.glowDisc(16, 36, 3.4, '#ffc04a', 0.5, 1.2);
    o += k.flame(16, 39, 6, 2.6);
    o += k.P('M-1,32C-1,30 33,30 33,32C33,34 -1,34 -1,32Z', k.mat('glaze', 0, 0, 1, 1), k.inked(1));
    o += k.P('M3,30C4,22 28,22 29,30Z', glaze, k.inked(1.2));
    o += k.C(9, 27, 1.1, '#174a48') + k.C(16, 25.6, 1.1, '#174a48') + k.C(23, 27, 1.1, '#174a48');
    o += k.S('M6,29.4Q16,26 26,29.4', '#c8f4ea', 0.8, ' opacity=".7"');
    o += k.S('M3,37Q8,39.6 11,39.6M21,39.6Q24,39.6 29,37', '#c8f4ea', 0.8, ' opacity=".5"');
    // the smoke tail from the lid up into the body
    o += k.P('M18,23C16,14 8,12 0,8L-12,6C-4,12 6,16 12,24Z', smoke, k.inked(1.2));
    o += k.C(15, 22.4, 2.4, k.mat('glaze', 0, 0, 1, 1), k.inked(0.9));
    // the body of smoke
    o += k.P('M-26,-18C-30,-6 -24,4 -12,8C-2,10 6,4 8,-4C10,-12 8,-18 0,-20Z', smoke, k.inked());
    // a short mantle under the hood
    o += k.P('M-27,-17C-22,-25 2,-25 7,-18L8,-10C0,-15 -18,-15 -28,-9Z', cloth, k.inked(1.1));
    // the open hand, held out in offer, a little gold glint over the palm
    o += k.limb([[-24, -12], [-31, -4], [-37, -7]], 7.5, 5.5, smoke, skin, 3);
    o += k.glowDisc(-38, -14, 3.6, '#ffd060', 0.55, 1.4);
    o += k.C(-38, -14, 1.5, '#fff2b0');
    // the bargain: a rolled paper with a wax seal, held up
    o += k.P('M8,-30L22,-34L24,-26L10,-22Z', k.lg([[0, '#fff4d8'], [1, '#d8c08a']]), k.inked(1));
    o += k.E(8.8, -26, 2, 4.2, '#e8d4a0', k.inked(0.8)) + k.S('M12,-27l9,-2.4M12,-29.5l8,-2.2', '#a08a5a', 0.6);
    o += k.C(18, -24, 2.6, '#c8283a', k.inked(0.7));
    o += k.limb([[4, -14], [10, -20], [12, -24]], 6.5, 5, smoke, skin, 2.8);
    // the hood, the face in its shade, gold eyes and a small knowing smile
    o += k.P('M-24,-21C-27,-37 -21,-52 -9,-53C3,-52 8,-38 5,-21C-1,-25 -18,-25 -24,-21Z', cloth, k.inked(1.4));
    o += k.head(-9.5, -32, 8.4, skin, { eyes: 'glow', eyeColor: '#ffd060', mouth: 'smile', blush: false });
    o += k.P('M-18.5,-35C-16,-44 -3,-44 -0.5,-35C-4,-39.5 -15,-39.5 -18.5,-35Z', '#140e2a');
    o += k.S('M-20,-23C-18,-29 -18,-35 -17,-40', '#8a7ac0', 0.8, ' opacity=".6"');
    // drifting wisps
    o += k.S('M-30,-26q-6,-6 -2,-12M14,6q8,-2 8,-10M-30,14q-6,2 -8,-4', '#d4ece6', 1.2, ' opacity=".7"');
    o += k.coreShadow('M2,-14C8,-8 8,-2 2,6C-2,8 -6,8 -10,8C-2,2 2,-6 2,-14Z');
    o += k.rim('M-25,-12C-28,-6 -25,0 -18,5M-22,-24C-25,-34 -21,-46 -13,-51', 1.3);
    return o;
  },
};
