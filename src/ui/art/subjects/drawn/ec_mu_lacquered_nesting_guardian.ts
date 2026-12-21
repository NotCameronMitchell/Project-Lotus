/** The Lacquered Nesting Guardian (Mu, mythic): three nested lacquer guardians, big, middle and small, painted with armour and calm faces. */
import { f } from '../../svg';
import type { Kit, SubjectDef } from '../types';
import { SKIN } from '../kit';

/** One nesting guardian: a round-shouldered doll in lacquer with gold bands and painted scales. */
function doll(k: Kit, x: number, base: number, h: number, coat: readonly [string, string, string]): string {
  const w = h * 0.36;
  const top = base - h;
  const neck = top + h * 0.44;
  const body = `M${f(x - w * 0.62)},${f(neck)}C${f(x - w * 1.05)},${f(neck + h * 0.1)} ${f(x - w * 1.08)},${f(base - h * 0.12)} ${f(x - w * 0.84)},${f(base)}H${f(x + w * 0.84)}C${f(x + w * 1.08)},${f(base - h * 0.12)} ${f(x + w * 1.05)},${f(neck + h * 0.1)} ${f(x + w * 0.62)},${f(neck)}Z`;
  let o = k.P(body, k.lg([[0, coat[0]], [0.5, coat[1]], [1, coat[2]]], 0.1, 0, 0.9, 1), k.inked(Math.max(1, h * 0.03)));
  // painted armour scales
  let sc = '';
  const r = w * 0.2;
  for (let row = 0; row < 2; row++) {
    const y = neck + h * 0.16 + row * r * 1.3;
    for (let i = -2; i <= 2; i++) {
      const cx = x + i * r * 1.6 + (row % 2) * r * 0.8;
      if (Math.abs(cx - x) > w * 0.8) continue;
      sc += `M${f(cx - r)},${f(y)}a${f(r)},${f(r)} 0 0 0 ${f(r * 2)},0`;
    }
  }
  o += k.S(sc, '#ffe2a0', Math.max(0.6, h * 0.018), ' opacity=".8"');
  // gold bands
  o += k.S(`M${f(x - w * 0.95)},${f(neck + h * 0.06)}Q${f(x)},${f(neck + h * 0.12)} ${f(x + w * 0.95)},${f(neck + h * 0.06)}`, '#f0c860', Math.max(1, h * 0.04));
  o += k.S(`M${f(x - w * 0.96)},${f(base - h * 0.12)}Q${f(x)},${f(base - h * 0.06)} ${f(x + w * 0.96)},${f(base - h * 0.12)}`, '#f0c860', Math.max(1, h * 0.04));
  // the helmet, then the face, then the crescent crest
  const hr = w * 0.74;
  const hy = top + h * 0.26;
  o += k.E(x, hy, hr * 1.12, hr * 1.04, k.lg([[0, coat[0]], [1, coat[2]]], 0.1, 0, 0.9, 1), k.inked(Math.max(1, h * 0.03)));
  o += k.head(x, hy + hr * 0.16, hr * 0.72, SKIN.fair, { eyes: 'closed', mouth: 'smile', spread: 0.44 });
  o += k.P(`M${f(x - hr * 0.72)},${f(hy - hr * 0.62)}Q${f(x)},${f(hy - hr * 0.98)} ${f(x + hr * 0.72)},${f(hy - hr * 0.62)}Q${f(x)},${f(hy - hr * 0.4)} ${f(x - hr * 0.72)},${f(hy - hr * 0.62)}Z`, '#f0c860', k.inked(Math.max(0.6, h * 0.02)));
  o += k.P(`M${f(x - hr * 0.5)},${f(hy - hr * 0.9)}Q${f(x)},${f(hy - hr * 1.2)} ${f(x + hr * 0.5)},${f(hy - hr * 0.9)}Q${f(x + hr * 0.62)},${f(hy - hr * 1.55)} ${f(x)},${f(hy - hr * 1.6)}Q${f(x - hr * 0.62)},${f(hy - hr * 1.55)} ${f(x - hr * 0.5)},${f(hy - hr * 0.9)}Z`, k.mat('gold', 0, 0, 1, 1), k.inked(Math.max(0.6, h * 0.02)));
  o += k.coreShadow(`M${f(x + w * 0.4)},${f(neck + h * 0.04)}C${f(x + w)},${f(neck + h * 0.14)} ${f(x + w * 1.02)},${f(base - h * 0.1)} ${f(x + w * 0.8)},${f(base)}H${f(x + w * 0.5)}C${f(x + w * 0.7)},${f(base - h * 0.2)} ${f(x + w * 0.66)},${f(neck + h * 0.2)} ${f(x + w * 0.4)},${f(neck + h * 0.04)}Z`, 0.24);
  o += k.rim(`M${f(x - w * 0.92)},${f(neck + h * 0.14)}C${f(x - w * 1.02)},${f(neck + h * 0.3)} ${f(x - w * 0.98)},${f(base - h * 0.2)} ${f(x - w * 0.84)},${f(base - h * 0.04)}`, Math.max(0.8, h * 0.03));
  return o;
}

export const subject: SubjectDef = {
  id: 'ec_mu_lacquered_nesting_guardian',
  version: 1,
  scale: 1.08,
  top: -50,
  /** the heads: the middle, big and small dolls' helmets and crests (P9-ART-02) */
  head: [
    [8, -31, 44, 13],
    [-31, -61, 23, 3],
    [-41, 4, -19, 30],
  ],
  draw(k) {
    let o = '';
    // the middle one peeks out on the right, the big one stands in the centre, the small one in front on the left
    o += doll(k, 26, 40, 60, ['#6ad0c0', '#1f8a7c', '#0e3e3a']);
    o += doll(k, -4, 44, 90, ['#f07a5a', '#b8322a', '#5a1414']);
    o += doll(k, -30, 46, 36, ['#ffe08a', '#e0a030', '#7a4a10']);
    return o;
  },
};
