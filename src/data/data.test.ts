import { describe, expect, it } from 'vitest';
import {
  ALLIED_PAIRS,
  ELEMENTS,
  KEYWORDS,
  KEYWORD_INFO,
  UNLOCK_IDS,
  ELEMENT_INFO,
  type CardDef,
  type CardType,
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
import { ANY_ELEMENT, cost as mkCost, fx, on, anthem, talisman as mkTalisman, rite as mkRite, spirit as mkSpirit } from './builders';
import { CARD_TYPE_LABEL, RARITY_LABEL, describeAbility, describeEffects } from './text';
import { BLOOM_SET } from './sets/bloom';
import { TIDE_SET } from './sets/tide';
import { SHADE_SET } from './sets/shade';
import { EMBER_SET } from './sets/ember';
import { STONE_SET } from './sets/stone';
import { MULTI_SET } from './sets/multi';
import { TALISMAN_SET } from './sets/talismans';
import { PRIMAL_SET } from './sets/primal';
import { ECHOES_BLOOM } from './sets/echoes_bloom';
import { ECHOES_TIDE } from './sets/echoes_tide';
import { ECHOES_SHADE } from './sets/echoes_shade';
import { ECHOES_EMBER } from './sets/echoes_ember';
import { ECHOES_STONE } from './sets/echoes_stone';
import { ECHOES_MULTI } from './sets/echoes_multi';
import { SMALL_HOURS_SET } from './sets/budding';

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

/** Cards of the v0.2 expansion and later sets (src/data/sets/*): the v0.1 set-composition tests don't apply to them. */
const EXPANSION_IDS = new Set(
  [
    ...BLOOM_SET, ...TIDE_SET, ...SHADE_SET, ...EMBER_SET, ...STONE_SET, ...MULTI_SET, ...TALISMAN_SET, ...PRIMAL_SET,
    ...ECHOES_BLOOM, ...ECHOES_TIDE, ...ECHOES_SHADE, ...ECHOES_EMBER, ...ECHOES_STONE, ...ECHOES_MULTI,
    ...SMALL_HOURS_SET,
  ].map((c) => c.id),
);
/** The v0.1 cards (src/data/cards.ts). */
const ORIGINAL = CARDS.filter((c) => !EXPANSION_IDS.has(c.id));

const BASE_MONO = (el: Element): CardDef[] =>
  ORIGINAL.filter((c) => isPlayable(c) && !c.unlock && c.elements.length === 1 && c.elements[0] === el);

const TALISMAN_TRIGGERS: TriggerKind[] = ['dawn', 'arrive', 'riteCast', 'allyArrive', 'allyFall'];
const CARD_TYPES: CardType[] = ['shrine', 'spirit', 'rite', 'talisman'];
const RARITIES = ['common', 'uncommon', 'rare', 'mythic'];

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
    // tokens are the only token cards of the original set (expansion sets may add their own tokens)
    expect(ORIGINAL.filter((c) => c.token).map((c) => c.id).sort()).toEqual([...TOKEN_IDS].sort());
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
  it('every card has a known type and rarity', () => {
    for (const c of CARDS) {
      expect(CARD_TYPES, c.id).toContain(c.type);
      expect(RARITIES, c.id).toContain(c.rarity);
    }
  });

  it('spirits have power/toughness; rites have effects; talismans have energy or abilities; shrines have neither', () => {
    for (const c of CARDS) {
      expect(c.produces === undefined || c.type === 'talisman', `${c.id}: only talismans produce energy`).toBe(true);
      if (c.type === 'talisman') {
        expect(c.power, c.id).toBeUndefined();
        expect(c.toughness, c.id).toBeUndefined();
        expect(c.keywords, c.id).toBeUndefined();
        expect(c.effects, c.id).toBeUndefined();
        expect(c.token, c.id).toBeFalsy();
        expect(c.basic, c.id).toBeFalsy();
        expect(c.entersExhausted, c.id).toBeFalsy();
        expect(Boolean(c.produces?.length) || Boolean(c.abilities?.length), `${c.id} does something`).toBe(true);
        if (c.produces) {
          expect(c.produces.length, c.id).toBeGreaterThan(0);
          expect(new Set(c.produces).size, c.id).toBe(c.produces.length);
          for (const e of c.produces) expect(ELEMENTS, c.id).toContain(e);
        }
        for (const a of c.abilities ?? []) {
          if (a.kind === 'trigger') expect(TALISMAN_TRIGGERS, `${c.id}: talisman trigger ${a.on}`).toContain(a.on);
        }
        // Element identity: its pips, else what it produces (all five = colorless).
        const pips = [...new Set(c.cost.pips)];
        const expected = pips.length ? pips : c.produces && c.produces.length < 5 ? c.produces : [];
        expect(sameSet(c.elements, expected), c.id).toBe(true);
      } else if (c.type === 'spirit') {
        expect(Number.isInteger(c.power), c.id).toBe(true);
        expect(Number.isInteger(c.toughness), c.id).toBe(true);
        expect(c.power!, c.id).toBeGreaterThanOrEqual(0);
        expect(c.toughness!, c.id).toBeGreaterThanOrEqual(1);
        expect(c.effects, c.id).toBeUndefined();
      } else if (c.type === 'rite') {
        expect(c.effects?.length ?? 0, c.id).toBeGreaterThan(0);
        expect(c.token, c.id).toBeFalsy();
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
        if (c.type === 'talisman') {
          // Talismans aren't spirits: no 'self', no "other" (relative to itself) selectors.
          expect(sel, `${c.id}: no 'self' on talismans`).not.toBe('self');
          expect(sel, `${c.id}: no 'otherFriendlySpirits' on talismans`).not.toBe('otherFriendlySpirits');
        }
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

  it('pip elements match card elements for spirits and rites (colorless only for mythics)', () => {
    for (const c of CARDS.filter((x) => x.type === 'spirit' || x.type === 'rite').filter(isPlayable)) {
      expect(sameSet(c.cost.pips, c.elements), c.id).toBe(true);
      if (c.rarity !== 'mythic') expect(c.cost.pips.length, `${c.id} needs at least one pip`).toBeGreaterThan(0);
      expect(c.cost.generic, c.id).toBeGreaterThanOrEqual(0);
    }
    for (const c of CARDS) {
      expect(Number.isInteger(c.cost.generic) && c.cost.generic >= 0, c.id).toBe(true);
      for (const e of c.cost.pips) expect(ELEMENTS, c.id).toContain(e);
    }
  });

  it('effect amounts are positive and abilities only appear on spirits and talismans', () => {
    for (const c of CARDS) {
      for (const { effect } of effectsOf(c)) {
        if ('amount' in effect) expect(effect.amount, c.id).toBeGreaterThan(0);
        if (effect.kind === 'buff') expect(effect.power !== 0 || effect.toughness !== 0, c.id).toBe(true);
        if (effect.kind === 'wheel') expect(effect.draw, c.id).toBeGreaterThan(0);
        if (effect.kind === 'sacrifice') expect(effect.count, c.id).toBeGreaterThan(0);
        if (effect.kind === 'search') expect(CARD_TYPES, c.id).toContain(effect.cardType);
        if (effect.kind === 'addEnergy' && effect.element) expect(ELEMENTS, c.id).toContain(effect.element);
      }
      if (c.type !== 'spirit' && c.type !== 'talisman') expect(c.abilities, c.id).toBeUndefined();
    }
  });

  it('mythics are draftable spells or talismans, never tokens, shrines or unlock-free commons', () => {
    for (const c of CARDS.filter((x) => x.rarity === 'mythic')) {
      expect(c.token, c.id).toBeFalsy();
      expect(c.type, c.id).not.toBe('shrine');
    }
    for (const c of CARDS.filter((x) => x.token || x.type === 'shrine')) expect(c.rarity, c.id).not.toBe('mythic');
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
      // A keyword that only appears through a grant still counts.
      for (const { effect } of effectsOf(c)) if (effect.kind === 'grantKeyword') keywords.add(effect.keyword);
    }
    const allKinds: Effect['kind'][] = [
      'damage', 'heal', 'draw', 'discard', 'buff', 'grantKeyword', 'destroy',
      'bounce', 'exhaust', 'summon', 'drain', 'loseLife', 'rampShrine', 'recall',
      'addEnergy', 'extraTurn', 'wheel', 'sacrifice', 'search', 'nip',
    ];
    const allSelectors: Selector[] = [
      'target', 'self', 'you', 'opponent', 'allFriendlySpirits', 'otherFriendlySpirits',
      'allEnemySpirits', 'allSpirits', 'randomEnemySpirit',
    ];
    const allTriggers: TriggerKind[] = ['arrive', 'fall', 'strike', 'attack', 'dawn', 'riteCast', 'allyArrive', 'allyFall'];
    for (const k of allKinds) expect(kinds.has(k), k).toBe(true);
    for (const s of allSelectors) expect(selectors.has(s), s).toBe(true);
    for (const t of allTriggers) expect(triggers.has(t), t).toBe(true);
    // Windsown is printed on the 12 spirits of plan R-W4.
    for (const k of KEYWORDS) expect(keywords.has(k), k).toBe(true);
    // Talismans: at least one energy talisman and one with abilities.
    const talismans = CARDS.filter((c) => c.type === 'talisman');
    expect(talismans.some((c) => c.produces?.length), 'energy talisman').toBe(true);
    expect(talismans.some((c) => c.abilities?.length), 'talisman with abilities').toBe(true);
  });

  it('keywords on cards always matter (no duplicates, no combinations where one does nothing)', () => {
    for (const c of CARDS) {
      const kw = c.keywords ?? [];
      expect(new Set(kw).size, `${c.id}: duplicate keyword`).toBe(kw.length);
      if (kw.length) expect(c.type, `${c.id}: only spirits have keywords`).toBe('spirit');
      const has = (k: Keyword) => kw.includes(k);
      // Tokens vanish instead of going to the Fallen pile, so Perennial would do nothing.
      if (c.token) expect(has('perennial'), `${c.id}: Perennial token`).toBe(false);
      // Phantom already can't be blocked; Shears already strikes in the Whipcrack step.
      if (has('phantom')) expect(has('drift') || has('dread'), `${c.id}: Phantom + Drift/Looming`).toBe(false);
      if (has('twinstrike')) expect(has('quickstrike'), `${c.id}: Shears + Whipcrack`).toBe(false);
      // Evasion on a spirit that can't attack, or Looming with no power.
      if (has('rooted')) expect(has('phantom') || has('dread'), `${c.id}: Rooted + Phantom/Looming`).toBe(false);
      if (has('dread')) expect(c.power ?? 0, `${c.id}: Looming with 0 power`).toBeGreaterThan(0);
    }
  });

  // The v0.3 additions of plan 3.5 (counter, the stack, priority, trigger…) are in content.test.ts.
  it('player-facing card text avoids other games’ terminology', () => {
    const banned =
      /\b(mana|tap|taps|tapped|untap|graveyard|creature|creatures|sorcery|instant|planeswalker|trample|flying|haste|deathtouch|lifelink|first strike|hexproof|mox|moxen|timetwister|ancestral recall|time walk|black lotus|power nine)\b/i;
    // Generated rules text is held to a stricter standard (no other game's keyword actions).
    const bannedRules =
      /\b(sacrifice|sacrifices|scry|exile|exiled|tutor|library|artifact|shroud|double strike|indestructible|unblockable|menace|prowess|persist|undying|intimidate|skulk|regenerate)\b/i;
    for (const c of CARDS) {
      const text = [c.name, c.flavor ?? '', ...describeCard(c)].join(' ');
      expect(banned.test(text), `${c.id}: ${text}`).toBe(false);
      const rules = describeCard(c).join(' ');
      expect(bannedRules.test(rules), `${c.id}: ${rules}`).toBe(false);
    }
    for (const r of RELICS) expect(banned.test(`${r.name} ${r.text}`), r.id).toBe(false);
    for (const k of KEYWORDS) {
      const { name, text } = KEYWORD_INFO[k];
      expect(banned.test(`${name} ${text}`) || bannedRules.test(`${name} ${text}`), k).toBe(false);
    }
    for (const o of OPPONENTS) expect(banned.test(`${o.name} ${o.title} ${o.taunt ?? ''}`), o.id).toBe(false);
  });

  it('keyword names are original: no other card game’s keyword or card names', () => {
    // Retired names (v0.2 renamed them): Ward is another game's keyword; Twinstrike,
    // Kindle, Venom and Dread are other games' card names. Plus common keyword names.
    const otherGames =
      /\b(ward|twinstrike|kindle|venom|dread|vigilance|flash|burst|fast|slow|focus|reach|trample|menace|defender|deathtouch|lifelink|hexproof|indestructible|flying|haste|prowess|toxic|wither|infect|fear|shroud|flanking|bushido|ninjutsu|cascade|convoke|delve|evoke|kicker|landfall|morph|cycling|storm|affinity|exalted|annihilator|undying|persist|rampage|banding|horsemanship|phasing|first strike|double strike)\b/i;
    for (const k of KEYWORDS) expect(otherGames.test(KEYWORD_INFO[k].name), `${k}: ${KEYWORD_INFO[k].name}`).toBe(false);
    for (const c of CARDS) {
      const rules = describeCard(c).join(' ');
      expect(otherGames.test(rules), `${c.id}: ${rules}`).toBe(false);
      // Card names must not suggest a retired keyword name either.
      expect(/\b(ward|kindle|twinstrike|venom|dread)\b/i.test(c.name), `${c.id}: ${c.name}`).toBe(false);
    }
    expect(KEYWORD_INFO.ward.name).toBe('Veiled');
    expect(KEYWORD_INFO.kindle.name).toBe('Riteflare');
    expect(KEYWORD_INFO.venom.name).toBe('Blightsting');
    // The six v0.3 renames (plan 0b, user decision C): ids unchanged, so saves load.
    expect(KEYWORD_INFO.twinstrike.name).toBe('Shears');
    expect(KEYWORD_INFO.dread.name).toBe('Looming');
    expect(KEYWORD_INFO.quickstrike.name).toBe('Whipcrack');
    expect(KEYWORD_INFO.vigil.name).toBe('Unbowed');
    expect(KEYWORD_INFO.lifebond.name).toBe('Heartsap');
    expect(KEYWORD_INFO.thorns.name).toBe('Nettle');
    expect(KEYWORD_INFO.windsown).toEqual({
      name: 'Windsown',
      glyph: '🌬️',
      text: 'You may cast this spirit whenever you could cast a Windsown rite.',
    });
  });

  it('no retired keyword name (v0.2: Twofold, Daunting, Quickstrike, Vigil, Lifebond, Thorns) in player-facing text', () => {
    const retired = /\b(twofold|daunting|quickstrike|vigil|lifebond|thorns)\b/i;
    for (const k of KEYWORDS) {
      const { name, text } = KEYWORD_INFO[k];
      expect(retired.test(`${name} ${text}`), `${k}: ${name}: ${text}`).toBe(false);
    }
    for (const c of CARDS) {
      const text = [c.name, c.flavor ?? '', ...describeCard(c)].join(' ');
      expect(retired.test(text), `${c.id}: ${text}`).toBe(false);
    }
    for (const r of RELICS) expect(retired.test(`${r.name} ${r.text}`), r.id).toBe(false);
    for (const o of OPPONENTS) expect(retired.test(`${o.name} ${o.title} ${o.taunt ?? ''}`), o.id).toBe(false);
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
    const seeds = ORIGINAL.filter((c) => c.unlock === `${el}_seeds`);
    expect(seeds).toHaveLength(3);
    for (const c of seeds) expect(c.elements, c.id).toEqual([el]);
  });

  it('one two-element base card per allied pair', () => {
    const duo = ORIGINAL.filter((c) => isPlayable(c) && c.type !== 'shrine' && c.elements.length === 2);
    expect(duo).toHaveLength(5);
    for (const [a, b] of ALLIED_PAIRS) {
      const matches = duo.filter((c) => sameSet(c.elements, [a, b]));
      expect(matches, `${a}+${b}`).toHaveLength(1);
      expect(matches[0].unlock).toBeUndefined();
      expect(['uncommon', 'rare']).toContain(matches[0].rarity);
    }
  });

  it('five rare elder spirits, one per element', () => {
    const elders = ORIGINAL.filter((c) => c.unlock === 'elder_spirits');
    expect(elders).toHaveLength(5);
    for (const c of elders) {
      expect(c.type).toBe('spirit');
      expect(c.rarity).toBe('rare');
    }
    expect(sameSet(elders.flatMap((c) => c.elements), [...ELEMENTS])).toBe(true);
  });

  it('only shrines, tokens, talismans and mythics may be colorless or free', () => {
    for (const c of CARDS.filter(isPlayable)) {
      if (c.type === 'talisman' || c.rarity === 'mythic') continue;
      expect(totalCost(c), c.id).toBeGreaterThanOrEqual(1);
    }
  });

  /** Everything a card does, apart from its cost, stats, name, art and rarity. */
  const rulesKey = (c: CardDef) =>
    JSON.stringify([
      c.type,
      [...(c.keywords ?? [])].sort(),
      c.abilities ?? [],
      c.effects ?? [],
      c.target ?? null,
      c.produces ?? null,
      c.entersExhausted ?? false,
    ]);
  const pipCount = (c: CardDef) => {
    const n: Record<string, number> = {};
    for (const p of c.cost.pips) n[p] = (n[p] ?? 0) + 1;
    return n;
  };
  /** a's pips are a sub-multiset of b's: anything that pays b's pips also pays a's. */
  const pipsWithin = (a: CardDef, b: CardDef) => {
    const pa = pipCount(a);
    const pb = pipCount(b);
    return Object.keys(pa).every((k) => pa[k] <= (pb[k] ?? 0));
  };

  it('cards of the same element never share a glyph (the art is drawn around it)', () => {
    const seen = new Map<string, string>();
    const report: string[] = [];
    for (const c of CARDS.filter(isPlayable)) {
      const key = `${[...c.elements].sort().join('+')} ${c.glyph}`;
      const other = seen.get(key);
      if (other) report.push(`${c.id} has the same glyph as ${other}`);
      else seen.set(key, c.id);
    }
    expect(report).toEqual([]);
  });

  it('no two draftable cards are exact copies (same rules, cost and stats under another name)', () => {
    const seen = new Map<string, string>();
    const report: string[] = [];
    for (const c of CARDS.filter(isPlayable)) {
      const key = JSON.stringify([rulesKey(c), c.cost.generic, [...c.cost.pips].sort(), c.power ?? null, c.toughness ?? null]);
      const other = seen.get(key);
      if (other) report.push(`${c.id} copies ${other}`);
      else seen.set(key, c.id);
    }
    expect(report).toEqual([]);
  });

  it('no card is strictly worse than another non-mythic card with the same rules text', () => {
    const cards = CARDS.filter(isPlayable);
    const report: string[] = [];
    for (const worse of cards) {
      for (const better of cards) {
        if (better === worse || rulesKey(better) !== rulesKey(worse)) continue;
        // Mythics (one copy, rarely offered) may beat a common version: the primal relics do on purpose.
        if (better.rarity === 'mythic' && worse.rarity !== 'mythic') continue;
        const cheaper = totalCost(better) <= totalCost(worse) && pipsWithin(better, worse);
        const bigger = (better.power ?? 0) >= (worse.power ?? 0) && (better.toughness ?? 0) >= (worse.toughness ?? 0);
        const strictly =
          totalCost(better) < totalCost(worse) ||
          better.cost.pips.length < worse.cost.pips.length ||
          (better.power ?? 0) > (worse.power ?? 0) ||
          (better.toughness ?? 0) > (worse.toughness ?? 0);
        if (cheaper && bigger && strictly) report.push(`${worse.id} is strictly worse than ${better.id}`);
      }
    }
    expect(report).toEqual([]);
  });

  /**
   * Rough stat budget: vanilla power+toughness ≈ 2×cost+1. Keywords and abilities
   * cost stats; drawbacks (Rooted, life loss) give some back. Flags spirits that are
   * far above the curve (elders get a little extra room).
   */
  it('no spirit is far above the stat curve', () => {
    const KW: Record<Keyword, number> = {
      swift: 1, drift: 1.5, canopy: 0.5, rooted: -2, overgrow: 0.5, venom: 1.5, lifebond: 1, vigil: 0.5,
      quickstrike: 1.5, ward: 1,
      twinstrike: 2.5, everlasting: 2, phantom: 2, dread: 1, thorns: 0.75, kindle: 1, perennial: 1.5, windsown: 0.5,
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
        case 'addEnergy': return e.amount;
        case 'extraTurn': return 6;
        case 'wheel': return e.draw;
        case 'sacrifice': return -1.5 * e.count;
        case 'search': return 1.5;
        case 'nip': return 0; // compile-only (WP-01): no v0.2 card nips
      }
    };
    const TRIGGER_WEIGHT: Record<TriggerKind, number> = {
      arrive: 1, fall: 0.75, strike: 0.75, attack: 0.75, dawn: 1.5, riteCast: 1, allyArrive: 1, allyFall: 0.75,
    };

    const report: string[] = [];
    for (const c of CARDS.filter((x) => x.type === 'spirit' && !x.token)) {
      let score = c.power! + c.toughness!;
      for (const k of c.keywords ?? []) score += KW[k];
      for (const a of c.abilities ?? []) {
        if (a.kind === 'anthem') score += (a.power + a.toughness) * 1.25;
        else if (a.kind === 'trigger') score += a.effects.reduce((s, e) => s + effectValue(e), 0) * TRIGGER_WEIGHT[a.on];
      }
      const budget = 2 * totalCost(c) + 1 + (c.unlock === 'elder_spirits' || c.rarity === 'mythic' ? 2 : 0);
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
    expect(cardTypeLine(card('cinder_arrow'))).toBe('Windsown rite — Ember');
    expect(cardTypeLine(card('kindle_newt'))).toBe('Spirit — Ember');
    expect(cardTypeLine(card('mire_of_forgetting'))).toBe('Handsown rite — Tide · Shade');
    expect(cardTypeLine(card('seal_of_stillness'))).toBe('Windsown rite — Stone');
    expect(cardTypeLine(card('scatter_the_cairns'))).toBe('Handsown rite — Stone');
    expect(cardTypeLine(card('shrine_bloom'))).toBe('Shrine — Bloom');
    expect(cardTypeLine(card('shrine_bloom_tide'))).toBe('Shrine — Bloom · Tide');
    expect(cardTypeLine(card('token_sprout'))).toBe('Token Spirit — Bloom');
  });

  it('describes shrines', () => {
    // Plan 1.16 item 7: no "Exhaust:" cost label.
    expect(describeCard(card('shrine_bloom'))).toEqual(['Exhaust it for 1 Bloom energy.']);
    expect(describeCard(card('shrine_bloom_tide'))).toEqual(['Exhaust it for 1 Bloom or Tide energy.', 'Enters exhausted.']);
  });

  it('describes keywords first, then abilities', () => {
    expect(describeCard(card('wildfire_wyrm'))).toEqual(['Swift, Overgrow']);
    expect(describeCard(card('tidecrown_serpent'))).toEqual(['Drift', 'On arrival: Draw a card.']);
    expect(describeCard(card('blossom_matriarch'))).toEqual(['Other Bloom spirits you control get +1/+1.']);
    expect(describeCard(card('templeback_elephant'))).toEqual(['Unbowed', 'Other spirits you control get +1/+1.']);
    expect(describeCard(card('hollow_reaper'))).toEqual([
      'Windsown',
      'On arrival: Destroy target enemy spirit with power 2 or less.',
    ]);
    expect(describeCard(card('duskwing_bat'))).toEqual(['On fall: Your opponent loses 1 life and you gain 1 life.']);
    expect(describeCard(card('pondskater_scout'))).toEqual(['Drift', 'On strike: Draw a card.']);
    expect(describeCard(card('emberhorn_ram'))).toEqual([
      'Overgrow',
      'When attacking: Deal 1 damage to a random enemy spirit.',
    ]);
    expect(describeCard(card('everbud_sapling'))).toEqual([
      'At dawn: This spirit gets +1/+1 permanently.',
      'Spur 1🌸: Target friendly spirit gets +1/+1 this turn.',
    ]);
    expect(describeCard(card('sparkcaller_imp'))).toEqual(['Windsown', 'On arrival: Deal 1 damage to any target.']);
    // Windsown leads the keyword line (plan 3.3 item 5).
    expect(describeCard(card('ec_bl_bramblecoat_sloth'))).toEqual(['Windsown, Canopy, Nettle']);
  });

  it('describes rites with target wording', () => {
    expect(describeCard(card('ember_flick'))).toEqual(['Deal 2 damage to target spirit.']);
    expect(describeCard(card('cinder_arrow'))).toEqual(['Deal 3 damage to any target.']);
    expect(describeCard(card('molten_verdict'))).toEqual(['Deal 4 damage to target enemy.']);
    expect(describeCard(card('bramble_snare'))).toEqual(['Deal 4 damage to target exhausted enemy spirit.']);
    expect(describeCard(card('seal_of_stillness'))).toEqual(['Exhaust target enemy spirit. It gains Rooted.']);
    expect(describeCard(card('hundred_step_vow'))).toEqual([
      'Each spirit you control gets +2/+2 and gains Heartsap this turn.',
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

describe('rules text (v0.2 mechanics)', () => {
  const testRite = (effects: Effect[]) =>
    mkRite({ id: 'x_rite', name: 'X', cost: mkCost(1, 'tide'), rarity: 'rare', glyph: '✦', flavor: 'x', effects });
  const testSpirit = (abilities: CardDef['abilities']) =>
    mkSpirit({ id: 'x_spirit', name: 'X', cost: mkCost(1, 'shade'), rarity: 'rare', glyph: '✿', flavor: 'x', power: 1, toughness: 1, abilities });

  it('describes the new effects', () => {
    expect(describeEffect(fx.addEnergy(3))).toBe('Gain 3 energy of any element this turn.');
    expect(describeEffect(fx.addEnergy(1, 'ember'))).toBe('Gain 1 Ember energy this turn.');
    expect(describeEffect(fx.extraTurn())).toBe('Take an extra turn after this one.');
    expect(describeEffect(fx.wheel(7))).toBe('Each player shuffles their hand and Fallen pile into their deck, then draws seven cards.');
    expect(describeEffect(fx.wheel(1))).toBe('Each player shuffles their hand and Fallen pile into their deck, then draws a card.');
    expect(describeEffect(fx.search('spirit'))).toBe('Put a random spirit card from your deck into your hand.');
    expect(describeEffect(fx.search('talisman'))).toBe('Put a random talisman card from your deck into your hand.');
    expect(describeEffect(fx.sacrifice(1))).toBe('Offer up your weakest spirit (tokens first).');
    expect(describeEffect(fx.sacrifice(2))).toBe('Offer up your two weakest spirits (tokens first).');
  });

  it('merges repeated and paired effects into one sentence', () => {
    const rampTwice = testRite([fx.ramp(true), fx.ramp(true)]);
    expect(describeCard(rampTwice)).toEqual(['Put two shrines from your deck into play exhausted.']);
    const twiceRandom = testRite([fx.damage(2, 'randomEnemySpirit'), fx.damage(2, 'randomEnemySpirit')]);
    expect(describeCard(twiceRandom)).toEqual(['Deal 2 damage to a random enemy spirit, twice.']);
    expect(describeCard(testRite([fx.addEnergy(1, 'ember'), fx.addEnergy(1, 'bloom')]))).toEqual([
      'Gain 1 Ember energy and 1 Bloom energy this turn.',
    ]);
    expect(describeCard(testRite([fx.search('spirit'), fx.search('rite'), fx.loseLife(3)]))).toEqual([
      'Put a random spirit card and a random rite card from your deck into your hand. You lose 3 life.',
    ]);
    expect(describeCard(testRite([fx.summon('token_husk', 1), fx.summon('token_pebble', 1)]))).toEqual([
      'Summon a 1/1 Shade Husk token and a 0/2 Stone Pebble token with Rooted.',
    ]);
    // Different amounts or a chosen target never merge into "twice".
    expect(describeCard(testRite([fx.damage(2, 'randomEnemySpirit'), fx.damage(1, 'randomEnemySpirit')]))[0]).not.toContain('twice');
  });

  it('sacrifice on a spirit says "other" (it never takes itself)', () => {
    const s = testSpirit([on('arrive', fx.sacrifice(1), fx.draw(2))]);
    expect(describeCard(s)).toEqual(['On arrival: Offer up your weakest other spirit (tokens first). Draw two cards.']);
    expect(describeCard(testRite([fx.sacrifice(1), fx.draw(3)]))).toEqual(['Offer up your weakest spirit (tokens first). Draw three cards.']);
  });

  it('describes the new triggers', () => {
    // Plan R-G2: "After each rite you cast unfurls" (never for a nipped or dropped rite).
    expect(describeAbility(on('riteCast', fx.damage(1, 'opponent')))).toBe(
      'After each rite you cast unfurls: Deal 1 damage to your opponent.',
    );
    expect(describeAbility(on('allyArrive', fx.buff(1, 1, 'self', 'permanent')))).toBe(
      'Whenever another spirit arrives under your control: This spirit gets +1/+1 permanently.',
    );
    expect(describeAbility(on('allyFall', fx.drain(1)))).toBe(
      'Whenever another spirit you control falls: Your opponent loses 1 life and you gain 1 life.',
    );
  });

  it('describes keywords, including Whipcrack and Veiled', () => {
    const s = mkSpirit({ id: 'x', name: 'X', cost: mkCost(1, 'stone'), rarity: 'common', glyph: '✿', flavor: 'x', power: 2, toughness: 2, keywords: ['quickstrike', 'ward'] });
    expect(describeCard(s)).toEqual(['Whipcrack, Veiled']);
  });

  it('describes the second batch of keywords (keyword line, grants and token keywords)', () => {
    const all: Keyword[] = ['twinstrike', 'everlasting', 'phantom', 'dread', 'thorns', 'kindle', 'perennial'];
    const s = mkSpirit({
      id: 'x', name: 'X', cost: mkCost(3, 'shade'), rarity: 'rare', glyph: '✿', flavor: 'x', power: 3, toughness: 3,
      keywords: all, abilities: [on('riteCast', fx.draw(1))],
    });
    expect(describeCard(s)).toEqual([
      'Shears, Everlasting, Phantom, Looming, Nettle, Riteflare, Perennial',
      'After each rite you cast unfurls: Draw a card.',
    ]);
    const r = mkRite({
      id: 'y', name: 'Y', cost: mkCost(1, 'stone'), rarity: 'common', glyph: '✦', flavor: 'x',
      effects: [fx.buff(1, 1, 'target', 'turn'), fx.grant('everlasting', 'target', 'turn'), fx.grant('phantom', 'allFriendlySpirits', 'turn')],
      target: { side: 'friendly', kinds: ['spirit'] },
    });
    expect(describeEffects(r.effects!, r)).toBe(
      'Target friendly spirit gets +1/+1 and gains Everlasting this turn. Each spirit you control gains Phantom this turn.',
    );
    for (const k of all) {
      expect(describeEffect(fx.grant(k, 'self', 'permanent'))).toBe(`This spirit gains ${KEYWORD_INFO[k].name}.`);
    }
  });

  it('every keyword has a distinct name, glyph and one-sentence reminder text', () => {
    const names = new Set<string>();
    const glyphs = new Set<string>();
    for (const k of KEYWORDS) {
      const info = KEYWORD_INFO[k];
      expect(info.name, k).toMatch(/^[A-Z][a-z]+$/);
      // Names match the internal id, except the ones renamed in v0.2 and v0.3 (ids kept for saves).
      const renamed: Partial<Record<string, string>> = {
        ward: 'veiled',
        kindle: 'riteflare',
        venom: 'blightsting',
        twinstrike: 'shears',
        dread: 'looming',
        quickstrike: 'whipcrack',
        vigil: 'unbowed',
        lifebond: 'heartsap',
        thorns: 'nettle',
      };
      expect(info.name.toLowerCase(), k).toBe(renamed[k] ?? k);
      expect(info.glyph.length, k).toBeGreaterThan(0);
      expect(info.text, k).toMatch(/^[A-Z].*\.$/);
      names.add(info.name);
      glyphs.add(info.glyph);
    }
    expect(names.size).toBe(KEYWORDS.length);
    expect(glyphs.size).toBe(KEYWORDS.length);
  });

  it('describes talismans: energy line first, then abilities; anthems and ally triggers have no "other"', () => {
    const mox = mkTalisman({ id: 'x1', name: 'X1', cost: mkCost(0), rarity: 'mythic', glyph: '💎', flavor: 'x', produces: ['ember'] });
    expect(describeCard(mox)).toEqual(['Exhaust it for 1 Ember energy.']);
    expect(cardTypeLine(mox)).toBe('Talisman — Ember');
    const prism = mkTalisman({ id: 'x2', name: 'X2', cost: mkCost(2), rarity: 'rare', glyph: '🔮', flavor: 'x', produces: ANY_ELEMENT });
    expect(describeCard(prism)).toEqual(['Exhaust it for 1 energy of any element.']);
    expect(cardTypeLine(prism)).toBe('Talisman — Colorless');
    const duo = mkTalisman({ id: 'x3', name: 'X3', cost: mkCost(1), rarity: 'uncommon', glyph: '🔮', flavor: 'x', produces: ['ember', 'stone'] });
    expect(describeCard(duo)).toEqual(['Exhaust it for 1 Ember or Stone energy.']);
    expect(cardTypeLine(duo)).toBe('Talisman — Ember · Stone');
    const banner = mkTalisman({
      id: 'x4', name: 'X4', cost: mkCost(2, 'tide'), rarity: 'rare', glyph: '🏳️', flavor: 'x',
      produces: ['tide'],
      abilities: [anthem(1, 1), anthem(1, 0, 'tide'), on('allyArrive', fx.heal(1, 'you')), on('allyFall', fx.draw(1)), on('dawn', fx.draw(1))],
    });
    expect(cardTypeLine(banner)).toBe('Talisman — Tide');
    expect(describeCard(banner)).toEqual([
      'Exhaust it for 1 Tide energy.',
      'Spirits you control get +1/+1.',
      'Tide spirits you control get +1/+0.',
      'Whenever a spirit arrives under your control: Gain 1 life.',
      'Whenever a spirit you control falls: Draw a card.',
      'At dawn: Draw a card.',
    ]);
  });

  it('type lines for colorless spells, labels for rarities and card types', () => {
    expect(cardTypeLine(mkRite({ id: 'x', name: 'X', cost: mkCost(0), rarity: 'mythic', glyph: '✦', flavor: 'x', effects: [fx.addEnergy(3)] }))).toBe(
      'Handsown rite — Colorless',
    );
    expect(RARITY_LABEL).toEqual({ common: 'Common', uncommon: 'Uncommon', rare: 'Rare', mythic: 'Mythic' });
    expect(CARD_TYPE_LABEL.talisman).toBe('Talisman');
  });

  it('describeEffects keeps "it" wording with the new effects mixed in', () => {
    const r = mkRite({
      id: 'x', name: 'X', cost: mkCost(1, 'ember'), rarity: 'rare', glyph: '✦', flavor: 'x',
      effects: [fx.damage(2, 'target'), fx.addEnergy(1, 'ember')],
      target: { side: 'enemy', kinds: ['spirit'] },
    });
    expect(describeEffects(r.effects!, r)).toBe('Deal 2 damage to target enemy spirit. Gain 1 Ember energy this turn.');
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

    // deck size & shrines: 40-card decks like the player's 23-seed Sowing (WP-21)
    expect(o.deck.length).toBeGreaterThanOrEqual(38);
    expect(o.deck.length).toBeLessThanOrEqual(42);
    const defs = o.deck.map(card);
    const shrines = defs.filter((c) => c.type === 'shrine');
    expect(shrines.length).toBeGreaterThanOrEqual(16);
    expect(shrines.length).toBeLessThanOrEqual(17);
    const spells = defs.filter((c) => c.type !== 'shrine');
    expect(spells.length).toBeGreaterThanOrEqual(22);
    expect(spells.length).toBeLessThanOrEqual(25);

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
    // mythics: at most one copy per deck
    for (const [id, n] of counts) if (card(id).rarity === 'mythic') expect(n, id).toBeLessThanOrEqual(1);

    // life, relics, first turn by tier
    // Ranges come from the run-level balance sim (npm run sim, docs/BALANCE.md): opponents use the
    // same AI as the player, so their life is the main difficulty dial (WP-09 widened the floors
    // for the 40-card decks of v0.3: lower lives also shorten duels, K2).
    const lifeRange = { normal: [8, 18], elite: [9, 21], boss: [14, 30] }[o.tier];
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

  it('average life rises by tier: normal < elite < boss', () => {
    const avg = (tier: OpponentTier) => {
      const os = byTier(tier);
      return os.reduce((s, o) => s + o.life, 0) / os.length;
    };
    expect(avg('elite')).toBeGreaterThan(avg('normal'));
    expect(avg('boss')).toBeGreaterThan(avg('elite'));
  });
});
