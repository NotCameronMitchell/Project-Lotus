import { beforeAll, describe, expect, it } from 'vitest';
import {
  ELEMENTS,
  KEYWORDS,
  UNLOCK_IDS,
  type CardDef,
  type CardType,
  type Effect,
  type Keyword,
  type Selector,
  type TriggerKind,
} from '../../engine/types';
import { CARDS, GAME_DB, describeCard, initGameDb } from '../index';
import { TALISMAN_SET } from './talismans';

/*
 * Content checks for the talisman expansion (src/data/sets/talismans.ts).
 * The helper block is shared with stone/multi/primal.test.ts.
 */

beforeAll(() => initGameDb());

// ---------------------------------------------------------------------------
// helpers (shared by the content-C set tests: stone, multi, talismans, primal)
// ---------------------------------------------------------------------------

const SELECTORS: Selector[] = [
  'target', 'self', 'you', 'opponent', 'allFriendlySpirits', 'otherFriendlySpirits',
  'allEnemySpirits', 'allSpirits', 'randomEnemySpirit',
];
const TRIGGERS: TriggerKind[] = ['arrive', 'fall', 'strike', 'attack', 'dawn', 'riteCast', 'allyArrive', 'allyFall'];
const TALISMAN_TRIGGERS: TriggerKind[] = ['dawn', 'arrive', 'riteCast', 'allyArrive', 'allyFall'];
const CARD_TYPES: CardType[] = ['shrine', 'spirit', 'rite', 'talisman'];

const totalCost = (c: CardDef): number => c.cost.generic + c.cost.pips.length;
const sameSet = <T>(a: T[], b: T[]): boolean => {
  const sa = new Set(a);
  const sb = new Set(b);
  return sa.size === sb.size && [...sa].every((x) => sb.has(x));
};
const posInt = (n: unknown): boolean => typeof n === 'number' && Number.isInteger(n) && n > 0;
const isInt = (n: unknown): boolean => typeof n === 'number' && Number.isInteger(n);
const graphemes = (s: string): number => [...new Intl.Segmenter('en', { granularity: 'grapheme' }).segment(s)].length;

/** Every effect of a card with the trigger it belongs to ('rite' for rite effects). */
function effectsOf(c: CardDef): Array<{ effect: Effect; on: TriggerKind | 'rite' }> {
  const out: Array<{ effect: Effect; on: TriggerKind | 'rite' }> = [];
  for (const e of c.effects ?? []) out.push({ effect: e, on: 'rite' });
  for (const a of c.abilities ?? []) if (a.kind === 'trigger') for (const e of a.effects) out.push({ effect: e, on: a.on });
  return out;
}
const selectorOf = (e: Effect): Selector | undefined => ('to' in e ? e.to : undefined);

/** A description of what is wrong with an effect's shape, or null if it is valid. */
function effectProblem(e: Effect): string | null {
  const keys = Object.keys(e).sort().join(',');
  const want = (...k: string[]): string | null => {
    const expected = ['kind', ...k].sort().join(',');
    return keys === expected ? null : `keys ${keys} (expected ${expected})`;
  };
  const sel = (s: unknown): boolean => SELECTORS.includes(s as Selector);
  const check = (ok: boolean, what: string): string | null => (ok ? null : what);
  switch (e.kind) {
    case 'damage':
    case 'heal':
      return want('amount', 'to') ?? check(posInt(e.amount) && sel(e.to), 'amount/selector');
    case 'draw':
    case 'discard':
    case 'drain':
    case 'loseLife':
      return want('amount') ?? check(posInt(e.amount), 'amount');
    case 'buff':
      return (
        want('power', 'toughness', 'to', 'duration') ??
        check(
          isInt(e.power) && isInt(e.toughness) && (e.power !== 0 || e.toughness !== 0) && sel(e.to) &&
            (e.duration === 'turn' || e.duration === 'permanent'),
          'buff fields',
        )
      );
    case 'grantKeyword':
      return (
        want('keyword', 'to', 'duration') ??
        check(
          KEYWORDS.includes(e.keyword) && sel(e.to) && (e.duration === 'turn' || e.duration === 'permanent'),
          'grant fields',
        )
      );
    case 'destroy':
    case 'bounce':
    case 'exhaust':
      return want('to') ?? check(sel(e.to), 'selector');
    case 'summon':
      return want('token', 'count') ?? check(posInt(e.count) && GAME_DB.cards[e.token]?.token === true, 'token/count');
    case 'rampShrine':
      return want('exhausted') ?? check(typeof e.exhausted === 'boolean', 'exhausted flag');
    case 'recall':
    case 'extraTurn':
      return want();
    case 'addEnergy':
      return (
        (e.element === undefined ? want('amount') : want('amount', 'element')) ??
        check(posInt(e.amount) && (e.element === undefined || ELEMENTS.includes(e.element)), 'amount/element')
      );
    case 'wheel':
      return want('draw') ?? check(posInt(e.draw), 'draw');
    case 'sacrifice':
      return want('count') ?? check(posInt(e.count), 'count');
    case 'search':
      return want('cardType') ?? check(CARD_TYPES.includes(e.cardType), 'cardType');
    default:
      return `unknown effect kind ${(e as { kind: string }).kind}`;
  }
}

