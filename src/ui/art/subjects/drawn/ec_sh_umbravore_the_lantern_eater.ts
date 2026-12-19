/** Umbravore, the Lantern-Eater (Shade, mythic): a hulking shadow with lantern light glowing in its belly, a lantern held to its maw. */
import { f } from '../../svg';
import type { SubjectDef } from '../types';

export const subject: SubjectDef = {
  id: 'ec_sh_umbravore_the_lantern_eater',
  version: 3,
  scale: 1.12,
  top: -50,
  /** the head: horns, eyes and maw (head and shoulders are one); it stays clear of the md cost pips (P9-ART-02) */
  head: [[-31, -50, 30, -4]],
  draw(k) {
    let o = '';
    const shadow = k.lg([[0, '#a885df'], [0.45, '#664d90'], [1, '#3d2b5d']], 0.2, 0, 0.8, 1);
    // horns
    o += k.P('M-18,-28C-24,-36 -30,-44 -30,-50C-24,-46 -16,-40 -12,-32Z', k.mat('bone', 0, 0, 1, 1), k.inked(1.2));
    o += k.P('M16,-30C22,-38 26,-46 26,-50C20,-46 12,-40 8,-34Z', k.mat('bone', 0, 0, 1, 1), k.inked(1.2));
    // the hulking body (head and shoulders in one), feet on the ground
    const body = 'M-30,44C-38,26 -40,2 -30,-14C-22,-28 -10,-36 2,-36C16,-36 28,-26 34,-10C40,8 40,28 34,44Z';
    o += k.P(body, shadow, k.inked());
    // the belly: lanterns it has eaten, still glowing
    o += k.E(4, 22, 18, 16, k.rg([[0, '#ffd08a', 0.95], [0.5, '#ff8a3a', 0.6], [1, '#ff8a3a', 0]]));
    for (const [x, y, s] of [
      [-4, 24, 1],
      [10, 18, 0.8],
      [6, 30, 0.7],
    ] as const) {
      o += k.P(`M${f(x - 3 * s)},${f(y - 4 * s)}H${f(x + 3 * s)}C${f(x + 5 * s)},${f(y - 2 * s)} ${f(x + 5 * s)},${f(y + 2 * s)} ${f(x + 3 * s)},${f(y + 4 * s)}H${f(x - 3 * s)}C${f(x - 5 * s)},${f(y + 2 * s)} ${f(x - 5 * s)},${f(y - 2 * s)} ${f(x - 3 * s)},${f(y - 4 * s)}Z`, '#ffb050', ` stroke="#7a2a10" stroke-width=".6" opacity=".85"`);
    }
    // eyes: three lamps of their own
    o += k.eye(-14, -20, 4.4, { iris: ['#fff6c0', '#ffc040', '#a85010'], glow: '#ffd060', pupil: 'slit' });
    o += k.eye(0, -23, 4.8, { iris: ['#fff6c0', '#ffc040', '#a85010'], glow: '#ffd060', pupil: 'slit' });
    o += k.eye(12, -18, 3, { iris: ['#fff6c0', '#ffc040', '#a85010'], pupil: 'slit' });
    // the maw, open, with jagged teeth
    o += k.P('M-22,-6C-14,4 6,4 14,-6C8,-2 -14,-2 -22,-6Z', '#1a0614', k.inked(1.2));
    o += k.P('M-22,-6C-12,2 6,2 14,-6C6,8 -14,8 -22,-6Z', '#ff9a4a', ' opacity=".5"');
    let teeth = '';
    for (let i = 0; i < 6; i++) {
      const x = -18 + i * 6;
      teeth += `M${f(x)},${f(-5 + Math.abs(i - 2.5) * 0.6)}l2.4,4.6l2.4,-4.6Z`;
    }
    o += k.P(teeth, '#f4eee0', k.inked(0.6));
    // the arm, a lantern held up to the maw
    o += k.limb([[-26, 6], [-40, 0], [-40, -10]], 12, 9, shadow);
    o += k.S('M-44,-14l-2,-4M-40,-15l0,-4.5M-36,-14l2,-4', '#e8e0d0', 1.6);
    o += k.S('M-40,-12V-4', '#3a2a1a', 1);
    o += k.C(-40, 4, 11, '#ffb050', ' opacity=".25"');
    o += k.P('M-46,-2H-34C-31,2 -31,8 -34,11H-46C-49,8 -49,2 -46,-2Z', k.lg([[0, '#fff0b0'], [0.5, '#ff9a3a'], [1, '#c8401a']], 0, 0, 1, 0), k.inked(1));
    o += k.S('M-46,-2H-34M-46,11H-34M-48,3H-32M-48,7H-32', '#7a2a10', 0.8);
    // core shadow side and a cold rim
    o += k.coreShadow('M26,-24C36,-8 38,20 32,44L22,44C28,24 28,0 26,-24Z', 0.35);
    o += k.rim('M-34,-6C-38,8 -37,26 -32,40M-20,-30C-14,-34 -6,-36 2,-36', 1.4);
    o += k.backRim('M30,-18C37,-4 39,20 34,42', 1.4);
    return o;
  },
};
