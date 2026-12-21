/** Paid in Advance (Shade): a shadow with lamp-bright eyes, holding out a sealed contract with one hand and a fat purse with the other, its body trailing away into smoke. */
import type { SubjectDef } from '../types';

export const subject: SubjectDef = {
  id: 'pactbound_shadow',
  version: 2,
  scale: 1.15,
  top: -50,
  draw(k) {
    let o = '';
    const shade = k.lg([[0, '#6e5c96'], [0.5, '#2e2448'], [1, '#18122a']], 0.15, 0, 0.85, 1);
    // a halo of the scene's light behind: the shadow stays dark and reads against it
    o += k.halo(-2, -6, 34, 50, 0.36);
    // the smoky body, thinning to wisps at the bottom
    o += k.P('M-16,-24C-24,-10 -22,8 -16,20C-12,28 -18,34 -10,40C-6,34 -2,38 2,42C4,36 10,34 12,40C16,30 10,24 16,16C22,4 22,-12 14,-24C6,-32 -8,-32 -16,-24Z', shade, k.inked(1.6));
    o += k.S('M-12,30C-14,36 -10,40 -12,44M4,36C6,40 2,44 4,46', '#5a4a7a', 1.2, ' opacity=".6"');
    o += k.coreShadow('M10,-22C20,-10 20,8 14,18C12,8 14,-8 10,-22Z', 0.25);
    // the head: a rounded hood shape with two lamp eyes, left of centre
    o += k.P('M-18,-26C-20,-42 -8,-50 0,-50C10,-50 16,-42 14,-26C8,-22 -12,-22 -18,-26Z', shade, k.inked(1.6));
    o += k.glowDisc(-5, -36, 9, '#ffd060', 0.4, 2);
    o += k.E(-10, -36, 3.4, 2.4, '#fff2b0', k.inked(0.7)) + k.E(2, -36, 3.4, 2.4, '#fff2b0', k.inked(0.7));
    o += k.C(-10, -36, 1.2, '#ff9a2a') + k.C(2, -36, 1.2, '#ff9a2a');
    o += k.S('M-8,-28Q-4,-25 0,-28', '#fff2b0', 1, ' opacity=".7"');
    // the contract, held out on the light side, with a red seal
    o += k.limb([[-14, -14], [-24, -12], [-30, -16]], 6.4, 4.4, shade);
    o += k.P('M-46,-28L-30,-30L-28,-4L-44,-2Z', k.lg([[0, '#fffaf0'], [1, '#d8ccb0']], 0, 0, 1, 1), k.inked(1.1));
    o += k.S('M-42,-24L-34,-25M-42,-20L-32,-21M-42,-16L-33,-17', '#6a5a7a', 1, ' stroke-dasharray="1.6 1.4"');
    o += k.P('M-36,-12.4L-32.4,-8L-36,-3.6L-39.6,-8Z', '#c8322a', k.inked(0.8)) + k.C(-36, -8, 1.2, '#ff8a7a');
    // the purse in the other hand
    o += k.limb([[12, -12], [22, -2], [22, 6]], 6.4, 4.4, shade);
    o += k.P('M16,10C12,18 14,26 22,26C30,26 32,18 28,10C26,6 18,6 16,10Z', k.mat('gold', 0.2, 0, 0.8, 1), k.inked(1.2));
    o += k.S('M17,9C20,6 24,6 27,9', '#a8322a', 1.6);
    o += k.C(20, 16, 1.4, '#fff6d0', ' opacity=".8"');
    o += k.rim('M-17,-22C-22,-10 -20,8 -15,18', 1.3);
    o += k.backRim('M2,-49C10,-48 15,-40 14,-28M15,-22C21,-10 21,4 16,15');
    return o;
  },
};
