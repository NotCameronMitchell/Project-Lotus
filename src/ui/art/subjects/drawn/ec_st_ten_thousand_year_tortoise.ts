/** Ten-Thousand-Year Tortoise (Stone): a vast old tortoise with a long white beard, a whole hamlet on its mossy shell: two small houses, a pine and a stream. */
import type { SubjectDef } from '../types';

export const subject: SubjectDef = {
  id: 'ec_st_ten_thousand_year_tortoise',
  version: 1,
  scale: 1.1,
  top: -52,
  draw(k) {
    let o = '';
    const skin = k.tones('#8a9a78');
    // the far legs
    o += k.P('M22,30C24,38 22,44 30,44H40C40,36 36,30 32,28Z', skin, k.inked(1.4));
    // the shell: a high dome of stone plates
    const shell = 'M-30,30C-32,4 -16,-16 6,-16C28,-16 44,2 44,30Z';
    o += k.P(shell, k.lg([[0, '#c8c0a8'], [0.5, '#8a8270'], [1, '#3a362e']], 0.2, 0, 0.8, 1), k.inked(1.8));
    o += k.S('M-18,6L-6,0L8,2L20,0L32,8M-6,0L-4,-14M8,2L12,-15M20,0L26,-11M-22,18L-12,12L4,16L20,14L36,18M-12,12L-6,0M4,16L8,2M20,14L20,0M-12,12L-16,28M4,16L4,30M20,14L24,30', '#4a4438', 1, ' opacity=".7"');
    o += k.P('M-30,30H44V34C30,38 -18,38 -30,34Z', '#6a6252', k.inked(1.3));
    o += k.coreShadow('M30,-6C42,4 46,20 44,30H34C36,16 34,4 30,-6Z', 0.22);
    // moss on top, a stream, a pine and two houses
    o += k.P('M-16,-12C-8,-20 18,-22 30,-10C24,-14 0,-16 -16,-12Z', k.mat('leaf', 0, 0, 0.6, 1), k.inked(1));
    o += k.S('M18,-12C14,-4 22,4 16,14', '#8ff0ff', 1.8, ' opacity=".85"');
    o += k.S('M24,-16V-34', '#5a3a24', 1.8);
    o += k.P('M24,-46L16,-34H32ZM24,-40L14,-26H34ZM24,-34L12,-20H36Z', k.mat('leaf', 0, 0, 0.6, 1), k.inked(1));
    const house = (x: number, y: number, s: number) =>
      k.P(`M${x - 6 * s},${y}V${y - 7 * s}H${x + 6 * s}V${y}Z`, '#f2ecdc', k.inked(0.9)) +
      k.P(`M${x - 9 * s},${y - 6 * s}L${x},${y - 13 * s}L${x + 9 * s},${y - 6 * s}Z`, k.mat('lacquer', 0, 0, 1, 1), k.inked(0.9)) +
      k.P(`M${x - 1.6 * s},${y}V${y - 4 * s}H${x + 1.6 * s}V${y}Z`, '#ffd27a');
    o += house(-4, -15, 1) + house(8, -17, 0.8);
    o += k.S('M-2,-30c-2,-4 2,-6 0,-10', '#e8e2f0', 0.9, ' opacity=".7"');
    // the head and neck, out to the left, with a long white beard
    o += k.P('M-28,20C-36,14 -40,4 -44,-2C-46,-8 -40,-14 -32,-10C-26,-6 -22,6 -16,14Z', skin, k.inked(1.6));
    o += k.E(-38, -6, 9, 7, skin, k.inked(1.5));
    o += k.dotEye(-40, -8, 1.8);
    o += k.S('M-44,-10C-42,-12 -38,-12 -36,-10', '#f2ecdc', 1.2);
    o += k.S('M-46,-3Q-42,0 -38,-2', k.ink, 1);
    o += k.P('M-42,-1C-44,8 -42,18 -36,24C-36,16 -36,8 -34,0Z', '#f6f2ea', k.inked(0.9));
    // the near legs
    o += k.P('M-24,30C-26,38 -30,44 -20,44H-10C-8,38 -10,32 -12,30Z', skin, k.inked(1.4));
    o += k.P('M8,32C8,38 4,44 14,44H22C22,38 20,32 18,32Z', skin, k.inked(1.4));
    o += k.rim('M-29,24C-30,4 -16,-14 4,-15', 1.6);
    return o;
  },
};
