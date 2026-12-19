/** Wanderer's Satchel (talisman): a road-worn cloth satchel with a flap, a wooden toggle, a rolled map and a small bell on its strap. */
import type { SubjectDef } from '../types';

export const subject: SubjectDef = {
  id: 'ta_wanderers_satchel',
  version: 1,
  scale: 1.2,
  top: -40,
  draw(k) {
    let o = '';
    const cloth = k.tones('#b88a58');
    const strap = k.tones('#7a5236');
    // the strap, looping up behind
    o += k.S('M-26,4C-30,-30 28,-46 28,0', k.ink, 7.4) + k.S('M-26,4C-30,-30 28,-46 28,0', strap, 5);
    o += k.S('M-24,-8C-20,-28 6,-38 18,-30', '#d8a878', 0.9, ' stroke-dasharray="2 2" opacity=".8"');
    // the rolled map poking out
    o += k.P('M8,-6L24,-26L30,-22L14,-2Z', k.mat('bone', 0, 0, 1, 0), k.inked(1.1));
    o += k.E(27, -24, 3.6, 2.6, '#e8dcc0', k.inked(0.9) + ' transform="rotate(-50 27 -24)"');
    o += k.S('M12,-12L22,-4', '#a8322a', 1.3);
    // the bag
    o += k.P('M-32,2C-34,20 -32,38 -26,44H28C34,38 36,20 32,2Z', cloth, k.inked(1.7));
    o += k.coreShadow('M18,4C28,6 34,20 30,42L22,44C26,30 24,14 18,4Z', 0.22);
    // stitched patches: the road has been long
    o += k.P('M-26,28H-12V40H-26Z', k.tones('#5a6a8a'), k.inked(1));
    o += k.S('M-26,28H-12V40H-26Z', '#e8dcc0', 0.6, ' stroke-dasharray="1.4 1.4"');
    // the flap, with a wooden toggle
    o += k.P('M-34,0C-30,-6 30,-6 34,0L30,16C16,24 -16,24 -30,16Z', k.tones('#a07448'), k.inked(1.6));
    o += k.S('M-29,12C-14,20 14,20 29,12', '#e8c898', 0.7, ' stroke-dasharray="2 1.6" opacity=".8"');
    o += k.S('M0,18V26', k.ink, 1.2);
    o += k.P('M-5,25H5C6,28 6,30 5,33H-5C-6,30 -6,28 -5,25Z', k.mat('wood', 0, 0, 1, 1), k.inked(1));
    // a small bell on the strap
    o += k.S('M-27,4V10', '#a8322a', 1.2);
    o += k.P('M-31,16C-31,10 -23,10 -23,16L-22,18H-32Z', k.mat('gold', 0, 0, 1, 1), k.inked(0.9));
    o += k.C(-27, 19, 1.2, '#4a2a14');
    o += k.rim('M-33,6C-34,20 -32,34 -27,42', 1.4);
    return o;
  },
};
