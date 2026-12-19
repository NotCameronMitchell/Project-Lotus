/** Riding the Swell (rite): a leaf boat with a petal sail riding high on a curling wave, spray flying off the lip. */
import type { SubjectDef } from '../types';

export const subject: SubjectDef = {
  id: 'ti_riding_the_swell',
  version: 1,
  scale: 1.4,
  top: -44,
  floats: true,
  draw(k) {
    let o = '';
    // the wave: a face rising from the left, a crest curling over, a long back on the right
    const wave = 'M-44,40C-30,34 -14,20 -8,4C-4,-8 -10,-16 -18,-14C-16,-28 -2,-40 16,-38C34,-34 42,-8 44,18L44,40Z';
    o += k.P(wave, k.lg([[0, '#c8fbff'], [0.35, '#5ad2e8'], [0.75, '#1f8ab4'], [1, '#13557e']], 0.2, 0, 0.8, 1), k.inked(1.7));
    // the hollow under the curl
    o += k.P('M-8,4C-4,-8 -10,-16 -18,-14C-12,-10 -10,-2 -16,10C-12,10 -10,8 -8,4Z', '#0f4a70', ' opacity=".55"');
    o += k.coreShadow('M30,-24C40,-10 43,8 44,24L44,40L28,40C32,22 32,0 30,-24Z', 0.22);
    // streaks along the face
    o += k.S('M-36,34C-24,28 -14,18 -10,8M-26,38C-14,32 -6,22 -2,10M10,30C18,18 22,6 22,-8', '#e8ffff', 1, ' opacity=".55"');
    // foam along the lip and the crest
    o += k.P('M-18,-14C-16,-28 -2,-40 16,-38C26,-36 32,-30 36,-22C28,-30 16,-32 6,-28C-4,-24 -10,-18 -12,-12C-14,-10 -18,-10 -18,-14Z', '#ffffff', k.inked(1));
    o += k.C(-20, -12, 3, '#ffffff', k.inked(0.8)) + k.C(-24, -8, 2.2, '#ffffff', k.inked(0.7)) + k.C(-27, -3, 1.5, '#ffffff');
    // spray off the lip
    o += k.C(-30, -18, 1.6, '#ffffff') + k.C(-34, -10, 1.2, '#e8ffff') + k.C(-26, -26, 1.3, '#ffffff') + k.C(-36, -22, 1, '#e8ffff');
    // the leaf boat on the face, its petal sail up
    let boat = '';
    boat += k.S('M1,-2V-22', '#6a4a2a', 1.4);
    boat += k.P('M2,-22C10,-18 12,-10 10,-4H2Z', k.mat('petal', 0, 0, 1, 1), k.inked(1));
    boat += k.P('M-14,0C-8,6 8,6 15,-1C6,-4 -6,-4 -14,0Z', k.mat('leaf', 0, 0, 0.4, 1), k.inked(1.2));
    boat += k.S('M-12,0C-4,2 6,2 13,-1', '#c8f0a0', 0.7, ' opacity=".8"');
    o += k.g('translate(-20 16) rotate(-32)', boat);
    o += k.rim('M-42,38C-30,32 -16,20 -10,6', 1.3, 0.6);
    return o;
  },
};
