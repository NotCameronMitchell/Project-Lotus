/** Kilnborn Shaman (Ember): a kiln singer with flame hair, a slip-painted robe and a cupped flame (ported from the art spike, 7.1). */
import { f } from '../../svg';
import type { SubjectDef } from '../types';

export const subject: SubjectDef = {
  id: 'kilnborn_shaman',
  version: 1,
  scale: 1.16,
  top: -62,
  draw(k) {
    let o = '';
    const flame = k.mat('ember', 0.5, 0, 0.5, 1);
    // heat aura
    o += k.E(0, -34, 26, 24, '#ff8a3a', ` opacity=".35" filter="${k.blur(5)}"`);
    // flame hair
    o += k.P(
      'M-11,-29C-19,-38 -15,-52 -8,-57C-8,-50 -4,-48 -2,-53C0,-60 8,-63 13,-60C9,-55 11,-49 15,-49C19,-51 21,-56 26,-54C21,-47 24,-38 17,-30C10,-25 -4,-23 -11,-29Z',
      flame,
      k.inked(1.2),
    );
    o += k.P('M-6,-31C-10,-38 -6,-46 -2,-48C0,-43 4,-44 5,-49C8,-45 12,-44 14,-46C14,-40 14,-34 10,-30C4,-27 -2,-27 -6,-31Z', '#fff2b0', ' opacity=".75"');
    // robe (a kiln-fired vessel body)
    const robe = 'M-6,-20C-6,-16 -14,-14 -18,-10C-22,-4 -18,4 -14,10C-20,20 -28,34 -30,44L30,44C28,34 20,20 14,10C18,4 22,-4 18,-10C14,-14 6,-16 6,-20Z';
    o += k.P(robe, k.lg([[0, '#f2a874'], [0.45, '#c8643a'], [1, '#6a2614']], 0.1, 0, 0.9, 1), k.inked());
    // slip-painted hem bands
    let zig = 'M-27,35';
    for (let x = -27, up = true; x < 27; x += 4.5, up = !up) zig += `L${f(x + 4.5)},${up ? 31 : 35}`;
    o += k.S(zig, '#f8deb2', 1.3) + k.S('M-28.5,38.5H28.5M-25,28H25', '#f8deb2', 0.9, ' opacity=".85"');
    for (let x = -22; x <= 22; x += 7) o += k.C(x, 41.3, 0.9, '#f8deb2');
    // glowing kiln cracks
    const cracks = 'M-12,13l3,5l-2.4,4l3,6M10,17l-2,5l3,3l-1.5,6M-3,24l2,4l-3,3M16,30l-3,4';
    o += k.S(cracks, '#ff8a3a', 3.4, ' opacity=".5"') + k.S(cracks, '#ffe08a', 1);
    // glaze with drips over the shoulders
    o += k.P(
      'M-17.5,-11C-10,-16.5 10,-16.5 17.5,-11L16,-2Q14,4 12.6,-1L11,6Q9,10 7.8,3.6L5,2Q3,12 1,2L-3,4Q-5,9 -7,2L-10,6Q-12,9 -13,0L-16,-2Z',
      k.mat('glaze', 0.2, 0, 0.7, 1),
      k.inked(1),
    );
    o += k.S('M-14,-10C-8,-13.5 -2,-14 3,-14', '#d8fff6', 1.1, ' opacity=".8"');
    // core shadow on the far side of the robe
    o += k.coreShadow('M14,10C20,20 28,34 30,44L18,44C20,32 16,20 12,12Z', 0.3);
    // right arm: hand at the heart
    o += k.P('M17,-10C21,-2 16,5 7,3L7,-0.5C12.5,0.5 13.5,-4 12.5,-9Z', k.lg([[0, '#f0a070'], [1, '#9a4224']]), k.inked(1.1));
    o += k.S('M13.5,-6.5l3.4,-1', '#f0c860', 1.2);
    // left arm raised, a flame cupped in the hand (the kit's flame part)
    o += k.P('M-17,-10C-24,-14 -28,-21 -30,-29L-25.5,-30.5C-23.5,-23 -19.5,-18 -13.5,-14.5Z', k.lg([[0, '#f6b080'], [1, '#a84a28']]), k.inked(1.1));
    o += k.S('M-28.6,-25.8l4.2,-1.4M-28,-23.6l4,-1.4', '#f0c860', 1.1);
    o += k.glowDisc(-29, -37, 7, '#ffb347', 0.55, 2.4);
    o += k.flame(-28.5, -30, 16, 6);
    // neck with gold rings
    o += k.P('M-4,-25H4V-18H-4Z', '#d07a48', k.inked(1));
    o += k.S('M-4.4,-23.2H4.4M-4.4,-21H4.4M-4.4,-18.8H4.4', '#f0c860', 1);
    // head, tilted up, singing
    o += k.E(0, -31.5, 8, 9.3, k.lg([[0, '#ffd0a0'], [0.6, '#e08850'], [1, '#a04a24']], 0.2, 0, 0.8, 1), k.inked(1.3));
    o += k.S('M-5.4,-32.5q2.2,1.7 4.2,0M1.4,-32.5q2.2,1.7 4.2,0', k.ink, 1);
    o += k.S('M-5.6,-32.3l-1,1M5.8,-32.3l1,1', k.ink, 0.7);
    o += k.C(-5, -28.5, 1.8, '#ff7a5a', ' opacity=".4"') + k.C(5, -28.5, 1.8, '#ff7a5a', ' opacity=".4"');
    o += k.E(0, -26, 1.8, 2.3, '#4a1408') + k.E(0, -25.6, 1, 1.3, '#ffb347');
    o += k.P('M0,-41l1.4,2l-1.4,2l-1.4,-2z', '#ffe08a');
    // the song: ember ribbons curling up and away
    o += k.S('M2.5,-26C10,-30 14,-40 22,-38C28,-36 29,-44 36,-49', '#ffe08a', 1.3, ' opacity=".9"');
    o += k.S('M2.5,-25C12,-25 18,-30 26,-27C32,-25 36,-31 42,-31', '#ffb347', 1, ' opacity=".7"');
    for (const [x, y, r] of [
      [22, -38, 1.2],
      [30, -42, 0.9],
      [36, -49, 1.3],
      [26, -27, 1],
      [36, -29.5, 0.8],
      [42, -31, 1.1],
    ] as const) {
      o += k.C(x, y, r * 2.4, '#ffb347', ' opacity=".35"') + k.C(x, y, r, '#fff6c0');
    }
    // rim light
    o += k.rim('M-18.5,-8C-21,-2 -18,4 -15,9M-16,14C-21,22 -27,34 -29,42', 1.3, 0.8);
    o += k.rim('M-7.5,-36C-7.6,-38 -6,-40 -4,-40.5', 1.1, 0.8);
    return o;
  },
};
