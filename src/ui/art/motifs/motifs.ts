/**
 * The 15 rite motifs (plan 7.2 step 4, AU-05): a rite is an action moment, drawn on
 * its sigil circle around the floating subject. One motif per effect kind
 * (motifs/kind.ts); every rite of that kind shares it, in its own colour, and the
 * per-card `seed` turns it a little so two rites of one kind differ.
 *
 * The box: origin at the circle's centre, 1 unit = a hundredth of the subject size,
 * y down. The circle is about ±95 × ±26; the subject floats at (0, subjectY), about
 * -88, with a half size of 46. `back` goes behind the subject, `front` over it; keep
 * the front clear of the subject's face (its upper half), so the emoji still reads.
 *
 * House rules (subjects/STYLE.md): ink keylines on solid things, light as gradients
 * rather than blurs (no filters at all here: rites are many, and the raster budget is
 * per card), nothing that reads wrong mirrored, no letters or numerals.
 *
 * Lives in the lazy `art-subjects` chunk; bump MOTIF_VERSION (registry.ts) when a
 * drawing changes.
 */
import { mix, tone } from '../color';
import type { Kit, Pt } from '../subjects/kit';
import { MATERIALS } from '../subjects/kit';
import { f } from '../svg';
import type { MotifKind } from './kind';
import type { MotifDef, MotifPlace } from './types';

type Parts = { back: string; front: string };

const path = (pts: ReadonlyArray<Pt>, close = true): string => 'M' + pts.map((p) => `${f(p[0])},${f(p[1])}`).join('L') + (close ? 'Z' : '');

/** A four-point sparkle centred on (x, y). */
function sparkle(k: Kit, x: number, y: number, r: number, fill: string, opacity = 1): string {
  const w = r * 0.28;
  return k.P(
    `M${f(x)},${f(y - r)}Q${f(x + w)},${f(y - w)} ${f(x + r)},${f(y)}Q${f(x + w)},${f(y + w)} ${f(x)},${f(y + r)}Q${f(x - w)},${f(y + w)} ${f(x - r)},${f(y)}Q${f(x - w)},${f(y - w)} ${f(x)},${f(y - r)}Z`,
    fill,
    opacity < 1 ? ` opacity="${f(opacity)}"` : '',
  );
}

/** A soft round glow (a radial gradient, no blur). */
function glow(k: Kit, x: number, y: number, rx: number, ry: number, color: string, strength = 0.6): string {
  return k.E(x, y, rx, ry, k.rg([[0, color, strength], [0.5, color, strength * 0.35], [1, color, 0]]));
}

/** A point on the ellipse (rx, ry) around (cx, cy) at angle a. */
const onEllipse = (cx: number, cy: number, rx: number, ry: number, a: number): Pt => [cx + Math.cos(a) * rx, cy + Math.sin(a) * ry];

/** An arc of the ellipse from angle a0 to a1 as path data (sampled). */
function arc(cx: number, cy: number, rx: number, ry: number, a0: number, a1: number, n = 18): string {
  const pts: Pt[] = [];
  for (let i = 0; i <= n; i++) pts.push(onEllipse(cx, cy, rx, ry, a0 + ((a1 - a0) * i) / n));
  return path(pts, false);
}

/** A tapered ribbon along points (width w0 → w1). */
function ribbon(k: Kit, pts: ReadonlyArray<Pt>, w0: number, w1: number): string {
  const sp = k.spine(pts, w0 / 2, w1 / 2, 8, 1);
  return sp.outline();
}

// ---------------------------------------------------------------------------

/** A streak of force diving from (x0, y0) to its head at (x1, y1): a tapered tail and a bright head. */
function streak(k: Kit, x0: number, y0: number, x1: number, y1: number, r: number, color: string, bright: string): string {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const l = Math.hypot(dx, dy) || 1;
  const nx = -dy / l;
  const ny = dx / l;
  const tail = `M${f(x0)},${f(y0)}L${f(x1 + nx * r)},${f(y1 + ny * r)}A${f(r)},${f(r)} 0 1,1 ${f(x1 - nx * r)},${f(y1 - ny * r)}Z`;
  const core = `M${f(x0 + dx * 0.3)},${f(y0 + dy * 0.3)}L${f(x1 + nx * r * 0.45)},${f(y1 + ny * r * 0.45)}A${f(r * 0.45)},${f(r * 0.45)} 0 1,1 ${f(x1 - nx * r * 0.45)},${f(y1 - ny * r * 0.45)}Z`;
  const fill = k.lg([[0, color, 0], [0.6, color, 0.85], [1, bright]], x0 < x1 ? 0 : 1, 0, x0 < x1 ? 1 : 0, 1);
  return glow(k, x1, y1, r * 2.6, r * 2.6, color, 0.55) + k.P(tail, fill, ` stroke="${k.ink}" stroke-width="1" stroke-opacity=".7"`) + k.P(core, '#ffffff', ' opacity=".9"');
}

