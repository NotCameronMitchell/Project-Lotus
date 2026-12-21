/** Wake for the Unburied (rite): a paper lantern set afloat for the dead, its candle lit, and a pale wisp curling up out of it, singing back. */
import type { SubjectDef } from '../types';

export const subject: SubjectDef = {
  id: 'ec_sh_wake_for_the_unburied',
  version: 2, // R2-ART-01: marks its main read, which the scene keeps clear of the cost pips
  scale: 1.35,
  top: -46,
  floats: true,
  head: [[-19, -14, 19, 26], [-15, -46, 5, -14]],
  draw(k) {
    let o = '';
    // ripples on the water under it
    o += k.E(0, 38, 30, 5, 'none', ` stroke="${k.light}" stroke-width="1.1" opacity=".55"`);
    o += k.E(0, 40, 40, 6.5, 'none', ` stroke="${k.light}" stroke-width=".8" opacity=".35"`);
    // the warm light it throws
    o += k.E(0, 10, 30, 30, k.rg([[0, '#ffe8a0', 0.55], [0.6, '#ffc860', 0.18], [1, '#ffc860', 0]]));
    // the wooden float
    o += k.P('M-22,26H22L18,36H-18Z', k.mat('wood', 0, 0, 0, 1), k.inked(1.4));
    o += k.S('M-20,30H20', '#d89a6a', 0.8, ' opacity=".7"');
    // the paper box, lit from within
    o += k.P('M-15,-10H15V26H-15Z', k.rg([[0, '#fffbe8'], [0.55, '#ffe2a0'], [1, '#f0a050']], 0.45, 0.55, 0.7), k.inked(1.5));
    o += k.S('M0,-10V26M-15,8H15', '#c88a4a', 0.9, ' opacity=".55"');
    // the candle's flame showing through
    o += k.E(0, 10, 4, 7, '#fffbe0', ' opacity=".9"');
    o += k.coreShadow('M9,-10H15V26H9Z', 0.18);
    // corner posts and the cap
    o += k.P('M-17,-10H-13V26H-17ZM13,-10H17V26H13Z', k.mat('wood', 0, 0, 1, 0), k.inked(1));
    o += k.P('M-19,-14H19L16,-9H-16Z', k.mat('wood', 0, 0, 0, 1), k.inked(1.2));
    // the wisp rising out of it, pale and curling (it sings back)
    const wisp = k.spine([[2, -14], [-6, -24], [4, -32], [-4, -40], [-12, -42]], 4.6, 0.8, 8, 1);
    o += k.P(wisp.outline(), k.lg([[0, '#ffffff', 0.95], [1, '#c8e8ff', 0.8]], 0, 0, 0, 1), k.inked(1));
    o += k.C(-12.5, -42.5, 2.6, '#ffffff', k.inked(0.8));
    o += k.S('M14,-30C18,-34 18,-38 14,-40M18,-24C24,-30 24,-38 20,-42', '#e8f4ff', 1, ' opacity=".7"');
    o += k.rim('M-15,24V-8', 1.2, 0.6);
    return o;
  },
};
