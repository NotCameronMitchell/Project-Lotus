/** Pearlseeker Diver (Tide): a diver in white with her hair tied in a cloth, rising out of the water with an open shell and its pearl held high, her wooden float beside her. */
import type { SubjectDef } from '../types';
import { SKIN } from '../kit';

export const subject: SubjectDef = {
  id: 'ti_pearlseeker_diver',
  version: 1,
  scale: 1.15,
  top: -54,
  draw(k) {
    let o = '';
    const white = k.lg([[0, '#ffffff'], [0.5, '#dfe8f0'], [1, '#8a9ab0']], 0.15, 0, 0.85, 1);
    // the float: a wooden tub on a rope
    o += k.P('M14,26C14,18 36,18 36,26L34,34H16Z', k.mat('wood', 0, 0, 1, 1), k.inked(1.3));
    o += k.S('M15,26H35', '#c8944a', 1.4);
    o += k.S('M2,24C8,30 12,26 16,28', '#d8c8a0', 1.2);
    // the diver, waist-deep
    o += k.P('M-16,34C-18,18 -16,0 -8,-6H8C14,0 14,18 12,34Z', white, k.inked(1.7));
    o += k.S('M-8,-6L2,10L8,-6', '#a8b8d0', 1, ' opacity=".8"');
    o += k.coreShadow('M6,-4C14,4 14,20 12,34H6C10,20 10,6 6,-4Z', 0.2);
    // the far arm holding the shell up high
    o += k.limb([[6, -4], [16, -18], [18, -34]], 6.4, 5, white, SKIN.tan, 3);
    o += k.P('M10,-38C10,-48 26,-48 26,-38Z', k.lg([[0, '#f6e6f0'], [1, '#a88aa8']], 0, 0, 0, 1), k.inked(1.2));
    o += k.P('M10,-38C12,-32 24,-32 26,-38Z', k.lg([[0, '#ffe8f2'], [1, '#c8a8c0']], 0, 0, 0, 1), k.inked(1.2));
    o += k.glowDisc(18, -40, 7, '#fff6ff', 0.6, 2);
    o += k.C(18, -39, 3.4, k.rg([[0, '#ffffff'], [0.6, '#f2e6ff'], [1, '#b8a8d8']], 0.35, 0.35, 0.65), k.inked(0.7));
    // the head, left of centre: hair bound in a white cloth
    o += k.head(-4, -16, 9, SKIN.tan, { eyes: 'smile', mouth: 'open' });
    o += k.P('M-13.6,-18C-14,-28 6,-30 5.6,-18C2,-24 -10,-24 -13.6,-18Z', '#1a1420', k.inked(0.9));
    o += k.P('M-14,-22C-8,-26 2,-26 6,-22L5,-19C0,-22 -8,-22 -13,-19Z', '#ffffff', k.inked(0.8));
    o += k.P('M5,-22l6,2l-5,3Z', '#ffffff', k.inked(0.7));
    // the near arm, hand on the water
    o += k.limb([[-12, -2], [-22, 10], [-24, 22]], 6.4, 5, white, SKIN.tan, 3);
    // the water around her waist: a pool with ripple rings
    o += k.P('M-40,32C-40,24 36,24 36,32C36,42 -40,42 -40,32Z', k.lg([[0, '#8ff0ff'], [1, '#1a6a90']], 0, 0, 0, 1), ' opacity=".85"');
    o += k.S('M-40,32C-40,24 36,24 36,32', '#e8ffff', 1.4);
    o += k.E(-2, 32, 26, 4, 'none', ' stroke="#e8ffff" stroke-width=".9" opacity=".7"');
    for (const [x, y, r] of [[-30, 16, 2], [-34, 6, 1.4], [-28, -2, 1], [22, -20, 1.2], [28, -10, 1]] as const) o += k.C(x, y, r, 'none', ' stroke="#c8f8ff" stroke-width=".9"');
    o += k.rim('M-15,20C-16,8 -14,0 -8,-5', 1.3);
    return o;
  },
};
