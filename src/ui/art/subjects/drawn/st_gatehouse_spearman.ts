/** First Greeting (Stone): a gate guard in grey lacquer armour and a wide flat hat, his long spear already reaching out past the gate post behind him. */
import type { SubjectDef } from '../types';
import { SKIN } from '../kit';

export const subject: SubjectDef = {
  id: 'st_gatehouse_spearman',
  version: 1,
  scale: 1.15,
  top: -50,
  draw(k) {
    let o = '';
    const armour = k.lg([[0, '#a8b0c0'], [0.5, '#5a6478'], [1, '#262c3a']], 0.15, 0, 0.85, 1);
    // the gate post behind, on the shade side
    o += k.P('M24,44V-30H32V44Z', k.mat('wood', 0, 0, 1, 0), k.inked(1.3));
    o += k.P('M16,-30L28,-40L42,-30Z', k.mat('stone', 0, 0, 1, 1), k.inked(1.2));
    // legs in a wide stance, and the skirt of plates
    o += k.limb([[-6, 20], [-14, 42]], 8, 7, '#3a3446') + k.limb([[6, 20], [12, 42]], 8, 7, '#3a3446');
    o += k.E(-15, 43, 6, 2.2, '#2a2430', k.inked(1)) + k.E(13, 43, 6, 2.2, '#2a2430', k.inked(1));
    o += k.P('M-16,8H16L20,26H-20Z', armour, k.inked(1.4));
    o += k.S('M-18,14H18M-19,20H19', '#262c3a', 1, ' opacity=".7"');
    o += k.S('M-8,9V25M0,9V25M8,9V25', '#c8423a', 1.1, ' stroke-dasharray="2 2"');
    // the chest plate and shoulder guards
    o += k.P('M-16,-14C-18,-2 -16,6 -14,10H14C16,6 18,-2 16,-14C8,-18 -8,-18 -16,-14Z', armour, k.inked(1.6));
    o += k.S('M-14,-6H14M-14,2H14', '#262c3a', 1, ' opacity=".6"');
    o += k.P('M-24,-14C-22,-18 -14,-18 -12,-14L-14,-4H-26Z', armour, k.inked(1.2)) + k.P('M24,-14C22,-18 14,-18 12,-14L14,-4H26Z', armour, k.inked(1.2));
    o += k.coreShadow('M10,-14C18,-10 18,2 14,10H8C12,2 12,-8 10,-14Z', 0.2);
    // the spear: held across, its blade reaching far out to the light side
    o += k.S('M22,4L-46,-20', k.ink, 3.4) + k.S('M22,4L-46,-20', '#8a5a3a', 2);
    o += k.P('M-44,-19L-56,-25L-45,-22Z', k.mat('silver', 0, 0, 1, 1), k.inked(0.9));
    o += k.S('M-40,-18l-1,6', '#c8423a', 1.6);
    // both hands on the shaft
    o += k.limb([[-14, -10], [-16, -2], [-12, -6]], 7, 5.4, armour, SKIN.tan, 3);
    o += k.limb([[14, -10], [12, 0], [10, 0]], 7, 5.4, armour, SKIN.tan, 3);
    // the head under a wide flat hat, left of centre
    o += k.head(-3, -24, 8.5, SKIN.tan, { eyes: 'open', mouth: 'flat' });
    o += k.S('M-9,-28L-5,-27M3,-28L-1,-27', k.ink, 1.1);
    o += k.P('M-26,-30C-16,-36 10,-36 20,-30C10,-32 -16,-32 -26,-30Z', k.lg([[0, '#6a7488'], [1, '#1a2030']], 0, 0, 0, 1), k.inked(1.3));
    o += k.P('M-10,-33C-8,-40 4,-40 6,-33Z', k.lg([[0, '#6a7488'], [1, '#262c3a']], 0, 0, 0, 1), k.inked(1.1));
    o += k.C(-2, -38, 1.6, '#f0c860');
    o += k.rim('M-17,-12C-18,-2 -16,6 -14,9', 1.2);
    return o;
  },
};