/** A strike: streaks of force dive onto the circle and burst there. */
const damage = (k: Kit, p: MotifPlace): Parts => {
  const turn = (p.seed - 0.5) * 14;
  let back = glow(k, 0, -4, 76, 24, p.color, 0.75);
  back += streak(k, -112 + turn, -178, -34, -20, 9, p.color, p.bright);
  back += streak(k, 118 + turn, -150, 40, -16, 8, p.color, p.bright);
  back += streak(k, -30 + turn, -190, -8, -64, 6, p.color, p.bright);
  let front = '';
  // the burst on the circle: a star of light and shards thrown up
  const n = 9;
  const star: Pt[] = [];
  for (let i = 0; i < n * 2; i++) {
    const a = (i / (n * 2)) * Math.PI * 2 + p.seed;
    const r = i % 2 ? 9 : 26 + (i % 4 === 0 ? 8 : 0);
    star.push([Math.cos(a) * r, -6 + Math.sin(a) * r * 0.42]);
  }
  front += k.P(path(star), k.rg([[0, '#ffffff'], [0.45, p.bright], [1, p.color, 0.6]]), ` stroke="${p.bright}" stroke-width=".8" opacity=".95"`);
  for (const [x, y, r] of [
    [-46, -30, 3.4],
    [40, -36, 2.8],
    [-30, -52, 2.2],
    [56, -18, 2.4],
    [-62, -12, 2],
  ] as const) {
    front += k.P(`M${f(x)},${f(y - r * 1.6)}L${f(x + r)},${f(y)}L${f(x)},${f(y + r * 0.8)}L${f(x - r * 0.8)},${f(y)}Z`, p.bright, k.inked(0.6));
  }
  front += sparkle(k, 2, -8, 10, '#ffffff', 0.95);
  return { back, front };
};

/** Undoing: the circle cracks, its pieces fly, a dark cleave crosses it. */
const destroy = (k: Kit, p: MotifPlace): Parts => {
  const dark = mix(k.ink, '#000000', 0.35);
  let back = '';
  // a cleaving slash behind the subject (a dark crescent edged with light)
  const t = (p.seed - 0.5) * 20;
  back += k.P(`M${f(-88 + t)},${f(-150)}Q${f(-6)},${f(-96)} ${f(70 + t)},${f(-6)}Q${f(-20)},${f(-82)} ${f(-88 + t)},${f(-150)}Z`, k.lg([[0, p.bright, 0.9], [1, p.color, 0.2]], 0, 0, 1, 1));
  back += k.S(`M${f(-84 + t)},${f(-146)}Q${f(-8)},${f(-92)} ${f(68 + t)},${f(-8)}`, '#ffffff', 1.2, ' opacity=".8"');
  // shards of the circle lifting away
  let front = '';
  const shards: Array<[number, number, number, number]> = [
    [-70, -26, 9, -0.6],
    [-44, -46, 7, 0.4],
    [58, -34, 8, 0.9],
    [80, -10, 6, -0.3],
    [24, -58, 5, 1.2],
    [-86, -4, 5, 0.2],
  ];
  for (const [x, y, s, r] of shards) {
    const pts: Pt[] = [
      [-s, -s * 0.3],
      [s * 0.4, -s * 0.6],
      [s, s * 0.2],
      [-s * 0.3, s * 0.5],
    ];
    const rot = pts.map(([a, b]): Pt => [x + a * Math.cos(r) - b * Math.sin(r), y + a * Math.sin(r) + b * Math.cos(r)]);
    front += k.P(path(rot), k.lg([[0, p.bright], [1, p.color]]), k.inked(0.9));
  }
  // the crack across the circle, glowing at its lips
  const crack = 'M-92,-2L-60,4L-46,-6L-18,6L-4,-4L14,8L34,-2L58,8L72,0L94,4';
  front += k.S(crack, p.bright, 5, ' opacity=".45"') + k.S(crack, dark, 2.2) + k.S('M-18,6l-6,14M34,-2l4,-12M58,8l10,10', dark, 1.4);
  front += k.S('M-60,4l-4,9M14,8l-3,10', dark, 1.1);
  // dust falling from the edges
  for (const [x, y] of [
    [-56, 14],
    [-20, 20],
    [26, 18],
    [62, 14],
  ] as const)
    front += k.C(x, y, 1.6, dark, ' opacity=".6"');
  return { back, front };
};

/** Drinking: two ribbons of drops spiral up from the circle into the subject. */
const drain = (k: Kit, p: MotifPlace): Parts => {
  const deep = mix(p.color, '#c0103a', 0.45);
  const fill = k.lg([[0, p.bright, 0.95], [1, deep, 0.9]], 0, 0, 0, 1);
  const y = p.subjectY;
  const left: Pt[] = [[-84, 6], [-62, -18], [-88, -46], [-62, -76], [-30, y + 4], [-8, y + 24]];
  const right: Pt[] = [[86, -2], [64, -28], [90, -58], [58, -88], [24, y - 10], [8, y + 16]];
  let back = glow(k, 0, y + 20, 48, 30, deep, 0.45);
  back += k.P(ribbon(k, right, 8, 1.6), fill, k.inked(1));
  let front = k.P(ribbon(k, left, 9, 1.6), fill, k.inked(1));
  const drop = (x: number, yy: number, r: number) =>
    k.P(`M${f(x)},${f(yy - r * 1.9)}C${f(x + r * 1.1)},${f(yy - r * 0.6)} ${f(x + r)},${f(yy + r)} ${f(x)},${f(yy + r)}C${f(x - r)},${f(yy + r)} ${f(x - r * 1.1)},${f(yy - r * 0.6)} ${f(x)},${f(yy - r * 1.9)}Z`, deep, k.inked(0.7)) +
    k.C(x - r * 0.3, yy - r * 0.1, r * 0.3, '#ffffff', ' opacity=".8"');
  front += drop(-50, -30, 3.6) + drop(-80, -64, 3) + drop(-44, -96, 2.4) + drop(76, -40, 3.2) + drop(78, -76, 2.6) + drop(42, -108, 2.2);
  // the circle gives up its light where the ribbons rise
  front += glow(k, -84, 4, 16, 6, p.bright, 0.7) + glow(k, 86, -2, 16, 6, p.bright, 0.7);
  return { back, front };
};

