/**
 * The icon set (AU-03) and the frame helpers built on it (AU-02): every keyword and element has
 * an icon, every icon is drawable, emoji glyphs map to the icons that mean the same thing, and
 * Spur lines and timings are read the way the card frames show them.
 */
import { describe, expect, it } from 'vitest';
import { ELEMENTS, KEYWORD_INFO } from '../../../engine/types';
import type { CardDef, Keyword } from '../../../engine/types';
import { CARDS, describeCard } from '../../../data';
import { cardTiming, parseSpurLine } from '../CardFace';
import { ELEMENT_ICON, glyphIcon, iconGlyphs, iconParts, KEYWORD_ICON } from './glyphs';
import { ICON_NAMES, ICONS } from './iconData';

describe('the icon set', () => {
  it('has about forty or more icons, each with at least one drawn path on the 24 grid', () => {
    expect(ICON_NAMES.length).toBeGreaterThanOrEqual(40);
    for (const name of ICON_NAMES) {
      const d = ICONS[name] as { t?: string; s?: string; f?: string };
      const paths = [d.t, d.s, d.f].filter((p): p is string => !!p);
      expect(paths.length, name).toBeGreaterThan(0);
      for (const p of paths) {
        expect(p, name).toMatch(/^[Mm]/);
        // Every coordinate stays on the 24-unit canvas (a little bleed for round caps).
        // (An arc's rotation angle is not a coordinate.)
        const coords = p.replace(/([Aa])\s*([\d.]+)[\s,]+([\d.]+)[\s,]+-?[\d.]+/g, '$1$2 $3');
        for (const n of coords.match(/-?\d*\.?\d+/g) ?? []) expect(Math.abs(Number(n)), `${name}: ${n}`).toBeLessThanOrEqual(26);
      }
    }
  });

  it('names an icon for all 18 keywords and the five elements, each a different drawing', () => {
    const kws = Object.keys(KEYWORD_INFO) as Keyword[];
    expect(kws).toHaveLength(18);
    for (const k of kws) expect(ICON_NAMES).toContain(KEYWORD_ICON[k]);
    expect(new Set(kws.map((k) => KEYWORD_ICON[k])).size).toBe(18);
    for (const e of ELEMENTS) expect(ICON_NAMES).toContain(ELEMENT_ICON[e]);
  });

  it("covers the plan's list: Bud, Thicket, Spur, Tailwind, Till dawn, Herbarium, Almanac, Reseed, Moonpath", () => {
    for (const n of ['bud', 'thicket', 'spur', 'tailwind', 'tillDawn', 'herbarium', 'almanac', 'reseed', 'moonpath', 'windsown', 'handsown']) {
      expect(ICON_NAMES).toContain(n);
    }
  });
});

/**
 * The area a path's closed outline encloses (shoelace over each subpath, arcs and curves
 * flattened), for the absolute and relative M, L, H, V, C, Q, A and Z commands the set uses.
 */
