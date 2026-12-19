/** Sandghost Crab (Tide, a phantom): a pale crab the colour of the beach, tall eyes on stalks and one big claw raised, half see-through, by its burrow in the sand. */
import type { SubjectDef } from '../types';

export const subject: SubjectDef = {
  id: 'ec_ti_sandghost_crab',
  version: 1,
  scale: 1.2,
  top: -30,
  draw(k) {
    let o = '';
    const shell = k.lg([[0, '#fffaf0'], [0.5, '#e8d8b8'], [1, '#a8987a']], 0.2, 0, 0.8, 1);
    // the burrow and sand
    o += k.E(26, 42, 12, 3.4, '#c8b088', k.inked(0.9));
    o += k.E(26, 41.5, 6, 1.8, '#5a4a3a');
    o += k.S('M-40,44C-30,40 -20,42 -10,40', '#e8d8b8', 1.2, ' opacity=".8"');
    for (const [x, y] of [[-34, 40], [-24, 42], [16, 40], [36, 40], [-8, 42]] as const) o += k.C(x, y, 0.8, '#c8b088');
    // the phantom: a faint ghostly copy trailing behind
    o += k.E(8, 18, 20, 11, '#e8f8ff', ' opacity=".25"');
    // the legs, thin and jointed
    let legs = '';
    for (const s of [-1, 1]) for (const i of [0, 1, 2]) {
      const x0 = s * (10 + i * 2);
      const y0 = 22 + i * 2;
      legs += `M${x0},${y0}L${s * (24 + i * 5)},${16 + i * 4}L${s * (30 + i * 4)},${38 + i * 2}`;
    }
    o += k.S(legs, k.ink, 3.6) + k.S(legs, '#e8d8b8', 2);
    // the body
    o += k.P('M-20,22C-22,10 -12,4 0,4C12,4 22,10 20,22C14,28 -14,28 -20,22Z', shell, k.inked(1.6) + ' fill-opacity=".9"');
    o += k.S('M-12,12C-6,9 6,9 12,12', '#c8b088', 0.9);
    o += k.coreShadow('M10,8C18,10 22,18 18,24C12,26 14,16 10,8Z', 0.2);
    // the eyes on tall stalks
    o += k.S('M-6,6L-10,-14M4,6L4,-14', k.ink, 3) + k.S('M-6,6L-10,-14M4,6L4,-14', '#e8d8b8', 1.6);
    o += k.E(-10, -16, 3, 4, '#2a1a2e', k.inked(0.8)) + k.C(-11, -17.4, 1, '#ffffff');
    o += k.E(4, -16, 3, 4, '#2a1a2e', k.inked(0.8)) + k.C(3, -17.4, 1, '#ffffff');
    // the big claw raised on the light side, the small one low
    o += k.limb([[-16, 14], [-26, 4], [-28, -6]], 4, 3.4, shell);
    o += k.P('M-36,-10C-38,-22 -24,-26 -20,-16L-26,-14L-22,-8C-26,-4 -34,-4 -36,-10Z', shell, k.inked(1.3));
    o += k.limb([[16, 16], [24, 12]], 3.4, 3, shell);
    o += k.P('M22,8C28,6 32,10 30,14L26,12L28,16C24,18 20,14 22,8Z', shell, k.inked(1));
    o += k.rim('M-19,18C-18,10 -10,5 0,5', 1.2);
    return o;
  },
};
