/** Festival Dart (rite): a lacquered fair dart in flight, red and white fletching behind, its point lit and trailing fire and sparks. */
import type { SubjectDef } from '../types';

export const subject: SubjectDef = {
  id: 'ec_em_festival_dart',
  version: 2, // R2-ART-01: marks its main read, which the scene keeps clear of the cost pips
  scale: 1.4,
  top: -44,
  floats: true,
  head: [[-40, -44, 50, 30]],
  draw(k) {
    let o = '';
    // the spark trail behind it
    o += k.S('M-40,40C-30,30 -24,26 -16,20', '#ffd060', 1.2, ' stroke-dasharray="1.5 3.5" opacity=".9"');
    o += k.C(-36, 30, 1.4, '#ffb347') + k.C(-28, 38, 1.1, '#ffe08a') + k.C(-40, 22, 1, '#ff8a3a');
    // the dart drawn pointing right, then turned up into its flight
    let d = '';
    // fletching: three vanes, red and white
    d += k.P('M-36,0L-46,-11L-30,-11L-22,-1Z', k.lg([[0, '#ffffff'], [0.5, '#ffffff'], [0.5, '#d8302a'], [1, '#a81e1a']], 0, 0, 1, 0), k.inked(1.1));
    d += k.P('M-36,0L-46,11L-30,11L-22,1Z', k.lg([[0, '#d8302a'], [0.5, '#d8302a'], [0.5, '#ffffff'], [1, '#e8dcd0']], 0, 0, 1, 0), k.inked(1.1));
    // the shaft, lacquered, with gold bands
    d += k.P('M-40,-2.6H18L22,0L18,2.6H-40Z', k.mat('lacquer', 0, 0, 0, 1), k.inked(1.3));
    d += k.S('M-14,-2.4V2.4M-10,-2.4V2.4M8,-2.4V2.4', '#f0c860', 1.4);
    d += k.S('M-38,-1.2H16', '#ffb8a0', 0.8, ' opacity=".7"');
    // the iron point
    d += k.P('M20,-4.4L38,0L20,4.4Z', k.mat('silver', 0, 0, 0, 1), k.inked(1.2));
    // the fire at the point, streaming back over it (the accent)
    d += k.g('translate(40 0) rotate(-90)', k.flame(0, 0, 26, 13));
    o += k.g('translate(2 2) rotate(-40)', d);
    return o;
  },
};