function pathArea(d: string): number {
  const tokens = d.match(/[MmLlHhVvCcQqAaZz]|-?\d*\.?\d+(?:e-?\d+)?/g) ?? [];
  let i = 0;
  let cmd = '';
  let x = 0;
  let y = 0;
  let sx = 0;
  let sy = 0;
  let pts: Array<[number, number]> = [];
  let total = 0;
  const close = () => {
    let a = 0;
    for (let k = 0; k < pts.length; k++) {
      const [x1, y1] = pts[k];
      const [x2, y2] = pts[(k + 1) % pts.length];
      a += x1 * y2 - x2 * y1;
    }
    total += Math.abs(a) / 2;
    pts = [];
  };
  const num = () => Number(tokens[i++]);
  while (i < tokens.length) {
    if (/[A-Za-z]/.test(tokens[i])) cmd = tokens[i++];
    const rel = cmd === cmd.toLowerCase();
    const ox = rel ? x : 0;
    const oy = rel ? y : 0;
    switch (cmd.toUpperCase()) {
      case 'M':
        if (pts.length) close();
        x = ox + num();
        y = oy + num();
        sx = x;
        sy = y;
        pts.push([x, y]);
        cmd = rel ? 'l' : 'L';
        break;
      case 'L':
        x = ox + num();
        y = oy + num();
        pts.push([x, y]);
        break;
      case 'H':
        x = ox + num();
        pts.push([x, y]);
        break;
      case 'V':
        y = oy + num();
        pts.push([x, y]);
        break;
      case 'C':
      case 'Q': {
        const n = cmd.toUpperCase() === 'C' ? 3 : 2;
        const c: Array<[number, number]> = [[x, y]];
        for (let k = 0; k < n; k++) c.push([ox + num(), oy + num()]);
        for (let t = 1; t <= 16; t++) {
          let layer = c.map((p) => [...p] as [number, number]);
          while (layer.length > 1) layer = layer.slice(1).map((p, k) => [layer[k][0] + (p[0] - layer[k][0]) * (t / 16), layer[k][1] + (p[1] - layer[k][1]) * (t / 16)]);
          pts.push(layer[0]);
        }
        [x, y] = c[n];
        break;
      }
      case 'A': {
        let rx = Math.abs(num());
        let ry = Math.abs(num());
        const phi = (num() * Math.PI) / 180;
        const large = num() !== 0;
        const sweep = num() !== 0;
        const x2 = ox + num();
        const y2 = oy + num();
        // Endpoint to centre parameterisation (SVG 1.1, F.6.5).
        const dx = (x - x2) / 2;
        const dy = (y - y2) / 2;
        const x1p = Math.cos(phi) * dx + Math.sin(phi) * dy;
        const y1p = -Math.sin(phi) * dx + Math.cos(phi) * dy;
        const lam = (x1p * x1p) / (rx * rx) + (y1p * y1p) / (ry * ry);
        if (lam > 1) {
          rx *= Math.sqrt(lam);
          ry *= Math.sqrt(lam);
        }
        const sq = Math.max(0, (rx * rx * ry * ry - rx * rx * y1p * y1p - ry * ry * x1p * x1p) / (rx * rx * y1p * y1p + ry * ry * x1p * x1p));
        const co = (large === sweep ? -1 : 1) * Math.sqrt(sq);
        const cxp = (co * rx * y1p) / ry;
        const cyp = (-co * ry * x1p) / rx;
        const cx = Math.cos(phi) * cxp - Math.sin(phi) * cyp + (x + x2) / 2;
        const cy = Math.sin(phi) * cxp + Math.cos(phi) * cyp + (y + y2) / 2;
        const ang = (ux: number, uy: number, vx: number, vy: number) => Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy);
        const t1 = ang(1, 0, (x1p - cxp) / rx, (y1p - cyp) / ry);
        let dt = ang((x1p - cxp) / rx, (y1p - cyp) / ry, (-x1p - cxp) / rx, (-y1p - cyp) / ry);
        if (!sweep && dt > 0) dt -= 2 * Math.PI;
        if (sweep && dt < 0) dt += 2 * Math.PI;
        for (let k = 1; k <= 32; k++) {
          const t = t1 + (dt * k) / 32;
          pts.push([cx + rx * Math.cos(t) * Math.cos(phi) - ry * Math.sin(t) * Math.sin(phi), cy + rx * Math.cos(t) * Math.sin(phi) + ry * Math.sin(t) * Math.cos(phi)]);
        }
        x = x2;
        y = y2;
        break;
      }
      case 'Z':
        close();
        x = sx;
        y = sy;
        break;
      default:
        throw new Error(`unknown path command ${cmd}`);
    }
  }
  if (pts.length) close();
  return total;
}

describe('the element icons at pip size (P8-ART-03, P8-PROD-01)', () => {
  it('measures a circle and a half disc', () => {
    expect(pathArea('M3.6 12a8.4 8.4 0 1 0 16.8 0a8.4 8.4 0 1 0 -16.8 0Z')).toBeCloseTo(Math.PI * 8.4 * 8.4, 0);
    expect(pathArea('M12 3.6A8.4 8.4 0 0 0 12 20.4Z')).toBeCloseTo((Math.PI * 8.4 * 8.4) / 2, 0);
  });

  it('draws Shade as a moon in shadow: a solid body over most of the disc, not an empty ring', () => {
    // At 8 px a stroked ring (even with its soft tint) reads as an empty pip or an "O". The
    // shadowed body is solid, so the icon reads as a moon with a lit crescent at any size.
    const shade = ICONS.shade as { t?: string; s?: string; f?: string };
    expect(shade.f, 'Shade has a solid layer').toBeTruthy();
    const disc = Math.PI * 8.4 * 8.4;
    const solid = pathArea(shade.f ?? '') / disc;
    expect(solid).toBeGreaterThan(0.5);
    // ... and a lit crescent is left: it is no plain filled disc either.
    expect(solid).toBeLessThan(0.85);
  });
});

