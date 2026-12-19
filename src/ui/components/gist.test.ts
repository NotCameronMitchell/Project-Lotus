import { beforeAll, describe, expect, it } from 'vitest';
import { CARDS, initGameDb } from '../../data';
import { compactGist, gistFits, gistIsKeywords, gistRoom, gistSource, gistTextWidth, tightRules, wrapGist } from './gist';

beforeAll(() => initGameDb());

describe('the compact gist (P5-PROD-05)', () => {
  it('measures text from the advance table, with a small margin', () => {
    expect(gistTextWidth('')).toBe(0);
    // "Draw 2" at 11 px: D .72, r .41, a .58, w .85, space .24, 2 .63 = 3.43 em
    expect(gistTextWidth('Draw 2')).toBeCloseTo(3.43 * 11 * 1.03, 5);
    expect(gistTextWidth('mm')).toBeGreaterThan(gistTextWidth('ii') * 3);
  });

  it('has room for the plate on a 104 px face, less the timing bar', () => {
    const room = gistRoom(104, false);
    expect(room).toBeGreaterThan(88);
    expect(room).toBeLessThan(92);
    expect(gistRoom(104, true)).toBeCloseTo(room - 3, 5);
  });

  it('wraps between words, greedily, and keeps a first-line lead', () => {
    const room = gistTextWidth('Deal 2 to random') + 0.5;
    expect(wrapGist('Deal 2 to random enemy', room)).toEqual(['Deal 2 to random', 'enemy']);
    expect(wrapGist('Deal 2 to random enemy', room, gistTextWidth('Deal '))).toEqual(['Deal 2 to', 'random enemy']);
    expect(gistFits('Deal 2 to random enemy', room)).toBe(true);
    expect(gistFits('Deal 2 to random enemy, twice and again', room)).toBe(false);
    expect(gistFits('Deal 2 to random enemy, twice and again', room, 0, 11, 3)).toBe(true);
    // a word wider than the line never fits
    expect(gistFits('Unbreakablewordwiderthanroom', 40)).toBe(false);
  });

  it('tries terse, then tighter, then three lines, then the first sentence, then a cut', () => {
    const tiers = [0, 0, 0, 0, 0, 0];
    for (const def of CARDS) {
      const g = compactGist(def, gistRoom(104, false));
      tiers[g.tier]++;
      expect(g.lines, def.id).toBe(g.tier === 0 || g.tier === 1 || g.tier === 3 || gistIsKeywords(def) ? 2 : 3);
      expect(g.cut, def.id).toBe(g.tier === 5);
      // whatever it shows fits its lines
      const body = g.text.replace(/^Spur[^:]*: /u, '');
      if (!/^Spur/u.test(g.text)) expect(gistFits(body, gistRoom(104, false), 0, 11, g.lines), def.id).toBe(true);
    }
    // most cards read whole in two lines
    expect(tiers[0] + tiers[1]).toBeGreaterThan(CARDS.length * 0.6);
  });

  it('never gives a keywords-only spirit a third line: the icon rail already shows them (P10-ART-01)', () => {
    for (const w of [104, 106.7, 116.7]) {
      for (const def of CARDS) {
        if (!gistIsKeywords(def)) continue;
        const g = compactGist(def, gistRoom(w, false));
        expect(g.lines, `${def.id} @${w}`).toBe(2);
        if (g.cut) expect(g.text, def.id).toMatch(/^[A-Z][a-z]+(?:, [A-Z][a-z]+)*…$/);
      }
    }
  });

  it('gives a wider face the same or an earlier try', () => {
    for (const def of CARDS) {
      const narrow = compactGist(def, gistRoom(104, false));
      const wide = compactGist(def, gistRoom(130, false));
      expect(wide.tier <= narrow.tier || wide.lines <= narrow.lines, def.id).toBe(true);
    }
  });

  it('shortens to digits and the short wordings', () => {
    expect(tightRules('Draw two cards.')).toBe('Draw 2');
    expect(tightRules('Your opponent loses 2 life and you gain 2 life.')).toBe('Steal 2 life');
    expect(tightRules('On arrival: Deal 1 damage to target enemy spirit. Draw a card.')).toBe(
      'Arrives: Deal 1 to foe spirit, draw a card',
    );
    expect(tightRules('Target friendly spirit gets +2/+2 and gains Heartsap this turn.')).toBe(
      'Friendly spirit +2/+2, Heartsap this turn',
    );
    expect(tightRules('Put a random spirit card and a random rite card from your deck into your hand.')).toBe(
      'Find random spirit and rite',
    );
  });

  it('sums up a card from its first rules line that is not its keyword line', () => {
    const sp = CARDS.find((c) => c.type === 'spirit' && (c.keywords ?? []).length > 0 && /^On arrival:/.test(gistSource(c)));
    expect(sp).toBeDefined();
  });
});
