/** Cinderstorm Revel (rite): a red festival drum on its stand, two burning drumsticks crossed above it, cinders whirling round. */
import type { SubjectDef } from '../types';

export const subject: SubjectDef = {
  id: 'em_cinderstorm_revel',
  version: 2, // R2-ART-01: marks the drum's head, the drawing a step left so it clears the cost pips
  scale: 1.35,
  top: -46,
  floats: true,
  // the drum's hide head (R2-ART-01); the drawing is moved 4 left below, so this is too
  head: [[-31, -14, 0, 36]],
  draw(k) {
    let o = '';
    // cinders whirling round it
    o += k.S('M-36,6C-40,-14 -24,-32 0,-34C20,-35 36,-24 38,-6', '#ffb347', 1.1, ' stroke-dasharray="1.5 4" opacity=".9"');
    o += k.C(-36, -10, 1.6, '#ffd060') + k.C(34, -18, 1.4, '#ff8a3a') + k.C(-26, -28, 1.2, '#ffe08a') + k.C(38, 2, 1.2, '#ffd060') + k.C(-40, 16, 1, '#ff8a3a');
    // the stand: two crossed legs
    o += k.P('M-20,26L-26,44H-21L-14,28ZM20,26L26,44H21L14,28Z', k.mat('wood', 0, 0, 1, 1), k.inked(1.2));
    o += k.P('M-24,36H24V39H-24Z', k.mat('wood', 0, 0, 0, 1), k.inked(1));
    // the drum's barrel (red lacquer), seen a little from the side
    o += k.P('M-18,-10C-8,-14 22,-12 26,-6C30,4 30,22 26,30C20,36 -8,36 -18,32Z', k.mat('lacquer', 0.1, 0, 0.9, 1), k.inked(1.6));
    o += k.coreShadow('M18,-8C26,-4 28,14 26,30L20,32C24,18 22,2 18,-8Z', 0.25);
    // the hide head facing us
    o += k.E(-12, 11, 14, 22, k.rg([[0, '#fffaf0'], [0.65, '#f0e0c0'], [1, '#c8a878']], 0.4, 0.4, 0.7), k.inked(1.6));
    o += k.E(-12, 11, 10, 17, 'none', ' stroke="#b8946a" stroke-width=".8" opacity=".7"');
    // brass studs round the rim
    let studs = '';
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      studs += k.C(-12 + Math.cos(a) * 15.6, 11 + Math.sin(a) * 24, 1.3, '#f0c860', k.inked(0.5));
    }
    o += studs;
    o += k.S('M2,4C10,2 18,2 24,4M2,22C10,22 18,22 24,20', '#f0c860', 1.3);
    // two drumsticks crossed above, their tips burning (the accent)
    o += k.P('M-22,-6L-24,-3L4,-30L6,-33Z', k.mat('wood', 0, 0, 1, 1), k.inked(1.1));
    o += k.P('M14,-4L16,-1L-6,-32L-8,-35Z', k.mat('wood', 0, 0, 1, 1), k.inked(1.1));
    o += k.flame(6, -30, 14, 7) + k.flame(-8, -32, 13, 6.5);
    o += k.rim('M-25,6C-25,-4 -20,-10 -14,-11', 1.3);
    // sit it a little to the left, so the drum's head clears the cost pips on the smallest faces
    return k.g('translate(-4 0)', o);
  },
};
