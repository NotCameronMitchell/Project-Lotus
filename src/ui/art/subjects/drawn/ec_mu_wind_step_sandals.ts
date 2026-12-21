/** Wind-Step Sandals (talisman): a pair of woven straw sandals with red cords, a white feather tucked in each heel loop, and the wind curling up off them. */
import type { SubjectDef } from '../types';
import type { Kit } from '../types';

/** One sandal lying on the table, toe to the right, centred on (x, y). */
function sandal(k: Kit, x: number, y: number, straw: string): string {
  let o = '';
  o += k.E(x + 1, y + 2.2, 26, 8, '#7a5a26', k.inked(1.3));
  o += k.P(`M${x - 26},${y}C${x - 26},${y - 9} ${x + 16},${y - 10} ${x + 26},${y - 2}C${x + 28},${y + 4} ${x + 16},${y + 8} ${x},${y + 8}C${x - 18},${y + 8} ${x - 26},${y + 6} ${x - 26},${y}Z`, straw, k.inked(1.5));
  let weave = '';
  for (let i = -20; i <= 20; i += 5) weave += `M${x + i},${y - 6.4}Q${x + i - 1.4},${y} ${x + i},${y + 6.4}`;
  o += k.S(weave, '#a8823a', 0.8);
  // the cords: a toe post, two sides back to the heel loop
  o += k.S(`M${x + 16},${y - 1}C${x + 10},${y - 11} ${x},${y - 11} ${x - 6},${y - 6}M${x + 16},${y - 1}C${x + 10},${y + 3} ${x},${y + 6} ${x - 6},${y + 5}`, k.ink, 3.6);
  o += k.S(`M${x + 16},${y - 1}C${x + 10},${y - 11} ${x},${y - 11} ${x - 6},${y - 6}M${x + 16},${y - 1}C${x + 10},${y + 3} ${x},${y + 6} ${x - 6},${y + 5}`, '#c8423a', 2.2);
  o += k.S(`M${x - 6},${y - 6}C${x - 16},${y - 16} ${x - 24},${y - 8} ${x - 18},${y + 2}L${x - 6},${y + 5}`, k.ink, 3.2);
  o += k.S(`M${x - 6},${y - 6}C${x - 16},${y - 16} ${x - 24},${y - 8} ${x - 18},${y + 2}L${x - 6},${y + 5}`, '#a8322a', 1.8);
  o += k.C(x + 16, y - 1, 2, '#e05a46', k.inked(0.6));
  // a white feather in the heel loop
  o += k.P(`M${x - 16},${y - 8}C${x - 26},${y - 16} ${x - 30},${y - 26} ${x - 28},${y - 34}C${x - 20},${y - 26} ${x - 14},${y - 18} ${x - 16},${y - 8}Z`, '#ffffff', k.inked(0.9));
  o += k.S(`M${x - 16},${y - 8}C${x - 22},${y - 16} ${x - 26},${y - 24} ${x - 28},${y - 34}`, '#b8c0d8', 0.7);
  return o;
}

export const subject: SubjectDef = {
  id: 'ec_mu_wind_step_sandals',
  version: 1,
  scale: 1.2,
  top: -36,
  draw(k) {
    let o = '';
    const straw = k.lg([[0, '#f6e2a8'], [0.5, '#d8b870'], [1, '#8a6a2a']], 0.2, 0, 0.8, 1);
    o += sandal(k, 10, 22, straw);
    o += sandal(k, -4, 34, straw);
    // the wind: three curls rising off them
    const wind = '#e8f8ff';
    o += k.S('M6,10C0,-4 20,-8 14,-18C10,-24 2,-20 6,-14', wind, 2.2, ' opacity=".9"');
    o += k.S('M20,8C24,-6 8,-14 18,-26C22,-30 28,-26 24,-22', wind, 1.8, ' opacity=".75"');
    o += k.S('M-6,-6C-12,-14 -4,-22 2,-20', wind, 1.4, ' opacity=".6"');
    o += k.leaf(30, -28, 38, -34, 2.4);
    return o;
  },
};
