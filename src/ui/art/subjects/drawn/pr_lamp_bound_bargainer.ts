/** Lamp-Bound Bargainer (Shade, mythic): a smoke spirit rising from a bronze oil lamp, arms folded, a sealed bargain in hand. */
import type { SubjectDef } from '../types';
import { SKIN } from '../kit';

export const subject: SubjectDef = {
  id: 'pr_lamp_bound_bargainer',
  version: 2,
  scale: 1.14,
  top: -50,
  /** the head, ears and topknot included; it stays clear of the md cost pips (P9-ART-02) */
  head: [[-27, -54, 9, -21]],
  draw(k) {
    let o = '';
    const smoke = k.lg([[0, '#c8b0f8'], [0.5, '#7a58c8'], [1, '#2e1a5a']], 0.2, 0, 0.8, 1);
    // the lamp on the ground
    const bronze = k.mat('bronze', 0, 0, 1, 0.4);
    o += k.P('M8,44C2,44 0,40 4,37L26,37C30,40 28,44 22,44Z', bronze, k.inked(1.2));
    o += k.P('M2,36C0,28 10,24 16,24C24,24 34,28 32,36Z', bronze, k.inked(1.3));
    o += k.P('M4,30C-2,30 -8,28 -12,24L-10,22C-4,26 0,27 6,27Z', bronze, k.inked(1));
    o += k.P('M31,28C38,26 40,34 34,36', 'none', ` stroke="${k.ink}" stroke-width="3.2"`) + k.S('M31,28C38,26 40,34 34,36', '#c8944a', 1.6);
    o += k.E(17, 24, 4, 1.6, '#f6d690', k.inked(0.8));
    o += k.S('M6,31Q16,34 28,31', '#f6d690', 1, ' opacity=".8"');
    // the smoke tail from the spout up into the body
    o += k.P('M-12,23C-24,16 -22,6 -12,4L-2,6C-10,8 -12,14 -6,19Z', smoke, k.inked(1.2));
    // torso
    o += k.P('M-26,-18C-30,-6 -24,4 -12,8C-2,10 6,4 8,-4C10,-12 8,-18 0,-20Z', smoke, k.inked());
    // folded arms
    o += k.limb([[-24, -14], [-26, -4], [-6, -4]], 8, 6, smoke, SKIN.ash, 3);
    o += k.limb([[4, -16], [6, -6], [-12, -8]], 8, 6, smoke);
    // the bargain: a rolled paper with a wax seal, held up
    o += k.P('M8,-30L22,-34L24,-26L10,-22Z', k.lg([[0, '#fff4d8'], [1, '#d8c08a']]), k.inked(1));
    o += k.E(8.8, -26, 2, 4.2, '#e8d4a0', k.inked(0.8)) + k.S('M12,-27l9,-2.4M12,-29.5l8,-2.2', '#a08a5a', 0.6);
    o += k.C(18, -24, 2.6, '#c8283a', k.inked(0.7));
    o += k.limb([[6, -14], [10, -20], [12, -24]], 6, 5, smoke, SKIN.ash, 2.8);
    // head: pointed ears, a smoky topknot, gold eyes, a knowing smile
    const skin = '#a88ae0';
    o += k.P('M-20,-34L-27,-40L-19,-29Z', skin, k.inked(1)) + k.P('M2,-34L9,-40L1,-29Z', skin, k.inked(1));
    o += k.P('M-9,-42C-14,-46 -10,-52 -6,-50C-4,-54 2,-52 0,-47C4,-48 4,-44 0,-42Z', smoke, k.inked(1));
    o += k.head(-9, -31, 9.5, skin, { eyes: 'glow', eyeColor: '#ffd060', mouth: 'smile', blush: false });
    o += k.C(-19.5, -29, 1.4, '#f0c860', k.inked(0.5));
    o += k.S('M-14,-25.5q5,3 10,0', k.ink, 0.6, ' opacity=".5"');
    // drifting wisps
    o += k.S('M-30,-6q-6,-6 -2,-12M14,6q8,-2 8,-10M-34,14q-6,2 -8,-4', '#d8c8ff', 1.2, ' opacity=".7"');
    o += k.coreShadow('M2,-18C8,-12 8,-2 2,6C-2,8 -6,8 -10,8C-2,2 2,-8 2,-18Z');
    o += k.rim('M-25,-16C-28,-8 -25,0 -18,5M-17,-38C-19,-35 -19,-31 -18,-27', 1.3);
    return o;
  },
};
