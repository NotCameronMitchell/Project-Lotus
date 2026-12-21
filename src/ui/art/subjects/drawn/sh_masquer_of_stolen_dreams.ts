/** Masquer of Stolen Dreams (Shade): a tall figure in a long violet robe and a pale smiling mask, a glass jar of stolen dreams glowing under one arm. */
import type { SubjectDef } from '../types';

export const subject: SubjectDef = {
  id: 'sh_masquer_of_stolen_dreams',
  version: 2,
  scale: 1.15,
  top: -56,
  draw(k) {
    let o = '';
    const robe = k.lg([[0, '#a887d6'], [0.5, '#684999'], [1, '#3f2963']], 0.15, 0, 0.85, 1);
    // the robe, long and narrow, stars along the hem
    o += k.robe(-18, 12, 20, robe, { flare: 0.4, trim: '#f0c860' });
    for (const [x, y] of [[-14, 36], [-4, 38], [8, 35], [15, 38]] as const) o += k.P(`M${x},${y - 2}l.6,1.4l1.4,.6l-1.4,.6l-.6,1.4l-.6,-1.4l-1.4,-.6l1.4,-.6Z`, '#ffe9a8');
    // the jar under the far arm: little dreams glowing inside
    o += k.glowDisc(16, 6, 10, '#c8a8ff', 0.5, 2.4);
    o += k.P('M8,-2H24V2C27,4 27,16 24,18H8C5,16 5,4 8,2Z', k.lg([[0, '#f8f0ff', 0.75], [1, '#a88ad8', 0.55]], 0, 0, 1, 1), k.inked(1.2));
    o += k.P('M7,-5H25V-1H7Z', k.mat('bronze', 0, 0, 1, 1), k.inked(0.8));
    for (const [x, y, r] of [[12, 6, 2], [18, 10, 2.4], [14, 13, 1.6], [20, 4, 1.4]] as const) o += k.C(x, y, r, '#fff6ff', ' opacity=".9"');
    o += k.limb([[10, -14], [24, -6], [20, 10]], 7, 5.4, robe, '#e8e0f0', 3);
    // the near arm, a long finger raised to the lips
    o += k.limb([[-10, -14], [-20, -4], [-10, -16]], 7, 5.4, robe, '#e8e0f0', 3);
    // the hood and the mask, left of centre: a calm white face with a smile, a gold tear line
    o += k.P('M-16,-16C-20,-34 -12,-50 -1,-52C10,-50 16,-36 12,-16C6,-20 -8,-20 -16,-16Z', robe, k.inked(1.4));
    o += k.P('M-11,-36C-12,-44 8,-44 7,-36C7,-28 4,-22 -2,-22C-8,-22 -11,-28 -11,-36Z', k.lg([[0, '#ffffff'], [1, '#c8c0d8']], 0, 0, 1, 1), k.inked(1.2));
    o += k.P('M-8,-36C-7,-38 -4,-38 -3,-36C-4,-37 -7,-37 -8,-36ZM0,-36C1,-38 4,-38 5,-36C4,-37 1,-37 0,-36Z', '#160a2e', k.inked(1));
    o += k.S('M-6,-28Q-2,-24 2,-28', k.ink, 1);
    o += k.S('M3,-34C4,-31 3,-28 4,-25', '#f0c860', 0.9);
    o += k.rim('M-15,-18C-19,-32 -12,-48 -2,-51', 1.3);
    o += k.backRim('M12,-12C16,4 19,24 19,41');
    return o;
  },
};
