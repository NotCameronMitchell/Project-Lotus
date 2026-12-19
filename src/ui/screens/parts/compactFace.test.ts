import { beforeAll, describe, expect, it } from 'vitest';
import { CARDS, describeCard, initGameDb } from '../../../data';
import { KEYWORD_INFO } from '../../../engine';
import type { CardDef } from '../../../engine';
import { COMPACT_MAX_W, compactGistFor, compactSummary, isCompactFace, terseRules } from '../../components/CardFace';
import { GIST_LABELS, gistSource, tightRules } from '../../components/gist';

beforeAll(() => initGameDb());

/** Terms of other games that must never reach player-facing text (plan 0b). */
const BANNED =
  /\b(instant|sorcery|flash|mana|tap|untap|tapped|graveyard|the stack|priority|counter|respond|response|resolve|trample|first strike|haste|vigilance|lifelink|deathtouch|creature|burst|fast|slow)\b/i;

/**
 * The compact widths the game draws: Sowing, Harvest, Herbarium and the dev gallery at 360 and
 * 390 px wide (106.7, 116.7), the warm-up face (110), the Herbarium's two columns. 104 px is
 * only the width a face with no known width assumes (gist.ts); the gallery now passes its own.
 */
const GAME_WIDTHS = [106.7, 110, 114, 116.7];

const COUNT: Record<string, string> = { a: '1', one: '1', two: '2', three: '3', four: '4', five: '5', six: '6', seven: '7', eight: '8', nine: '9', ten: '10' };

/** The card's full text with counts as digits, for comparing numbers. */
function fullDigits(def: CardDef): string {
  return describeCard(def)
    .join(' ')
    .replace(/\b(one|two|three|four|five|six|seven|eight|nine|ten)\b/g, (w) => COUNT[w] ?? w);
}

/**
 * What a gist may say, tied to the card: each verb it uses has its rule in the full text.
 * (gist word → the full-text wording it shortens)
 */
const VERB_TIES: Array<[RegExp, RegExp]> = [
  [/\bDeal \d+\b/i, /\bDeal \d+ damage\b/],
  [/\bDestroy\b/i, /\bDestroy\b/],
  [/\bExhaust (?!ed)/i, /\bExhaust\b/],
  [/\bReturn\b/i, /\bReturn\b/],
  [/\bSummon\b/i, /\bSummon\b/],
  [/\bFind\b/i, /from your deck into your hand/],
  [/\bDraws?\b/i, /\bdraws?\b/i],
  [/\bSteal (\d+) life\b/i, /loses (\d+) life and you gain \1 life/],
  [/\bFoe loses\b/i, /opponent loses\b/i],
  [/\bFoe discards\b/i, /opponent discards\b/i],
  [/\bto foe\b(?! spirit)/i, /to your opponent\b|to the opponent\b|to any target\b/],
  [/\bfoe spirits?\b/i, /\benemy spirits?\b/],
  [/\bNip\b/, /\bNip\b/],
  [/\bOffer up\b/i, /\bOffer up\b/],
  [/\b[Ll]ose \d+ life\b/, /\blose \d+ life\b/i],
  [/\bExtra shrine|extra shrines\b/i, /shrines? from your deck into play/],
  [/\bextra turn\b/i, /\bextra turn\b/],
  [/\breshuffle\b/i, /\bshuffles\b/],
  [/\bFallen pile\b/, /\bFallen pile\b/],
];

