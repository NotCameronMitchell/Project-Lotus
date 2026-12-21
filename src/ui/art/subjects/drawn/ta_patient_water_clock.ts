/** Patient Water-Clock (colourless talisman): a stepped clepsydra of bronze vessels on a wooden stand (ported from the art spike, 7.1). */
import { f } from '../../svg';
import type { SubjectDef } from '../types';

export const subject: SubjectDef = {
  id: 'ta_patient_water_clock',
  version: 1,
  scale: 1.6,
  top: -48,
  draw(k) {
    let o = '';
    const wood = k.mat('wood', 0, 0, 0.5, 1);
    const water = k.rg([[0, '#e8ffff'], [0.6, '#8ff0ff'], [1, '#2a8ab0']]);
    // moonlit water glow behind the vessels
    o += k.E(-4, -6, 34, 26, '#8ff0ff', ` opacity=".22" filter="${k.blur(6)}"`);
    // stepped stand
    o += k.P('M-36,44L-36,-12L-14,-12L-14,10L5,10L5,26L34,26L34,44Z', wood, k.inked(1.6));
    o += k.trim('M-36,-12H-14M-14,10H5M5,26H34', 1.3);
    o += k.S('M-33,-8H-17V40H-33ZM-11,14H2V40H-11ZM8,30H31V40H8Z', '#a86a4a', 0.7, ' opacity=".7"');
    // dial on the tall post
    o += k.C(-25, 22, 6.2, k.rg([[0, '#fff4d0'], [1, '#c8a050']]), k.inked(1));
    let ticks = '';
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      ticks += `M${f(-25 + Math.cos(a) * 4.4)},${f(22 + Math.sin(a) * 4.4)}L${f(-25 + Math.cos(a) * 5.6)},${f(22 + Math.sin(a) * 5.6)}`;
    }
    o += k.S(ticks, '#6a4020', 0.6) + k.P('M-25,18.4a3.6,3.6 0 1,0 0,7.2a2.6,3.6 0 1,1 0,-7.2z', '#4c4672');
    // bronze vessels
    const bronze = k.mat('bronze', 0, 0, 1, 0.3);
    const vessel = (cx: number, by: number, w: number, hgt: number) => {
      const top = by - hgt;
      let v = '';
      v += k.P(
        `M${f(cx - w / 2)},${f(top)}L${f(cx + w / 2)},${f(top)}C${f(cx + w / 2)},${f(by - hgt * 0.3)} ${f(cx + w * 0.34)},${f(by)} ${f(cx)},${f(by)}C${f(cx - w * 0.34)},${f(by)} ${f(cx - w / 2)},${f(by - hgt * 0.3)} ${f(cx - w / 2)},${f(top)}Z`,
        bronze,
        k.inked(1.3),
      );
      v += k.S(`M${f(cx - w * 0.46)},${f(top + hgt * 0.34)}Q${f(cx)},${f(top + hgt * 0.42)} ${f(cx + w * 0.46)},${f(top + hgt * 0.34)}`, '#4a2a14', 0.8, ' opacity=".7"');
      let wave = `M${f(cx - w * 0.4)},${f(top + hgt * 0.5)}`;
      for (let x = cx - w * 0.4; x < cx + w * 0.38; x += 3) wave += 'q.75,-1.5 1.5,0q.75,1.5 1.5,0';
      v += k.S(wave, '#3a2010', 0.6, ' opacity=".6"');
      v += k.E(cx - w * 0.18, top + hgt * 0.7, w * 0.12, hgt * 0.1, '#6fb8a6', ' opacity=".55"') + k.E(cx + w * 0.22, top + hgt * 0.24, w * 0.08, hgt * 0.07, '#6fb8a6', ' opacity=".5"');
      v += k.E(cx, top, w / 2, w * 0.13, '#5a3418', k.inked(1)) + k.E(cx, top + 0.4, w * 0.42, w * 0.09, water);
      v += k.S(`M${f(cx - w * 0.46)},${f(top + 1)}C${f(cx - w * 0.46)},${f(by - hgt * 0.35)} ${f(cx - w * 0.32)},${f(by - 1.5)} ${f(cx - w * 0.08)},${f(by - 0.5)}`, '#fff2c8', 1, ' opacity=".7"');
      v += k.P(`M${f(cx + w / 2 - 1)},${f(top + 3)}l4.5,-1.2l2.6,1.8l-1.6,1.6l-4.6,1.2Z`, bronze, k.inked(0.8)); // spout
      return v;
    };
    // streams between the vessels
    const stream = (x0: number, y0: number, x1: number, y1: number) => {
      const d = `M${f(x0)},${f(y0)}Q${f(x0 + 2)},${f((y0 + y1) / 2)} ${f(x1)},${f(y1)}`;
      return (
        k.S(d, '#8ff0ff', 2.6, ' opacity=".4"') +
        k.S(d, '#e8ffff', 0.9) +
        k.E(x1, y1 + 0.3, 2.6, 0.8, 'none', ' stroke="#e8ffff" stroke-width=".6"') +
        k.E(x1, y1 + 0.3, 4.6, 1.3, 'none', ' stroke="#8ff0ff" stroke-width=".5" opacity=".7"')
      );
    };
    o += vessel(-25, -12, 23, 18);
    o += vessel(-4.5, 10, 23, 17);
    // receiving tank with a float rod
    o += k.P('M7,26V-1H30V26Z', bronze, k.inked(1.3));
    o += k.S('M7,6H30M7,20H30', '#4a2a14', 0.8, ' opacity=".7"');
    o += k.E(12, 14, 2.4, 3, '#6fb8a6', ' opacity=".5"');
    o += k.E(18.5, -1, 11.5, 2.6, '#5a3418', k.inked(1)) + k.E(18.5, -0.7, 10, 1.9, water);
    // graduated rod with a lotus float marker
    o += k.P('M17.6,-40H19.4V-1H17.6Z', k.lg([[0, '#ffe6a0'], [1, '#a87830']], 0, 0, 1, 0), k.inked(0.5));
    let grad = '';
    for (let y = -36; y < -2; y += 4) grad += `M19.4,${y}h${y % 8 === 0 ? 3 : 1.8}`;
    o += k.S(grad, '#f0c860', 0.7);
    o += k.P('M18.5,-47C21.5,-45 22,-42 18.5,-40C15,-42 15.5,-45 18.5,-47Z', k.lg([[0, '#ffd8e6'], [1, '#d0507e']]), k.inked(0.7)) + k.P('M14.6,-42.6C16,-40 21,-40 22.4,-42.6L18.5,-39.6Z', '#f0c860');
    o += k.C(18.5, -44, 4.6, '#ffe9b8', ' opacity=".3"');
    o += stream(-12.5, -25.5, -8, -5.6) + stream(8.5, -2.5, 13, -1.2);
    // drops caught mid-fall
    o += k.C(-9.6, -12, 0.9, '#e8ffff') + k.C(-9, -17, 0.7, '#e8ffff', ' opacity=".8"');
    // shadow side and rim
    o += k.coreShadow('M34,26V44H28V26Z', 0.3);
    o += k.rim('M-36,42V-11', 1, 0.55);
    return o;
  },
};
