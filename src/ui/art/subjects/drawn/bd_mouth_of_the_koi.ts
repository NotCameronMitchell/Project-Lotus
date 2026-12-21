/** Mouth of the Koi (rite): a white and vermilion koi leaping out of a splash, its round mouth wide open to swallow what falls. */
import { f } from '../../svg';
import type { SubjectDef } from '../types';

export const subject: SubjectDef = {
  id: 'bd_mouth_of_the_koi',
  version: 2, // R2-ART-01: marks its main read, which the scene keeps clear of the cost pips
  scale: 1.35,
  top: -46,
  floats: true,
  head: [[-28, -46, -2, -22]],
  draw(k) {
    let o = '';
    // the splash it leaps from
    o += k.E(6, 38, 26, 6, k.rg([[0, '#e8ffff', 0.9], [0.7, '#8ff0ff', 0.5], [1, '#8ff0ff', 0]]));
    o += k.P('M-14,38C-16,30 -12,26 -10,30C-8,24 -4,24 -4,32M14,38C14,28 20,26 20,32C24,28 28,30 26,38', '#ffffff', k.inked(1) + ' opacity=".9"');
    // the tail fin, flowing
    o += k.P('M8,26C2,34 -6,40 -14,40C-8,34 -4,30 -2,26ZM10,26C16,34 22,40 30,40C24,34 20,28 16,24Z', k.lg([[0, '#ffffff'], [1, '#ffc8a8']], 0, 0, 1, 1), k.inked(1.1));
    o += k.S('M2,28L-8,38M4,28L-2,38M13,27L22,38M15,26L26,38', '#e8846a', 0.7, ' opacity=".7"');
    // the body along its spine, head up and to the left
    const sp = k.spine([[-14, -30], [-6, -14], [4, 2], [9, 16], [10, 26]], 12, 4, 8, 0.9);
    // dorsal fin along the back
    o += k.P('M0,-16C10,-18 16,-10 14,0C12,-4 8,-6 2,-6Z', k.lg([[0, '#ffffff'], [1, '#ffb090']]), k.inked(1));
    o += k.P(sp.outline(), k.lg([[0, '#ffffff'], [0.55, '#f6f0ea'], [1, '#c8b8b8']], 0, 0, 1, 0.6), k.inked(1.7));
    // vermilion patches (the accent)
    const red = k.lg([[0, '#ff8a5a'], [1, '#d8301e']], 0, 0, 1, 1);
    o += k.P('M-18,-30C-14,-36 -6,-34 -4,-28C-6,-22 -12,-22 -16,-24Z', red);
    o += k.P('M-6,-14C0,-18 8,-12 8,-4C4,0 -2,-2 -6,-8Z', red);
    o += k.P('M4,8C10,6 14,12 12,18C8,20 4,16 4,8Z', red);
    // scale rows
    o += k.S('M-4,-4q3,2 6,0M0,4q3,2 6,0M-8,-10q3,2 6,0M3,12q3,2 5,0', '#b8a0a0', 0.7, ' opacity=".7"');
    o += k.coreShadow('M6,-10C10,0 14,12 13,24L10,26C10,14 6,2 2,-6Z', 0.2);
    // the pectoral fin
    o += k.P('M-12,-16C-20,-14 -24,-6 -22,-2C-18,-6 -14,-10 -8,-12Z', k.lg([[0, '#ffffff'], [1, '#ffc8a8']]), k.inked(1));
    // the open mouth at the snout, a round O facing up
    o += `<ellipse cx="-18.6" cy="-39" rx="6.4" ry="3.8" fill="#7a2030" stroke="#ffb8a8" stroke-width="2" transform="rotate(-27 -18.6 -39)"/>`;
    o += `<ellipse cx="-18.6" cy="-39" rx="7.6" ry="5" fill="none"${k.inked(1.1)} transform="rotate(-27 -18.6 -39)"/>`;
    o += k.E(-18.2, -38.4, 3, 1.6, '#3a0e18', ` transform="rotate(-27 -18.2 -38.4)"`);
    // barbels
    o += k.S('M-22,-35C-26,-34 -28,-30 -27,-27M-14,-36C-12,-38 -8,-38 -6,-36', '#e8a888', 1);
    o += k.dotEye(-11, -32, 2.2, '#1a0e14');
    // drops falling from its lip
    o += k.C(-26, -44, 1.4, '#e8ffff', k.inked(0.5)) + k.C(-32, -38, 1, '#ffffff');
    o += k.rim(`M${f(-25)},${f(-30)}C-22,-20 -14,-10 -6,4`, 1.3, 0.7);
    return o;
  },
};