/** Mending: vines rise from the circle with leaves, and petals of light drift up. */
const heal = (k: Kit, p: MotifPlace): Parts => {
  const green = mix(MATERIALS.leaf[1], p.color, 0.25);
  const leafFill = k.lg([[0, tone(green, 0.45)], [0.5, green], [1, mix(green, k.ink, 0.5)]], 0, 0, 0.6, 1);
  const vine = (pts: Pt[]) => k.S(path(pts, false), mix(green, k.ink, 0.35), 3) + k.S(path(pts, false), tone(green, 0.35), 1.2);
  let back = glow(k, 0, p.subjectY, 70, 60, p.bright, 0.35);
  const lv: Pt[] = [[-60, 0], [-74, -36], [-58, -70], [-66, -104], [-48, -128]];
  const rv: Pt[] = [[58, 2], [74, -30], [56, -64], [70, -100], [52, -126]];
  back += vine(lv) + vine(rv);
  back += k.leaf(-74, -36, -92, -50, 6, leafFill) + k.leaf(-58, -70, -40, -82, 6, leafFill) + k.leaf(-66, -104, -84, -116, 5, leafFill);
  back += k.leaf(74, -30, 92, -42, 6, leafFill) + k.leaf(56, -64, 38, -76, 6, leafFill) + k.leaf(70, -100, 88, -112, 5, leafFill);
  // buds at the tips
  back += k.C(-48, -128, 4.4, k.mat('petal'), k.inked(0.8)) + k.C(52, -126, 4.4, k.mat('petal'), k.inked(0.8));
  let front = '';
  // a ring of light rising off the circle, and motes
  front += k.S(arc(0, -4, 70, 18, 0.1, Math.PI - 0.1), p.bright, 2.2, ' opacity=".7"');
  for (const [x, y, r] of [
    [-30, -18, 4],
    [24, -24, 5],
    [-10, -40, 3],
    [44, -54, 3.5],
    [-46, -60, 3],
  ] as const)
    front += sparkle(k, x, y, r, '#ffffff', 0.9);
  return { back, front };
};

/** One card back (original: an indigo panel, a gold border and a lotus mark). */
function cardBack(k: Kit, x: number, y: number, rot: number, w: number, h: number): string {
  const body =
    k.P(`M${f(-w / 2 + 3)},${f(-h / 2)}H${f(w / 2 - 3)}Q${f(w / 2)},${f(-h / 2)} ${f(w / 2)},${f(-h / 2 + 3)}V${f(h / 2 - 3)}Q${f(w / 2)},${f(h / 2)} ${f(w / 2 - 3)},${f(h / 2)}H${f(-w / 2 + 3)}Q${f(-w / 2)},${f(h / 2)} ${f(-w / 2)},${f(h / 2 - 3)}V${f(-h / 2 + 3)}Q${f(-w / 2)},${f(-h / 2)} ${f(-w / 2 + 3)},${f(-h / 2)}Z`, k.lg([[0, '#5a4aa8'], [1, '#221a4a']]), k.inked(1.2)) +
    k.P(`M${f(-w / 2 + 3)},${f(-h / 2 + 3)}H${f(w / 2 - 3)}V${f(h / 2 - 3)}H${f(-w / 2 + 3)}Z`, 'none', ` stroke="${MATERIALS.gold[1]}" stroke-width="1"`) +
    // the lotus mark: three petals on a line
    k.P(`M0,${f(-h * 0.2)}C${f(w * 0.12)},${f(-h * 0.08)} ${f(w * 0.1)},${f(h * 0.06)} 0,${f(h * 0.1)}C${f(-w * 0.1)},${f(h * 0.06)} ${f(-w * 0.12)},${f(-h * 0.08)} 0,${f(-h * 0.2)}Z`, MATERIALS.gold[0]) +
    k.P(`M${f(-w * 0.26)},${f(-h * 0.02)}C${f(-w * 0.18)},${f(h * 0.08)} ${f(-w * 0.08)},${f(h * 0.1)} 0,${f(h * 0.1)}C${f(-w * 0.12)},${f(h * 0.02)} ${f(-w * 0.2)},${f(-h * 0.02)} ${f(-w * 0.26)},${f(-h * 0.02)}ZM${f(w * 0.26)},${f(-h * 0.02)}C${f(w * 0.18)},${f(h * 0.08)} ${f(w * 0.08)},${f(h * 0.1)} 0,${f(h * 0.1)}C${f(w * 0.12)},${f(h * 0.02)} ${f(w * 0.2)},${f(-h * 0.02)} ${f(w * 0.26)},${f(-h * 0.02)}Z`, MATERIALS.gold[1]) +
    k.S(`M${f(-w * 0.3)},${f(h * 0.16)}H${f(w * 0.3)}`, MATERIALS.gold[1], 0.8);
  return k.g(`translate(${f(x)} ${f(y)}) rotate(${f(rot)})`, body);
}

