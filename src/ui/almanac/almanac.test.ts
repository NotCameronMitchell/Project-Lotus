/**
 * The Almanac's text (FC-01, 5.11): the banned list with round 2's bans, the lengths of 0b.5,
 * and the 0b reminders and the APNAP tip read word for word from the copy keys the Drop 1 Bud
 * sheet uses.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { initGameDb } from '../../data';
import { KEYWORDS, getCardDef } from '../../engine';
import { NOTE, NOTE_IDS, ROUND2, STATIC, WAKE_REMINDER } from '../duel/copy';
import { ALMANAC_TITLE, LIGHT_SLEEP_LINES, WELCOME, WELCOME_UI, WHATS_NEW, almanacText, keywordCard, sections } from './content';
import { SECTION_IDS } from './nav';
import { markNotesSeen, newMeta, hasSeenNote } from '../../run/meta';

beforeAll(initGameDb);

/** The copy test's list (copy.test.ts, 0b.2 with round 2's additions), repeated for the Almanac. */
const BANNED_UI_TEXT = new RegExp(
  '\\b(' +
    [
      'instant',
      'instants',
      'sorcery',
      'sorceries',
      'flash',
      'mana',
      'tapped',
      'untap\\w*',
      'graveyard',
      'the stack',
      'priority',
      'counter',
      'countered',
      'counterspell',
      'respond\\w*',
      'response',
      'in response',
      'resolve',
      'resolves',
      'resolved',
      'trample',
      'first strike',
      'haste',
      'vigilance',
      'lifelink',
      'deathtouch',
      'fizzle\\w*',
      'activat\\w*',
      'split second',
      'channel',
      'burst',
      'trigger\\w*',
      'triggered ability',
      'turn player',
      'apnap',
      'fast rite',
      'slow rite',
      'focus',
    ].join('|') +
    ')\\b',
  'i',
);
const EXHAUST_LABEL = /\bExhaust\s*[:—]/;
const OTHER_CARD_TYPES = /\b(creatures?|planeswalkers?|enchantments?|artifacts?|sorcer(y|ies))\b/i;
const SPIRIT_SLEEPS = /\b(spirit|it|she|he|they) (sleeps?|slept)\b/i;
/** Another game's timing names (LoR) and the "stack"/"graveyard" family, as whole words. */
const OTHER_TIMING = /\b(fast|slow) (spell|speed)\b/i;

const all = (): string[] => [...almanacText(), ...NOTE_IDS.flatMap((id) => [NOTE[id].title, NOTE[id].line, NOTE[id].more ?? ''])].filter(Boolean);

