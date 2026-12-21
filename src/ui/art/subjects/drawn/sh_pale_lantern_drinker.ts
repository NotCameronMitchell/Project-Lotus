/** Pale Lantern-Drinker (Shade): a small pale creature with big bat ears hugging a paper lantern, sipping its light through a thin reed while the flame shrinks. */
import type { SubjectDef } from '../types';
import { SKIN } from '../kit';

export const subject: SubjectDef = {
  id: 'sh_pale_lantern_drinker',
  version: 2,
  scale: 1.25,
  top: -36,
  draw(k) {
    let o = '';
    const pale = SKIN.ghost;
    // the lantern on the ground, on the shade side, its light dimming
    o += k.glowDisc(16, 22, 12, '#ffd27a', 0.35, 2.4);
    o += k.P('M6,14C4,22 4,32 8,40H24C28,32 28,22 26,14Z', k.rg([[0, '#fff6d0'], [0.6, '#ffd27a'], [1, '#c8783a']], 0.5, 0.55, 0.6), k.inked(1.3));
    o += k.S('M5,22H27M5,30H27', '#b8682a', 0.9, ' opacity=".7"');
    o += k.P('M6,12H26V15H6ZM7,40H25V43H7Z', '#2a1a2a', k.inked(0.8));
    // the creature: a small round body in a dusky wrap, crouched (mid values, so it reads on a night scene)
    o += k.P('M-26,42C-30,28 -24,12 -12,10C0,10 6,24 4,42Z', k.lg([[0, '#9f8dc1'], [0.5, '#605379'], [1, '#39304c']], 0.15, 0, 0.85, 1), k.inked(1.5));
    o += k.coreShadow('M-2,14C4,22 6,32 4,42H-6C-2,32 -2,22 -2,14Z', 0.22);
    o += k.backRim('M-4,12C2,18 5,30 3,41');
    // the arms hugging the lantern
    o += k.limb([[-6, 20], [2, 24], [6, 22]], 5, 4, k.tones(pale), pale, 2.4);
    o += k.limb([[-4, 30], [4, 34], [8, 32]], 5, 4, k.tones(pale), pale, 2.4);
    // the head, left of centre, big ears, a reed to the lantern's top
    o += k.P('M-26,-6L-34,-22L-20,-12ZM-4,-8L2,-24L-10,-12Z', k.tones(pale), k.inked(1.2));
    o += k.P('M-28,-18L-24,-10L-30,-12ZM-2,-20L-4,-11L0,-13Z', '#e8a8c0', ' opacity=".6"');
    o += k.head(-15, -2, 10, pale, { eyes: 'open', eyeColor: '#c83a5a', mouth: 'none', blush: false });
    o += k.P('M-12,5l1.2,3l1,-3Z', '#ffffff', k.inked(0.4));
    o += k.S('M-10,6C0,4 10,6 16,12', '#7a6a4a', 1.2);
    o += k.S('M-6,5.4C2,4.2 10,6.4 14,10.6', '#ffe08a', 0.8, ' opacity=".9"');
    o += k.C(-2, 5, 0.9, '#ffe08a') + k.C(5, 5.6, 0.9, '#ffe08a');
    o += k.rim('M-25,-2C-24,-8 -18,-12 -12,-12', 1.2);
    return o;
  },
};
