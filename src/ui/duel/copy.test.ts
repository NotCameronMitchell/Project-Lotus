/**
 * The copy test (plan 5.9): every string of the duel copy module passes 0b's banned list
 * (as 3.5 adapts it for UI copy: bare "tap" is allowed as the touch gesture, "tapped" and
 * "untap" are not) and the length limits of 0b.5 (labels: three words and 12 characters,
 * two allow-listed; reminder lines: 120 characters).
 */
import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { initGameDb } from '../../data';
import { REASONS } from '../../engine/bud';
import { almanacText } from '../almanac/content';
import {
  ALLOWED_LONG_LABELS,
  BUTTON,
  MENU,
  REASON_TEXT,
  RESUME_HINT,
  SHORT,
  STATIC,
  TRIGGER_LABEL,
  allCopy,
  allLabels,
  allReminders,
  buddingTitle,
  whileYouSlept,
} from './copy';

/** 0b.2 with round 2's additions; the same list as content.test.ts minus bare "tap"/"taps". */
const BANNED_UI_TEXT = new RegExp(
  '\\b(' +
    [
      'instant', 'instants', 'sorcery', 'sorceries', 'flash', 'mana', 'tapped', 'untap\\w*', 'graveyard',
      'the stack', 'priority', 'counter', 'countered', 'counterspell', 'respond\\w*', 'response', 'in response',
      'resolve', 'resolves', 'resolved', 'trample', 'first strike', 'haste', 'vigilance', 'lifelink', 'deathtouch',
      'fizzle\\w*', 'activat\\w*', 'split second', 'channel', 'burst', 'trigger\\w*', 'triggered ability', 'turn player',
      'apnap', 'fast rite', 'slow rite', 'focus',
    ].join('|') +
    ')\\b',
  'i',
);
/** 0b.2: "Exhaust —" or "Exhaust:" as an ability label. */
const EXHAUST_LABEL = /\bExhaust\s*[:—]/;
/** Another game's card-type words: ours are spirit, rite, talisman and shrine (DOC-04). */
const OTHER_CARD_TYPES = /\b(creatures?|planeswalkers?|enchantments?|artifacts?|sorcer(y|ies))\b/i;
/** Sleep words describe the player only (0b): never a spirit sleeping. */
const SPIRIT_SLEEPS = /\b(spirit|it|she|he|they) (sleeps?|slept)\b/i;

