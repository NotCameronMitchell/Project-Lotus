/** Hushwing Owl (Shade): a horned owl on a branch, teal eyes (ported from the art spike, 7.1). */
import { f } from '../../svg';
import type { SubjectDef } from '../types';

export const subject: SubjectDef = {
  id: 'sh_hushwing_owl',
  version: 2,
  scale: 1.12,
  top: -55,
  draw(k) {
    let o = '';
    const plum = k.lg([[0, '#9a86cc'], [0.5, '#5e4a92'], [1, '#2a1c4a']]);
    const wing = k.lg([[0, '#7a66ae'], [1, '#3a2c5e']], 0.3, 0, 0.7, 1);
    // branch
    o += k.P('M-50,39C-24,35 8,41 50,36L50,44C12,49 -22,43 -50,47Z', k.lg([[0, '#7a5e76'], [1, '#3a2c40']], 0, 0, 0, 1), k.inked(1.4));
    o += k.S('M-40,41q10,-2 18,0M6,41q12,1 20,-2M30,40q6,1 12,-1', '#7a6080', 0.9, ' opacity=".7"');
    o += k.P('M34,38c4,-6 10,-8 14,-6c-4,1 -8,4 -10,8z', '#3a5a4a', k.inked(0.8));
    // tail
    o += k.P('M-8,32L0,47L8,32Z', '#2a1c46', k.inked(1.2));
    // wings
    const wl = 'M-21,-12C-36,-6 -39,18 -33,36C-29,42 -21,41 -17,31C-14,16 -14,0 -21,-12Z';
    o += k.P(wl, wing, k.inked());
    o += k.P(wl, wing, ` transform="scale(-1 1)"${k.inked()}`);
    for (const sx of [-1, 1]) {
      let sc = '';
      for (let r = 0; r < 3; r++) for (let i = 0; i < 2; i++) sc += `M${f(sx * (-31 + i * 6 + r * 2))},${f(18 + r * 6)}q${f(sx * 2.5)},4 ${f(sx * 5)},0`;
      o += k.S(sc, '#8c78c0', 1, ' opacity=".75"');
    }
    // body, chest panel and barring
    o += k.P('M0,-30C22,-30 31,-8 30,10C29,30 17,42 0,42C-17,42 -29,30 -30,10C-31,-8 -22,-30 0,-30Z', plum, k.inked());
    o += k.P('M0,-6C14,-6 21,8 20,20C19,32 11,39 0,39C-11,39 -19,32 -20,20C-21,8 -14,-6 0,-6Z', k.lg([[0, '#efe6fc'], [0.6, '#b8a6e0'], [1, '#7a66ac']], 0.2, 0, 0.7, 1));
    let bars = '';
    for (let r = 0; r < 6; r++) {
      const y = 1 + r * 6;
      const half = r < 1 ? 8 : r > 4 ? 10 : 14;
      for (let x = -half + (r % 2) * 3; x <= half; x += 6) bars += `M${f(x - 2.2)},${f(y)}q2.2,2.8 4.4,0`;
    }
    o += k.S(bars, '#54428a', 1.1, ' opacity=".8"');
    // ear tufts and head
    o += k.P('M-24,-34L-31,-55L-13,-44Z', '#3a2a62', k.inked(1.4));
    o += k.P('M24,-34L31,-55L13,-44Z', '#3a2a62', k.inked(1.4));
    o += k.S('M-26,-50l6,7M27,-51l-5,7', '#9a86cc', 1, ' opacity=".8"');
    o += k.P('M-26,-26C-26,-42 -14,-48 0,-48C14,-48 26,-42 26,-26C26,-14 16,-8 0,-8C-16,-8 -26,-14 -26,-26Z', plum, k.inked());
    let crown = '';
    for (let i = 0; i < 7; i++) crown += `M${f(-15 + i * 5)},${f(-44 + Math.abs(i - 3) * 0.8)}q2.5,-2.4 5,0`;
    o += k.S(crown, '#b4a2e0', 0.9, ' opacity=".7"');
    // facial disc
    o += k.P(
      'M0,-39C-6,-45 -25,-44 -25,-28C-25,-16 -12,-12 0,-16C12,-12 25,-16 25,-28C25,-44 6,-45 0,-39Z',
      k.rg([[0, '#fbf8ff'], [0.7, '#d8ccf2'], [1, '#a898d4']], 0.5, 0.55, 0.6),
      ' stroke="#3a2a62" stroke-width="2"',
    );
    o += k.S('M-20,-30q1,-8 8,-10M20,-30q-1,-8 -8,-10', '#b4a2e0', 0.8, ' opacity=".8"');
    // eyes (the kit's eye part, with a teal glow)
    for (const x of [-10, 10]) o += k.eye(x, -29, 7.8, { iris: ['#a8fff2', '#2fb8b0', '#0f4a58'], glow: '#8ff0e6', ring: 1.3 });
    o += k.S('M-21,-39Q-11,-44 -2,-36M21,-39Q11,-44 2,-36', '#f4eefc', 1.8);
    // beak
    o += k.P('M0,-25L-3.4,-20.5L0,-13.5L3.4,-20.5Z', k.mat('gold'), k.inked(0.9));
    // talons
    for (const x of [-9, 9]) {
      let t = '';
      for (const dx of [-3.4, 0, 3.4]) t += `M${f(x + dx - 1.2)},36.5q.4,3.6 1.2,5.4q.8,-1.8 1.2,-5.4z`;
      o += k.P(t, '#e0d09a', k.inked(0.8));
    }
    // core shadow (far side) and rim light (lit side)
    o += k.coreShadow('M20,-34C30,-22 32,4 28,24C24,36 14,42 2,42C16,34 23,16 22,-4C22,-18 22,-26 20,-34Z');
    o += k.rim('M-23,-38C-27,-30 -27,-20 -25,-14M-29,-2C-31,12 -28,28 -18,38', 1.5);
    return o;
  },
};
