/** The Gong That Holds (Stone Spur talisman): a bronze gong in a stone-footed frame, its note still hanging in the air in rings. */
import type { SubjectDef } from '../types';

export const subject: SubjectDef = {
  id: 'bd_the_gong_that_holds',
  version: 1,
  scale: 1.35,
  top: -46,
  draw(k) {
    let o = '';
    const wood = k.mat('wood', 0, 0, 1, 0);
    // the frame: posts on stone feet, a curved top beam
    o += k.P('M-32,44V-30H-26V44ZM26,44V-30H32V44Z', wood, k.inked(1.3));
    o += k.P('M-36,-34C-20,-40 20,-40 36,-34L34,-28C20,-33 -20,-33 -34,-28Z', wood, k.inked(1.3));
    o += k.P('M-36,44V36H-22V44ZM22,44V36H36V44Z', k.mat('stone', 0, 0, 1, 1), k.inked(1.1));
    o += k.S('M-14,-31V-22M14,-31V-22', '#c8302a', 1.4);
    // the note, held: rings around the gong
    o += k.C(0, 0, 30, 'none', ' stroke="#ffe08a" stroke-width="1" opacity=".45"');
    o += k.C(0, 0, 26, 'none', ' stroke="#ffe08a" stroke-width="1.2" opacity=".6"');
    // the gong
    o += k.C(0, 0, 21, k.mat('bronze', 0.1, 0, 0.9, 1), k.inked(1.6));
    o += k.C(0, 0, 16, 'none', ' stroke="#4a2a14" stroke-width="1" opacity=".6"');
    o += k.C(0, 0, 7, k.rg([[0, '#fff2b0'], [0.6, '#d8a050'], [1, '#8a5a20']]), k.inked(1));
    o += k.rim('M-18,-8C-16,-14 -10,-18 -4,-19', 1.4);
    // the mallet leaning on the post
    o += k.S('M22,42L38,10', '#7a4a2a', 2);
    o += k.E(39, 7, 4, 5, '#e8dcc0', k.inked(1) + ' transform="rotate(24 39 7)"');
    return o;
  },
};
