/** Someone Brought Matches (Ember): a tiny red imp with stubby horns and a huge grin, waving a bundle of lit matches over its head. */
import type { SubjectDef } from '../types';

export const subject: SubjectDef = {
  id: 'sparkcaller_imp',
  version: 1,
  scale: 1.25,
  top: -40,
  draw(k) {
    let o = '';
    const red = k.tones('#e0503a');
    // legs and a little tail
    o += k.S('M10,30C20,32 24,24 28,26l3,-3l-1,5Z', k.ink, 3.2) + k.S('M10,30C20,32 24,24 28,26', '#e0503a', 1.8);
    o += k.limb([[-6, 28], [-8, 42]], 6, 5, red) + k.limb([[6, 28], [8, 42]], 6, 5, red);
    o += k.E(-9, 43, 4.4, 2, '#7a1a14', k.inked(0.9)) + k.E(9, 43, 4.4, 2, '#7a1a14', k.inked(0.9));
    // the round body
    o += k.E(0, 20, 14, 13, red, k.inked(1.6));
    o += k.E(-2, 22, 8, 7, '#ffb08a', ' opacity=".5"');
    // the far arm on its hip
    o += k.limb([[10, 14], [18, 20], [12, 24]], 5, 4, red);
    // the big head, left of centre: horns and a huge grin
    o += k.P('M-16,-8L-20,-22L-10,-14ZM8,-14L14,-24L14,-10Z', k.mat('bone', 0, 0, 1, 1), k.inked(1));
    o += k.E(-2, -2, 15, 13, red, k.inked(1.6));
    o += k.eye(-8, -5, 3.4, { iris: ['#fff6c0', '#ffd040', '#a86a1a'] }) + k.eye(4, -5, 3.4, { iris: ['#fff6c0', '#ffd040', '#a86a1a'] });
    o += k.P('M-12,2Q-2,14 8,2Q-2,6 -12,2Z', '#5a141c', k.inked(1));
    o += k.P('M-10,2.6l2,3l1.6,-2.4l2,3l1.6,-3l2,3l1.6,-3l2,2.4l1,-3Q-2,5 -10,2.6Z', '#ffffff');
    // the near arm waving the matches
    o += k.limb([[-10, 12], [-20, 4], [-22, -12]], 5, 4, red);
    let sticks = '';
    for (const a of [-0.5, -0.2, 0.1, 0.4]) sticks += `M-22,-10L${-22 + Math.sin(a) * 18},${-10 - Math.cos(a) * 18}`;
    o += k.S(sticks, '#5a3a24', 2.6) + k.S(sticks, '#e8c898', 1.4);
    for (const a of [-0.5, -0.2, 0.1, 0.4]) o += k.flame(-22 + Math.sin(a) * 20, -10 - Math.cos(a) * 18, 9, 4);
    o += k.C(-22, -11, 2.6, k.tones('#e0503a'), k.inked(0.9));
    o += k.C(-36, -38, 1.2, '#ffe08a') + k.C(-8, -40, 1, '#ffe08a') + k.C(-30, -44, 0.8, '#ffb040');
    o += k.rim('M-15,-8C-14,-12 -8,-15 0,-15', 1.3);
    return o;
  },
};
