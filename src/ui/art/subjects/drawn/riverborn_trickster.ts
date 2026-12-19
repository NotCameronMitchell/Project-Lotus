/** Gone Downstream (Tide): a grinning river otter riding a lily pad down the current, a leaf held over its head for a hat and a stolen fish under its arm. */
import type { SubjectDef } from '../types';

export const subject: SubjectDef = {
  id: 'riverborn_trickster',
  version: 1,
  scale: 1.2,
  top: -50,
  draw(k) {
    let o = '';
    const fur = k.tones('#9a6a44');
    const belly = k.lg([[0, '#fff2d8'], [1, '#d8b890']], 0, 0, 1, 1);
    // the current and the pad
    o += k.E(0, 40, 40, 6, k.mat('water', 0, 0, 1, 1), ' opacity=".7"');
    o += k.S('M-38,40C-30,36 -22,44 -14,40M14,42C22,38 30,46 38,42', '#e8ffff', 1.2, ' opacity=".8"');
    o += k.P('M-30,38C-30,30 30,30 30,38C30,44 -30,44 -30,38ZM0,36L6,30L-2,30Z', k.mat('leaf', 0, 0, 0.6, 1), k.inked(1.4));
    // the tail, curling behind
    o += k.P('M10,30C22,30 30,24 30,14C26,20 20,24 10,24Z', fur, k.inked(1.3));
    // the body, standing up
    o += k.P('M-16,34C-20,16 -16,-6 -6,-12C6,-14 14,-4 14,10C14,22 10,32 8,34Z', fur, k.inked(1.7));
    o += k.P('M-10,32C-12,18 -10,2 -4,-4C4,-4 8,8 6,20C6,26 4,30 2,32Z', belly);
    o += k.coreShadow('M6,-8C14,0 16,16 10,32H6C10,18 10,4 6,-8Z', 0.22);
    // feet on the pad
    o += k.E(-12, 34, 6, 3, fur, k.inked(1)) + k.E(6, 34, 6, 3, fur, k.inked(1));
    // the fish, tucked under the far arm
    o += k.P('M4,8C10,2 22,2 26,8C22,14 10,14 4,8ZM26,8L32,3L32,13Z', k.mat('silver', 0, 0, 1, 1), k.inked(1.1));
    o += k.C(8, 7, 1.1, k.ink);
    o += k.limb([[10, -2], [14, 6], [10, 12]], 6, 5, fur, '#7a4a2a', 3);
    // the head, left of centre
    o += k.E(-6, -22, 13, 11.5, fur, k.inked(1.6));
    o += k.E(-9, -17, 8, 5.5, belly);
    o += k.C(-16, -31, 3.4, fur, k.inked(1)) + k.C(4, -31, 3.4, fur, k.inked(1));
    o += k.dotEye(-12, -24, 2) + k.dotEye(-2, -24, 2);
    o += k.E(-7, -19, 2.4, 1.6, '#2a1a1a');
    o += k.S('M-11,-15Q-7,-11 -3,-15', k.ink, 1.1);
    o += k.S('M-12,-18l-9,-1M-12,-16l-8,2M-2,-18l9,-1M-2,-16l8,2', '#fff2d8', 0.6);
    // the near arm holding a big leaf over the head for a hat
    o += k.limb([[-14, -6], [-22, -18], [-20, -32]], 6, 5, fur, '#7a4a2a', 3);
    o += k.P('M-34,-36C-26,-48 0,-50 14,-38C2,-42 -20,-42 -34,-36Z', k.mat('leaf', 0, 0, 0.6, 1), k.inked(1.3));
    o += k.S('M-20,-32L-12,-44', '#2a5a2c', 1.2);
    o += k.rim('M-17,30C-20,14 -18,-2 -12,-10', 1.4);
    return o;
  },
};
