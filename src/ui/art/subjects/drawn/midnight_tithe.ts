/** Midnight Tithe (rite): a pale crescent moon with a string of old square-holed coins hung from its horn on a red cord, paid at the twelfth bell. */
import type { SubjectDef } from '../types';

export const subject: SubjectDef = {
  id: 'midnight_tithe',
  version: 2, // R2-ART-01: marks its main read, which the scene keeps clear of the cost pips
  scale: 1.35,
  top: -46,
  floats: true,
  head: [[-36, -44, 6, 28], [5, -21, 19, 35]],
  draw(k) {
    let o = '';
    // the moon's glow
    o += k.C(-8, -14, 34, k.rg([[0, '#fff8e0', 0.5], [0.6, '#e8e0ff', 0.18], [1, '#e8e0ff', 0]]));
    // the crescent, opening to the right
    o += k.P('M-4,-44C-26,-40 -38,-20 -34,0C-30,18 -14,28 4,26C-12,20 -20,4 -18,-12C-16,-28 -8,-40 -4,-44Z', k.rg([[0, '#ffffff'], [0.55, '#f4f0dc'], [1, '#c8c0a8']], 0.3, 0.4, 0.8), k.inked(1.5));
    o += k.C(-28, -14, 2.6, '#d8d0bc', ' opacity=".8"') + k.C(-24, 6, 2, '#d8d0bc', ' opacity=".8"') + k.C(-30, -2, 1.4, '#d8d0bc', ' opacity=".7"');
    o += k.rim('M-30,-24C-34,-14 -34,-2 -30,8', 1.4);
    // the red cord from the moon's upper horn (the accent)
    o += k.S('M-4,-42C4,-36 10,-30 12,-22V30', '#d8302a', 1.6);
    // the coins strung on it, each with its square hole
    const coin = (y: number) =>
      k.C(12, y, 6.4, k.mat('bronze', 0, 0, 1, 1), k.inked(1.2)) +
      k.C(12, y, 4.6, 'none', ` stroke="#7a4a1e" stroke-width=".8" opacity=".7"`) +
      k.P(`M10,${y - 2}H14V${y + 2}H10Z`, '#3a1e10') +
      k.S(`M12,${y - 2}V${y + 2}`, '#d8302a', 1.4);
    o += coin(-14) + coin(0) + coin(14) + coin(28);
    o += k.S('M10,34L8,42M12,35V43M14,34L16,42', '#d8302a', 1.2);
    // stars
    o += k.C(30, -36, 1.3, '#ffffff') + k.C(34, -12, 1, '#ffffff') + k.C(26, 12, 1.1, '#ffffff');
    return o;
  },
};