describe('glyphs drawn as icons', () => {
  it('maps the data and copy emoji to icons, with or without the variation selector', () => {
    expect(glyphIcon('🌬️')).toBe('windsown');
    expect(glyphIcon('🌬')).toBe('windsown');
    expect(glyphIcon('✴️')).toBe('spur');
    expect(glyphIcon('🥀')).toBe('fallen');
    expect(glyphIcon('❤')).toBe('life');
    for (const e of ELEMENTS) expect(glyphIcon(['🌸', '🌊', '🌑', '🔥', '🪨'][ELEMENTS.indexOf(e)])).toBe(ELEMENT_ICON[e]);
    // Relic and opponent glyphs keep their emoji.
    expect(glyphIcon('🦊')).toBeNull();
    for (const g of iconGlyphs()) expect(ICON_NAMES).toContain(glyphIcon(g));
  });

  it('splits a line of copy into text and icons', () => {
    expect(iconParts('Elk falls 🥀 · Old Ruo −4')).toEqual(['Elk falls ', { icon: 'fallen' }, ' · Old Ruo −4']);
    expect(iconParts('🌬️ Windsown')).toEqual([{ icon: 'windsown' }, ' Windsown']);
    expect(iconParts('plain')).toEqual(['plain']);
    expect(iconParts('')).toEqual(['']);
  });
});

describe('Spur lines (AU-02: a cost chip, then the effect)', () => {
  it('reads the energy, element pips and life of a printed Spur', () => {
    expect(parseSpurLine('Spur 1🔥, lose 2 life: Deal 1 damage to any target.')).toEqual({
      cost: { generic: 1, pips: ['ember'] },
      life: 2,
      effect: 'Deal 1 damage to any target.',
    });
    expect(parseSpurLine('Spur 🌊🌊: Draw a card.')).toEqual({ cost: { generic: 0, pips: ['tide', 'tide'] }, life: 0, effect: 'Draw a card.' });
    expect(parseSpurLine('Spur 3: Gain 2 life.')?.cost).toEqual({ generic: 3, pips: [] });
    expect(parseSpurLine('When this arrives: Draw a card.')).toBeNull();
  });

  it('reads every Spur line the cards print, leaving a non-empty effect', () => {
    let spurs = 0;
    for (const def of CARDS) {
      for (const line of describeCard(def)) {
        if (!line.startsWith('Spur')) continue;
        const s = parseSpurLine(line);
        expect(s, `${def.id}: ${line}`).not.toBeNull();
        expect(s!.effect.length, `${def.id}: ${line}`).toBeGreaterThan(0);
        spurs++;
      }
    }
    expect(spurs).toBeGreaterThan(0);
  });
});

describe('timing frames (AU-02)', () => {
  it('rites are Windsown or Handsown; a spirit is Windsown only with the keyword; others have none', () => {
    const rites = CARDS.filter((c) => c.type === 'rite');
    const timings = new Set(rites.map((c) => cardTiming(c)));
    expect(timings).toEqual(new Set(['windsown', 'handsown']));
    const windSpirit = CARDS.find((c) => c.type === 'spirit' && c.keywords?.includes('windsown')) as CardDef;
    expect(cardTiming(windSpirit)).toBe('windsown');
    const plainSpirit = CARDS.find((c) => c.type === 'spirit' && !c.keywords?.includes('windsown')) as CardDef;
    expect(cardTiming(plainSpirit)).toBeNull();
    for (const c of CARDS.filter((d) => d.type === 'talisman' || d.type === 'shrine')) expect(cardTiming(c)).toBeNull();
  });
});
