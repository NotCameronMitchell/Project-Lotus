/** Restless Revenant (Shade): a gaunt dead warrior in torn armour and a tattered cape, a broken blade in hand, eyes burning pale green, wisps rising off it. */
import type { SubjectDef } from '../types';
import { SKIN } from '../kit';

export const subject: SubjectDef = {
  id: 'sh_restless_revenant',
  version: 2,
  scale: 1.15,
  top: -50,
  draw(k) {
    let o = '';
    const green = '#9affc8';
    const cape = k.lg([[0, '#6a5a7a'], [0.5, '#2e2440'], [1, '#18121f']], 0.15, 0, 0.85, 1);
    const armour = k.lg([[0, '#b4b4c8'], [0.5, '#76768c'], [1, '#3e3e50']], 0.15, 0, 0.85, 1);
    // a faint halo of the scene's light behind, so the dark figure keeps its edge at night
    o += k.halo(0, -2, 34, 50, 0.36);
    // the tattered cape behind
    o += k.P('M-14,-18C-22,0 -24,20 -26,40L-20,34L-16,42L-10,34L-4,40L2,32L8,40L14,32L20,40L24,30C22,12 18,-6 14,-18Z', cape, k.inked(1.4));
    // legs, a hunched stance
    o += k.limb([[-6, 16], [-10, 42]], 7, 6, k.tones('#5a5266')) + k.limb([[6, 16], [10, 42]], 7, 6, k.tones('#4a4256'));
    // the chest plate, cracked
    o += k.P('M-14,-16C-16,-4 -14,10 -12,18H12C14,10 16,-4 14,-16C6,-20 -6,-20 -14,-16Z', armour, k.inked(1.6));
    o += k.S('M-4,-14L0,-6L-3,0L2,8', '#0e0a16', 1.1);
    o += k.S('M-12,6H12', '#1a1a26', 1, ' opacity=".7"');
    // the broken blade, held low on the light side
    o += k.limb([[-12, -12], [-20, -2], [-22, 8]], 6.4, 4.6, armour, SKIN.ash, 3);
    o += k.P('M-23,6L-36,-18L-33,-20L-21,4Z', k.mat('silver', 0, 0, 1, 1), k.inked(1));
    o += k.P('M-36,-18L-38,-22L-34,-22L-33,-20Z', '#6a6e80', k.inked(0.6));
    o += k.P('M-26,8H-18V11H-26Z', k.mat('bronze', 0, 0, 1, 1), k.inked(0.7));
    // the other arm hanging
    o += k.limb([[12, -12], [18, 0], [16, 10]], 6.4, 4.6, armour, SKIN.ash, 3);
    // the head, gaunt, left of centre, in a dented helm
    o += k.head(-2, -26, 8, '#a8b8a8', { eyes: 'glow', eyeColor: green, mouth: 'flat', blush: false });
    o += k.S('M-6,-20l1,2M-2,-20l0,2M2,-20l-1,2', '#3a3446', 0.8);
    o += k.P('M-11,-28C-12,-38 8,-40 8,-28C4,-32 -6,-32 -11,-28Z', armour, k.inked(1.1));
    o += k.P('M-1,-38L2,-46L4,-37Z', armour, k.inked(0.8));
    // wisps rising
    o += k.S('M-14,-40c-3,-4 2,-6 -1,-10M10,-36c3,-4 -1,-7 2,-10M18,-14c3,-3 -1,-6 2,-8', green, 1.2, ' opacity=".6"');
    o += k.rim('M-13,-14C-15,-2 -14,10 -12,17', 1.2);
    o += k.backRim('M15,-16C19,-2 22,14 23,29');
    return o;
  },
};

