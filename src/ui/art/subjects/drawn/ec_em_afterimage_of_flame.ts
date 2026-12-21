/** Afterimage of Flame (rite): a curved blade mid-swing, and a burning copy of it a heartbeat behind, striking again. */
import type { SubjectDef } from '../types';

export const subject: SubjectDef = {
  id: 'ec_em_afterimage_of_flame',
  version: 2, // R2-ART-01: marks its main read, which the scene keeps clear of the cost pips
  scale: 1.4,
  top: -44,
  floats: true,
  head: [[-32, -40, 42, 40]],
  draw(k) {
    let o = '';
    const blade = 'M-16,18C-2,4 14,-14 30,-38C24,-18 8,4 -10,24Z';
    // the swing's arc behind both
    o += k.P('M-36,26C-30,-6 -4,-30 32,-40C4,-26 -18,-6 -28,28Z', k.lg([[0, '#ffe08a', 0], [0.6, '#ffb347', 0.45], [1, '#ff6a3a', 0.7]], 1, 0, 0, 1));
    // the afterimage: the same blade, a heartbeat behind, made of flame
    let ghost = k.P(blade, k.lg([[0, '#fff2a0'], [0.5, '#ff9a3a'], [1, '#e0401a']], 0.2, 0, 0.8, 1), k.inked(1.1) + ' opacity=".85"');
    ghost += k.P('M-14,20C0,6 14,-12 26,-32C30,-24 24,-16 20,-14C24,-10 16,-4 12,-4C14,2 6,8 2,8C2,14 -6,18 -8,22Z', '#ffd060', ' opacity=".6"');
    ghost += k.P('M-18,22L-28,32L-24,36L-14,26Z', '#ff8a3a', ' opacity=".7"');
    o += k.g('translate(11 9)', ghost);
    // the blade itself, steel
    o += k.P(blade, k.mat('silver', 0.1, 0, 0.9, 1), k.inked(1.5));
    o += k.S('M-12,20C2,6 16,-12 28,-34', '#ffffff', 0.9, ' opacity=".9"');
    o += k.coreShadow('M-10,24C8,4 22,-16 30,-38C26,-20 12,0 -6,22Z', 0.2);
    // the guard and the wrapped grip
    o += k.E(-14, 21, 7, 3.4, k.mat('gold', 0, 0, 1, 1), k.inked(1.1) + ' transform="rotate(-45 -14 21)"');
    o += k.P('M-17,22L-31,36L-27,40L-13,26Z', k.tones('#a8322a'), k.inked(1.2));
    o += k.S('M-20,26L-16,29M-23,29L-19,32M-26,32L-22,35', '#f0c860', 1);
    o += k.C(-30, 39, 2.4, k.mat('gold', 0, 0, 1, 1), k.inked(0.9));
    // sparks shed by the burning copy (the accent)
    o += k.C(34, -18, 1.6, '#ffd060') + k.C(30, -6, 1.2, '#ff8a3a') + k.C(22, 12, 1.4, '#ffd060') + k.C(38, -30, 1, '#fff2a0');
    return o;
  },
};
