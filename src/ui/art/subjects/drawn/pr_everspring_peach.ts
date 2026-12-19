/** Everspring Peach (mythic talisman): a ripe peach on a jade leaf dish, a twig with two leaves and a blossom still open. */
import type { SubjectDef } from '../types';

export const subject: SubjectDef = {
  id: 'pr_everspring_peach',
  version: 1,
  scale: 1.3,
  top: -40,
  draw(k) {
    let o = '';
    // the leaf-shaped jade dish
    o += k.P('M-36,40C-24,30 24,30 36,40C28,46 -28,46 -36,40Z', k.mat('jade', 0, 0, 1, 1), k.inked(1.3));
    o += k.S('M-26,40C-10,36 10,36 26,40', '#d8fff0', 0.9, ' opacity=".7"');
    // a soft glow of life
    o += k.E(0, 6, 30, 30, k.rg([[0, '#fff0c0', 0.7], [1, '#ffd0a0', 0]]));
    // the peach: round, with a cleft, blushing from gold to rose
    const skin = k.rg([[0, '#fff4c8'], [0.35, '#ffc890'], [0.75, '#f07a7a'], [1, '#b8384a']], 0.38, 0.3, 0.75);
    o += k.P('M2,-22C18,-24 30,-10 28,8C26,26 12,36 0,36C-14,36 -28,26 -28,8C-28,-10 -16,-24 -2,-20C-1,-21 1,-22 2,-22Z', skin, k.inked());
    o += k.S('M1,-20C8,-6 8,16 2,34', '#b8384a', 1.4, ' opacity=".55"');
    o += k.E(-14, -4, 6, 9, '#ffffff', ' opacity=".35"');
    o += k.C(-16, -8, 2.2, '#ffffff', ' opacity=".6"');
    // the twig, two leaves and a blossom
    o += k.S('M0,-21C2,-28 6,-32 10,-34', '#6a3a22', 2.4);
    o += k.leaf(4, -27, 24, -38, 9);
    o += k.leaf(6, -28, -12, -38, 8);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 - Math.PI / 2;
      o += k.C(12 + Math.cos(a) * 3.4, -36 + Math.sin(a) * 3.4, 2.8, '#ffd8e6', k.inked(0.5));
    }
    o += k.C(12, -36, 1.6, '#ffd060');
    o += k.coreShadow('M18,-14C28,-2 28,20 12,32C18,20 20,2 18,-14Z', 0.2);
    o += k.rim('M-26,0C-26,-10 -18,-20 -6,-21', 1.3);
    return o;
  },
};
