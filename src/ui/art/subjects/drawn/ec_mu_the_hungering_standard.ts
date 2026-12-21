/** The Hungering Standard (talisman): a ragged dark banner under a bronze finial shaped like open jaws, its cloth marked with a gold ring of teeth. */
import type { SubjectDef } from '../types';

export const subject: SubjectDef = {
  id: 'ec_mu_the_hungering_standard',
  version: 1,
  scale: 1.15,
  top: -56,
  draw(k) {
    let o = '';
    const pole = k.lg([[0, '#6a5a52'], [1, '#2a201c']], 0, 0, 1, 0);
    // the pole in a stone foot
    o += k.P('M-2.6,-40H2.6V38H-2.6Z', pole, k.inked(1.1));
    o += k.P('M-14,44L-10,34H10L14,44Z', k.mat('stone', 0, 0, 1, 1), k.inked(1.3));
    // the crossbar
    o += k.P('M-28,-38H28V-34H-28Z', k.mat('bronze', 0, 0, 0, 1), k.inked(1.1));
    o += k.C(-28, -36, 2.6, k.mat('bronze', 0, 0, 1, 1), k.inked(0.8)) + k.C(28, -36, 2.6, k.mat('bronze', 0, 0, 1, 1), k.inked(0.8));
    // the cloth, torn at the hem
    const cloth = k.lg([[0, '#5a4a6a'], [0.5, '#2a2036'], [1, '#0e0a16']], 0, 0, 1, 1);
    o += k.P('M-26,-34H26L24,6L19,12L16,4L10,18L5,8L0,22L-5,10L-10,20L-14,6L-19,14L-24,4Z', cloth, k.inked(1.5));
    o += k.S('M-20,-30V0M20,-30V2', '#6a5a7a', 0.8, ' opacity=".6"');
    // the emblem: a gold ring of teeth around a hollow
    o += k.C(0, -14, 11, '#0a0610', ' stroke="#f0c860" stroke-width="2"');
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      const x0 = Math.cos(a) * 10;
      const y0 = -14 + Math.sin(a) * 10;
      const x1 = Math.cos(a) * 5.4;
      const y1 = -14 + Math.sin(a) * 5.4;
      const ax = Math.cos(a + 0.28) * 10;
      const ay = -14 + Math.sin(a + 0.28) * 10;
      o += k.P(`M${x0.toFixed(2)},${y0.toFixed(2)}L${x1.toFixed(2)},${y1.toFixed(2)}L${ax.toFixed(2)},${ay.toFixed(2)}Z`, '#fff2b0');
    }
    // the finial: bronze jaws, open to the sky
    const br = k.mat('bronze', 0, 0, 1, 1);
    o += k.P('M-3,-40C-10,-44 -14,-50 -12,-56C-8,-52 -6,-50 -2,-49Z', br, k.inked(1));
    o += k.P('M3,-40C10,-44 14,-50 12,-56C8,-52 6,-50 2,-49Z', br, k.inked(1));
    o += k.P('M-10,-52l2,-2l0.6,3ZM-7,-50l2,-1.6l0.2,2.6ZM10,-52l-2,-2l-0.6,3ZM7,-50l-2,-1.6l-0.2,2.6Z', '#fffaf0');
    o += k.C(0, -42, 3, br, k.inked(0.8));
    o += k.rim('M-26,-32V2', 1.1, 0.6);
    return o;
  },
};