/** Drawing cards: three card backs fan up out of the circle. */
const draw = (k: Kit, p: MotifPlace): Parts => {
  const y = p.subjectY;
  const tilt = (p.seed - 0.5) * 8;
  let back = glow(k, 0, -10, 76, 22, p.bright, 0.6);
  // light trails from the circle to each card
  for (const [x0, x1] of [
    [-24, -62],
    [0, 0],
    [24, 62],
  ] as const)
    back += k.P(`M${f(x0 - 6)},-4L${f(x1 - 10)},${f(y - 20)}L${f(x1 + 10)},${f(y - 20)}L${f(x0 + 6)},-4Z`, k.lg([[0, p.bright, 0.5], [1, p.bright, 0]], 0, 1, 0, 0));
  back += cardBack(k, -64, y - 12, -24 + tilt, 34, 48);
  back += cardBack(k, 64, y - 12, 24 + tilt, 34, 48);
  back += cardBack(k, 0, y - 46, tilt, 34, 48);
  let front = '';
  front += sparkle(k, -40, y + 40, 4, '#ffffff', 0.9) + sparkle(k, 46, y + 30, 3.4, '#ffffff', 0.9) + sparkle(k, 0, -18, 5, p.bright, 0.95);
  return { back, front };
};

/** Turning back: a wave curls up over the subject and hooks back toward where it came from. */
const bounce = (k: Kit, p: MotifPlace): Parts => {
  const y = p.subjectY;
  const water = k.lg([[0, '#ffffff'], [0.4, p.bright], [1, mix(p.color, k.ink, 0.3)]], 0, 0, 1, 1);
  // the curl: from the circle's right, up and over, hooking down on the left
  const crest = 'M92,-4C110,-60 70,' + f(y - 66) + ' 0,' + f(y - 64) + 'C-60,' + f(y - 62) + ' -96,' + f(y - 24) + ' -84,' + f(y + 20) + 'C-80,' + f(y + 34) + ' -64,' + f(y + 34) + ' -62,' + f(y + 22) + 'C-66,' + f(y + 6) + ' -50,' + f(y - 30) + ' 0,' + f(y - 40) + 'C52,' + f(y - 42) + ' 78,-50 72,-4Z';
  let back = k.P(crest, water, k.inked(1.4) + ' fill-opacity=".85"');
  back += k.S('M84,-10C96,-56 66,' + f(y - 58) + ' 4,' + f(y - 56), '#ffffff', 1.6, ' opacity=".8"');
  // the hook's arrow-like tip, pointing back down
  back += k.P(`M-92,${f(y + 14)}L-62,${f(y + 12)}L-78,${f(y + 40)}Z`, p.bright, k.inked(1.2));
  let front = '';
  // spray along the circle where the wave leaves it
  for (const [x, yy, r] of [
    [76, -14, 3],
    [94, -24, 2.4],
    [64, -28, 2],
    [-70, -6, 2.6],
    [-56, -14, 2],
  ] as const)
    front += k.C(x, yy, r, '#ffffff', k.inked(0.6));
  front += k.S(arc(0, -2, 86, 22, 0.2, Math.PI - 0.2), p.bright, 2, ' opacity=".7" stroke-dasharray="6 5"');
  return { back, front };
};

/** Strengthening: golden chevrons climb the pillar and a laurel ring crowns the subject. */
const buff = (k: Kit, p: MotifPlace): Parts => {
  const gold = k.lg([[0, '#fff6c8'], [0.5, mix('#f0c860', p.color, 0.3)], [1, '#a8782a']], 0, 0, 0, 1);
  const y = p.subjectY;
  let back = glow(k, 0, y, 64, 64, p.bright, 0.4);
  // three chevrons rising out of the circle, behind the subject
  for (const [cy, w] of [
    [-20, 44],
    [-56, 36],
    [-92, 28],
  ] as const) {
    const t = 9;
    back += k.P(`M${f(-w)},${f(cy + w * 0.5)}L0,${f(cy)}L${f(w)},${f(cy + w * 0.5)}L${f(w)},${f(cy + w * 0.5 + t)}L0,${f(cy + t)}L${f(-w)},${f(cy + w * 0.5 + t)}Z`, gold, k.inked(1.1) + ' opacity=".9"');
  }
  // a laurel ring: the back half here, the front half over the subject's base
  const ring = (a0: number, a1: number) => {
    let o = '';
    const n = 7;
    for (let i = 0; i < n; i++) {
      const a = a0 + ((a1 - a0) * (i + 0.5)) / n;
      const [x0, y0] = onEllipse(0, y + 6, 62, 20, a);
      const [x1, y1] = onEllipse(0, y + 6, 74, 26, a + 0.12);
      o += k.leaf(x0, y0, x1, y1, 4.2, gold, '#fff6c8');
    }
    return o;
  };
  back += k.S(arc(0, y + 6, 62, 20, Math.PI, Math.PI * 2), '#a8782a', 1.6) + ring(Math.PI, Math.PI * 2);
  let front = k.S(arc(0, y + 6, 62, 20, 0, Math.PI), '#a8782a', 1.6) + ring(0, Math.PI);
  front += sparkle(k, -70, y - 40, 5, '#ffffff', 0.95) + sparkle(k, 72, y - 28, 4, '#fff6c8', 0.95);
  return { back, front };
};

