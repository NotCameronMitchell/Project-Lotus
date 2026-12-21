/** Second Moonrise (mythic rite): a full moon with a second, smaller moon rising beside it out of the clouds. */
import type { SubjectDef } from '../types';

export const subject: SubjectDef = {
  id: 'pr_second_moonrise',
  version: 1,
  scale: 1.2,
  top: -44,
  floats: true,
  draw(k) {
    let o = '';
    const moon = k.rg([[0, '#ffffff'], [0.55, '#f4f0dc'], [1, '#b8b0a0']], 0.4, 0.38, 0.62);
    // halo
    o += k.C(-6, -12, 36, k.rg([[0, '#fff8e0', 0.6], [1, '#fff8e0', 0]]));
    // the first moon, full, with craters
    o += k.C(-10, -12, 26, moon, k.inked(1.5));
    o += k.C(-18, -18, 5, '#d8d0bc', ' opacity=".8"') + k.C(-4, -4, 4, '#d8d0bc', ' opacity=".8"') + k.C(-16, 0, 2.6, '#d8d0bc', ' opacity=".8"') + k.C(0, -22, 2.4, '#d8d0bc', ' opacity=".7"');
    // the second moon, rising behind the clouds on the right, with a pale blue cast
    o += k.C(24, 10, 15, k.rg([[0, '#ffffff'], [0.6, '#d8e8ff'], [1, '#8aa0c8']], 0.4, 0.38, 0.62), k.inked(1.3));
    o += k.C(20, 6, 2.6, '#b8c8e8', ' opacity=".8"') + k.C(28, 14, 2, '#b8c8e8', ' opacity=".8"');
    // clouds across the bottom
    o += k.P('M-36,28C-38,20 -28,16 -22,20C-20,12 -8,12 -6,20C-2,14 8,16 8,22C14,16 26,18 26,24C32,22 40,26 36,32H-34C-38,32 -38,30 -36,28Z', k.lg([[0, '#ffffff'], [1, '#c8c8e8']], 0, 0, 0, 1), k.inked(1.3));
    o += k.S('M-26,28C-20,26 -12,26 -6,28M8,28C14,26 22,26 28,28', '#a8a8d0', 0.9, ' opacity=".8"');
    o += k.rim('M-34,-18C-32,-30 -22,-37 -10,-38', 1.5);
    return o;
  },
};
