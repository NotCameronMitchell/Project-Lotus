/** Rainchant Disciple (Tide): a disciple kneeling in calm, palms up, a small rain cloud of her own raining softly over her and into a bowl before her. */
import type { SubjectDef } from '../types';
import { SKIN } from '../kit';

export const subject: SubjectDef = {
  id: 'ec_ti_rainchant_disciple',
  version: 1,
  scale: 1.15,
  top: -54,
  draw(k) {
    let o = '';
    const robe = k.lg([[0, '#c8e8f8'], [0.5, '#4a7aa8'], [1, '#14284a']], 0.15, 0, 0.85, 1);
    // the bowl in front, catching rain
    o += k.P('M10,36C10,44 30,44 30,36Z', k.mat('glaze', 0, 0, 1, 1), k.inked(1.2));
    o += k.E(20, 36, 10, 2.4, '#8ff0ff', k.inked(0.9));
    // the kneeling body
    o += k.P('M-22,42C-26,30 -20,18 -14,10C-10,0 10,0 12,10C16,20 18,32 14,42Z', robe, k.inked(1.6));
    o += k.S('M-16,30C-8,26 4,26 12,30', '#c8e8f8', 0.9, ' opacity=".6"');
    o += k.coreShadow('M8,4C16,16 18,32 14,42H8C12,30 12,16 8,4Z', 0.2);
    // palms up, resting on the knees
    o += k.limb([[-10, 4], [-18, 16], [-12, 24]], 6, 5, robe);
    o += k.E(-12, 24, 4, 1.8, k.tones(SKIN.tan), k.inked(0.8));
    o += k.limb([[8, 4], [14, 16], [8, 24]], 6, 5, robe);
    o += k.E(8, 24, 4, 1.8, k.tones(SKIN.tan), k.inked(0.8));
    // the head, left of centre, eyes closed, hair in a low knot
    o += k.head(-2, -8, 8.4, SKIN.tan, { eyes: 'closed', mouth: 'flat' });
    o += k.P('M-10.6,-10C-11,-19 7,-19 6.6,-10C2,-15 -6,-15 -10.6,-10Z', '#1a1420', k.inked(0.9));
    // her rain cloud and the rain
    const cloud = k.lg([[0, '#ffffff'], [1, '#a8b8d8']], 0, 0, 0, 1);
    o += k.P('M-28,-34C-32,-34 -34,-42 -28,-44C-28,-52 -16,-54 -12,-48C-8,-56 6,-56 8,-48C14,-52 24,-48 22,-40C28,-40 28,-34 22,-34Z', cloud, k.inked(1.3));
    let rain = '';
    for (const [x, y] of [[-24, -28], [-16, -24], [-8, -28], [0, -22], [8, -28], [16, -24], [14, -14], [20, -4], [22, 8], [18, 20], [-22, -16], [-26, -4]] as const) rain += `M${x},${y}l-1,4`;
    o += k.S(rain, '#8ae4ff', 1.4);
    o += k.rim('M-21,38C-24,28 -20,18 -14,10', 1.3);
    return o;
  },
};