/** Weakening: thorned tendrils drag the subject down, petals wilt and fall. */
const debuff = (k: Kit, p: MotifPlace): Parts => {
  const dark = mix(k.ink, p.color, 0.25);
  const y = p.subjectY;
  const thorn = (x: number, yy: number, dx: number, dy: number) => k.P(`M${f(x)},${f(yy)}l${f(dx)},${f(dy)}l${f(-dy * 0.4)},${f(dx * 0.4)}Z`, dark);
  let back = k.E(0, -2, 92, 26, k.rg([[0, dark, 0.55], [1, dark, 0]]));
  // tendrils rise from the circle and coil around the subject: back loops here
  const coil = (s: 1 | -1) => `M${f(s * 70)},2C${f(s * 96)},-40 ${f(s * 70)},${f(y + 10)} ${f(s * 20)},${f(y - 20)}C${f(-s * 30)},${f(y - 40)} ${f(-s * 60)},${f(y - 4)} ${f(-s * 40)},${f(y + 18)}`;
  back += k.S(coil(1), dark, 5) + k.S(coil(1), mix(dark, p.color, 0.5), 1.6);
  back += thorn(78, -40, 8, -3) + thorn(-30, y - 34, -3, -8);
  // downward chevrons on the circle
  let front = '';
  for (const [cy, w] of [
    [-30, 26],
    [-14, 34],
  ] as const) front += k.P(`M${f(-w)},${f(cy)}L0,${f(cy + w * 0.4)}L${f(w)},${f(cy)}L${f(w)},${f(cy + 6)}L0,${f(cy + w * 0.4 + 6)}L${f(-w)},${f(cy + 6)}Z`, dark, ` opacity=".75"`);
  front += k.S(`M${f(-70)},2C${f(-96)},-30 ${f(-74)},${f(y + 46)} ${f(-36)},${f(y + 40)}`, dark, 5) + k.S(`M${f(-70)},2C${f(-96)},-30 ${f(-74)},${f(y + 46)} ${f(-36)},${f(y + 40)}`, mix(dark, p.color, 0.5), 1.6);
  front += thorn(-84, -20, -8, -2) + thorn(-60, y + 44, 2, 8);
  // wilting petals
  const petal = (x: number, yy: number, r: number) => k.P(`M${f(x)},${f(yy)}c${f(r)},${f(-r * 0.6)} ${f(r * 1.6)},${f(r * 0.4)} ${f(r * 0.4)},${f(r * 1.3)}c${f(-r * 0.6)},${f(r * 0.3)} ${f(-r * 0.8)},${f(-r * 0.6)} ${f(-r * 0.4)},${f(-r * 1.3)}Z`, mix('#b06a8a', dark, 0.4), k.inked(0.6));
  front += petal(40, -36, 5) + petal(58, -12, 4) + petal(-22, -24, 4.4);
  return { back, front };
};

/** A little wisp spirit rising (summon). */
function wisp(k: Kit, x: number, y: number, r: number, color: string): string {
  const body = `M${f(x)},${f(y - r)}C${f(x + r * 1.05)},${f(y - r)} ${f(x + r)},${f(y + r * 0.5)} ${f(x + r * 0.3)},${f(y + r * 1.1)}Q${f(x)},${f(y + r * 2.2)} ${f(x - r * 0.4)},${f(y + r * 2.6)}Q${f(x - r * 0.2)},${f(y + r * 1.6)} ${f(x - r * 0.6)},${f(y + r * 1)}C${f(x - r * 1.1)},${f(y + r * 0.3)} ${f(x - r * 1.05)},${f(y - r)} ${f(x)},${f(y - r)}Z`;
  return (
    k.P(body, k.lg([[0, '#ffffff'], [0.5, tone(color, 0.5)], [1, color]], 0.2, 0, 0.8, 1), k.inked(1)) +
    k.E(x - r * 0.32, y - r * 0.05, r * 0.13, r * 0.2, k.ink) +
    k.E(x + r * 0.32, y - r * 0.05, r * 0.13, r * 0.2, k.ink) +
    k.C(x - r * 0.36, y - r * 0.12, r * 0.05, '#ffffff') +
    k.C(x + r * 0.28, y - r * 0.12, r * 0.05, '#ffffff')
  );
}