// Rough value model (the one in data.test.ts / bloom.test.ts, with Quickstrike at 1.5 like data.test.ts).
const KW_VALUE: Record<Keyword, number> = {
  swift: 1, drift: 1.5, canopy: 0.5, rooted: -2, overgrow: 0.5, venom: 1.5, lifebond: 1, vigil: 0.5,
  quickstrike: 1.5, ward: 1,
  twinstrike: 2.5, everlasting: 2, phantom: 2, dread: 1, thorns: 0.75, kindle: 1, perennial: 1.5, windsown: 0.5,
};
const TRIGGER_WEIGHT: Record<TriggerKind, number> = {
  arrive: 1, fall: 0.75, strike: 0.75, attack: 0.75, dawn: 1.5, riteCast: 1.25, allyArrive: 1.25, allyFall: 1,
};
const tokenValue = (id: string): number => {
  const t = GAME_DB.cards[id]!;
  return (t.power ?? 0) + (t.toughness ?? 0) + (t.keywords ?? []).reduce((s, k) => s + KW_VALUE[k], 0) * 0.5;
};
function effectValue(e: Effect): number {
  const group = (sel: Selector) =>
    sel === 'allFriendlySpirits' || sel === 'otherFriendlySpirits' || sel === 'allEnemySpirits' || sel === 'allSpirits'
      ? 2
      : 1;
  switch (e.kind) {
    case 'damage': return e.amount * 0.75 * group(e.to);
    case 'heal': return e.amount * 0.4;
    case 'draw': return e.amount * 1.5;
    case 'discard': return e.amount * 1.5;
    case 'buff': return (e.power + e.toughness) * (e.duration === 'permanent' ? 0.75 : 0.4) * group(e.to);
    case 'grantKeyword': return (e.duration === 'permanent' ? 1 : 0.5) * group(e.to);
    case 'destroy': return 3 * group(e.to);
    case 'bounce': return 2 * group(e.to);
    case 'exhaust': return 1 * group(e.to);
    case 'summon': return tokenValue(e.token) * e.count * 0.75;
    case 'drain': return e.amount;
    case 'loseLife': return -e.amount * 0.5;
    case 'rampShrine': return 2;
    case 'recall': return 2;
    case 'addEnergy': return e.amount * 0.75;
    case 'extraTurn': return 6;
    case 'wheel': return 4;
    case 'sacrifice': return -1.5 * e.count;
    case 'search': return 1.5;
    case 'nip': return 0; // compile-only (WP-01): no v0.2 card nips
  }
}
/** Elders and mythics get a little extra room on the curve. */
const extraRoom = (c: CardDef): number => (c.unlock === 'elder_spirits' || c.rarity === 'mythic' ? 2 : 0);
function spiritScore(c: CardDef): number {
  let score = c.power! + c.toughness!;
  for (const k of c.keywords ?? []) score += KW_VALUE[k];
  for (const a of c.abilities ?? []) {
    if (a.kind === 'anthem') score += (a.power + a.toughness) * 1.25;
    else if (a.kind === 'trigger') score += a.effects.reduce((s, e) => s + effectValue(e), 0) * TRIGGER_WEIGHT[a.on];
  }
  return score;
}
const riteValue = (c: CardDef): number => c.effects!.reduce((s, e) => s + effectValue(e), 0);

