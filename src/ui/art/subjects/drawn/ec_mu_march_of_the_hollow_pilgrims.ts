/** March of the Hollow Pilgrims (rite): two pilgrims in wide straw hats climbing stone steps, staffs in hand, nothing under the hats but two pale lights. */
import type { SubjectDef } from '../types';

export const subject: SubjectDef = {
  id: 'ec_mu_march_of_the_hollow_pilgrims',
  version: 2, // R2-ART-01: the lead pilgrim a step to the left, the back one a step lower and smaller
  scale: 1.4,
  top: -46,
  floats: true,
  // the lead pilgrim's hat and the lights under it (R2-ART-01)
  head: [[-41, -10, 3, 10]],
  draw(k) {
    let o = '';
    // flat stone steps climbing to the right
    const slab = (x0: number, x1: number, y: number) => k.P(`M${x0},${y}C${x0},${y - 2} ${x0 + 2},${y - 3} ${x0 + 4},${y - 3}H${x1 - 4}C${x1 - 2},${y - 3} ${x1},${y - 2} ${x1},${y}V${y + 3}H${x0}Z`, k.mat('stone', 0, 0, 0.4, 1), k.inked(1.2));
    o += slab(-40, 2, 44) + slab(-2, 24, 38) + slab(12, 40, 32);
    const robe = k.lg([[0, '#f0ecf6'], [0.55, '#bab4ca'], [1, '#7e7896']], 0.1, 0, 0.9, 1);
    const hat = k.lg([[0, '#f6e2a8'], [0.5, '#d8b070'], [1, '#8a6a3a']], 0.1, 0, 0.9, 1);
    const pilgrim = (x: number, ground: number, s: number, back: boolean) => {
      const X = (u: number) => (x + u * s).toFixed(1);
      const Y = (v: number) => (ground - v * s).toFixed(1);
      let p = '';
      // the staff, held out on the far side
      const staff = `M${X(12)},${Y(36)}L${X(15)},${Y(0)}`;
      p += k.S(staff, k.ink, 3.2 * s) + k.S(staff, '#c8945a', 1.8 * s);
      // the robe, empty, its hem ragged
      p += k.P(`M${X(-7)},${Y(26)}C${X(-11)},${Y(16)} ${X(-13)},${Y(6)} ${X(-12)},${Y(0)}L${X(-6)},${Y(3)}L${X(-1)},${Y(0)}L${X(4)},${Y(3)}L${X(9)},${Y(0)}C${X(10)},${Y(8)} ${X(9)},${Y(18)} ${X(7)},${Y(26)}Z`, robe, k.inked(1.5));
      p += k.coreShadow(`M${X(3)},${Y(24)}C${X(8)},${Y(16)} ${X(9)},${Y(8)} ${X(9)},${Y(0)}L${X(4)},${Y(3)}C${X(5)},${Y(10)} ${X(5)},${Y(18)} ${X(3)},${Y(24)}Z`, 0.22);
      // the sleeve reaching to the staff
      p += k.limb([[x + 2 * s, ground - 22 * s], [x + 8 * s, ground - 16 * s], [x + 13 * s, ground - 18 * s]], 5.4 * s, 4.2 * s, robe);
      // the dark under the hat (a dusky violet, not black), with two pale lights
      p += k.E(x, ground - 28 * s, 8 * s, 5 * s, '#4a3e66', k.inked(1));
      p += k.C(x - 3 * s, ground - 27.5 * s, 1.3 * s, '#c8fff0') + k.C(x + 3 * s, ground - 27.5 * s, 1.3 * s, '#c8fff0');
      // the wide straw hat
      p += k.P(`M${X(-18)},${Y(29)}L${X(0)},${Y(42)}L${X(18)},${Y(29)}C${X(8)},${Y(31)} ${X(-8)},${Y(31)} ${X(-18)},${Y(29)}Z`, hat, k.inked(1.5));
      p += k.S(`M${X(-11)},${Y(31)}L${X(0)},${Y(40)}M${X(-4)},${Y(30)}L${X(0)},${Y(40)}M${X(5)},${Y(30)}L${X(0)},${Y(40)}M${X(11)},${Y(31)}L${X(0)},${Y(40)}`, '#8a6a3a', 0.7, ' opacity=".7"');
      p += k.rim(`M${X(-10)},${Y(24)}C${X(-12)},${Y(14)} ${X(-13)},${Y(6)} ${X(-12)},${Y(1)}`, 1.2, back ? 0.5 : 0.8);
      return p;
    };
    o += pilgrim(24, 37, 0.84, true);
    o += pilgrim(-19, 41, 1.22, false);
    return o;
  },
};
