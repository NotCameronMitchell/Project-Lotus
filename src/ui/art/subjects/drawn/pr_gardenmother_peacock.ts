/** Gardenmother Peacock (Bloom, mythic): a peacock whose fanned tail is leaves, each with a blossom for its eye. */
import { f } from '../../svg';
import type { SubjectDef } from '../types';

export const subject: SubjectDef = {
  id: 'pr_gardenmother_peacock',
  version: 1,
  scale: 1.08,
  top: -56,
  /** the head, crest and beak included; it stays clear of the md cost pips (P9-ART-02) */
  head: [[-24, -55, -5, -26]],
  draw(k) {
    let o = '';
    const leafFill = k.lg([[0, '#d8f6a8'], [0.5, '#4fae5a'], [1, '#1c5232']], 0, 0, 0.7, 1);
    // the tail fan: leaf feathers radiating from behind the body, each with a blossom eye
    const px = 8;
    const py = 8;
    for (let i = 0; i < 9; i++) {
      const a = Math.PI * (1.08 + (0.84 * i) / 8);
      const len = 50 - Math.abs(i - 4) * 2.2;
      const x1 = px + Math.cos(a) * len;
      const y1 = py + Math.sin(a) * len;
      o += k.leaf(px + Math.cos(a) * 8, py + Math.sin(a) * 8, x1, y1, 7.5, leafFill, '#e8ffc8');
      const ex = px + Math.cos(a) * (len - 10);
      const ey = py + Math.sin(a) * (len - 10);
      let petals = '';
      for (let j = 0; j < 5; j++) {
        const b = (j / 5) * Math.PI * 2 + a;
        petals += k.E(ex + Math.cos(b) * 2.6, ey + Math.sin(b) * 2.6, 2.4, 1.6, '#f6a0c8', ` transform="rotate(${f((b * 180) / Math.PI)} ${f(ex + Math.cos(b) * 2.6)} ${f(ey + Math.sin(b) * 2.6)})"`);
      }
      o += petals + k.C(ex, ey, 1.8, '#ffd84a', k.inked(0.6));
    }
    // legs
    o += k.S('M-8,30L-10,43M0,30L2,43', '#8a6a3a', 2.2) + k.S('M-14,43.5h7M-1,43.5h7', '#8a6a3a', 1.6);
    // body
    const body = 'M-4,-8C10,-10 18,6 16,22C14,34 4,40 -6,40C-17,40 -22,30 -20,18C-18,6 -16,-6 -4,-8Z';
    o += k.P(body, k.lg([[0, '#8af0e0'], [0.5, '#1f9a92'], [1, '#0c3e4a']], 0.2, 0, 0.8, 1), k.inked());
    // folded wing with scale rows
    o += k.P('M2,2C14,4 18,18 14,30C10,36 2,38 -4,36C2,28 4,14 2,2Z', k.lg([[0, '#b8e8a0'], [1, '#3a7a4a']]), k.inked(1.2));
    let sc = '';
    for (let r = 0; r < 4; r++) for (let x = 4 + r; x < 14; x += 4) sc += `M${f(x)},${f(10 + r * 6)}q2,3 4,0`;
    o += k.S(sc, '#e0ffc8', 0.9, ' opacity=".7"');
    // neck and head (left of centre, clear of the cost pips)
    o += k.P('M-14,-4C-18,-12 -20,-22 -16,-30L-8,-30C-10,-22 -8,-12 -4,-4Z', k.lg([[0, '#9ad0ff'], [0.5, '#2a6ad0'], [1, '#13306e']], 0, 0, 1, 0), k.inked(1.3));
    o += k.C(-12, -33, 7, k.rg([[0, '#b8e0ff'], [0.6, '#2a6ad0'], [1, '#13306e']], 0.4, 0.4, 0.6), k.inked(1.3));
    // crest: three stems with buds
    for (const [dx, h] of [
      [-4, 12],
      [0, 14],
      [4, 11],
    ] as const) {
      o += k.S(`M-12,-39L${f(-12 + dx)},${f(-39 - h)}`, '#2a4a8a', 1);
      o += k.C(-12 + dx, -39 - h, 2, '#ffd84a', k.inked(0.6));
    }
    // face: white patch, eye, gold beak
    o += k.P('M-16,-35C-14,-38 -10,-37 -9,-34C-11,-32 -14,-32 -16,-35Z', '#ffffff');
    o += k.dotEye(-12.6, -34.4, 1.7);
    o += k.P('M-18,-32L-24,-30.5L-18,-29Z', k.mat('gold'), k.inked(0.7));
    // core shadow and rim
    o += k.coreShadow('M12,4C17,12 17,26 12,34C8,38 2,40 -4,40C6,32 12,20 12,4Z');
    o += k.rim('M-18,8C-21,18 -20,28 -14,36M-18,-28C-19,-22 -17,-12 -14,-6', 1.3);
    return o;
  },
};
