/** Blackpetal Kiss (rite): one black-violet petal drifting down to touch the brow of a pale flower, which bows on its stem; a drop of crimson dew on the petal. */
import type { SubjectDef } from '../types';

export const subject: SubjectDef = {
  id: 'ec_sh_blackpetal_kiss',
  version: 2, // R2-ART-02: a pointed, notched, veined petal; the bead moved off its tip; no trail
  scale: 1.4,
  top: -46,
  floats: true,
  // the petal and the bowed flower's head (R2-ART-01)
  head: [
    [-40, -48, 8, -4],
    [-2, -8, 20, 22],
  ],
  draw(k) {
    let o = '';
    // a soft light behind the dark petal, so it holds against a night sky (STYLE rule 8)
    o += k.halo(-16, -26, 32, 26, 0.32);
    // the flower's stem, rising on the right and bowed over to the left by the touch
    const stem = 'M22,44C24,30 28,14 26,2C24,-8 14,-10 10,-4';
    o += k.S(stem, k.ink, 3.6) + k.S(stem, '#7ab86a', 2.2);
    o += k.leaf(23, 30, 36, 20, 4.4, k.tones('#6aa85a'));
    o += k.leaf(25, 16, 12, 10, 3.6, k.tones('#6aa85a'));
    // the flower, hanging head-down: a pale bell with three points at its hem
    o += k.P('M2,0C-2,6 -2,14 0,20L4,16L8,22L12,16L16,20C18,12 16,4 12,-2C8,-4 4,-4 2,0Z', k.lg([[0, '#ffffff'], [0.55, '#ece4f4'], [1, '#a898c0']], 0, 0, 1, 1), k.inked(1.3));
    o += k.S('M7,-1C6,6 7,13 8,21M3,2C2,8 2,14 2,18M12,1C14,7 14,13 14,18', '#a898c0', 0.7, ' opacity=".8"');
    o += k.P('M3,-1C5,-5 11,-5 13,-1C9,1 7,1 3,-1Z', k.tones('#6aa85a'), k.inked(0.9));
    o += k.coreShadow('M12,0C16,6 17,13 16,19L13,16C14,10 14,4 12,0Z', 0.2);
    // the petal: broad and notched at its outer end, narrowing to a point pressed to the flower's brow
    const petal = 'M7,-6C0,-8 -14,-12 -26,-20C-38,-28 -42,-40 -34,-45C-31,-47 -28,-45 -27,-41C-24,-47 -14,-48 -8,-42C0,-34 6,-20 7,-6Z';
    o += k.P(petal, k.lg([[0, '#6e5292'], [0.45, '#3c2656'], [1, '#2a1a3a']], 0.1, 0, 0.9, 1), k.inked(1.6));
    // its curled upper edge, showing the paler underside
    o += k.P('M-8,-42C0,-34 6,-20 7,-6C4,-18 -1,-30 -10,-38Z', '#7a62a0', k.inked(0.8));
    // the centre vein, from the notch to the point, and side veins
    o += k.S('M-27,-40C-20,-30 -8,-18 5,-7', '#a88ad0', 1, ' opacity=".75"');
    o += k.S('M-22,-33L-30,-30M-16,-26L-24,-22M-10,-19L-16,-15M-20,-35L-15,-40M-13,-28L-8,-33', '#a88ad0', 0.7, ' opacity=".55"');
    o += k.coreShadow('M6,-8C-6,-10 -18,-14 -28,-22C-18,-18 -6,-14 6,-8Z', 0.3);
    // a cool rim on the lit edge and a faint one on the shade side
    o += k.rim('M-36,-30C-41,-38 -38,-45 -33,-45', 1.5);
    o += k.S('M-26,-20C-36,-27 -41,-36 -37,-43', '#c8d4ff', 1, ' opacity=".7"');
    o += k.backRim('M4,-12C-4,-12 -14,-15 -24,-21');
    // a drop of crimson dew on the petal's face (the accent)
    o += k.C(-17, -27, 3, k.rg([[0, '#ffd0d8'], [0.4, '#ff3a5a'], [1, '#9a1030']], 0.4, 0.35, 0.6), k.inked(0.8));
    o += k.C(-18, -28.2, 0.9, '#ffffff');
    return o;
  },
};