/** The short labels and the full-text labels they stand for. */
const LABEL_TIES: Record<string, RegExp> = {
  'Arrives, spirit falls:': /^On arrival and whenever (?:another|a) spirit you control falls:/,
  'Arrives:': /^On arrival:/,
  'Falls:': /^On fall:/,
  'Strikes:': /^On strike:/,
  'Attacks:': /^When attacking:/,
  'At dawn:': /^At dawn:/,
  'After a rite:': /^After each rite you cast unfurls:/,
  'Spirit joins:': /^Whenever (?:another|a) spirit arrives under your control:/,
  'Spirit falls:': /^Whenever (?:another|a) spirit you control falls:/,
};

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

  it('gives every card a summary, with no other games’ terms and no final stop', () => {
    for (const def of CARDS) {
      const s = compactSummary(def);
      expect(s.length, def.id).toBeGreaterThan(2);
      expect(s, def.id).not.toMatch(/\n/);
      expect(s, def.id).not.toMatch(/\.$/);
      expect(s, def.id).not.toMatch(BANNED);
      expect(s.charAt(0), def.id).toBe(s.charAt(0).toUpperCase());
    }
  });

  it('shows at least 95% of summaries whole at every width the game draws, and cuts the rest at a word (P5-PROD-05)', () => {
    for (const w of GAME_WIDTHS) {
      const gists = CARDS.map((def) => ({ def, g: compactGistFor(def, w) }));
      const cut = gists.filter(({ g }) => g.cut);
      expect(cut.length / CARDS.length, `${w} px: ${cut.map(({ def }) => def.id).join(', ')}`).toBeLessThanOrEqual(0.05);
      for (const { def, g } of gists) {
        expect(g.text.includes('…'), def.id).toBe(g.cut);
        if (!g.cut) continue;
        // a cut gist is the start of the whole one, ending at a word (not mid-word, not on
        // "this"); kept drawbacks may follow the cut (CONTENT-03), and a later line's after " · "
        const [main, ...later] = g.text.split(' · ');
        if (main.includes('…')) {
          const head = main.slice(0, main.indexOf('…'));
          expect(head, def.id).not.toMatch(/\b(this|a|an|the|to|and|of|with)$/i);
          const whole = tightRules(gistSource(def));
          expect(whole.startsWith(head), def.id).toBe(true);
          const next = whole.charAt(head.length);
          expect([' ', ','], def.id).toContain(next);
          const rest = main.slice(main.indexOf('…') + 1);
          if (rest) expect(rest, def.id).toMatch(/^(?:, (?:you lose|lose \d+ life|offer up|foe gains \d+ life|foe \+\d+ life)[^,]*)+$/i);
        } else {
          // the main line whole, a later line's drawback cut at a word ("At dawn: Offer up…")
          expect(later.join(' · '), def.id).toMatch(/^(?:[A-Z][^:]*: )?[A-Z]\w* \w+[^…]*…$/);
        }
      }
    }
  });

  it('ties every summary to its card: numbers, stats, keywords, verbs and label all come from its rules', () => {
    const kwNames = Object.values(KEYWORD_INFO).map((k) => k.name);
    for (const w of [104, 114]) {
      for (const def of CARDS) {
        const g = compactGistFor(def, w);
        const s = g.text.replace(/…$/, '');
        const full = fullDigits(def);
        const src = gistSource(def);
        // numbers (and stats like +2/+2, 1/1, ≤4) appear in the full text
        for (const n of s.match(/[+-]?\d+(?:\/[+-]?\d+)?/g) ?? []) {
          if (/^Spur/.test(s) && s.indexOf(n) < s.indexOf(':')) continue;
          expect(full, `${def.id}: ${n} in "${s}"`).toContain(n.replace(/^\+(?=\d+$)/, ''));
        }
        // keyword names only where the card's rules name them
        for (const k of kwNames) {
          if (new RegExp(`\\b${k}\\b`).test(s)) expect(full, `${def.id}: ${k}`).toMatch(new RegExp(`\\b${k}\\b`));
        }
        // each verb stands for its own rule
        for (const [said, rule] of VERB_TIES) {
          if (said.test(s)) expect(full, `${def.id}: "${s}" vs ${rule}`).toMatch(rule);
        }
        // a short label stands for the trigger it shortens
        for (const label of GIST_LABELS) {
          if (s.startsWith(`${label} `)) expect(src, def.id).toMatch(LABEL_TIES[label]);
        }
        // a buff that lasts the turn says so (unless the gist is cut before it)
        if (!g.cut) {
          for (const m of s.matchAll(/([+-]\d+\/[+-]\d+)/g)) {
            const inSrc = new RegExp(`${m[1].replace(/[+]/g, '\\+')}(?: and gains? \\w+)? this turn`).test(src);
            const inGist = new RegExp(`${m[1].replace(/[+]/g, '\\+')}(?:, \\w+| and gains? \\w+)? this turn`).test(s);
            expect(inGist, `${def.id}: "${s}" vs "${src}"`).toBe(inSrc);
          }
        }
      }
    }
  });

  it('never sums up a card by its cost alone, and keeps costs and gifts to the foe (P10-PROD-02)', () => {
    const DRAWBACK_PART = /^(?:you lose|lose \d|offer up|foe gains|opponent gains)/i;
    for (const w of GAME_WIDTHS) {
      for (const def of CARDS) {
        const g = compactGistFor(def, w);
        // a later line's drawbacks follow the main line after " · " (CONTENT-02)
        const body = g.text.split(' · ')[0].replace(/…$/, '').replace(/^[^:]*:\s*/u, '');
        const parts = body.split(/, |\. /);
        const src = gistSource(def).replace(/^[^:]*:\s*/u, '');
        const effects = src.split(/(?<=\.)\s+/).filter((x) => x && !DRAWBACK_PART.test(x.replace(/^Your opponent/, 'Opponent')));
        if (effects.length > 0) expect(parts.every((p) => DRAWBACK_PART.test(p)), `${def.id} @${w}: "${g.text}"`).toBe(false);
        // a "Destroy" or "Deal" in the rules shows in the gist (cut or whole)
        for (const verb of ['Destroy', 'Deal']) {
          if (new RegExp(`\\b${verb}\\b`).test(src)) expect(g.text, `${def.id} @${w}`).toMatch(new RegExp(`\\b${verb}\\b`, 'i'));
        }
        // a gift to the foe is never dropped, cut or whole (CONTENT-03)
        if (/Your opponent gains/.test(src)) expect(g.text, `${def.id} @${w}`).toMatch(/[Ff]oe gains \d+ life|[Ff]oe \+\d+ life|[Oo]pponent gains/);
      }
    }
  });

  it('keeps every drawback of the card, on any rules line, at every width (CONTENT-02, CONTENT-03)', () => {
    const shown: Array<[RegExp, (m: RegExpMatchArray) => RegExp]> = [
      [/\bYou lose (\d+) life\b/, (m) => new RegExp(`\\b[Ll]ose ${m[1]} life\\b`)],
      [/\bOffer up\b/, () => /\bOffer up\b/i],
      [/\bYour opponent gains (\d+) life\b/, (m) => new RegExp(`\\b[Ff]oe (?:gains |\\+)${m[1]} life\\b`)],
      [/^Enters exhausted\.$/, () => /\bEnters exhausted\b/],
    ];
    const kwNames = new Set(Object.values(KEYWORD_INFO).map((k) => k.name));
    let checked = 0;
    for (const w of [94, 104, ...GAME_WIDTHS]) {
      for (const def of CARDS) {
        const g = compactGistFor(def, w);
        const lines = describeCard(def).filter((l) => !kwNames.has(l.split(', ')[0]));
        for (const line of lines) {
          // a Spur's cost is paid only if you use it: its line may go
          if (/^Spur/u.test(line)) continue;
          // a rider later in the first line may go, but not a drawback
          for (const [re, want] of shown) {
            const m = line.match(re);
            if (!m) continue;
            checked++;
            expect(g.text, `${def.id} @${w}: "${line}"`).toMatch(want(m));
          }
        }
      }
    }
    expect(checked).toBeGreaterThan(50);
  });

  it('starts a word after a comma in lowercase, unless it is a keyword or a name (CONTENT-04)', () => {
    const names = new Set([...Object.values(KEYWORD_INFO).map((k) => k.name), 'Fallen', 'Bloom', 'Tide', 'Shade', 'Ember', 'Stone']);
    for (const w of [94, 104, ...GAME_WIDTHS]) {
      for (const def of CARDS) {
        const s = compactGistFor(def, w).text;
        for (const m of s.matchAll(/, ([A-Z][\w'-]*)/g)) expect(names.has(m[1]), `${def.id} @${w}: "${s}"`).toBe(true);
      }
    }
  });

  it('keeps "enemy" for a spirit or the player, and says "spirit" for a spirit (P10-PROD-02)', () => {
    for (const w of GAME_WIDTHS) {
      for (const def of CARDS) {
        const s = compactGistFor(def, w).text;
        const src = describeCard(def).join(' ');
        // a bare "enemy" only where the card means a spirit or the player
        if (/\benemy\b(?! spirit)/i.test(s)) expect(src, `${def.id}: "${s}"`).toMatch(/\benemy\b(?! spirits?\b)/);
        // a cut never ends on a word that changes meaning without "spirit"
        expect(s, def.id).not.toMatch(/\b(?:foe|enemy|random)…$/);
      }
    }
  });

  it('keeps the 0b words: the Fallen pile by its name (P5-RULES-03)', () => {
    for (const def of CARDS) {
      const s = compactSummary(def);
      expect(s, def.id).not.toMatch(/\bFallen\b(?! pile)/);
      if (/from your Fallen pile to your hand/.test(gistSource(def))) expect(s, def.id).toMatch(/Fallen pile/);
    }
  });

  it('labels each trigger with the Bud’s short labels', () => {
    for (const def of CARDS) {
      const src = gistSource(def);
      const s = compactSummary(def);
      for (const [label, re] of Object.entries(LABEL_TIES)) {
        if (re.test(src)) expect(s.startsWith(`${label} `), `${def.id}: "${s}"`).toBe(true);
      }
    }
  });

  it('makes the terse line by fixed rewrites', () => {
    expect(terseRules('After each rite you cast unfurls: This spirit gets +1/+0 this turn.')).toBe(
      'After a rite: This spirit gets +1/+0 this turn',
    );
    expect(terseRules('Whenever another spirit arrives under your control: Gain 1 life.')).toBe('Spirit joins: Gain 1 life');
    expect(terseRules('On arrival: Deal 2 damage to target enemy spirit.')).toBe('Arrives: Deal 2 to an enemy spirit');
    expect(terseRules('Destroy target exhausted enemy spirit.')).toBe('Destroy an exhausted enemy spirit');
    expect(terseRules('Target friendly spirit gets +1/+1 this turn.')).toBe('A friendly spirit gets +1/+1 this turn');
    expect(terseRules('Each other spirit you control gets +1/+1 and gains Overgrow this turn.')).toBe(
      'Your other spirits get +1/+1 and gain Overgrow this turn',
    );
    expect(terseRules('Summon a 1/1 Bloom Greenling token.')).toBe('Summon a 1/1 Greenling');
    expect(terseRules('Put a random shrine card from your deck into your hand.')).toBe('Find a random shrine in your deck');
    expect(terseRules('Return a random spirit card from your Fallen pile to your hand.')).toBe(
      'Return a random spirit from your Fallen pile to hand',
    );
    expect(terseRules('Your opponent loses 3 life and you gain 3 life.')).toBe('Opponent loses 3, you gain 3');
  });

  it('falls back to the keyword names, then the type line', () => {
    const kwOnly = CARDS.find((c) => c.id === 'token_wisp');
    if (kwOnly) expect(compactSummary(kwOnly)).toBe('Drift');
    const shrine = CARDS.find((c) => c.type === 'shrine');
    expect(shrine && compactSummary(shrine).length).toBeGreaterThan(2);
  });
});