describe('the duel copy module (plan 5.9)', () => {
  it('has no banned term in any string', () => {
    const all = allCopy();
    expect(all.length).toBeGreaterThan(150);
    for (const s of all) {
      expect(BANNED_UI_TEXT.test(s), s).toBe(false);
      expect(EXHAUST_LABEL.test(s), s).toBe(false);
      expect(SPIRIT_SLEEPS.test(s), s).toBe(false);
      expect(OTHER_CARD_TYPES.test(s), s).toBe(false);
    }
  });

  it('the Almanac text passes the same list (FC-01; release step 6)', () => {
    initGameDb();
    const text = almanacText();
    expect(text.length).toBeGreaterThan(150);
    for (const s of text) {
      expect(BANNED_UI_TEXT.test(s), s).toBe(false);
      expect(EXHAUST_LABEL.test(s), s).toBe(false);
      expect(SPIRIT_SLEEPS.test(s), s).toBe(false);
      expect(OTHER_CARD_TYPES.test(s), s).toBe(false);
    }
  });

  it('the banned list catches what it must and lets the touch gesture through', () => {
    for (const s of ['Counter it', 'It resolves', 'tapped out', 'untaps', 'triggers', 'Respond now', 'priority', 'the stack', 'Burst'])
      expect(BANNED_UI_TEXT.test(s), s).toBe(true);
    for (const s of ['Tap a blocker, then an attacker.', 'tap to stay', 'Unfurl', 'The pod bursts open']) expect(BANNED_UI_TEXT.test(s), s).toBe(false);
  });

  it('labels are at most three words and 12 characters (two allow-listed)', () => {
    for (const l of allLabels()) {
      if (ALLOWED_LONG_LABELS.includes(l)) continue;
      expect([...l].length, l).toBeLessThanOrEqual(12);
      expect(l.split(/\s+/).length, l).toBeLessThanOrEqual(3);
    }
    // The allow-list is exactly 0b.5's two.
    expect([...ALLOWED_LONG_LABELS].sort()).toEqual(['Confirm blocks', 'When attacking']);
    expect(BUTTON.confirmBlocks).toBe('Confirm blocks');
    expect(TRIGGER_LABEL.attack).toBe('When attacking');
  });

  it('reminder lines are at most 120 characters', () => {
    for (const r of allReminders()) expect([...r].length, r).toBeLessThanOrEqual(120);
  });

  it('holds 5.9 and 0b wording exactly', () => {
    expect(STATIC.budReminder).toBe('Cast cards, Spurs and abilities wait in the Bud. When both players let it be, the newest unfurls first.');
    expect(STATIC.apnapTip).toBe("Both sides' abilities at once? Those of the player whose turn it isn't unfurl first.");
    expect(STATIC.offeringDetail).toBe('Offered as you cast: a nipped rite still costs them.');
    expect(RESUME_HINT).toEqual({ draw: 'Dawn · before the draw', blocks: 'Before blocks', damage2: 'Between blows', main2: 'After blows', cleanup: 'After Dusk' });
    expect(buddingTitle('Cinder Arrow', 'their Elk in the Bracken')).toBe('Budding · Cinder Arrow → their Elk in the Bracken');
    expect(whileYouSlept('Old Ruo', { casts: ['Receding Wave'], attackers: 2, lifeLost: 3 })).toBe(
      'While you slept: Old Ruo cast Receding Wave, attacked with 2, you lost 3.',
    );
    expect(whileYouSlept('Old Ruo', { casts: [], attackers: 0, lifeLost: 0 })).toBeNull();
    // One name for the wake setting (the Settings screen reads MENU.wake too), and the turn
    // number once in the duel menu: its line, not the title (P3-PROD-06).
    expect(MENU.wake).toBe('Wake me');
    expect(MENU.title).toBe('Duel menu');
    expect(MENU.title).not.toMatch(/Turn/);
  });

  it("repeats the engine's validateAction reasons word for word (5.9's table)", () => {
    const engine: Record<string, string> = REASONS;
    for (const key of ['handsown', 'mainOnly', 'sick', 'exhausted', 'budFull', 'budFirst', 'notYourSay', 'life', 'chooseFirst'] as const) {
      expect(REASON_TEXT[key], key).toBe(engine[key]);
    }
  });

  it('a 24-character card name fits the Budding title without being cut (it wraps, CSS)', () => {
    const name = 'Two Claws, No Patience!!'.slice(0, 24);
    expect(buddingTitle(name)).toBe(`Budding · ${name}`);
  });
});

