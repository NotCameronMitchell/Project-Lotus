/**
 * The Almanac's text (FC-01, 5.11): the banned list with round 2's bans, the lengths of 0b.5,
 * and the 0b reminders and the APNAP tip read word for word from the copy keys the Drop 1 Bud
 * sheet uses.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { initGameDb } from '../../data';
import { KEYWORDS, getCardDef } from '../../engine';
import { NOTE, NOTE_IDS, ROUND2, SPUR_EFFECT, STATIC, TRIGGER_LABEL, WAKE_REMINDER } from '../duel/copy';
import { GIST_LABELS } from '../components/gist';
import { ALMANAC_TITLE, LIGHT_SLEEP_FULL, LIGHT_SLEEP_LINES, SMALL_LABELS, WELCOME, WELCOME_UI, WHATS_NEW, almanacText, keywordCard, sections } from './content';
import { SECTION_IDS } from './nav';
import { markNotesSeen, newMeta, hasSeenNote } from '../../run/meta';
import { DRAFT_PICKS } from '../../run/offers';
import { MIN_SHRINES, SHRINES_PER_SPELL } from '../../run/deck';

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

  it('gives the real Sowing size: 23 picks, shrines added, about 40 cards (R2)', () => {
    // It said "pick cards until you hold 40": you pick 23 and the game adds the shrines.
    const run = sections().find((s) => s.id === 'start')!.entries.find((e) => e.id === 'run')!;
    const shrines = Math.max(MIN_SHRINES, Math.round(DRAFT_PICKS * SHRINES_PER_SPELL));
    expect(run.lines[0]).toContain(`pick ${DRAFT_PICKS} cards`);
    expect(run.lines[0]).toContain(`about ${DRAFT_PICKS + shrines} cards`);
    expect(run.lines[0]).not.toMatch(/until you hold/);
    // Shrines never bud (DESIGN 3), so the turn's main entry says cast cards bud, not every card.
    const main = sections().find((s) => s.id === 'turn')!.entries.find((e) => e.title === 'Main')!;
    expect(main.lines.join(' ')).toMatch(/card you cast buds/);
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
    // R-A3a: no narrowing step was applied, so the entry is the whole table, in the player's
    // words; the record itself stays in the code and BALANCE.md (P10-PROD-05).
    expect(LIGHT_SLEEP_LINES.at(-1)).toBe(LIGHT_SLEEP_FULL);
    expect(LIGHT_SLEEP_LINES.join(' ')).not.toMatch(/narrow|play ?test/i);
  });

  it('Light sleep lists every row of R-A3, the ability-Nip row included (P10-ALM-06)', () => {
    const t = LIGHT_SLEEP_LINES.join(' ');
    expect(t).toMatch(/cast a card or use a Spur/);
    expect(t).toMatch(/any enemy ability buds, if you hold a Nip that can hit it/);
    expect(t).toMatch(/harms your spirits/);
    expect(t).toMatch(/^.*Otherwise your own abilities and harmless enemy ones never wake you/);
    expect(t).toMatch(/Rustle/);
    expect(t).toMatch(/Brink/);
    expect(t).toMatch(/Dusk/);
    // The Nip row comes before the "never wake you" line, as R-A3's rows are read top to bottom.
    const i = LIGHT_SLEEP_LINES.findIndex((l) => /Nip that can hit it/.test(l));
    const j = LIGHT_SLEEP_LINES.findIndex((l) => /never wake you/.test(l));
    expect(i).toBeGreaterThan(0);
    expect(j).toBeGreaterThan(i);
  });

  it('never calls a Spur an ability (0b), in the Spurs section (P10-ALM-03)', () => {
    const spurs = sections().find((s) => s.id === 'spurs');
    expect(spurs).toBeTruthy();
    for (const t of [spurs?.title ?? '', spurs?.intro ?? '', ...(spurs?.entries ?? []).flatMap((e) => [e.title, ...e.lines])]) {
      expect(/abilit/i.test(t), t).toBe(false);
    }
    // The Spur entry says "exhaust this card" once (P10-ALM-08).
    const spur = spurs?.entries.find((e) => e.id === 'spur');
    expect((spur?.lines.join(' ').match(/xhaust/g) ?? []).length).toBe(1);
    expect(spur?.lines).toContain(SPUR_EFFECT);
    expect(STATIC.spurReminder.endsWith(SPUR_EFFECT)).toBe(true);
  });

  it('labels the Windsown and Handsown timing lines, never side by side unlabelled (P10-ALM-04, P10-PROD-03)', () => {
    for (const s of sections()) {
      if (s.id === 'notes') continue;
      for (const e of s.entries) {
        const w = e.lines.includes(NOTE.windsown.line);
        const h = e.lines.includes(NOTE.handsown.line);
        expect(w && h, `${s.id}/${e.id}`).toBe(false);
        if (w) expect(e.title).toMatch(/Windsown/);
        if (h) expect(e.title).toMatch(/Handsown/);
      }
    }
    const cards = sections().find((s) => s.id === 'cards')?.entries ?? [];
    expect(cards.find((e) => e.id === 'windsownRite')?.lines).toContain(NOTE.windsown.line);
    expect(cards.find((e) => e.id === 'handsownRite')?.lines).toContain(NOTE.handsown.line);
  });

  it('matches the rules on Shears (R-K5) and the Rake with Overgrow (0b, R-K4)', () => {
    const combat = sections().find((s) => s.id === 'combat')?.entries ?? [];
    const steps = combat.find((e) => e.id === 'steps')?.lines.join(' ') ?? '';
    expect(steps).toMatch(/Shears spirits strike again/);
    const rake = combat.find((e) => e.id === 'rake')?.lines ?? [];
    expect(rake).toContain('With Overgrow, each blocker must take lethal damage before any reaches the player.');
  });

  it('lists the five pause stops as five, and gives the Rake to the attacker (CONTENT-07)', () => {
    const turn = sections().flatMap((s) => s.entries);
    const pause = turn.find((e) => e.id === 'pause')?.lines ?? [];
    expect(pause[1].split(' · ')).toEqual(['Dawn, before the draw', 'Before blocks', 'Between blows', 'After blows', 'After Dusk']);
    const thicket = WHATS_NEW.lines.find((l) => /Thicket/.test(l)) ?? '';
    // Only the attacker sets a Rake (R-K8; the Rake chip shows on your attack only).
    expect(thicket).toMatch(/When you attack into one, you choose the Rake\./);
  });

  it("names the small cards' short trigger labels (P10-PROD-08)", () => {
    const labels = sections()
      .find((s) => s.id === 'abilities')
      ?.entries.find((e) => e.id === 'labels');
    expect(labels?.lines).toContain(SMALL_LABELS);
    for (const short of GIST_LABELS) {
      // every short label is either a Bud label itself or named in the Almanac's line
      const word = short.replace(/:$/, '');
      const bud = Object.values(TRIGGER_LABEL).map((l) => l.toLowerCase());
      const known = word.split(/,\s*/).every((w) => SMALL_LABELS.includes(w) || bud.includes(w.toLowerCase()));
      expect(known, short).toBe(true);
    }
  });

  it('describes the gestures the Almanac uses: a tap opens a card (P10-PROD-06)', () => {
    const kw = sections().find((s) => s.id === 'keywords');
    expect(kw?.intro).toMatch(/Tap a card/);
    expect(kw?.intro).not.toMatch(/hold/i);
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
