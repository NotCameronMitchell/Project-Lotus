/** Veilfin Minnow (Tide, a phantom): a little see-through fish trailing long veil fins, glowing faintly as it drifts. */
import type { SubjectDef } from '../types';

export const subject: SubjectDef = {
  id: 'ec_ti_veilfin_minnow',
  version: 1,
  scale: 1.3,
  top: -30,
  draw(k) {
    let o = '';
    const veil = k.lg([[0, '#e8ffff'], [0.5, '#8ae4f0'], [1, '#6a8ad8']], 0, 0, 1, 1);
    o += k.glowDisc(-4, 4, 18, '#a8f0ff', 0.4, 3);
    // the long tail veil, flowing right and down
    o += k.P('M10,4C22,-10 36,-14 44,-6C36,-4 32,4 40,14C30,12 24,22 30,32C18,26 12,14 10,4Z', veil, k.inked(1) + ' opacity=".7"');
    o += k.S('M12,4C22,-2 32,-6 40,-6M12,6C20,8 28,10 38,14M12,8C18,14 22,22 28,30', '#ffffff', 0.7, ' opacity=".7"');
    // the lower veil fin
    o += k.P('M-6,10C-4,20 0,30 10,36C4,26 6,18 4,10Z', veil, k.inked(0.9) + ' opacity=".7"');
    // the body: slim and glassy
    o += k.P('M-24,4C-20,-6 -6,-10 6,-6C12,-4 14,0 12,4C14,8 12,12 6,14C-6,16 -20,12 -24,4Z', k.lg([[0, '#ffffff'], [0.5, '#b8f4ff'], [1, '#4aa8c8']], 0.2, 0, 0.8, 1), k.inked(1.4) + ' fill-opacity=".85"');
    o += k.S('M-14,-2C-8,2 -8,8 -14,10', '#4aa8c8', 0.8, ' opacity=".7"');
    o += k.S('M-10,4C-2,2 4,4 10,4', '#ffffff', 0.7, ' opacity=".8"');
    // the top veil fin
    o += k.P('M-8,-7C-6,-20 6,-26 14,-22C8,-16 6,-10 4,-6Z', veil, k.inked(0.9) + ' opacity=".75"');
    o += k.eye(-17, 2, 3, { iris: ['#fff6c0', '#ffd060', '#a86a1a'] });
    o += k.S('M-24,6Q-22,8 -20,7', k.ink, 0.8);
    // a few bubbles
    o += k.C(-30, -4, 1.6, 'none', ' stroke="#e8ffff" stroke-width=".8"') + k.C(-34, -12, 1.1, 'none', ' stroke="#e8ffff" stroke-width=".7"');
    o += k.rim('M-23,2C-18,-6 -6,-9 4,-6', 1.2);
    return o;
  },
};