/** Calling forth: a seed splits on the circle and little spirits rise from it. */
const summon = (k: Kit, p: MotifPlace): Parts => {
  const y = p.subjectY;
  let back = glow(k, 0, -10, 60, 30, p.bright, 0.55);
  back += wisp(k, -72, y + 10, 10, p.color) + wisp(k, 74, y + 22, 9, p.color) + wisp(k, -40, y - 40, 7, p.color);
  let front = '';
  // the split seed on the circle
  const shell = k.mat('wood', 0, 0, 1, 1);
  front += k.P('M-4,-2C-22,-4 -26,-22 -12,-30C-8,-20 -4,-12 -4,-2Z', shell, k.inked(1.1));
  front += k.P('M4,-2C22,-4 26,-22 12,-30C8,-20 4,-12 4,-2Z', shell, k.inked(1.1));
  front += k.S('M0,-4C0,-14 -2,-22 2,-30', MATERIALS.leaf[1], 2.2) + k.leaf(2, -30, 14, -40, 4.5) + k.leaf(1, -28, -10, -38, 4);
  front += wisp(k, 34, -36, 7.5, p.color);
  for (const [x, yy] of [
    [-24, -10],
    [26, -8],
    [-50, -30],
  ] as const)
    front += sparkle(k, x, yy, 3.4, '#ffffff', 0.9);
  return { back, front };
};

/** Another turn: a sun and a moon ride an orbit around the subject. */
const extraTurn = (k: Kit, p: MotifPlace): Parts => {
  const y = p.subjectY;
  const tilt = -10 + p.seed * 6;
  const ring = (a0: number, a1: number) => arc(0, 0, 80, 26, a0, a1, 24);
  const rot = (body: string) => k.g(`translate(0 ${f(y + 4)}) rotate(${f(tilt)})`, body);
  let back = rot(k.S(ring(Math.PI, Math.PI * 2), p.bright, 3, ' opacity=".55"') + k.S(ring(Math.PI, Math.PI * 2), '#ffffff', 1));
  // the moon on the far side
  const [mx, my] = onEllipse(0, 0, 80, 26, Math.PI * 1.32);
  back += rot(k.P(`M${f(mx - 2)},${f(my - 11)}A11,11 0 1,0 ${f(mx + 8)},${f(my + 8)}A8.5,8.5 0 1,1 ${f(mx - 2)},${f(my - 11)}Z`, k.lg([[0, '#ffffff'], [1, '#c8c0ff']]), k.inked(1.1)));
  let front = rot(k.S(ring(0, Math.PI), p.bright, 3, ' opacity=".55"') + k.S(ring(0, Math.PI), '#ffffff', 1));
  // arrow-heads along the orbit
  for (const a of [0.35, 2.4]) {
    const [x, yy] = onEllipse(0, 0, 80, 26, a);
    front += rot(k.P(`M${f(x - 5)},${f(yy - 4)}L${f(x + 5)},${f(yy)}L${f(x - 5)},${f(yy + 4)}Z`, '#ffffff', ` transform="rotate(${f(a < 1 ? 110 : 160)} ${f(x)} ${f(yy)})"`));
  }
  // the sun in front
  const [sx, sy] = onEllipse(0, 0, 80, 26, Math.PI * 0.18);
  let rays = '';
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    rays += `M${f(sx + Math.cos(a) * 10)},${f(sy + Math.sin(a) * 10)}L${f(sx + Math.cos(a) * 15)},${f(sy + Math.sin(a) * 15)}`;
  }
  front += rot(glow(k, sx, sy, 22, 22, '#ffe08a', 0.7) + k.S(rays, '#ffd060', 2.2) + k.C(sx, sy, 9, k.rg([[0, '#ffffff'], [0.5, '#ffe08a'], [1, '#f0a030']]), k.inked(1.1)));
  return { back, front };
};

/** Energy: faceted crystals hang in an arc around the subject, threaded to the circle. */
const GEM: Record<string, string> = { bloom: '#62c850', tide: '#3ab8f0', shade: '#9a62f0', ember: '#ff7a2a', stone: '#e0a030', none: '#e8c040' };

const energy = (k: Kit, p: MotifPlace): Parts => {
  const y = p.subjectY;
  const hue = GEM[k.meta.el] ?? GEM.none;
  const gem = (x: number, yy: number, s: number) => {
    const fill = k.lg([[0, '#ffffff'], [0.35, tone(hue, 0.35)], [1, mix(hue, k.ink, 0.35)]], 0.2, 0, 0.8, 1);
    return (
      glow(k, x, yy, s * 2.2, s * 2.2, p.bright, 0.5) +
      k.P(`M${f(x)},${f(yy - s * 1.5)}L${f(x + s)},${f(yy - s * 0.3)}L${f(x + s * 0.6)},${f(yy + s * 1.2)}L${f(x - s * 0.6)},${f(yy + s * 1.2)}L${f(x - s)},${f(yy - s * 0.3)}Z`, fill, k.inked(1)) +
      k.P(`M${f(x)},${f(yy - s * 1.5)}L${f(x + s * 0.35)},${f(yy - s * 0.3)}L${f(x)},${f(yy + s * 1.2)}L${f(x - s * 0.35)},${f(yy - s * 0.3)}Z`, '#ffffff', ' opacity=".45"') +
      k.S(`M${f(x - s)},${f(yy - s * 0.3)}H${f(x + s)}`, k.ink, 0.6, ' opacity=".6"')
    );
  };
  const spots: Array<[number, number, number]> = [
    [-80, y + 26, 10],
    [-62, y - 30, 8.5],
    [0, y - 64, 10],
    [64, y - 26, 8.5],
    [82, y + 30, 10],
  ];
  let back = '';
  for (const [x, yy] of spots) back += k.S(`M${f(x * 0.7)},-2Q${f(x * 1.05)},${f((yy - 2) / 2)} ${f(x)},${f(yy)}`, p.bright, 1, ' opacity=".55" stroke-dasharray="3 3"');
  for (const [x, yy, s] of spots.slice(1, 4)) back += gem(x, yy, s);
  let front = gem(spots[0][0], spots[0][1], spots[0][2]) + gem(spots[4][0], spots[4][1], spots[4][2]);
  front += glow(k, 0, -4, 46, 12, '#ffffff', 0.5);
  return { back, front };
};

