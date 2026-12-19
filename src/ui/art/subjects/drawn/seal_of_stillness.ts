/** Seal of Stillness (rite): a square stone seal with a carved tortoise on top, and beside it the red square it has just pressed into the ground. */
import type { SubjectDef } from '../types';

export const subject: SubjectDef = {
  id: 'seal_of_stillness',
  version: 1,
  scale: 1.35,
  top: -44,
  floats: true,
  draw(k) {
    let o = '';
    // the pressed mark on the ground: a red square seen in perspective, a knot pattern cut into it (the accent)
    o += k.P('M-44,36L-30,26H-4L-18,36Z', k.lg([[0, '#ff6a4a'], [1, '#c8241a']], 0, 0, 1, 1), k.inked(1.2));
    o += k.P('M-36,33.4L-28,28H-12L-20,33.4Z', 'none', ' stroke="#ffe0d0" stroke-width="1.3" stroke-linejoin="round"');
    o += k.S('M-28,31H-18M-24,28.8L-26,33', '#ffe0d0', 1);
    // the block: top face, side face and front face of a square-cut stone
    o += k.P('M-6,-2L0,-8H34L28,-2Z', k.lg([[0, '#f4eee4'], [1, '#c8bfb2']], 0, 0, 1, 1), k.inked(1.3));
    o += k.P('M28,-2L34,-8V30L28,36Z', k.lg([[0, '#8a8278'], [1, '#5e574e']], 0, 0, 1, 1), k.inked(1.3));
    o += k.P('M-6,-2H28V36H-6Z', k.lg([[0, '#e8e0d4'], [0.55, '#b8ae9e'], [1, '#8a8274']], 0, 0, 0.6, 1), k.inked(1.6));
    o += k.S('M-6,8H28', '#7a7268', 0.9, ' opacity=".55"');
    // red ink still on its face
    o += k.P('M-6,32H28V36H-6ZM28,32L34,26V30L28,36Z', '#d8302a', k.inked(0.9));
    // the tortoise carved on top: feet, head, shell
    o += k.P('M-2,-8L-5,-3L1,-5ZM24,-8L27,-3L21,-5Z', k.tones('#4fb08a'), k.inked(0.9));
    o += k.P('M24,-16C30,-21 37,-19 37,-14C36,-11 30,-11 25,-12Z', k.tones('#5fbf98'), k.inked(1.1));
    o += k.dotEye(32, -16, 1.2);
    o += k.P('M-2,-7C-2,-24 6,-31 12,-31C20,-31 27,-24 27,-7Z', k.mat('jade', 0.1, 0, 0.9, 1), k.inked(1.6));
    o += k.S('M4,-7L5,-20L12,-25L19,-20L21,-7M5,-20H19M12,-25V-31M10,-7L12,-14L14,-7', '#1a5a44', 1, ' opacity=".75"');
    o += k.rim('M0,-10C0,-22 6,-29 11,-30', 1.3);
    o += k.rim('M-5,0V34', 1.3, 0.7);
    // two root tips curling up from the ground round the mark (it gains Rooted)
    o += k.S('M-40,42C-40,36 -36,34 -34,38M-8,42C-8,38 -4,36 -2,40', k.ink, 2.6) + k.S('M-40,42C-40,36 -36,34 -34,38M-8,42C-8,38 -4,36 -2,40', '#a8784a', 1.4);
    return o;
  },
};
