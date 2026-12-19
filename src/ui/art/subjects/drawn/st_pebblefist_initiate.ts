/**
 * Pebblefist Initiate (Stone): a young initiate in an earth-brown wrap tunic and a
 * moss-green sash, one arm bare and bound in linen, driving an open palm into a
 * standing stone that cracks and throws off pebbles.
 */
import type { SubjectDef } from '../types';
import { SKIN } from '../kit';

export const subject: SubjectDef = {
  id: 'st_pebblefist_initiate',
  version: 2,
  scale: 1.15,
  top: -46,
  draw(k) {
    let o = '';
    const tunic = k.tones('#8c7660');
    const legs = k.tones('#5e4c3e');
    const sash = k.tones('#5f8a46');
    const skin = k.tones(SKIN.warm);
    const linen = '#e2d4b4';
    const stone = k.mat('stone', 0, 0, 1, 1);
    // the standing stone on the light side, cracking where the palm lands
    o += k.P('M-41,-27C-47,-31 -56,-28 -58,-19C-60,-9 -57,2 -51,4C-46,5 -41,2 -40,-4C-39,-12 -39,-20 -41,-27Z', stone, k.inked(1.3));
    o += k.P('M-44,-28C-50,-30 -55,-26 -56,-20C-52,-24 -48,-26 -44,-28Z', '#ffffff', ' opacity=".35"');
    o += k.S('M-40,-14L-45,-16L-49,-12L-54,-14M-45,-16L-47,-22L-51,-25M-49,-12L-50,-6L-54,-2', k.ink, 1);
    // pebbles knocked off the far side, and a little stone dust
    for (const [x, y, r] of [[-53, -34, 2.2], [-60, -27, 1.7], [-63, -15, 2], [-47, -37, 1.4], [-61, -4, 1.5]] as const) {
      o += k.C(x, y, r, stone, k.inked(0.5));
    }
    o += k.C(-57, -31, 3, '#efe6d6', ' opacity=".45"') + k.C(-62, -21, 2.4, '#efe6d6', ' opacity=".4"');
    // legs in a long front stance, shins bound, bare feet
    o += k.P('M-4,14L-22,40H-12L2,18ZM6,14L18,40H28L14,14Z', legs, k.inked(1.4));
    o += k.S('M-18,31l6,2M-16,35l6,2M17,31l6,-2M19,35l6,-2', linen, 1.3);
    o += k.E(-17, 42, 6, 2, skin, k.inked(0.9)) + k.E(23, 42, 6, 2, skin, k.inked(0.9));
    // the wrap tunic, crossed high on the chest, and the moss-green sash with its knot
    o += k.P('M-12,-14C-14,-2 -12,10 -10,16H12C14,10 14,-2 12,-14C4,-18 -4,-18 -12,-14Z', tunic, k.inked(1.5));
    o += k.S('M-9,-15C-4,-10 2,-4 9,2', '#4a3a2c', 1.4);
    o += k.P('M-12,4H12V10H-12Z', sash, k.inked(0.9));
    o += k.P('M5,8C4,12 3,16 4,19L7,18C6,15 7,12 8,9ZM8,8C11,11 13,14 15,15L16,12C14,11 12,9 10,7Z', sash, k.inked(0.7));
    o += k.coreShadow('M8,-14C14,-6 14,6 12,16H6C10,6 10,-4 8,-14Z', 0.18);
    // the far arm drawn back to the hip in its sleeve
    o += k.limb([[10, -12], [18, -2], [10, 2]], 7, 5.4, tunic, SKIN.warm, 3.4);
    // the striking arm, bare and bound in linen, the open palm flat on the stone
    o += k.limb([[-10, -12], [-20, -12], [-31, -12]], 6.6, 5.2, skin);
    o += k.S('M-21,-15v6M-24,-15v6M-27,-15v6', linen, 1.3);
    o += k.P('M-31,-7C-35,-6 -38.6,-9 -38.6,-13L-38.6,-21C-38.6,-23.2 -35.4,-23.2 -35.4,-21L-35,-16.6L-33,-17.6C-31.4,-18.4 -29.8,-16.8 -30.8,-15.2L-31,-7Z', skin, k.inked(1));
    o += k.S('M-37,-20.5V-14.5', '#b87a52', 0.8);
    // the head, left of centre, dark hair tied up in a small knot, determined
    o += k.head(-2, -24, 8.4, SKIN.warm, { eyes: 'open', mouth: 'flat' });
    o += k.S('M-8,-28L-4,-27M4,-28L0,-27', k.ink, 1.1);
    o += k.P('M-10.6,-26C-11,-35 7,-35 6.6,-26C3,-29 -1,-30.5 -4,-29.5C-6.5,-29 -9,-28 -10.6,-26Z', '#2a1a14', k.inked(0.9));
    o += k.C(3, -33.5, 3, '#2a1a14', k.inked(0.8));
    o += k.rim('M-13,-12C-14,0 -12,10 -10,15', 1.2);
    return o;
  },
};