describe('player-facing strings outside the copy module (WP14-PHONE-08)', () => {
  /**
   * Literal text in the duel's components: JSX text and the attributes a player can see or hear
   * (title, aria-label, aria-description, alt, placeholder), with `${…}` parts taken out. New
   * player-facing text belongs in copy.ts; whatever literal text remains must still pass 0b.
   */
  const dir = new URL('./', import.meta.url);
  const literals = (): Array<[string, string]> => {
    const out: Array<[string, string]> = [];
    for (const f of readdirSync(dir).filter((x) => x.endsWith('.tsx') && !x.includes('.test.'))) {
      const src = readFileSync(new URL(f, dir), 'utf8')
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .replace(/^\s*\/\/.*$/gm, '');
      const attr = /(?:title|aria-label|aria-description|alt|placeholder)=(?:"([^"]*)"|\{`([^`]*)`\}|\{'([^']*)'\}|\{"([^"]*)"\})/g;
      for (const m of src.matchAll(attr)) out.push([f, (m[1] ?? m[2] ?? m[3] ?? m[4]).replace(/\$\{[^}]*\}/g, 'X')]);
      for (const m of src.matchAll(/>\s*([A-Za-z][^<>{}]*?)\s*</g)) out.push([f, m[1]]);
    }
    return out;
  };

  it('finds the literal text it scans', () => {
    const all = literals();
    expect(all.length).toBeGreaterThan(40);
    expect(all.some(([f, s]) => f === 'Bars.tsx' && s === 'Duel log')).toBe(true);
  });

  it('has no banned term in any literal of src/ui/duel/*.tsx', () => {
    for (const [f, s] of literals()) {
      expect(BANNED_UI_TEXT.test(s), `${f}: ${s}`).toBe(false);
      expect(EXHAUST_LABEL.test(s), `${f}: ${s}`).toBe(false);
    }
  });

  it('the hand preview and the Tailwind chip read their words from the copy module', () => {
    const preview = readFileSync(new URL('HandPreview.tsx', dir), 'utf8');
    expect(preview).not.toMatch(/'Play · choose target'|'Play shrine'/);
    const bars = readFileSync(new URL('Bars.tsx', dir), 'utf8');
    expect(bars).not.toMatch(/ready energy to carry/);
    expect(STATIC.tailwindReminder).toBe("Ready energy you're holding that can carry a Windsown card or Spur in.");
    expect(BUTTON.tailwind).toBe('Tailwind');
    expect(SHORT.chooseTarget).toBe('choose target');
  });
});

describe('docs/DESIGN.md, the rules page Settings links (RR-02)', () => {
  /**
   * R1 rewrote DESIGN.md's player-facing parts (card types, duel rules with combat and
   * keywords, mobile UX and a glossary) in 0b's words and wrapped them in
   * `<!-- player-facing -->` … `<!-- /player-facing -->`. The checks below read every marked
   * block, with `code` taken out and bare "tap" allowed as the gesture (as for the copy module),
   * and fail if the markers go missing.
   */
  const playerFacing = (md: string): string[] =>
    [...md.matchAll(/<!--\s*player-facing\s*-->([\s\S]*?)<!--\s*\/player-facing\s*-->/g)].map((m) => m[1].replace(/`[^`\n]*`/g, ''));
  const design = readFileSync(new URL('../../../docs/DESIGN.md', import.meta.url), 'utf8');
  const blocks = playerFacing(design);

  it('the marker extraction finds marked text and the banned list reads it', () => {
    const sample = 'intro\n<!-- player-facing -->\n## Glossary\nIt resolves `resolve()` here.\n<!-- /player-facing -->\nafter the stack';
    const got = playerFacing(sample);
    expect(got).toHaveLength(1);
    expect(got[0]).not.toContain('resolve()');
    expect(got[0]).not.toContain('after the stack');
    expect(BANNED_UI_TEXT.test(got[0])).toBe(true);
  });

  it('has no other games\' terms and no "Exhaust:" label in its player-facing text', () => {
    expect(blocks.length).toBeGreaterThan(0);
    for (const b of blocks) {
      for (const line of b.split('\n')) {
        expect(BANNED_UI_TEXT.test(line), line).toBe(false);
        expect(EXHAUST_LABEL.test(line), line).toBe(false);
        expect(SPIRIT_SLEEPS.test(line), line).toBe(false);
        expect(OTHER_CARD_TYPES.test(line), line).toBe(false);
      }
    }
  });

  it('marks the card types, the duel rules, the keywords, the mobile UX and a glossary as player-facing', () => {
    const all = blocks.join('\n');
    expect(all).toMatch(/^#+ .*Card types/im);
    expect(all).toMatch(/^#+ .*Mobile UX/im);
    expect(all).toMatch(/^#+ .*Duel rules/im);
    expect(all).toMatch(/^#+ .*Keywords/im);
    expect(all).toMatch(/^#+ .*Glossary/im);
  });
});
