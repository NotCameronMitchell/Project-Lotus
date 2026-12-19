/** Veil of River Mist (rite): a vermilion arched garden bridge over still water, half lost in banks of drifting mist. */
import type { SubjectDef } from '../types';

export const subject: SubjectDef = {
  id: 'veil_of_river_mist',
  version: 2, // R2-ART-01: marks its main read, which the scene keeps clear of the cost pips
  scale: 1.35,
  top: -34,
  floats: true,
  head: [[-44, -14, 44, 28]],
  draw(k) {
    let o = '';
    const red = k.lg([[0, '#ff9a7a'], [0.5, '#d8402a'], [1, '#8a1e18']], 0, 0, 0, 1);
    // a mist bank behind the bridge
    const bank = (x: number, y: number, w: number, a = 1) =>
      k.P(
        `M${x - w},${y}C${x - w},${y - 5} ${x - w * 0.6},${y - 7} ${x - w * 0.4},${y - 5}C${x - w * 0.3},${y - 10} ${x + w * 0.1},${y - 11} ${x + w * 0.2},${y - 6}C${x + w * 0.4},${y - 9} ${x + w},${y - 7} ${x + w},${y}Z`,
        k.lg([[0, '#ffffff', a], [1, '#c8dcea', a]], 0, 0, 0, 1),
        ` stroke="${k.ink}" stroke-width="1" stroke-opacity=".45"`,
      );
    o += bank(16, 4, 26, 0.85);
    // the water under it
    o += k.E(0, 38, 44, 5, k.rg([[0, '#e8ffff', 0.7], [1, '#8ff0ff', 0]]));
    // the two piers down into the water
    o += k.P('M-36,14H-30V40H-36ZM30,14H36V40H30Z', red, k.inked(1.2));
    // the arched deck, thick
    o += k.P('M-44,20C-24,-8 24,-8 44,20L44,28C24,2 -24,2 -44,28Z', red, k.inked(1.6));
    o += k.S('M-42,21C-22,-5 22,-5 42,21', '#ffc8b0', 1, ' opacity=".85"');
    o += k.coreShadow('M-44,26C-24,0 24,0 44,26L44,28C24,2 -24,2 -44,28Z', 0.3);
    // the railing: a top rail and three posts
    o += k.S('M-40,10C-22,-16 22,-16 40,10', k.ink, 3.6) + k.S('M-40,10C-22,-16 22,-16 40,10', '#e0503a', 2.2);
    o += k.S('M-26,-2V8M0,-10V-1M26,-2V8', k.ink, 2.6) + k.S('M-26,-2V8M0,-10V-1M26,-2V8', '#e0503a', 1.4);
    o += k.C(-40, 10, 2.6, k.mat('gold', 0, 0, 1, 1), k.inked(0.8)) + k.C(40, 10, 2.6, k.mat('gold', 0, 0, 1, 1), k.inked(0.8)) + k.C(0, -11, 2, k.mat('gold', 0, 0, 1, 1), k.inked(0.8));
    // mist banks drifting across the front
    o += bank(-24, 22, 22) + bank(26, 36, 20) + bank(-6, 40, 16, 0.9);
    return o;
  },
};
