/** Sparkseed Festival (rite): a green seed head on its stalk bursting open, flinging out seeds that are half sprout and half spark. */
import type { SubjectDef } from '../types';

export const subject: SubjectDef = {
  id: 'mu_sparkseed_festival',
  version: 2, // R2-ART-01: marks its main read, which the scene keeps clear of the cost pips
  scale: 1.4,
  top: -56,
  floats: true,
  head: [[-14, -28, 14, -2]],
  draw(k) {
    let o = '';
    const cx = 0;
    const cy = -14;
    // the burst: twelve seeds flung out on fine stalks, sparks and sprouts in turn
    o += k.C(cx, cy, 36, k.rg([[0, '#fff2b0', 0.55], [0.6, '#ffd060', 0.15], [1, '#ffd060', 0]]));
    let rays = '';
    let heads = '';
    for (let i = 0; i < 12; i++) {
      const a = -Math.PI / 2 + ((i - 5.5) / 12) * Math.PI * 2 * 0.92;
      const r0 = 9;
      const r1 = 34 + (i % 2 ? 0 : 6);
      const x0 = cx + Math.cos(a) * r0;
      const y0 = cy + Math.sin(a) * r0;
      const x1 = cx + Math.cos(a) * r1;
      const y1 = cy + Math.sin(a) * r1;
      rays += `M${x0.toFixed(1)},${y0.toFixed(1)}L${x1.toFixed(1)},${y1.toFixed(1)}`;
      if (i % 2) {
        // a spark (the accent)
        heads += k.C(x1, y1, 4.2, k.rg([[0, '#ffffff'], [0.35, '#ffe08a'], [0.75, '#ff8a3a'], [1, '#ff6a3a', 0]]));
      } else {
        // a sprouting seed: two tiny leaves
        heads += k.E(x1, y1, 2.6, 3.4, k.tones('#c89a5a'), k.inked(0.7));
        heads += k.P(`M${x1.toFixed(1)},${(y1 - 2).toFixed(1)}c-3,-3 -6,-2 -6,0c2,1 4,1 6,0Zm0,0c3,-3 6,-2 6,0c-2,1 -4,1 -6,0Z`, '#7ad060', k.inked(0.6));
      }
    }
    o += k.S(rays, '#f6e8a8', 1, ' opacity=".9"');
    o += heads;
    // the stalk and its two leaves
    const stalk = 'M0,44C-2,30 2,12 0,-4';
    o += k.S(stalk, k.ink, 3.6) + k.S(stalk, '#6aa84a', 2.2);
    o += k.leaf(0, 34, -18, 24, 5, k.tones('#5fa64a'));
    o += k.leaf(0, 26, 16, 18, 4.4, k.tones('#5fa64a'));
    // the opened pod: curled green valves round a glowing heart
    o += k.P('M-10,-8C-16,-14 -14,-24 -8,-26C-8,-20 -6,-14 0,-10Z', k.tones('#6ab84a'), k.inked(1.1));
    o += k.P('M10,-8C16,-14 14,-24 8,-26C8,-20 6,-14 0,-10Z', k.tones('#6ab84a'), k.inked(1.1));
    o += k.C(0, -14, 7, k.rg([[0, '#ffffff'], [0.4, '#fff2a0'], [1, '#ff9a3a']]), k.inked(1));
    o += k.P('M-8,-6C-6,0 6,0 8,-6C4,-10 -4,-10 -8,-6Z', k.tones('#4f9a3a'), k.inked(1.1));
    return o;
  },
};
