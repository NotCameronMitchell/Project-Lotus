/** Lanternfair Juggler (Ember Spur retrofit): a festival juggler in a patched coat, torches wheeling overhead, one coming down wrong. */
import { f } from '../../svg';
import type { SubjectDef } from '../types';
import { SKIN } from '../kit';

export const subject: SubjectDef = {
  id: 'ec_em_lanternfair_juggler',
  version: 1,
  scale: 1.1,
  top: -60,
  draw(k) {
    let o = '';
    const coat = k.lg([[0, '#ffb07a'], [0.5, '#d0503a'], [1, '#5a1a14']], 0.15, 0, 0.85, 1);
    // legs, mid-step
    o += k.limb([[-6, 14], [-10, 30], [-14, 42]], 8, 6, k.tones('#3a3a5a'));
    o += k.limb([[6, 14], [10, 28], [12, 42]], 8, 6, k.tones('#3a3a5a'));
    o += k.P('M-20,41H-8V44H-20ZM8,41H18V44H8Z', '#2a1a10');
    // the coat with diamond patches
    o += k.robe(-16, 13, 15, coat, { hem: 20, flare: 0.5 });
    o += k.P('M-8,-6l3,4l-3,4l-3,-4ZM6,2l3,4l-3,4l-3,-4Z', '#ffd060', k.inked(0.6));
    o += k.S('M-14,12H14', '#ffd060', 1.6);
    // arms up and out
    o += k.limb([[-11, -12], [-22, -16], [-26, -28]], 7, 5.5, coat, SKIN.warm, 3.2);
    o += k.limb([[11, -12], [22, -14], [26, -26]], 7, 5.5, coat, SKIN.warm, 3.2);
    // head with a pointed festival hat
    o += k.head(0, -26, 9, SKIN.warm, { eyes: 'smile', mouth: 'open' });
    o += k.P('M-9,-30C-6,-34 6,-34 9,-30L4,-48L-2,-46Z', k.lg([[0, '#6ad0c0'], [1, '#1a5a54']]), k.inked(1.1));
    o += k.C(4, -49, 2.4, '#ffd060', k.inked(0.6));
    // torches wheeling overhead: four in an arc, one tumbling off to the side
    const torch = (x: number, y: number, a: number) => {
      const dx = Math.cos(a) * 8;
      const dy = Math.sin(a) * 8;
      const hx = x + dx * 0.6;
      const hy = y + dy * 0.6;
      let t = k.S(`M${f(x - dx)},${f(y - dy)}L${f(hx)},${f(hy)}`, k.ink, 3.6) + k.S(`M${f(x - dx)},${f(y - dy)}L${f(hx)},${f(hy)}`, '#a8683a', 2);
      t += k.S(`M${f(hx - dx * 0.15)},${f(hy - dy * 0.15)}L${f(hx)},${f(hy)}`, '#f0c860', 2.4);
      t += k.flame(hx, hy + 1, 10, 4.4);
      return t;
    };
    o += k.S('M-26,-32C-24,-50 -8,-60 4,-60C16,-60 28,-50 28,-32', '#ffe08a', 0.9, ' stroke-dasharray="2 3" opacity=".7"');
    o += torch(-26, -42, -2.3) + torch(-10, -54, -1.9) + torch(10, -54, -1.2) + torch(26, -42, -0.8);
    o += torch(40, -14, 0.5);
    o += k.rim('M-13,-8C-14,2 -15,10 -15,18', 1.2);
    return o;
  },
};
