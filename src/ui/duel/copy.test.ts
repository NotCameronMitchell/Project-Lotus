/**
 * The copy test (plan 5.9): every string of the duel copy module passes 0b's banned list
 * (as 3.5 adapts it for UI copy: bare "tap" is allowed as the touch gesture, "tapped" and
 * "untap" are not) and the length limits of 0b.5 (labels: three words and 12 characters,
 * two allow-listed; reminder lines: 120 characters).
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseSync } from 'vite';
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

describe('player-facing strings outside the copy module (WP14-PHONE-08, CONTENT-05)', () => {
  /**
   * Literal text in every component of src/ui (each .tsx file under it but the dev Gallery and
   * tests): string literals, the text parts of template literals, and JSX text, read from the
   * parsed source so quotes in JSX text and `${…}` parts cannot confuse it. Module paths, object
   * keys, type literals and code attributes (class, data-*, id, key, style, …) are skipped, and so
   * is a string whose every word looks like code (a class list, an id, a key). New player-facing
   * text belongs in copy.ts; whatever literal text remains must still pass 0b.
   */
  const ui = fileURLToPath(new URL('../', import.meta.url));
  const CODE_ATTR = /^(class|className|key|id|style|role|type|for|htmlFor|href|src|viewBox|d|fill|stroke|data-.*|aria-hidden|aria-live|inputMode|autoComplete|loading|decoding|width|height|x|y|cx|cy|r|rx|ry|points|transform)$/;
  const CODE_WORD = /^[a-z][A-Za-z0-9]*(?:[-_:./][A-Za-z0-9]*)*$|^[.#[]|^[^A-Za-z]*$/;
  const sources = (dir: string): string[] =>
    readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
      e.isDirectory() ? sources(join(dir, e.name)) : e.name.endsWith('.tsx') && !e.name.includes('.test.') && e.name !== 'Gallery.tsx' ? [join(dir, e.name)] : [],
    );
  type AstNode = { type: string; [k: string]: unknown };
  const textsOf = (file: string): string[] => {
    const { program, errors } = parseSync(file, readFileSync(file, 'utf8'), { lang: 'tsx' });
    expect(errors, file).toEqual([]);
    const out: string[] = [];
    const visit = (v: unknown): void => {
      if (Array.isArray(v)) return v.forEach(visit);
      if (!v || typeof v !== 'object' || typeof (v as AstNode).type !== 'string') return;
      const n = v as AstNode;
      switch (n.type) {
        case 'ImportDeclaration':
        case 'ExportAllDeclaration':
        case 'ImportExpression':
        case 'TSImportType':
        case 'TSLiteralType':
          return;
        case 'JSXAttribute': {
          const name = n.name as { type: string; name: unknown };
          const id = name.type === 'JSXNamespacedName' ? (name.name as { name: string }).name : (name.name as string);
          if (CODE_ATTR.test(id)) return;
          break;
        }
        case 'Property':
          if (!n.computed) return visit(n.value);
          break;
        case 'Literal':
          if (typeof n.value === 'string') out.push(n.value);
          return;
        case 'TemplateLiteral':
          for (const q of n.quasis as Array<{ value: { cooked: string | null; raw: string } }>) out.push(q.value.cooked ?? q.value.raw);
          return visit(n.expressions);
        case 'JSXText':
          out.push((n.value as string).replace(/\s+/g, ' ').trim());
          return;
      }
      for (const [k, c] of Object.entries(n)) if (k !== 'type' && k !== 'start' && k !== 'end') visit(c);
    };
    visit(program);
    return out.filter((t) => /[A-Za-z]/.test(t) && !t.split(/\s+/).filter(Boolean).every((w) => CODE_WORD.test(w)));
  };
  const literals = (): Array<[string, string]> =>
    sources(ui).flatMap((f) => textsOf(f).map((t): [string, string] => [relative(ui, f).split(sep).join('/'), t]));

  it('finds the literal text it scans, in every part of the UI', () => {
    const all = literals();
    expect(all.length).toBeGreaterThan(400);
    expect(all.some(([f, s]) => f === 'duel/Bars.tsx' && s === 'Duel log')).toBe(true);
    // outside the duel: Settings, the run end and a shared component
    expect(all.some(([f, s]) => f === 'screens/SettingsScreen.tsx' && s === 'Reset all progress?')).toBe(true);
    expect(all.some(([f, s]) => f === 'screens/SettingsScreen.tsx' && s === 'Project Lotus · an original card duel in a moonlit garden.')).toBe(true);
    expect(new Set(all.map(([f]) => f.split('/')[0])).size).toBeGreaterThanOrEqual(5);
    // code is not text: class lists, test ids, module paths, keys
    expect(all.some(([, s]) => s === 'counter is-button' || s === 'menu-tips' || s.startsWith('../'))).toBe(false);
  });

  it('has no banned term in any literal of src/ui/**/*.tsx', () => {
    for (const [f, s] of literals()) {
      expect(BANNED_UI_TEXT.test(s), `${f}: ${s}`).toBe(false);
      expect(EXHAUST_LABEL.test(s), `${f}: ${s}`).toBe(false);
      expect(OTHER_CARD_TYPES.test(s), `${f}: ${s}`).toBe(false);
    }
  });

  const dir = new URL('./', import.meta.url);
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
