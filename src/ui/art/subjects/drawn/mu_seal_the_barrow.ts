/** Seal the Barrow (rite): a grassy burial mound with a round stone door rolled across its opening, a small white flower opening on top. */
import type { SubjectDef } from '../types';

export const subject: SubjectDef = {
  id: 'mu_seal_the_barrow',
  version: 2, // R2-ART-01: marks its main read, which the scene keeps clear of the cost pips
  scale: 1.3,
  top: -34,
  floats: true,
  head: [[-26, 2, 20, 44]],
  draw(k) {
    let o = '';
    // the mound
    o += k.P('M-44,42C-42,14 -24,-14 0,-16C24,-16 42,12 44,42Z', k.lg([[0, '#a8d888'], [0.5, '#5f9a4a'], [1, '#365e34']], 0.1, 0, 0.9, 1), k.inked(1.7));
    o += k.coreShadow('M22,-10C36,0 42,20 44,42H30C32,24 30,6 22,-10Z', 0.22);
    o += k.S('M-30,10q2,-3 4,0M-22,-2q2,-3 4,0M24,4q2,-3 4,0M32,22q2,-3 4,0M-36,28q2,-3 4,0', '#d8f8a8', 1, ' opacity=".8"');
    // the doorway: a stone-framed arch, dark inside (deep violet, not black)
    o += k.P('M-26,42V18C-26,2 4,2 4,18V42Z', k.mat('stone', 0, 0, 1, 1), k.inked(1.5));
    o += k.P('M-21,42V19C-21,8 -1,8 -1,19V42Z', k.lg([[0, '#4a3a62'], [1, '#2e2440']], 0, 0, 0, 1), k.inked(1));
    // the round stone door, rolled across the opening
    o += k.C(4, 28, 16, k.mat('stone', 0.15, 0, 0.85, 1), k.inked(1.7));
    o += k.C(4, 28, 10.5, 'none', ` stroke="${k.ink}" stroke-width="1" opacity=".45"`);
    o += k.C(4, 28, 3, k.tones('#8a8478'), k.inked(0.9));
    o += k.coreShadow('M14,18C20,26 18,38 8,43C16,36 18,26 14,18Z', 0.25);
    o += k.rim('M-10,24C-10,18 -6,14 0,12.5', 1.3);
    // moss on the door
    o += k.P('M-6,16C-4,13 0,12 2,13C0,15 -3,16 -6,16Z', '#7ab060');
    // the small white flower opening on the top (the garden breathes easier: the accent)
    o += k.S('M2,-16C2,-22 4,-26 6,-28', '#4f8a3a', 1.6);
    o += k.leaf(3, -20, -4, -24, 2.4, k.tones('#6ab84a'));
    const pet = (a: number) => k.E(6 + Math.cos(a) * 3, -30 + Math.sin(a) * 3, 2.6, 1.6, '#ffffff', k.inked(0.6) + ` transform="rotate(${((a * 180) / Math.PI).toFixed(0)} ${(6 + Math.cos(a) * 3).toFixed(1)} ${(-30 + Math.sin(a) * 3).toFixed(1)})"`);
    for (let i = 0; i < 5; i++) o += pet((i * 2 * Math.PI) / 5 - Math.PI / 2);
    o += k.C(6, -30, 1.5, '#ffd84a');
    o += k.rim('M-42,38C-40,14 -24,-12 -2,-15', 1.4);
    return o;
  },
};