const BANNED_TERMS =
  /\b(mana|tap|taps|tapped|untap|graveyard|creature|creatures|sorcery|instant|planeswalker|trample|flying|haste|deathtouch|lifelink|first strike|hexproof|mox|moxen|lotus petal|black lotus|timetwister|ancestral recall|time walk|power nine)\b/i;
const BANNED_RULES = /\b(sacrifice|sacrifices|scry|exile|exiled|tutor|library|artifact|shroud)\b/i;

/**
 * The checks every content-C set shares. Call inside a describe block.
 * `prefixOk` says whether an id carries the set's prefix; `valueExempt` marks
 * cards deliberately outside the value budget (the nine primal relics).
 */
function sharedChecks(
  SET: CardDef[],
  prefixOk: (c: CardDef) => boolean,
  valueExempt: (c: CardDef) => boolean = () => false,
): void {
  const spirits = SET.filter((c) => c.type === 'spirit');
  const rites = SET.filter((c) => c.type === 'rite');
  const talismans = SET.filter((c) => c.type === 'talisman');

  it('ids are snake_case, carry the set prefix and are unique across all cards', () => {
    for (const c of SET) {
      expect(c.id, c.id).toMatch(/^[a-z][a-z0-9_]*$/);
      expect(prefixOk(c), `${c.id} prefix`).toBe(true);
      expect(CARDS.filter((x) => x.id === c.id), c.id).toHaveLength(1);
    }
    expect(new Set(SET.map((c) => c.id)).size).toBe(SET.length);
  });

  it('names are unique within the set and against every other card', () => {
    expect(new Set(SET.map((c) => c.name)).size).toBe(SET.length);
    for (const c of SET) expect(CARDS.filter((x) => x.name === c.name).map((x) => x.id), c.name).toEqual([c.id]);
  });

  it('every card is registered in the game database', () => {
    for (const c of SET) expect(GAME_DB.cards[c.id], c.id).toBe(c);
  });

  it('every card has one glyph, a flavor line, a known rarity and no token/basic flags', () => {
    for (const c of SET) {
      expect(graphemes(c.glyph), `${c.id} glyph ${c.glyph}`).toBe(1);
      expect(c.flavor?.trim().length ?? 0, c.id).toBeGreaterThan(0);
      expect(['common', 'uncommon', 'rare', 'mythic'], c.id).toContain(c.rarity);
      expect(c.token, c.id).toBeFalsy();
      expect(c.basic, c.id).toBeFalsy();
      expect(c.cost.generic >= 0 && Number.isInteger(c.cost.generic), c.id).toBe(true);
      for (const e of c.cost.pips) expect(ELEMENTS, c.id).toContain(e);
      if (c.unlock) expect(UNLOCK_IDS, c.id).toContain(c.unlock);
    }
  });

  it('elements follow the pips (talismans: pips, else what they produce)', () => {
    for (const c of [...spirits, ...rites]) expect(sameSet(c.cost.pips, c.elements), c.id).toBe(true);
    for (const c of talismans) {
      const pips = [...new Set(c.cost.pips)];
      const expected = pips.length ? pips : c.produces && c.produces.length < 5 ? c.produces : [];
      expect(sameSet(c.elements, expected), c.id).toBe(true);
    }
  });

  it('card fields fit their type', () => {
    for (const c of spirits) {
      expect(Number.isInteger(c.power) && c.power! >= 0, c.id).toBe(true);
      expect(Number.isInteger(c.toughness) && c.toughness! >= 1, c.id).toBe(true);
      expect(c.effects, c.id).toBeUndefined();
      expect(c.produces, c.id).toBeUndefined();
      expect(c.entersExhausted, c.id).toBeFalsy();
      const kws = c.keywords ?? [];
      expect(new Set(kws).size, c.id).toBe(kws.length);
      for (const k of kws) expect(KEYWORDS, c.id).toContain(k);
    }
    for (const c of rites) {
      expect(c.effects?.length ?? 0, c.id).toBeGreaterThan(0);
      expect(c.abilities, c.id).toBeUndefined();
      expect(c.keywords, c.id).toBeUndefined();
      expect(c.power, c.id).toBeUndefined();
      expect(c.toughness, c.id).toBeUndefined();
      expect(c.produces, c.id).toBeUndefined();
      expect(c.entersExhausted, c.id).toBeFalsy();
    }
    for (const c of talismans) {
      expect(c.power, c.id).toBeUndefined();
      expect(c.toughness, c.id).toBeUndefined();
      expect(c.keywords, c.id).toBeUndefined();
      expect(c.effects, c.id).toBeUndefined();
      expect(c.entersExhausted, c.id).toBeFalsy();
      expect(Boolean(c.produces?.length) || Boolean(c.abilities?.length), `${c.id} does something`).toBe(true);
      if (c.produces) {
        expect(new Set(c.produces).size, c.id).toBe(c.produces.length);
        for (const e of c.produces) expect(ELEMENTS, c.id).toContain(e);
      }
      for (const a of c.abilities ?? []) if (a.kind === 'trigger') expect(TALISMAN_TRIGGERS, c.id).toContain(a.on);
      // A talisman is not a spirit: 'self' / 'other' would select nothing sensible.
      for (const { effect } of effectsOf(c)) {
        expect(selectorOf(effect), c.id).not.toBe('self');
        expect(selectorOf(effect), c.id).not.toBe('otherFriendlySpirits');
      }
    }
    for (const c of SET.filter((x) => x.type === 'shrine')) {
      expect(c.effects, c.id).toBeUndefined();
      expect(c.abilities, c.id).toBeUndefined();
      expect(c.target, c.id).toBeUndefined();
      expect(c.cost, c.id).toEqual({ generic: 0, pips: [] });
    }
  });

  it('every effect and ability has a valid shape', () => {
    for (const c of SET) {
      for (const a of c.abilities ?? []) {
        if (a.kind === 'trigger') {
          expect(TRIGGERS, c.id).toContain(a.on);
          expect(a.effects.length, c.id).toBeGreaterThan(0);
          expect(Object.keys(a).sort(), c.id).toEqual(['effects', 'kind', 'on']);
        } else if (a.kind === 'spur') {
          // A Spur (plan R-S5): one per card, energy and/or life cost, effects checked like any other.
          expect(a.effects.length, c.id).toBeGreaterThan(0);
          expect(a.cost.generic >= 0 && a.cost.pips.every((p) => ELEMENTS.includes(p)), c.id).toBe(true);
          for (const e of a.effects) expect(effectProblem(e), `${c.id}: ${JSON.stringify(e)}`).toBeNull();
        } else {
          expect(a.kind, c.id).toBe('anthem');
          if (a.kind === 'anthem') {
            expect(isInt(a.power) && isInt(a.toughness) && (a.power !== 0 || a.toughness !== 0), c.id).toBe(true);
            if (a.element) expect(ELEMENTS, c.id).toContain(a.element);
          }
        }
      }
      for (const { effect } of effectsOf(c)) expect(effectProblem(effect), `${c.id}: ${JSON.stringify(effect)}`).toBeNull();
    }
  });

  it("'target' is used iff the card has a target spec, only in rites and arrival triggers", () => {
    for (const c of SET) {
      const all = effectsOf(c);
      const usesTarget = all.some(({ effect }) => selectorOf(effect) === 'target');
      expect(Boolean(c.target), `${c.id}: target spec <=> 'target' selector`).toBe(usesTarget);
      for (const { effect, on } of all) {
        const sel = selectorOf(effect);
        if (sel === 'target') expect(['rite', 'arrive'], `${c.id}: 'target' only in rites/arrive`).toContain(on);
        if (on === 'rite') expect(sel, `${c.id}: no 'self' in rites`).not.toBe('self');
      }
      if (c.target) {
        expect(c.target.kinds.length, c.id).toBeGreaterThan(0);
        if (c.target.kinds.includes('player')) {
          for (const { effect } of all) {
            if (selectorOf(effect) === 'target') expect(['damage', 'heal'], c.id).toContain(effect.kind);
          }
        }
        if (c.target.maxPower !== undefined || c.target.exhaustedOnly) expect(c.target.kinds, c.id).toContain('spirit');
      }
    }
  });

  it('has no runaway trigger loops', () => {
    for (const c of SET) {
      for (const { effect, on } of effectsOf(c)) {
        // A spirit arriving / falling from inside these triggers would retrigger them forever.
        if (on === 'allyArrive') expect(['summon', 'sacrifice'], c.id).not.toContain(effect.kind);
        if (on === 'allyFall') expect(['sacrifice', 'destroy'], c.id).not.toContain(effect.kind);
        // Energy made by a colored card is of its own element.
        if (effect.kind === 'addEnergy' && effect.element) expect(c.elements, c.id).toContain(effect.element);
      }
    }
  });

  it('spirits stay within the stat budget (power + toughness <= 2 x cost + 1) and the value curve', () => {
    const report: string[] = [];
    for (const c of spirits) {
      if (valueExempt(c)) continue;
      const budget = 2 * totalCost(c) + 1;
      if (c.power! + c.toughness! > budget) report.push(`${c.id}: stats ${c.power}/${c.toughness} > ${budget}`);
      const score = spiritScore(c);
      // Stricter than data.test.ts (+2.5): nothing in this release may sit above the curve.
      const cap = budget + extraRoom(c) + 1.5;
      if (score > cap) report.push(`${c.id}: value ${score.toFixed(2)} > ${cap}`);
      if (score < budget - 4) report.push(`${c.id}: value ${score.toFixed(2)} far below ${budget}`);
    }
    expect(report).toEqual([]);
  });

  it('rites stay within a rough value budget (1.5 x cost + 1; mythics +2)', () => {
    const report: string[] = [];
    for (const c of rites) {
      if (valueExempt(c)) continue;
      const value = riteValue(c);
      const cap = 1.5 * totalCost(c) + 1 + extraRoom(c);
      if (value > cap) report.push(`${c.id}: value ${value.toFixed(2)} > ${cap}`);
    }
    expect(report).toEqual([]);
  });

  it('describeCard handles every card', () => {
    for (const c of SET) {
      let lines: string[] = [];
      expect(() => {
        lines = describeCard(c);
      }, c.id).not.toThrow();
      expect(Array.isArray(lines), c.id).toBe(true);
      const vanilla = c.type === 'spirit' && !c.keywords?.length && !c.abilities?.length;
      if (!vanilla) expect(lines.length, c.id).toBeGreaterThan(0);
      for (const line of lines) expect(line, c.id).not.toMatch(/undefined|NaN|\[object|null/);
    }
  });

  it('names, flavor and rules text avoid other games’ terminology', () => {
    for (const c of SET) {
      const lines = describeCard(c);
      const text = [c.name, c.flavor ?? '', ...lines].join(' ');
      expect(BANNED_TERMS.test(text), `${c.id}: ${text}`).toBe(false);
      expect(BANNED_RULES.test(lines.join(' ')), `${c.id}: ${lines.join(' ')}`).toBe(false);
    }
  });
}

// ---------------------------------------------------------------------------
// Talisman set
// ---------------------------------------------------------------------------

const SET: CardDef[] = TALISMAN_SET;
const count = (pred: (c: CardDef) => boolean): number => SET.filter(pred).length;
const triggersOf = (c: CardDef): TriggerKind[] =>
  (c.abilities ?? []).flatMap((a) => (a.kind === 'trigger' ? [a.on] : []));

describe('talisman expansion set', () => {
  sharedChecks(SET, (c) => c.id.startsWith('ta_'));

  it('has 12 talismans, mostly uncommon and rare, none mythic', () => {
    expect(SET).toHaveLength(12);
    for (const c of SET) expect(c.type, c.id).toBe('talisman');
    expect(count((c) => c.rarity === 'mythic')).toBe(0);
    expect(count((c) => c.rarity === 'common')).toBeLessThanOrEqual(3);
    expect(count((c) => c.rarity === 'uncommon' || c.rarity === 'rare')).toBeGreaterThanOrEqual(9);
    expect(count((c) => c.rarity === 'rare')).toBeGreaterThanOrEqual(3);
  });

  it('each is colorless or carries one element’s pips, and costs 1 to 4', () => {
    for (const c of SET) {
      expect(new Set(c.cost.pips).size, c.id).toBeLessThanOrEqual(1);
      expect(c.elements.length, c.id).toBeLessThanOrEqual(1);
      expect(totalCost(c), c.id).toBeGreaterThanOrEqual(1);
      expect(totalCost(c), c.id).toBeLessThanOrEqual(4);
    }
    expect(count((c) => c.elements.length === 0)).toBeGreaterThanOrEqual(2);
  });

  it('energy talismans cost at least 2; a 3-cost colorless one makes any element', () => {
    for (const c of SET.filter((x) => x.produces)) expect(totalCost(c), c.id).toBeGreaterThanOrEqual(2);
    const prism = SET.filter((c) => c.produces && c.produces.length === 5);
    expect(prism.length).toBeGreaterThanOrEqual(1);
    for (const c of prism) {
      expect(c.cost, c.id).toEqual({ generic: 3, pips: [] });
      expect(c.elements, c.id).toEqual([]);
    }
    // A colored talisman only makes energy of its own element.
    for (const c of SET.filter((x) => x.produces && x.elements.length === 1)) expect(c.produces, c.id).toEqual(c.elements);
  });

  it('covers anthems, dawn, riteCast, allyArrive and allyFall talismans', () => {
    const anthems = SET.filter((c) => (c.abilities ?? []).some((a) => a.kind === 'anthem'));
    expect(anthems.length).toBeGreaterThanOrEqual(1);
    for (const c of anthems) {
      for (const a of c.abilities!) {
        if (a.kind !== 'anthem') continue;
        // Talisman anthems hit every spirit you control, so they are element-bound and small.
        expect(a.element, c.id).toBeDefined();
        expect(c.elements, c.id).toEqual([a.element]);
        expect(a.power + a.toughness, c.id).toBeLessThanOrEqual(1);
      }
    }
    expect(count((c) => triggersOf(c).includes('dawn'))).toBeGreaterThanOrEqual(3);
    for (const t of ['riteCast', 'allyArrive', 'allyFall'] as TriggerKind[]) {
      expect(count((c) => triggersOf(c).includes(t)), t).toBeGreaterThanOrEqual(1);
    }
  });

  it('dawn engines stay small: at most 1 damage, 1 life, 1 token or 1 card a turn', () => {
    for (const c of SET) {
      for (const a of c.abilities ?? []) {
        if (a.kind !== 'trigger' || a.on !== 'dawn') continue;
        for (const e of a.effects) {
          if ('amount' in e) expect(e.amount, c.id).toBeLessThanOrEqual(1);
          if (e.kind === 'summon') expect(e.count, c.id).toBe(1);
          expect(['draw', 'destroy', 'bounce', 'discard', 'addEnergy'], c.id).not.toContain(e.kind);
        }
      }
    }
  });

  it('nothing targets: talismans have no target specs', () => {
    for (const c of SET) expect(c.target, c.id).toBeUndefined();
  });

  it('leaves the primal-only effects alone and is in the base pool', () => {
    for (const c of SET) {
      for (const { effect } of effectsOf(c)) expect(['extraTurn', 'wheel'], c.id).not.toContain(effect.kind);
      expect(c.unlock, c.id).toBeUndefined();
    }
  });

  it('no Bloom talismans here (Bloom is being toned down and has its own in bloom.ts)', () => {
    expect(count((c) => c.elements.includes('bloom'))).toBe(0);
  });

  it('every ability talisman is worth roughly what it costs', () => {
    // Per-turn engines: a dawn trigger's effects (value per dawn) times ~3 turns should not exceed ~2.5 x cost.
    const report: string[] = [];
    for (const c of SET) {
      let v = 0;
      for (const a of c.abilities ?? []) {
        if (a.kind === 'anthem') v += (a.power + a.toughness) * 2.5;
        else if (a.kind === 'trigger') v += a.effects.reduce((s, e) => s + effectValue(e), 0) * TRIGGER_WEIGHT[a.on] * (a.on === 'arrive' ? 1 : 2);
      }
      if (v > 2.5 * totalCost(c)) report.push(`${c.id}: ${v.toFixed(2)} > ${2.5 * totalCost(c)}`);
    }
    expect(report).toEqual([]);
  });
});
