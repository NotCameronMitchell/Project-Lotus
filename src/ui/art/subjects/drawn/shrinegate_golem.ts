/** Standing Order (Stone Spur retrofit): a stocky golem whose shoulders carry a gate lintel, moss on its brow, eyes still lit on watch. */
import type { SubjectDef } from '../types';

export const subject: SubjectDef = {
  id: 'shrinegate_golem',
  version: 1,
  scale: 1.1,
  top: -54,
  draw(k) {
    let o = '';
    const stone = k.mat('stone', 0.1, 0, 0.9, 1);
    // legs: two short pillars
    o += k.P('M-20,20V44H-6V20ZM6,20V44H20V20Z', stone, k.inked(1.4));
    o += k.P('M-22,40H-4V44H-22ZM4,40H22V44H4Z', k.mat('stone', 0, 0, 1, 1), k.inked(1.1));
    // body: a stacked block
    o += k.P('M-22,-24H22L24,22H-24Z', stone, k.inked());
    o += k.S('M-23,-2H23M-8,-24V-2M10,-2V22', '#625a54', 1.1, ' opacity=".7"');
    // the lintel across the shoulders, red lacquer with dark caps
    o += k.P('M-44,-34C-30,-30 30,-30 44,-34L42,-26C28,-24 -28,-24 -42,-26Z', k.mat('lacquer', 0, 0, 0, 1), k.inked(1.4));
    o += k.P('M-36,-24H36V-20H-36Z', k.mat('lacquer', 0, 0, 0, 1), k.inked(1.1));
    o += k.P('M-46,-36L-40,-34L-42,-26L-46,-28ZM46,-36L40,-34L42,-26L46,-28Z', '#2a1a1a');
    // arms: stone blocks hanging, fists
    o += k.P('M-32,-20H-22V10H-32Z', stone, k.inked(1.3)) + k.P('M-34,10H-20V18H-34Z', k.mat('stone', 0, 0, 1, 1), k.inked(1.2));
    o += k.P('M22,-20H32V10H22Z', stone, k.inked(1.3)) + k.P('M20,10H34V18H20Z', k.mat('stone', 0, 0, 1, 1), k.inked(1.2));
    // the head: a block set on the lintel, eyes glowing, moss on top
    o += k.P('M-12,-50H12L13,-34H-13Z', stone, k.inked(1.5));
    o += k.P('M-13,-50C-10,-54 -2,-54 2,-52C6,-55 12,-53 13,-50C8,-48 -8,-48 -13,-50Z', k.mat('leaf', 0, 0, 1, 1), k.inked(1));
    o += k.E(-6, -42, 3, 1.8, '#ffe08a', k.inked(0.8)) + k.E(6, -42, 3, 1.8, '#ffe08a', k.inked(0.8));
    o += k.glowDisc(0, -42, 10, '#ffe08a', 0.25, 2);
    o += k.S('M-4,-37H4', k.ink, 1.2);
    // a tied rope with a paper strip, the gate's old blessing
    o += k.S('M-22,-16C-8,-12 8,-12 22,-16', '#e8d8a0', 2.2);
    o += k.P('M-3,-13H3L4,-4L0,-6L-4,-3Z', '#ffffff', k.inked(0.8));
    o += k.coreShadow('M14,-24H22L24,22H16Z', 0.25);
    o += k.rim('M-21,-22L-23,20', 1.3);
    return o;
  },
};
