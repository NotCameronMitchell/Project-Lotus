/** The Gleaner (Shade): a hooded gleaner with nothing but dark and two pale eyes under the hood, a small curved sickle in hand and a sheaf of grey grain on its back. */
import type { SubjectDef } from '../types';

export const subject: SubjectDef = {
  id: 'hollow_reaper',
  version: 2,
  scale: 1.15,
  top: -54,
  draw(k) {
    let o = '';
    const cloak = k.lg([[0, '#8a7a9a'], [0.5, '#3e3250'], [1, '#262032']], 0.15, 0, 0.85, 1);
    // a faint halo of the scene's light behind the cloak
    o += k.halo(0, 4, 34, 54, 0.38);
    // the sheaf on its back, standing up behind the shoulders
    let stalks = '';
    for (let i = 0; i < 7; i++) stalks += `M${6 + i * 2},${-2}L${2 + i * 3.4},${-44 + (i % 2) * 4}`;
    o += k.S(stalks, '#6a6a5a', 1.4);
    for (let i = 0; i < 7; i++) o += k.E(2 + i * 3.4, -46 + (i % 2) * 4, 1.8, 4, '#b8b8a0', k.inked(0.6) + ` transform="rotate(${-10 + i * 4} ${2 + i * 3.4} ${-46 + (i % 2) * 4})"`);
    o += k.S('M6,-12C10,-14 18,-14 22,-12', '#a8322a', 2);
    // the cloak, ragged at the hem
    o += k.robe(-20, 13, 20, cloak, { flare: 0.5, wave: true });
    // the sickle, held low on the light side
    o += k.limb([[-10, -14], [-20, -4], [-24, 6]], 7, 5, cloak, '#3e3250', 3);
    o += k.S('M-24,6L-26,16', k.ink, 3) + k.S('M-24,6L-26,16', '#7a5a3a', 1.6);
    o += k.P('M-25,4C-34,-4 -44,0 -46,10C-42,4 -34,2 -27,8Z', k.mat('silver', 0, 0, 1, 1), k.inked(1));
    // the hood: nothing inside but two pale eyes, left of centre
    o += k.P('M-16,-18C-20,-36 -10,-50 0,-52C12,-50 18,-36 14,-18C6,-22 -8,-22 -16,-18Z', cloak, k.inked(1.6));
    o += k.P('M-10,-22C-12,-34 -4,-42 1,-42C8,-40 10,-32 8,-22C2,-25 -6,-25 -10,-22Z', '#07040c');
    o += k.E(-5, -32, 2.2, 1.4, '#e8f0ff') + k.E(3, -32, 2.2, 1.4, '#e8f0ff');
    o += k.rim('M-15,-20C-19,-34 -10,-48 -1,-51', 1.3);
    o += k.backRim('M2,-51C11,-48 16,-36 14,-20M14,-14C17,0 19,22 19,40');
    return o;
  },
};
