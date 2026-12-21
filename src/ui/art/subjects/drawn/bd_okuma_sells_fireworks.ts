/** Okuma Sells Fireworks (Ember Spur): a small bear in a headscarf and apron, a tray of rockets on a strap, a lit sparkler held up. */
import { f } from '../../svg';
import type { SubjectDef } from '../types';

export const subject: SubjectDef = {
  id: 'bd_okuma_sells_fireworks',
  version: 2,
  scale: 1.1,
  top: -54,
  draw(k) {
    let o = '';
    const fur = k.tones('#a8683a', 0.2, 0, 0.8, 1);
    // legs and body
    o += k.P('M-16,28C-18,36 -16,42 -12,44H-2C0,38 -2,32 -4,28ZM4,28C2,32 0,38 2,44H12C16,42 18,36 16,28Z', fur, k.inked(1.3));
    o += k.P('M-18,-8C-26,2 -24,24 -16,32H16C24,24 26,2 18,-8C10,-14 -10,-14 -18,-8Z', fur, k.inked());
    // apron
    o += k.P('M-12,-2C-14,10 -14,22 -12,30H12C14,22 14,10 12,-2Z', k.lg([[0, '#5a7ac8'], [1, '#34488a']]), k.inked(1.1));
    o += k.S('M-10,6H10', '#f0c860', 1, ' opacity=".8"');
    // the tray of rockets at her belly, on a strap
    o += k.S('M-16,-8L-22,14M16,-8L22,14', '#6a3a1a', 1.6);
    o += k.P('M-24,12H24L22,22H-22Z', k.mat('wood', 0, 0, 0, 1), k.inked(1.2));
    const colors = ['#ff6a5a', '#ffd060', '#6ad0ff', '#b48cff', '#7ae08a', '#ff8ac8'];
    for (let i = 0; i < 6; i++) {
      const x = -18 + i * 7.2;
      o += k.P(`M${f(x - 2)},12V2H${f(x + 2)}V12Z`, colors[i], k.inked(0.7));
      o += k.P(`M${f(x - 2)},2L${f(x)},-2L${f(x + 2)},2Z`, '#f4eee0', k.inked(0.6));
    }
    // left arm up with a lit sparkler
    o += k.limb([[-16, -4], [-26, -10], [-30, -24]], 9, 7, fur);
    o += k.C(-30, -25, 4.2, fur, k.inked(1));
    o += k.S('M-30,-28L-34,-44', '#6a6a7a', 1.2);
    let sparks = '';
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const r = i % 2 ? 7 : 11;
      sparks += `M${f(-34 + Math.cos(a) * 2)},${f(-46 + Math.sin(a) * 2)}L${f(-34 + Math.cos(a) * r)},${f(-46 + Math.sin(a) * r)}`;
    }
    o += k.C(-34, -46, 7, '#ffd060', ` opacity=".5" filter="${k.blur(2)}"`);
    o += k.S(sparks, '#fff0a0', 1.1) + k.C(-34, -46, 2.2, '#ffffff');
    // right paw on the tray
    o += k.C(18, 12, 4, fur, k.inked(1));
    // head: round ears, a headscarf, a big friendly muzzle
    o += k.C(-14, -36, 5.4, fur, k.inked(1.2)) + k.C(12, -36, 5.4, fur, k.inked(1.2));
    o += k.C(-14, -36, 2.6, '#e8b890') + k.C(12, -36, 2.6, '#e8b890');
    o += k.C(-1, -24, 14, fur, k.inked(1.4));
    o += k.P('M-15,-28C-14,-40 12,-40 13,-28C6,-32 -8,-32 -15,-28Z', '#c8302a', k.inked(1));
    o += k.S('M-12,-31q2,-1 4,0M-2,-33q2,-1 4,0M6,-31q2,-1 4,0', '#ffffff', 1, ' opacity=".9"');
    o += k.P('M12,-30l6,-4l-1,5l4,2l-6,1Z', '#c8302a', k.inked(0.8));
    o += k.E(-1, -17, 7, 5.4, '#e8c8a0', k.inked(1));
    o += k.E(-1, -19.4, 2.6, 1.8, '#2a1410');
    o += k.S('M-3.6,-15q2.6,2 5.2,0', k.ink, 1);
    o += k.dotEye(-7, -24, 1.7) + k.dotEye(5, -24, 1.7);
    o += k.C(-10, -19, 2, '#ff7a6a', ' opacity=".4"') + k.C(8, -19, 2, '#ff7a6a', ' opacity=".4"');
    o += k.rim('M-23,0C-24,10 -22,20 -18,28M-14,-35C-13,-37 -10,-38 -8,-37', 1.3);
    o += k.backRim('M19,-6C25,4 25,22 17,31M5,30C3,34 2,38 3,43');
    return o;
  },
};
