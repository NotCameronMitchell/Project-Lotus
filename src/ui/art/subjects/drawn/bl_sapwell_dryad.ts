/** Sapwell Dryad (Bloom): a dryad with bark for skin and leaves for hair, a bead of glowing sap held in her cupped hands, vines curling up her robe. */
import type { SubjectDef } from '../types';

export const subject: SubjectDef = {
  id: 'bl_sapwell_dryad',
  version: 1,
  scale: 1.15,
  top: -54,
  draw(k) {
    let o = '';
    const bark = '#a87a54';
    const robe = k.lg([[0, '#b8e89a'], [0.5, '#4f8a4a'], [1, '#1a3a22']], 0.15, 0, 0.85, 1);
    // leafy hair falling behind
    o += k.P('M-16,-30C-26,-14 -22,8 -18,20C-12,12 -10,0 -8,-12Z', k.mat('leaf', 0, 0, 0.6, 1), k.inked(1.2));
    o += k.P('M10,-30C20,-14 18,8 14,20C8,12 6,0 4,-12Z', k.mat('leaf', 0, 0, 0.6, 1), k.inked(1.2));
    // the robe, roots at the hem, a vine winding up
    o += k.robe(-16, 11, 20, robe, { flare: 0.6, wave: true });
    o += k.S('M-14,40C-6,34 -14,24 -4,18C6,12 -2,2 6,-4', '#2a5a2c', 1.6);
    o += k.leaf(-8, 30, -16, 26, 2.6) + k.leaf(-4, 18, 4, 14, 2.6) + k.leaf(4, 2, 12, 0, 2.4);
    o += k.S('M-20,44l-4,0M20,44l5,0M-10,44l-2,1', '#5a3a24', 2);
    // the cupped hands and the bead of sap, glowing
    o += k.limb([[-10, -12], [-12, -2], [-4, 4]], 6.4, 5, robe, bark, 3.2);
    o += k.limb([[10, -12], [10, -2], [2, 4]], 6.4, 5, robe, bark, 3.2);
    o += k.glowDisc(-1, -2, 9, '#ffd060', 0.6, 2.4);
    o += k.P('M-1,-8C2,-4 3,-1 -1,1C-5,-1 -4,-4 -1,-8Z', k.rg([[0, '#fffbe0'], [0.6, '#ffc04a'], [1, '#c8781a']], 0.4, 0.4, 0.6), k.inked(0.8));
    // the head: bark skin with grain lines, leafy crown, left of centre
    o += k.head(-3, -24, 8.5, bark, { eyes: 'closed', mouth: 'smile', blush: false });
    o += k.S('M-9,-28C-8,-24 -9,-20 -8,-17M3,-30C4,-26 3,-22 4,-18', '#5a3a24', 0.6, ' opacity=".6"');
    o += k.leaf(-3, -32, -14, -40, 3.4) + k.leaf(-3, -32, 6, -42, 3.4) + k.leaf(-3, -32, -2, -46, 3);
    o += k.C(-9, -34, 2, '#f38ab4', k.inked(0.6)) + k.C(-9, -34, 0.8, '#ffe08a');
    o += k.rim('M-15,-12C-18,6 -20,26 -20,42', 1.3);
    return o;
  },
};