describe('the Almanac text', () => {
  it('has no banned term, no other card type and no sleeping spirit', () => {
    const text = all();
    expect(text.length).toBeGreaterThan(150);
    for (const s of text) {
      expect(BANNED_UI_TEXT.test(s), s).toBe(false);
      expect(EXHAUST_LABEL.test(s), s).toBe(false);
      expect(OTHER_CARD_TYPES.test(s), s).toBe(false);
      expect(SPIRIT_SLEEPS.test(s), s).toBe(false);
      expect(OTHER_TIMING.test(s), s).toBe(false);
    }
  });

  it('keeps titles short and lines readable on a phone', () => {
    for (const s of sections()) {
      expect([...s.title].length, s.title).toBeLessThanOrEqual(24);
      expect([...s.intro].length, s.intro).toBeLessThanOrEqual(90);
      for (const e of s.entries) {
        expect([...e.title].length, e.title).toBeLessThanOrEqual(24);
        for (const l of e.lines) expect([...l].length, l).toBeLessThanOrEqual(150);
      }
    }
  });

  it('welcome and "What\'s new in the Bud": 3 panels, 4 lines, short labels (0b.5)', () => {
    expect(WELCOME).toHaveLength(3);
    expect(WHATS_NEW.title).toBe("What's new in the Bud");
    expect(WHATS_NEW.lines).toHaveLength(4);
    for (const p of WELCOME) expect([...p.line].length, p.line).toBeLessThanOrEqual(120);
    for (const l of WHATS_NEW.lines) expect([...l].length, l).toBeLessThanOrEqual(120);
    for (const v of Object.values(WELCOME_UI)) {
      if (typeof v !== 'string') continue;
      expect([...v].length, v).toBeLessThanOrEqual(12);
      expect(v.split(/\s+/).length, v).toBeLessThanOrEqual(3);
    }
  });

  it('has every section once, in the nav order', () => {
    expect(sections().map((s) => s.id)).toEqual([...SECTION_IDS]);
    expect(ALMANAC_TITLE).toBe('Almanac');
  });

  it("shows the 0b reminders and the APNAP tip word for word, from the Bud sheet's keys", () => {
    const lines = sections().flatMap((s) => s.entries.flatMap((e) => e.lines));
    for (const key of [
      'budReminder',
      'abilityReminder',
      'apnapTip',
      'offeringDetail',
      'spurReminder',
      'slipInReminder',
      'tillDawnReminder',
      'tailwindReminder',
    ] as const)
      expect(lines, key).toContain(STATIC[key]);
    expect(lines).toContain(ROUND2.orderInstruction);
    expect(lines).toContain(WAKE_REMINDER.light);
    expect(lines).toContain(WAKE_REMINDER.wide);
  });

  it('covers the element primer, turn flow, keywords with real cards, the Bud, Thickets and Spurs (FC-01)', () => {
    const byId = new Map(sections().map((s) => [s.id, s]));
    expect(byId.get('elements')?.entries.map((e) => e.id)).toEqual(expect.arrayContaining(['bloom', 'tide', 'shade', 'ember', 'stone']));
    expect(byId.get('turn')?.entries.map((e) => e.id)).toEqual(expect.arrayContaining(['dawn', 'main', 'rustle', 'blocks', 'brink', 'dusk']));
    expect(byId.get('combat')?.entries.map((e) => e.id)).toEqual(expect.arrayContaining(['thicket', 'rake', 'block']));
    expect(byId.get('spurs')?.entries.map((e) => e.id)).toEqual(expect.arrayContaining(['spur', 'arrived', 'tailwind']));
    const kws = byId.get('keywords')?.entries ?? [];
    expect(kws.map((e) => e.id)).toEqual([...KEYWORDS]);
    for (const e of kws) {
      expect(e.card, e.id).toBeTruthy();
      expect(getCardDef(e.card as string).keywords).toContain(e.id);
    }
  });

  it('explains pips once (LR-19) and records the Light sleep narrowings (R-A3a)', () => {
    const pips = sections()
      .find((s) => s.id === 'cards')
      ?.entries.find((e) => e.id === 'pips');
    expect(pips?.lines.join(' ')).toMatch(/pips/);
    expect(pips?.lines.join(' ')).toMatch(/About 3 shrines for every 4 other cards/);
    expect(LIGHT_SLEEP_LINES.join(' ')).toMatch(/no extra narrowing was needed/);
  });

  it('keeps every note (5.11), so each can be read again', () => {
    const notes = sections().find((s) => s.id === 'notes')?.entries ?? [];
    expect(notes.map((e) => e.note)).toEqual([...NOTE_IDS]);
    for (const e of notes) expect(e.lines[0]).toBe(NOTE[e.note as (typeof NOTE_IDS)[number]].line);
  });

  it('picks a common keyword card when there is one', () => {
    const id = keywordCard('swift');
    expect(id).toBeTruthy();
    expect(getCardDef(id as string).token).toBeFalsy();
  });
});

describe('seen notes in the meta (5.11)', () => {
  it('adds ids once, in order, and keeps the meta when nothing changes', () => {
    const m0 = newMeta();
    expect(m0.seenNotes).toEqual([]);
    const m1 = markNotesSeen(m0, ['bud', 'nip', 'bud']);
    expect(m1.seenNotes).toEqual(['bud', 'nip']);
    expect(hasSeenNote(m1, 'nip')).toBe(true);
    expect(hasSeenNote(m0, 'nip')).toBe(false);
    expect(markNotesSeen(m1, ['nip'])).toBe(m1);
    expect(markNotesSeen(m1, [''])).toBe(m1);
  });
});
