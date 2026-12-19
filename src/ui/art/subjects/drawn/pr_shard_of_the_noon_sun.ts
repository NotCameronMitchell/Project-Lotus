/** Shard of the Noon Sun (mythic talisman): a long golden crystal blazing with sunlight, floating over a small stone cradle. */
import { f } from '../../svg';
import type { SubjectDef } from '../types';

export const subject: SubjectDef = {
  id: 'pr_shard_of_the_noon_sun',
  version: 1,
  scale: 1.25,
  top: -50,
  draw(k) {
    let o = '';
    // the stone cradle
    o += k.P('M-18,44L-14,34H14L18,44Z', k.mat('stone', 0, 0, 1, 1), k.inked(1.3));
    o += k.P('M-12,34C-12,28 -6,26 0,26C6,26 12,28 12,34Z', k.mat('stone', 0, 0, 1, 1), k.inked(1.2));
    // rays behind the shard
    let rays = '';
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 + 0.13;
      const r0 = 18;
      const r1 = i % 2 ? 40 : 32;
      rays += `M${f(Math.cos(a - 0.08) * r0)},${f(-8 + Math.sin(a - 0.08) * r0)}L${f(Math.cos(a) * r1)},${f(-8 + Math.sin(a) * r1)}L${f(Math.cos(a + 0.08) * r0)},${f(-8 + Math.sin(a + 0.08) * r0)}Z`;
    }
    o += k.P(rays, '#ffe08a', ' opacity=".55"');
    o += k.C(0, -8, 26, k.rg([[0, '#ffffff', 0.9], [0.4, '#ffe08a', 0.6], [1, '#ffb040', 0]]));
    // the shard: an elongated hexagonal crystal, tilted
    const shard = 'M-2,-48L10,-34L8,14L-2,24L-12,12L-10,-34Z';
    o += k.P(shard, k.lg([[0, '#fffbe0'], [0.5, '#ffd040'], [1, '#c87a10']], 0, 0, 1, 0.3), k.inked(1.6));
    o += k.P('M-2,-48L-10,-34L-12,12L-2,24L-3,-30Z', '#ffffff', ' opacity=".35"');
    o += k.P('M-2,-48L10,-34L8,14L-2,24L-1,-30Z', '#a85a10', ' opacity=".25"');
    o += k.S('M-2,-48L-2,24', '#fff8d0', 0.8, ' opacity=".7"');
    // a sun at its heart
    o += k.C(-2, -10, 5.4, k.rg([[0, '#ffffff'], [0.5, '#fff0a0'], [1, '#ffb020']]));
    o += k.C(-6, -36, 1.5, '#ffffff');
    // floating sparks under it
    o += k.S('M-2,26v3M-6,28l-1,2M2,28l1,2', '#ffe08a', 1, ' opacity=".8"');
    return o;
  },
};
