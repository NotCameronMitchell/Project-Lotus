/** Gravemoor Troll (Shade): a hulking hunched troll with mossy shoulders, a long nose and small kind-sad eyes, a lantern swinging from one great hand. */
import type { SubjectDef } from '../types';

export const subject: SubjectDef = {
  id: 'ec_sh_gravemoor_troll',
  version: 1,
  scale: 1.15,
  top: -46,
  draw(k) {
    let o = '';
    const hide = k.tones('#7a8a7a');
    // legs, short and thick
    o += k.P('M-18,24L-20,42H-6L-4,26ZM6,26L8,42H22L18,24Z', hide, k.inked(1.4));
    o += k.E(-13, 43, 9, 2.6, '#4a5a4a', k.inked(1)) + k.E(15, 43, 9, 2.6, '#4a5a4a', k.inked(1));
    // the hunched body, a loincloth
    o += k.P('M-28,-8C-34,8 -28,26 -16,30H18C30,26 34,8 26,-12C18,-28 -18,-26 -28,-8Z', hide, k.inked(1.8));
    o += k.P('M-14,20H14L10,34H-10Z', k.tones('#5a4a3a'), k.inked(1.1));
    o += k.coreShadow('M18,-14C30,-2 30,18 18,28L12,26C22,16 22,-2 18,-14Z', 0.22);
    // moss and a few grave-flowers on the shoulders
    o += k.P('M-28,-8C-24,-22 -8,-28 6,-26C-4,-22 -18,-18 -28,-8Z', k.mat('leaf', 0, 0, 0.6, 1), k.inked(1));
    o += k.P('M6,-26C16,-26 24,-20 26,-12C20,-18 12,-22 6,-26Z', k.mat('leaf', 0, 0, 0.6, 1), k.inked(1));
    o += k.C(-18, -18, 1.8, '#e8e0f8', k.inked(0.5)) + k.C(18, -20, 1.6, '#e8e0f8', k.inked(0.5));
    // the long arms, knuckles low; the lantern in the near hand
    o += k.limb([[22, -6], [32, 10], [30, 26]], 10, 8, hide, '#7a8a7a', 6);
    o += k.limb([[-24, -4], [-34, 8], [-36, 18]], 10, 8, hide, '#7a8a7a', 6);
    o += k.S('M-36,22V28', k.ink, 1.2);
    o += k.glowDisc(-36, 34, 9, '#b8ffd8', 0.5, 2.2);
    o += k.P('M-41,28H-31L-30,40H-42Z', k.rg([[0, '#f0fff6'], [0.6, '#a8f0c8'], [1, '#3a8a5a']]), k.inked(1));
    o += k.P('M-42,26H-30V28H-42Z', k.mat('bronze', 0, 0, 1, 1), k.inked(0.7));
    // the head, low and forward, left of centre: long nose, small eyes, an underbite
    o += k.E(-8, -16, 12, 10, hide, k.inked(1.6));
    o += k.dotEye(-13, -19, 1.8, '#1a2a1a') + k.dotEye(-3, -19, 1.8, '#1a2a1a');
    o += k.S('M-16,-23l4,1M0,-23l-4,1', '#3a4a3a', 1.4);
    o += k.P('M-9,-18C-12,-12 -14,-6 -10,-4C-6,-4 -6,-10 -7,-18Z', k.tones('#8a9a8a'), k.inked(1));
    o += k.S('M-16,-8C-12,-6 -4,-6 0,-8', k.ink, 1.2);
    o += k.P('M-14,-8l1,-3l1.6,3ZM-2,-8l1,-3l1.6,3Z', '#fffaf0', k.inked(0.4));
    o += k.rim('M-29,-6C-33,8 -28,22 -18,29', 1.4);
    return o;
  },
};
