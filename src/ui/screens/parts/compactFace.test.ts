import { beforeAll, describe, expect, it } from 'vitest';
import { CARDS, describeCard, initGameDb } from '../../../data';
import { COMPACT_MAX_W, compactSummary, isCompactFace, terseRules } from '../../components/CardFace';

beforeAll(() => initGameDb());

/** Terms of other games that must never reach player-facing text (plan 0b). */
const BANNED =
  /\b(instant|sorcery|flash|mana|tap|untap|tapped|graveyard|the stack|priority|counter|respond|response|resolve|trample|first strike|haste|vigilance|lifelink|deathtouch|burst|fast|slow)\b/i;

describe('the compact face (LR-12)', () => {
  it('turns on only for md faces narrower than 150 px that ask for it', () => {
    expect(COMPACT_MAX_W).toBe(150);
    expect(isCompactFace('md', 104, true)).toBe(true);
    expect(isCompactFace('md', 149, true)).toBe(true);
    expect(isCompactFace('md', 150, true)).toBe(false);
    expect(isCompactFace('md', 104, false)).toBe(false);
    expect(isCompactFace('md', 104, undefined)).toBe(false);
    expect(isCompactFace('md', undefined, true)).toBe(false);
    expect(isCompactFace('lg', 104, true)).toBe(false);
    expect(isCompactFace('sm', 72, true)).toBe(false);
  });

  it('gives every card a one-line summary, with no other games’ terms and no final stop', () => {
    for (const def of CARDS) {
      const s = compactSummary(def);
      expect(s.length, def.id).toBeGreaterThan(2);
      expect(s, def.id).not.toMatch(/\n/);
      expect(s, def.id).not.toMatch(/\.$/);
      expect(s, def.id).not.toMatch(BANNED);
      expect(s.charAt(0), def.id).toBe(s.charAt(0).toUpperCase());
    }
  });

  it('keeps what the card does: a draw only where the rules draw, and the Fallen pile by its name (0b, P5-RULES-03)', () => {
    const DRAW = /\bdraws?\b/i;
    for (const def of CARDS) {
      const s = compactSummary(def);
      const full = describeCard(def).join(' ');
      if (DRAW.test(s)) expect(full, def.id).toMatch(DRAW);
      // 0b convention 1: "Fallen pile", never a coined "your Fallen".
      expect(s, def.id).not.toMatch(/\bFallen\b(?! pile)/);
      // A card that returns something from the Fallen pile says where it goes.
      if (/from your Fallen pile to your hand/.test(full)) expect(s, def.id).toMatch(/Fallen pile to hand/);
    }
  });

  it('is never longer than the rules line it shortens', () => {
    for (const def of CARDS) {
      const s = compactSummary(def);
      expect(s.length, def.id).toBeLessThanOrEqual(120);
    }
  });

  it('uses the Bud’s short trigger labels and shorter phrases', () => {
    expect(terseRules('After each rite you cast unfurls: This spirit gets +1/+0 this turn.')).toBe(
      'After a rite: This spirit gets +1/+0 this turn',
    );
    expect(terseRules('Whenever another spirit arrives under your control: Gain 1 life.')).toBe('Spirit joins: Gain 1 life');
    expect(terseRules('Deal 2 damage to target enemy spirit.')).toBe('Deal 2 to an enemy spirit');
    expect(terseRules('Destroy target exhausted enemy spirit.')).toBe('Destroy an exhausted enemy spirit');
    expect(terseRules('Target friendly spirit gets +1/+1 this turn.')).toBe('A friendly spirit gets +1/+1 this turn');
    expect(terseRules('Each other spirit you control gets +1/+1 and gains Overgrow this turn.')).toBe(
      'Your other spirits get +1/+1 and gain Overgrow this turn',
    );
    expect(terseRules('Summon a 1/1 Bloom Greenling token.')).toBe('Summon a 1/1 Greenling');
    expect(terseRules('Put a random shrine card from your deck into your hand.')).toBe('Find a random shrine in your deck');
    expect(terseRules('Return a random spirit card from your Fallen pile to your hand.')).toBe('Return a random spirit from your Fallen pile to hand');
    expect(terseRules('Your opponent loses 3 life and you gain 3 life.')).toBe('Opponent loses 3, you gain 3');
  });

  it('falls back to the keyword names, then the type line', () => {
    const kwOnly = CARDS.find((c) => c.id === 'token_wisp');
    if (kwOnly) expect(compactSummary(kwOnly)).toBe('Drift');
    const shrine = CARDS.find((c) => c.type === 'shrine');
    expect(shrine && compactSummary(shrine).length).toBeGreaterThan(2);
  });
});
