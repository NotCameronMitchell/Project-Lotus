import { describe, expect, it } from 'vitest';
import {
  ALLIED_PAIRS,
  ELEMENTS,
  KEYWORDS,
  UNLOCK_IDS,
  ELEMENT_INFO,
  type CardDef,
  type Effect,
  type Element,
  type Keyword,
  type OpponentTier,
  type RelicEffect,
  type Selector,
  type TriggerKind,
} from '../engine/types';
import {
  BASIC_SHRINE_IDS,
  CARDS,
  DUAL_SHRINE_IDS,
  GAME_DB,
  OPPONENTS,
  RELICS,
  TOKEN_IDS,
  cardTypeLine,
  describeCard,
  describeEffect,
  describeTarget,
  formatCost,
} from './index';

// ---------------------------------------------------------------------------
// helpers
// ---------------------------------------------------------------------------

const card = (id: string): CardDef => {
  const def = GAME_DB.cards[id];
  if (!def) throw new Error(`missing card ${id}`);
  return def;
};
const totalCost = (c: CardDef): number => c.cost.generic + c.cost.pips.length;
const isPlayable = (c: CardDef): boolean => c.type !== 'shrine' && !c.token;
const sameSet = <T>(a: T[], b: T[]): boolean => {
  const sa = new Set(a);
  const sb = new Set(b);
  return sa.size === sb.size && [...sa].every((x) => sb.has(x));
};

/** Every effect of a card with the trigger it belongs to ('rite' for rite effects). */
function effectsOf(c: CardDef): Array<{ effect: Effect; on: TriggerKind | 'rite' }> {
  const out: Array<{ effect: Effect; on: TriggerKind | 'rite' }> = [];
  for (const e of c.effects ?? []) out.push({ effect: e, on: 'rite' });
  for (const a of c.abilities ?? []) if (a.kind === 'trigger') for (const e of a.effects) out.push({ effect: e, on: a.on });
  return out;
}
const selectorOf = (e: Effect): Selector | undefined => ('to' in e ? e.to : undefined);

const BASE_MONO = (el: Element): CardDef[] =>
  CARDS.filter((c) => isPlayable(c) && !c.unlock && c.elements.length === 1 && c.elements[0] === el);

const GAUNTLET_TIERS: OpponentTier[] = ['normal', 'normal', 'normal', 'elite', 'normal', 'normal', 'elite', 'boss'];

// ---------------------------------------------------------------------------
// ids & required content
// ---------------------------------------------------------------------------