/** Rest: a great eye closes over the subject, and mist settles on the circle. */
const exhaust = (k: Kit, p: MotifPlace): Parts => {
  const cool = mix(p.color, '#a8b8e8', 0.4);
  const y = p.subjectY;
  let back = glow(k, 0, y - 10, 90, 50, cool, 0.35);
  // the closed eye in the air behind the subject: a heavy lid, lashes hanging down
  const ly = y - 74;
  back += k.P(`M-64,${f(ly)}C-34,${f(ly + 32)} 34,${f(ly + 32)} 64,${f(ly)}C34,${f(ly + 20)} -34,${f(ly + 20)} -64,${f(ly)}Z`, k.lg([[0, tone(cool, 0.6)], [1, mix(cool, k.ink, 0.2)]]), k.inked(1.4) + ' opacity=".9"');
  let lashes = '';
  for (let i = 0; i < 7; i++) {
    const t = (i + 0.5) / 7;
    const x = -54 + 108 * t;
    const yy = ly + 3 + Math.sin(t * Math.PI) * 20;
    lashes += `M${f(x)},${f(yy)}l${f((t - 0.5) * 9)},${f(7)}`;
  }
  back += k.S(lashes, mix(k.ink, cool, 0.25), 2.2);
  // a little crescent moon, asleep
  back += k.P(`M74,${f(y - 40)}A12,12 0 1,0 88,${f(y - 22)}A9,9 0 1,1 74,${f(y - 40)}Z`, k.lg([[0, '#ffffff'], [1, '#c8d0ff']]), k.inked(1));
  // mist bands settling on the circle
  let front = '';
  for (const [yy, w, o] of [
    [-24, 96, 0.4],
    [-6, 104, 0.35],
  ] as const)
    front += k.P(`M${f(-w)},${f(yy)}C${f(-w * 0.5)},${f(yy - 8)} ${f(w * 0.5)},${f(yy + 8)} ${f(w)},${f(yy)}L${f(w)},${f(yy + 7)}C${f(w * 0.5)},${f(yy + 15)} ${f(-w * 0.5)},${f(yy - 1)} ${f(-w)},${f(yy + 7)}Z`, tone(cool, 0.3), ` opacity="${f(o)}"`);
  for (const [x, yy] of [
    [-62, -44],
    [-34, -60],
    [52, -50],
  ] as const)
    front += k.E(x, yy, 2, 3.4, '#ffffff', ' opacity=".7"');
  return { back, front };
};

/** Seeking: a compass star on the circle, a lantern beam sweeping, a trail of footprints. */
const search = (k: Kit, p: MotifPlace): Parts => {
  const y = p.subjectY;
  const dir = p.seed < 0.5 ? 1 : -1;
  let back = '';
  // a beam from the subject sweeping down and out across the ground
  back += k.P(`M${f(dir * 10)},${f(y + 10)}L${f(dir * 112)},${f(-30)}L${f(dir * 112)},${f(18)}Z`, k.lg([[0, p.bright, 0.55], [1, p.bright, 0]], dir > 0 ? 0 : 1, 0, dir > 0 ? 1 : 0, 0));
  let front = '';
  // the compass star, flattened onto the circle
  let star = '';
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const r = i % 2 ? 34 : 64;
    const b = a + Math.PI / 8;
    const c = a - Math.PI / 8;
    const tip: Pt = [Math.cos(a) * r, -2 + Math.sin(a) * r * 0.27];
    const l: Pt = [Math.cos(b) * 11, -2 + Math.sin(b) * 11 * 0.27];
    const rr: Pt = [Math.cos(c) * 11, -2 + Math.sin(c) * 11 * 0.27];
    star += path([rr, tip, l]);
  }
  front += k.P(star, k.lg([[0, '#ffffff'], [1, p.bright]], 0, 0, 0, 1), k.inked(1) + ' opacity=".95"');
  front += k.E(0, -2, 8, 2.6, p.color, k.inked(0.8));
  // footprints leading off the circle, the way the beam points
  for (let i = 0; i < 4; i++) {
    const x = dir * (40 + i * 18);
    const yy = 14 - i * 3 + (i % 2 ? -3 : 3);
    front += k.E(x, yy, 3.2, 1.6, p.bright, ` opacity="${f(0.9 - i * 0.15)}"`) + k.C(x + dir * 3.6, yy - 0.4, 0.9, p.bright, ` opacity="${f(0.9 - i * 0.15)}"`);
  }
  front += sparkle(k, dir * 104, -12, 5, '#ffffff', 0.95);
  return { back, front };
};

