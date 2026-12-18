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