describe('ids', () => {
  it('card, relic and opponent ids are unique snake_case', () => {
    for (const list of [CARDS, RELICS, OPPONENTS] as Array<Array<{ id: string }>>) {
      const ids = list.map((x) => x.id);
      expect(new Set(ids).size).toBe(ids.length);
      for (const id of ids) expect(id).toMatch(/^[a-z][a-z0-9_]*$/);
    }
  });

  it('card names are unique and every card has a name, glyph and flavor', () => {
    const names = CARDS.map((c) => c.name);
    expect(new Set(names).size).toBe(names.length);
    for (const c of CARDS) {
      expect(c.name.length, c.id).toBeGreaterThan(0);
      expect(c.glyph.length, c.id).toBeGreaterThan(0);
      expect(c.flavor?.length ?? 0, c.id).toBeGreaterThan(0);
    }
  });

  it('required basic shrines exist', () => {
    for (const el of ELEMENTS) {
      const s = card(`shrine_${el}`);
      expect(BASIC_SHRINE_IDS[el]).toBe(s.id);
      expect(s.type).toBe('shrine');
      expect(s.basic).toBe(true);
      expect(s.rarity).toBe('common');
      expect(s.cost).toEqual({ generic: 0, pips: [] });
      expect(s.elements).toEqual([el]);
      expect(s.entersExhausted).toBeFalsy();
    }
  });

  it('required dual shrines exist for every allied pair', () => {
    expect(DUAL_SHRINE_IDS).toHaveLength(ALLIED_PAIRS.length);
    for (const [a, b] of ALLIED_PAIRS) {
      const s = card(`shrine_${a}_${b}`);
      expect(DUAL_SHRINE_IDS).toContain(s.id);
      expect(s.type).toBe('shrine');
      expect(s.entersExhausted).toBe(true);
      expect(s.basic).toBeFalsy();
      expect(s.rarity).toBe('uncommon');
      expect(s.cost).toEqual({ generic: 0, pips: [] });
      expect(s.elements).toEqual([a, b]);
    }
  });

  it('required tokens exist with the right stats', () => {
    const expected: Record<string, { el: Element; p: number; t: number; kw: Keyword[] }> = {
      token_sprout: { el: 'bloom', p: 1, t: 1, kw: [] },
      token_wisp: { el: 'tide', p: 1, t: 1, kw: ['drift'] },
      token_husk: { el: 'shade', p: 1, t: 1, kw: [] },
      token_cinder: { el: 'ember', p: 1, t: 1, kw: ['swift'] },
      token_pebble: { el: 'stone', p: 0, t: 2, kw: ['rooted'] },
    };
    expect(sameSet(TOKEN_IDS, Object.keys(expected))).toBe(true);
    for (const [id, x] of Object.entries(expected)) {
      const t = card(id);
      expect(t.token).toBe(true);
      expect(t.type).toBe('spirit');
      expect(t.rarity).toBe('common');
      expect(t.cost).toEqual({ generic: 0, pips: [] });
      expect(t.elements).toEqual([x.el]);
      expect([t.power, t.toughness]).toEqual([x.p, x.t]);
      expect(t.keywords ?? []).toEqual(x.kw);
      expect(t.unlock).toBeUndefined();
    }
    // tokens are the only token cards
    expect(CARDS.filter((c) => c.token).map((c) => c.id).sort()).toEqual([...TOKEN_IDS].sort());
  });

  it('required difficulty relics exist', () => {
    const vigor = GAME_DB.relics.thorn_vigor;
    const fury = GAME_DB.relics.thorn_fury;
    expect(vigor?.bossOnly).toBe(true);
    expect(vigor?.effects).toEqual([{ kind: 'startingShrine' }]);
    expect(fury?.bossOnly).toBe(true);
    expect(fury?.effects).toEqual([{ kind: 'elementAnthem', power: 1, toughness: 0 }]);
    expect('element' in (fury!.effects[0] as object)).toBe(false);
  });

  it('every unlock id used is a known UnlockId', () => {
    const known = new Set<string>(UNLOCK_IDS);
    for (const c of CARDS) if (c.unlock) expect(known.has(c.unlock), c.id).toBe(true);
    for (const r of RELICS) if (r.unlock) expect(known.has(r.unlock), r.id).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// references
// ---------------------------------------------------------------------------

describe('references', () => {
  it('summon effects reference token definitions', () => {
    for (const c of CARDS) {
      for (const { effect } of effectsOf(c)) {
        if (effect.kind !== 'summon') continue;
        const tok = GAME_DB.cards[effect.token];
        expect(tok, `${c.id} -> ${effect.token}`).toBeDefined();
        expect(tok?.token, `${c.id} -> ${effect.token}`).toBe(true);
        expect(effect.count).toBeGreaterThan(0);
      }
    }
  });

  it('relic startToken effects reference token definitions', () => {
    for (const r of RELICS) {
      for (const e of r.effects) {
        if (e.kind !== 'startToken') continue;
        expect(GAME_DB.cards[e.token]?.token, `${r.id} -> ${e.token}`).toBe(true);
        expect(e.count).toBeGreaterThan(0);
      }
    }
  });

  it('opponent decks and relics reference existing definitions', () => {
    for (const o of OPPONENTS) {
      for (const id of o.deck) expect(GAME_DB.cards[id], `${o.id} deck -> ${id}`).toBeDefined();
      for (const id of o.relics ?? []) expect(GAME_DB.relics[id], `${o.id} relic -> ${id}`).toBeDefined();
    }
  });

  it('GAME_DB contains everything', () => {
    expect(Object.keys(GAME_DB.cards)).toHaveLength(CARDS.length);
    expect(Object.keys(GAME_DB.relics)).toHaveLength(RELICS.length);
    expect(Object.keys(GAME_DB.opponents)).toHaveLength(OPPONENTS.length);
  });
});

// ---------------------------------------------------------------------------
// card structure rules
// ---------------------------------------------------------------------------

describe('card rules', () => {
  it('spirits have power/toughness; rites have effects; shrines have neither', () => {
    for (const c of CARDS) {
      if (c.type === 'spirit') {
        expect(Number.isInteger(c.power), c.id).toBe(true);
        expect(Number.isInteger(c.toughness), c.id).toBe(true);
        expect(c.power!, c.id).toBeGreaterThanOrEqual(0);
        expect(c.toughness!, c.id).toBeGreaterThanOrEqual(1);
        expect(c.effects, c.id).toBeUndefined();
      } else if (c.type === 'rite') {
        expect(c.effects?.length ?? 0, c.id).toBeGreaterThan(0);
        expect(c.power, c.id).toBeUndefined();
        expect(c.toughness, c.id).toBeUndefined();
        expect(c.abilities, c.id).toBeUndefined();
        expect(c.keywords, c.id).toBeUndefined();
      } else {
        expect(c.effects, c.id).toBeUndefined();
        expect(c.abilities, c.id).toBeUndefined();
        expect(c.power, c.id).toBeUndefined();
        expect(c.target, c.id).toBeUndefined();
        expect(c.cost, c.id).toEqual({ generic: 0, pips: [] });
        expect([1, 2], c.id).toContain(c.elements.length);
      }
    }
  });

  it("'target' selector is used if and only if the card has a target spec", () => {
    for (const c of CARDS) {
      const all = effectsOf(c);
      const usesTarget = all.some(({ effect }) => selectorOf(effect) === 'target');
      expect(Boolean(c.target), `${c.id}: target spec <=> 'target' selector`).toBe(usesTarget);
      for (const { effect, on } of all) {
        const sel = selectorOf(effect);
        if (sel === 'target') expect(['rite', 'arrive'], `${c.id}: 'target' only in rites/arrive`).toContain(on);
        if (on === 'rite') expect(sel, `${c.id}: no 'self' in rites`).not.toBe('self');
      }
    }
  });

  it('target specs are sensible for the effects that use them', () => {
    for (const c of CARDS) {
      if (!c.target) continue;
      expect(c.target.kinds.length, c.id).toBeGreaterThan(0);
      const spiritOnlyLimits = c.target.maxPower !== undefined || c.target.exhaustedOnly;
      if (spiritOnlyLimits) expect(c.target.kinds, c.id).toContain('spirit');
      if (c.target.kinds.includes('player')) {
        for (const { effect } of effectsOf(c)) {
          if (selectorOf(effect) === 'target') expect(['damage', 'heal'], c.id).toContain(effect.kind);
        }
      }
    }
  });

  it('pip elements match card elements for spirits and rites', () => {
    for (const c of CARDS.filter(isPlayable)) {
      expect(sameSet(c.cost.pips, c.elements), c.id).toBe(true);
      expect(c.cost.pips.length, `${c.id} needs at least one pip`).toBeGreaterThan(0);
      expect(c.cost.generic, c.id).toBeGreaterThanOrEqual(0);
    }
  });

  it('effect amounts are positive and anthems only appear on spirits', () => {
    for (const c of CARDS) {
      for (const { effect } of effectsOf(c)) {
        if ('amount' in effect) expect(effect.amount, c.id).toBeGreaterThan(0);
        if (effect.kind === 'buff') expect(effect.power !== 0 || effect.toughness !== 0, c.id).toBe(true);
      }
      if (c.type !== 'spirit') expect(c.abilities, c.id).toBeUndefined();
    }
  });

  it('content exercises every effect kind, selector, trigger and keyword', () => {
    const kinds = new Set<string>();
    const selectors = new Set<string>();
    const triggers = new Set<string>();
    const keywords = new Set<string>();
    for (const c of CARDS) {
      for (const { effect, on } of effectsOf(c)) {
        kinds.add(effect.kind);
        const s = selectorOf(effect);
        if (s) selectors.add(s);
        if (on !== 'rite') triggers.add(on);
      }
      for (const k of c.keywords ?? []) keywords.add(k);
    }
    const allKinds: Effect['kind'][] = [
      'damage', 'heal', 'draw', 'discard', 'buff', 'grantKeyword', 'destroy',
      'bounce', 'exhaust', 'summon', 'drain', 'loseLife', 'rampShrine', 'recall',
    ];
    const allSelectors: Selector[] = [
      'target', 'self', 'you', 'opponent', 'allFriendlySpirits', 'otherFriendlySpirits',
      'allEnemySpirits', 'allSpirits', 'randomEnemySpirit',
    ];
    const allTriggers: TriggerKind[] = ['arrive', 'fall', 'strike', 'attack', 'dawn'];
    for (const k of allKinds) expect(kinds.has(k), k).toBe(true);
    for (const s of allSelectors) expect(selectors.has(s), s).toBe(true);
    for (const t of allTriggers) expect(triggers.has(t), t).toBe(true);
    for (const k of KEYWORDS) expect(keywords.has(k), k).toBe(true);
  });

  it('player-facing card text avoids other games’ terminology', () => {
    const banned = /\b(mana|tap|taps|tapped|untap|graveyard|creature|creatures|sorcery|instant|planeswalker|trample|flying|haste|deathtouch|lifelink)\b/i;
    for (const c of CARDS) {
      const text = [c.name, c.flavor ?? '', ...describeCard(c)].join(' ');
      expect(banned.test(text), `${c.id}: ${text}`).toBe(false);
    }
    for (const r of RELICS) expect(banned.test(`${r.name} ${r.text}`), r.id).toBe(false);
    for (const o of OPPONENTS) expect(banned.test(`${o.name} ${o.title} ${o.taunt ?? ''}`), o.id).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// set composition & balance
// ---------------------------------------------------------------------------

describe('card set', () => {
  it.each(ELEMENTS)('%s base set: 12 cards, ~7 spirits / 5 rites, 6C/4U/2R, curve 1..6', (el) => {
    const base = BASE_MONO(el);
    expect(base).toHaveLength(12);
    const spirits = base.filter((c) => c.type === 'spirit').length;
    expect(spirits).toBeGreaterThanOrEqual(6);
    expect(spirits).toBeLessThanOrEqual(8);
    const rarity = (r: string) => base.filter((c) => c.rarity === r).length;
    expect(rarity('common')).toBe(6);
    expect(rarity('uncommon')).toBe(4);
    expect(rarity('rare')).toBe(2);
    const costs = base.map(totalCost);
    expect(Math.min(...costs)).toBe(1);
    expect(Math.max(...costs)).toBe(6);
  });

  it.each(ELEMENTS)('%s has 3 seed cards', (el) => {
    const seeds = CARDS.filter((c) => c.unlock === `${el}_seeds`);
    expect(seeds).toHaveLength(3);
    for (const c of seeds) expect(c.elements, c.id).toEqual([el]);
  });

  it('one two-element base card per allied pair', () => {
    const duo = CARDS.filter((c) => isPlayable(c) && c.elements.length === 2);
    expect(duo).toHaveLength(5);
    for (const [a, b] of ALLIED_PAIRS) {
      const matches = duo.filter((c) => sameSet(c.elements, [a, b]));
      expect(matches, `${a}+${b}`).toHaveLength(1);
      expect(matches[0].unlock).toBeUndefined();
      expect(['uncommon', 'rare']).toContain(matches[0].rarity);
    }
  });

  it('five rare elder spirits, one per element', () => {
    const elders = CARDS.filter((c) => c.unlock === 'elder_spirits');
    expect(elders).toHaveLength(5);
    for (const c of elders) {
      expect(c.type).toBe('spirit');
      expect(c.rarity).toBe('rare');
    }
    expect(sameSet(elders.flatMap((c) => c.elements), [...ELEMENTS])).toBe(true);
  });

  it('only shrines and tokens may be colorless or free', () => {
    for (const c of CARDS.filter(isPlayable)) expect(totalCost(c), c.id).toBeGreaterThanOrEqual(1);
  });

  /**
   * Rough stat budget: vanilla power+toughness ≈ 2×cost+1. Keywords and abilities
   * cost stats; drawbacks (Rooted, life loss) give some back. Flags spirits that are
   * far above the curve (elders get a little extra room).
   */
  it('no spirit is far above the stat curve', () => {
    const KW: Record<Keyword, number> = {
      swift: 1, drift: 1.5, canopy: 0.5, rooted: -2, overgrow: 0.5, venom: 1.5, lifebond: 1, vigil: 0.5,
    };
    const tokenValue = (id: string): number => {
      const t = card(id);
      return (t.power ?? 0) + (t.toughness ?? 0) + (t.keywords ?? []).reduce((s, k) => s + KW[k], 0) * 0.5;
    };
    const effectValue = (e: Effect): number => {
      const group = (sel: Selector) =>
        sel === 'allFriendlySpirits' || sel === 'otherFriendlySpirits' || sel === 'allEnemySpirits' ? 2 : 1;
      switch (e.kind) {
        case 'damage': return e.amount * 0.75 * group(e.to);
        case 'heal': return e.amount * 0.4;
        case 'draw': return e.amount * 1.5;
        case 'discard': return e.amount * 1.5;
        case 'buff': return (e.power + e.toughness) * (e.duration === 'permanent' ? 0.75 : 0.4) * group(e.to);
        case 'grantKeyword': return e.duration === 'permanent' ? 1 : 0.5;
        case 'destroy': return 3;
        case 'bounce': return 2;
        case 'exhaust': return 1;
        case 'summon': return tokenValue(e.token) * e.count * 0.75;
        case 'drain': return e.amount;
        case 'loseLife': return -e.amount * 0.5;
        case 'rampShrine': return 2;
        case 'recall': return 2;
      }
    };
    const TRIGGER_WEIGHT: Record<TriggerKind, number> = { arrive: 1, fall: 0.75, strike: 0.75, attack: 0.75, dawn: 1.5 };

    const report: string[] = [];
    for (const c of CARDS.filter((x) => x.type === 'spirit' && !x.token)) {
      let score = c.power! + c.toughness!;
      for (const k of c.keywords ?? []) score += KW[k];
      for (const a of c.abilities ?? []) {
        if (a.kind === 'anthem') score += (a.power + a.toughness) * 1.25;
        else score += a.effects.reduce((s, e) => s + effectValue(e), 0) * TRIGGER_WEIGHT[a.on];
      }
      const budget = 2 * totalCost(c) + 1 + (c.unlock === 'elder_spirits' ? 2 : 0);
      if (score > budget + 2.5) report.push(`${c.id}: score ${score.toFixed(1)} > budget ${budget}`);
      // also catch spirits that are pointlessly weak
      if (score < budget - 4) report.push(`${c.id}: score ${score.toFixed(1)} far below budget ${budget}`);
    }
    expect(report).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// rules text
// ---------------------------------------------------------------------------

describe('rules text', () => {
  const isVanilla = (c: CardDef) =>
    c.type === 'spirit' && !c.keywords?.length && !c.abilities?.length && !c.effects?.length;

  it('describeCard is non-empty for every non-vanilla card and never leaks undefined', () => {
    for (const c of CARDS) {
      const lines = describeCard(c);
      if (!isVanilla(c)) expect(lines.length, c.id).toBeGreaterThan(0);
      for (const line of lines) {
        expect(line.length, c.id).toBeGreaterThan(0);
        expect(line, c.id).not.toMatch(/undefined|NaN|\[object|null/);
      }
      expect(cardTypeLine(c), c.id).not.toMatch(/undefined/);
      expect(formatCost(c.cost), c.id).not.toMatch(/undefined|NaN/);
    }
  });

  it('formats costs', () => {
    expect(formatCost({ generic: 2, pips: ['ember', 'ember'] })).toBe('2🔥🔥');
    expect(formatCost({ generic: 0, pips: ['bloom'] })).toBe('🌸');
    expect(formatCost({ generic: 0, pips: [] })).toBe('0');
    expect(formatCost({ generic: 3, pips: [] })).toBe('3');
    expect(formatCost({ generic: 1, pips: ['tide', 'shade'] })).toBe(`1${ELEMENT_INFO.tide.glyph}${ELEMENT_INFO.shade.glyph}`);
  });

  it('builds type lines', () => {
    expect(cardTypeLine(card('cinder_arrow'))).toBe('Rite — Ember');
    expect(cardTypeLine(card('kindle_newt'))).toBe('Spirit — Ember');
    expect(cardTypeLine(card('mire_of_forgetting'))).toBe('Rite — Tide · Shade');
    expect(cardTypeLine(card('shrine_bloom'))).toBe('Shrine — Bloom');
    expect(cardTypeLine(card('shrine_bloom_tide'))).toBe('Shrine — Bloom · Tide');
    expect(cardTypeLine(card('token_sprout'))).toBe('Token Spirit — Bloom');
  });

  it('describes shrines', () => {
    expect(describeCard(card('shrine_bloom'))).toEqual(['Exhaust: gain 1 Bloom energy.']);
    expect(describeCard(card('shrine_bloom_tide'))).toEqual(['Exhaust: gain 1 Bloom or Tide energy.', 'Enters exhausted.']);
  });

  it('describes keywords first, then abilities', () => {
    expect(describeCard(card('wildfire_wyrm'))).toEqual(['Swift, Overgrow']);
    expect(describeCard(card('tidecrown_serpent'))).toEqual(['Drift', 'On arrival: Draw a card.']);
    expect(describeCard(card('blossom_matriarch'))).toEqual(['Other Bloom spirits you control get +1/+1.']);
    expect(describeCard(card('templeback_elephant'))).toEqual(['Vigil', 'Other spirits you control get +1/+1.']);
    expect(describeCard(card('hollow_reaper'))).toEqual([
      'On arrival: Destroy target enemy spirit with power 2 or less.',
    ]);
    expect(describeCard(card('duskwing_bat'))).toEqual(['On fall: Your opponent loses 1 life and you gain 1 life.']);
    expect(describeCard(card('pondskater_scout'))).toEqual(['Drift', 'On strike: Draw a card.']);
    expect(describeCard(card('emberhorn_ram'))).toEqual([
      'Overgrow',
      'When attacking: Deal 1 damage to a random enemy spirit.',
    ]);
    expect(describeCard(card('everbud_sapling'))).toEqual(['At dawn: This spirit gets +1/+1 permanently.']);
    expect(describeCard(card('sparkcaller_imp'))).toEqual(['On arrival: Deal 1 damage to any target.']);
  });

  it('describes rites with target wording', () => {
    expect(describeCard(card('ember_flick'))).toEqual(['Deal 2 damage to target spirit.']);
    expect(describeCard(card('cinder_arrow'))).toEqual(['Deal 3 damage to any target.']);
    expect(describeCard(card('molten_verdict'))).toEqual(['Deal 4 damage to target enemy.']);
    expect(describeCard(card('bramble_snare'))).toEqual(['Deal 4 damage to target exhausted enemy spirit.']);
    expect(describeCard(card('seal_of_stillness'))).toEqual(['Exhaust target enemy spirit. It gains Rooted.']);
    expect(describeCard(card('hundred_step_vow'))).toEqual([
      'Each spirit you control gets +2/+2 and gains Lifebond this turn.',
    ]);
    expect(describeCard(card('scatter_the_cairns'))).toEqual([
      'Summon two 0/2 Stone Pebble tokens with Rooted. Gain 2 life.',
    ]);
  });

  it('describes targets and single effects', () => {
    expect(describeTarget({ side: 'any', kinds: ['spirit'] })).toBe('target spirit');
    expect(describeTarget({ side: 'enemy', kinds: ['spirit'] })).toBe('target enemy spirit');
    expect(describeTarget({ side: 'any', kinds: ['spirit', 'player'] })).toBe('any target');
    expect(describeTarget({ side: 'enemy', kinds: ['spirit', 'player'] })).toBe('target enemy');
    expect(describeTarget({ side: 'enemy', kinds: ['spirit'], maxPower: 2, exhaustedOnly: true })).toBe(
      'target exhausted enemy spirit with power 2 or less',
    );
    expect(describeEffect({ kind: 'damage', amount: 2, to: 'target' }, card('ember_flick'))).toBe(
      'Deal 2 damage to target spirit.',
    );
    expect(describeEffect({ kind: 'draw', amount: 2 })).toBe('Draw two cards.');
    expect(describeEffect({ kind: 'discard', amount: 1 })).toBe('Your opponent discards a card at random.');
    expect(describeEffect({ kind: 'bounce', to: 'allEnemySpirits' })).toBe("Return each enemy spirit to its owner's hand.");
    expect(describeEffect({ kind: 'rampShrine', exhausted: false })).toBe('Put a shrine from your deck into play.');
    expect(describeEffect({ kind: 'recall' })).toBe('Return a random spirit card from your Fallen pile to your hand.');
    expect(describeEffect({ kind: 'summon', token: 'token_cinder', count: 1 })).toBe(
      'Summon a 1/1 Ember Cinder token with Swift.',
    );
    expect(describeEffect({ kind: 'buff', power: -2, toughness: -2, to: 'allSpirits', duration: 'turn' })).toBe(
      'Each spirit gets -2/-2 this turn.',
    );
    expect(describeEffect({ kind: 'grantKeyword', keyword: 'drift', to: 'self', duration: 'turn' })).toBe(
      'This spirit gains Drift this turn.',
    );
    expect(describeEffect({ kind: 'heal', amount: 3, to: 'you' })).toBe('Gain 3 life.');
    expect(describeEffect({ kind: 'loseLife', amount: 2 })).toBe('You lose 2 life.');
  });
});

// ---------------------------------------------------------------------------
// relics
// ---------------------------------------------------------------------------

describe('relics', () => {
  const player = RELICS.filter((r) => !r.bossOnly);
  const boss = RELICS.filter((r) => r.bossOnly);

  it('has enough player relics, mixed rarities, and ancient unlocks', () => {
    expect(player.length).toBeGreaterThanOrEqual(16);
    expect(player.filter((r) => r.unlock === 'ancient_relics').length).toBeGreaterThanOrEqual(4);
    for (const rarity of ['common', 'uncommon', 'rare']) {
      expect(player.some((r) => r.rarity === rarity), rarity).toBe(true);
    }
  });

  it('player relics cover every RelicEffect kind', () => {
    const allKinds: RelicEffect['kind'][] = [
      'startingLife', 'openingHand', 'startingShrine', 'elementAnthem', 'dawnHeal',
      'firstSpiritBuff', 'effectDamageBonus', 'startToken', 'opponentStartDamage', 'extraDraw',
    ];
    const used = new Set(player.flatMap((r) => r.effects.map((e) => e.kind)));
    for (const k of allKinds) expect(used.has(k), k).toBe(true);
  });

  it('has at least 3 boss passives besides the Thorn relics', () => {
    expect(boss.filter((r) => !r.id.startsWith('thorn_')).length).toBeGreaterThanOrEqual(3);
  });

  it("enemy passives are worded from the player's side (never 'your' for the enemy's things)", () => {
    for (const r of boss) {
      expect(r.text, r.id).not.toMatch(/\byour\b/i);
      expect(r.text, r.id).toMatch(/\b(enemy|you)\b/i);
    }
  });

  it('every relic has text that mentions each number and element in its effects', () => {
    for (const r of RELICS) {
      expect(r.name.length, r.id).toBeGreaterThan(0);
      expect(r.glyph.length, r.id).toBeGreaterThan(0);
      expect(r.effects.length, r.id).toBeGreaterThan(0);
      for (const e of r.effects) {
        const nums: number[] = [];
        if ('amount' in e) nums.push(e.amount);
        if (e.kind === 'extraDraw') nums.push(e.every);
        if (e.kind === 'startToken') {
          nums.push(e.count);
          expect(r.text, r.id).toContain(GAME_DB.cards[e.token]!.name);
        }
        if (e.kind === 'elementAnthem' || e.kind === 'firstSpiritBuff') {
          expect(r.text, r.id).toContain(`+${e.power}/+${e.toughness}`);
        }
        if (e.kind === 'elementAnthem') {
          const whose = r.bossOnly ? 'Enemy' : 'Your';
          if (e.element) expect(r.text, r.id).toContain(`${whose} ${ELEMENT_INFO[e.element].name} spirits`);
          else expect(r.text, r.id).toContain(`${whose} spirits`);
        }
        for (const n of nums) expect(r.text, `${r.id} mentions ${n}`).toMatch(new RegExp(`\\b${n}`));
      }
    }
  });
});

// ---------------------------------------------------------------------------
// opponents
// ---------------------------------------------------------------------------

describe('opponents', () => {
  const byTier = (t: OpponentTier) => OPPONENTS.filter((o) => o.tier === t);

  it('has enough opponents per tier', () => {
    expect(byTier('normal').length).toBeGreaterThanOrEqual(6);
    expect(byTier('elite').length).toBeGreaterThanOrEqual(3);
    expect(byTier('boss').length).toBeGreaterThanOrEqual(2);
  });

  it('every gauntlet slot has at least 2 candidates of the right tier', () => {
    GAUNTLET_TIERS.forEach((tier, slot) => {
      const candidates = OPPONENTS.filter((o) => o.slots.includes(slot));
      expect(candidates.length, `slot ${slot}`).toBeGreaterThanOrEqual(2);
      for (const o of candidates) expect(o.tier, `${o.id} in slot ${slot}`).toBe(tier);
    });
  });

  it.each(OPPONENTS.map((o) => [o.id, o] as const))('%s has a valid deck and profile', (_id, o) => {
    expect(o.name.length).toBeGreaterThan(0);
    expect(o.title.length).toBeGreaterThan(0);
    expect(o.glyph.length).toBeGreaterThan(0);
    expect(o.taunt?.length ?? 0).toBeGreaterThan(0);
    expect(['aggro', 'midrange', 'control']).toContain(o.aiStyle);
    expect(o.elements.length).toBeGreaterThanOrEqual(1);
    expect(o.elements.length).toBeLessThanOrEqual(2);
    expect(o.slots.length).toBeGreaterThan(0);

    // deck size & shrines
    expect(o.deck.length).toBeGreaterThanOrEqual(22);
    expect(o.deck.length).toBeLessThanOrEqual(28);
    const defs = o.deck.map(card);
    const shrines = defs.filter((c) => c.type === 'shrine');
    expect(shrines.length).toBeGreaterThanOrEqual(9);
    expect(shrines.length).toBeLessThanOrEqual(12);

    // elements consistent, no tokens
    for (const c of defs) {
      expect(c.token, `${c.id} is a token`).toBeFalsy();
      for (const el of c.elements) expect(o.elements, `${c.id} element ${el}`).toContain(el);
    }
    for (const el of o.elements) {
      expect(o.deck, `basic shrine for ${el}`).toContain(BASIC_SHRINE_IDS[el]);
      expect(defs.some((c) => c.type !== 'shrine' && c.elements.includes(el)), `spells of ${el}`).toBe(true);
    }

    // at most 3 copies of a non-basic card
    const counts = new Map<string, number>();
    for (const id of o.deck) counts.set(id, (counts.get(id) ?? 0) + 1);
    for (const [id, n] of counts) if (!card(id).basic) expect(n, id).toBeLessThanOrEqual(3);

    // life, relics, first turn by tier
    // Early-ladder normals (slot 0) may be a little softer: they are a new player's first duel.
    const lifeRange = { normal: [o.slots.includes(0) ? 15 : 16, 20], elite: [20, 22], boss: [24, 30] }[o.tier];
    expect(o.life).toBeGreaterThanOrEqual(lifeRange[0]);
    expect(o.life).toBeLessThanOrEqual(lifeRange[1]);
    const relics = o.relics ?? [];
    if (o.tier === 'boss') {
      expect(relics.length).toBeGreaterThanOrEqual(1);
      expect(relics.length).toBeLessThanOrEqual(2);
    }
    if (o.tier === 'normal') expect(relics).toHaveLength(0);
    if (o.tier !== 'boss') expect(o.goesFirst ?? false).toBe(false);
    for (const id of relics) expect(GAME_DB.relics[id]?.bossOnly, id).toBe(true);
  });

  it('later normal slots use tougher opponents', () => {
    const avgLife = (slots: number[]) => {
      const os = byTier('normal').filter((o) => o.slots.some((s) => slots.includes(s)));
      return os.reduce((s, o) => s + o.life, 0) / os.length;
    };
    expect(avgLife([4, 5])).toBeGreaterThan(avgLife([0]));
  });
});