/** The great returning: a spoked wheel turns behind the subject, trailing light. */
const wheel = (k: Kit, p: MotifPlace): Parts => {
  const y = p.subjectY;
  const R = 62;
  const turn = p.seed * Math.PI;
  let back = '';
  // motion trails around the rim
  back += k.S(arc(0, y, R + 14, R + 14, -2.6 + turn, -1.2 + turn), p.bright, 3, ' opacity=".55"') + k.S(arc(0, y, R + 14, R + 14, 0.5 + turn, 1.9 + turn), p.bright, 3, ' opacity=".55"');
  const rimFill = k.lg([[0, '#ffffff'], [0.4, p.bright], [1, p.color]], 0, 0, 1, 1);
  const rim = arc(0, y, R, R, 0, Math.PI * 2, 40) + arc(0, y, R - 9, R - 9, Math.PI * 2, 0, 40);
  back += k.P(rim, rimFill, k.inked(1.3) + ' fill-rule="evenodd"');
  let spokes = '';
  for (let i = 0; i < 8; i++) {
    const a = turn + (i / 8) * Math.PI * 2;
    spokes += `M${f(Math.cos(a) * 14)},${f(y + Math.sin(a) * 14)}L${f(Math.cos(a) * (R - 8))},${f(y + Math.sin(a) * (R - 8))}`;
  }
  back += k.S(spokes, k.ink, 4.6) + k.S(spokes, p.bright, 2.4);
  // studs on the rim
  for (let i = 0; i < 8; i++) {
    const a = turn + ((i + 0.5) / 8) * Math.PI * 2;
    back += k.C(Math.cos(a) * (R - 4.5), y + Math.sin(a) * (R - 4.5), 1.6, '#ffffff');
  }
  back += k.C(0, y, 15, k.rg([[0, '#ffffff'], [1, p.color]]), k.inked(1.2));
  const front = sparkle(k, R * 0.8, y - R * 0.8, 5, '#ffffff', 0.95) + sparkle(k, -R * 0.9, y + R * 0.6, 4, '#ffffff', 0.9);
  return { back, front };
};

/** Nip: a bud closes over the moment, pinched shut at its tip. */
const nip = (k: Kit, p: MotifPlace): Parts => {
  const y = p.subjectY;
  const petal = k.lg([[0, '#ffe8f2'], [0.55, mix('#f38ab4', p.color, 0.3)], [1, mix('#b03a6a', k.ink, 0.3)]], 0.2, 0, 0.8, 1);
  const sepal = k.lg([[0, MATERIALS.leaf[0]], [0.5, MATERIALS.leaf[1]], [1, MATERIALS.leaf[2]]], 0, 0, 1, 1);
  const tip = y - 74;
  let back = glow(k, 0, y, 70, 70, p.bright, 0.3);
  // the back petal, folding in over the top
  back += k.P(`M0,-6C-60,-10 -78,${f(y - 10)} 0,${f(tip)}C78,${f(y - 10)} 60,-10 0,-6Z`, petal, k.inked(1.4));
  back += k.S(`M0,${f(tip + 6)}C-6,${f(y - 20)} -4,-30 0,-10`, mix('#b03a6a', k.ink, 0.2), 1, ' opacity=".6"');
  // the front: two side petals closing in from below, and the sepals that pinch
  let front = k.P(`M-4,-4C-56,-8 -82,${f(y + 10)} -40,${f(y - 34)}C-46,${f(y - 6)} -40,-18 -4,-4Z`, petal, k.inked(1.3));
  front += k.P(`M4,-4C56,-8 82,${f(y + 10)} 40,${f(y - 34)}C46,${f(y - 6)} 40,-18 4,-4Z`, petal, k.inked(1.3));
  front += k.P('M0,2C-30,2 -52,-10 -60,-30C-40,-22 -20,-14 0,-10C20,-14 40,-22 60,-30C52,-10 30,2 0,2Z', sepal, k.inked(1.2));
  // the pinch at the tip: two fingers of leaf meeting
  front += k.P(`M-14,${f(tip - 8)}C-6,${f(tip - 4)} -2,${f(tip + 2)} 0,${f(tip + 6)}C-6,${f(tip + 2)} -12,${f(tip)} -18,${f(tip - 2)}Z`, sepal, k.inked(1));
  front += k.P(`M14,${f(tip - 8)}C6,${f(tip - 4)} 2,${f(tip + 2)} 0,${f(tip + 6)}C6,${f(tip + 2)} 12,${f(tip)} 18,${f(tip - 2)}Z`, sepal, k.inked(1));
  front += k.S(`M-24,${f(tip - 2)}l-6,-3M24,${f(tip - 2)}l6,-3M-22,${f(tip + 6)}l-7,1M22,${f(tip + 6)}l7,1`, p.bright, 1.4);
  return { back, front };
};

const LIST: Record<MotifKind, MotifDef['draw']> = {
  damage,
  destroy,
  drain,
  heal,
  draw,
  bounce,
  buff,
  debuff,
  summon,
  extraTurn,
  energy,
  exhaust,
  search,
  wheel,
  nip,
};

export const MOTIFS: Readonly<Record<MotifKind, MotifDef>> = Object.freeze(
  Object.fromEntries(Object.entries(LIST).map(([kind, fn]) => [kind, { kind: kind as MotifKind, draw: fn }])) as Record<MotifKind, MotifDef>,
);
