import { beforeAll, describe, expect, it } from 'vitest';
import {
  ELEMENTS,
  KEYWORDS,
  type CardDef,
  type CardType,
  type DuelState,
  type Effect,
  type Element,
  type Keyword,
  type PlayerId,
  type Selector,
  type TriggerKind,
} from '../../engine/types';
import { applyAction, couldBlock, getSpiritView, getValidTargets, needsTarget } from '../../engine';
import { build, castAndUnfurl, passAll, spiritRef, uidIn } from '../../engine/testkit';
import type { BuildSpec } from '../../engine/testkit';
import { CARDS, GAME_DB, describeCard, initGameDb } from '../index';
import { ECHOES_SHADE } from './echoes_shade';
import { ECHOES_EMBER } from './echoes_ember';

/*
 * Content checks for the Echoes set, Shade part (src/data/sets/echoes_shade.ts).
 * The generic checks mirror echoes_ember.test.ts; the last sections check the
 * Shade identity and play a few of the cards in the real engine.
 */

const SET: CardDef[] = ECHOES_SHADE;
const PREFIX = 'ec_';
const ELEMENT: Element = 'shade';
const SEEDS = 'shade_seeds';
/** The keywords added for the Echoes set. */
const NEW_KEYWORDS: Keyword[] = ['twinstrike', 'everlasting', 'phantom', 'dread', 'thorns', 'kindle', 'perennial'];

beforeAll(() => initGameDb());

// ---------------------------------------------------------------------------
// helpers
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

// Rough value model: the stricter of the expansion set tests' and data.test.ts' weights.
const KW_VALUE: Record<Keyword, number> = {
  swift: 1, drift: 1.5, canopy: 0.5, rooted: -2, overgrow: 0.5, venom: 1.5, lifebond: 1, vigil: 0.5,
  quickstrike: 1.5, ward: 1,
  twinstrike: 2.5, everlasting: 2, phantom: 2, dread: 1, thorns: 1, kindle: 1, perennial: 1.5, windsown: 0.5,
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
/** Elder rares and the one mythic get a little extra room, as in data.test.ts. */
const hasHeadroom = (c: CardDef): boolean => c.unlock === 'elder_spirits' || c.rarity === 'mythic';
function spiritScore(c: CardDef): number {
  let score = c.power! + c.toughness!;
  for (const k of c.keywords ?? []) score += KW_VALUE[k];
  for (const a of c.abilities ?? []) {
    if (a.kind === 'anthem') score += (a.power + a.toughness) * 1.25;
    else if (a.kind === 'trigger') score += a.effects.reduce((s, e) => s + effectValue(e), 0) * TRIGGER_WEIGHT[a.on];
  }
  return score;
}

const spirits = SET.filter((c) => c.type === 'spirit');
const rites = SET.filter((c) => c.type === 'rite');
const talismans = SET.filter((c) => c.type === 'talisman');
const count = (pred: (c: CardDef) => boolean): number => SET.filter(pred).length;
const keywordUses = (k: Keyword, list: CardDef[] = SET): number => list.filter((c) => c.keywords?.includes(k)).length;

// ---------------------------------------------------------------------------
// generic set checks
// ---------------------------------------------------------------------------

describe(`Echoes ${ELEMENT} set`, () => {
  it('has 17 cards with the planned type and rarity mix', () => {
    expect(SET).toHaveLength(17);
    expect(spirits.length).toBeGreaterThanOrEqual(8);
    expect(rites.length).toBeGreaterThanOrEqual(4);
    expect(spirits.length + rites.length + talismans.length).toBe(SET.length);
    const rarity = (r: string) => count((c) => c.rarity === r);
    // about 45% common, 33% uncommon, 20% rare, at most one mythic
    expect(rarity('common')).toBeGreaterThanOrEqual(7);
    expect(rarity('common')).toBeLessThanOrEqual(9);
    expect(rarity('uncommon')).toBeGreaterThanOrEqual(4);
    expect(rarity('uncommon')).toBeLessThanOrEqual(6);
    expect(rarity('rare')).toBeGreaterThanOrEqual(3);
    expect(rarity('rare')).toBeLessThanOrEqual(4);
    expect(rarity('mythic')).toBeLessThanOrEqual(1);
    expect(rarity('common') + rarity('uncommon') + rarity('rare') + rarity('mythic')).toBe(SET.length);
  });

  it(`ids are snake_case, carry the ${PREFIX} prefix and are unique across all cards`, () => {
    for (const c of SET) {
      expect(c.id, c.id).toMatch(/^[a-z][a-z0-9_]*$/);
      expect(c.id.startsWith(`${PREFIX}sh_`), c.id).toBe(true);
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

  it('every card is mono-element with matching pips, costs 1..7, and has one glyph and a flavor line', () => {
    for (const c of SET) {
      expect(c.elements, c.id).toEqual([ELEMENT]);
      expect(c.cost.pips.length, c.id).toBeGreaterThan(0);
      expect(c.cost.pips.length, c.id).toBeLessThanOrEqual(2);
      expect(sameSet(c.cost.pips, c.elements), c.id).toBe(true);
      expect(c.cost.generic, c.id).toBeGreaterThanOrEqual(0);
      expect(totalCost(c), c.id).toBeGreaterThanOrEqual(1);
      expect(totalCost(c), c.id).toBeLessThanOrEqual(7);
      // cheap cards take one pip
      if (totalCost(c) <= 2) expect(c.cost.pips.length, c.id).toBe(1);
      expect(graphemes(c.glyph), `${c.id} glyph ${c.glyph}`).toBe(1);
      expect(c.flavor?.trim().length ?? 0, c.id).toBeGreaterThan(0);
      expect(c.token, c.id).toBeFalsy();
      expect(c.basic, c.id).toBeFalsy();
      expect(c.entersExhausted, c.id).toBeFalsy();
    }
  });

  it('card fields fit their type', () => {
    for (const c of spirits) {
      expect(Number.isInteger(c.power) && c.power! >= 0, c.id).toBe(true);
      expect(Number.isInteger(c.toughness) && c.toughness! >= 1, c.id).toBe(true);
      expect(c.effects, c.id).toBeUndefined();
      expect(c.produces, c.id).toBeUndefined();
      const kws = c.keywords ?? [];
      expect(new Set(kws).size, c.id).toBe(kws.length);
      for (const k of kws) expect(KEYWORDS, c.id).toContain(k);
      // combinations where one keyword would do nothing (see data.test.ts)
      if (kws.includes('phantom')) expect(kws.includes('drift') || kws.includes('dread'), c.id).toBe(false);
      if (kws.includes('twinstrike')) expect(kws, c.id).not.toContain('quickstrike');
      if (kws.includes('rooted')) expect(kws.includes('phantom') || kws.includes('dread'), c.id).toBe(false);
      if (kws.includes('dread')) expect(c.power!, c.id).toBeGreaterThan(0);
    }
    for (const c of rites) {
      expect(c.effects?.length ?? 0, c.id).toBeGreaterThan(0);
      expect(c.abilities, c.id).toBeUndefined();
      expect(c.keywords, c.id).toBeUndefined();
      expect(c.power, c.id).toBeUndefined();
      expect(c.toughness, c.id).toBeUndefined();
      expect(c.produces, c.id).toBeUndefined();
    }
    for (const c of talismans) {
      expect(c.power, c.id).toBeUndefined();
      expect(c.keywords, c.id).toBeUndefined();
      for (const a of c.abilities ?? []) if (a.kind === 'trigger') expect(TALISMAN_TRIGGERS, c.id).toContain(a.on);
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
            expect(isInt(a.power) && isInt(a.toughness), c.id).toBe(true);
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

  it('has no runaway trigger loops and leaves the primal-only effects alone', () => {
    for (const c of SET) {
      for (const { effect, on } of effectsOf(c)) {
        if (on === 'allyArrive') expect(['summon', 'sacrifice'], c.id).not.toContain(effect.kind);
        if (on === 'allyFall') expect(['sacrifice', 'destroy', 'summon'], c.id).not.toContain(effect.kind);
        expect(['extraTurn', 'wheel'], c.id).not.toContain(effect.kind);
        if (effect.kind === 'addEnergy' && effect.element) expect(effect.element, c.id).toBe(ELEMENT);
      }
    }
  });

  it('spirits stay within the stat budget (power + toughness <= 2 x cost + 1) and the value curve', () => {
    const report: string[] = [];
    for (const c of spirits) {
      const budget = 2 * totalCost(c) + 1;
      if (c.power! + c.toughness! > budget) report.push(`${c.id}: stats ${c.power}/${c.toughness} > ${budget}`);
      const score = spiritScore(c);
      const cap = budget + (hasHeadroom(c) ? 2 : 0) + 1.5;
      if (score > cap) report.push(`${c.id}: value ${score.toFixed(2)} > ${cap}`);
      if (score < budget - 4) report.push(`${c.id}: value ${score.toFixed(2)} far below ${budget}`);
    }
    expect(report).toEqual([]);
  });

  it('rites stay within a rough value budget and the removal curve', () => {
    const report: string[] = [];
    for (const c of rites) {
      const value = c.effects!.reduce((s, e) => s + effectValue(e), 0);
      const cap = 1.5 * totalCost(c) + 1;
      if (value > cap) report.push(`${c.id}: value ${value.toFixed(2)} > ${cap}`);
      for (const e of c.effects!) {
        // 1 cost: 2 damage; 2 cost: 3 damage (single target)
        if (e.kind === 'damage' && e.to === 'target' && e.amount > totalCost(c) + 1) report.push(`${c.id}: burn above curve`);
        // destroy a spirit: power <= 2 at 2 cost, anything at 3+
        if (e.kind === 'destroy' && e.to === 'target' && totalCost(c) < 3 && (c.target?.maxPower ?? 99) > 2) {
          report.push(`${c.id}: cheap unconditional removal`);
        }
      }
    }
    expect(report).toEqual([]);
  });

  it('gates about three cards behind the seeds unlock and one or two rares behind elder spirits', () => {
    const seeds = SET.filter((c) => c.unlock === SEEDS);
    const elders = SET.filter((c) => c.unlock === 'elder_spirits');
    expect(seeds.length).toBeGreaterThanOrEqual(2);
    expect(seeds.length).toBeLessThanOrEqual(4);
    expect(elders.length).toBeGreaterThanOrEqual(1);
    expect(elders.length).toBeLessThanOrEqual(2);
    for (const c of elders) expect(c.rarity, c.id).toBe('rare');
    for (const c of SET) if (c.unlock) expect([SEEDS, 'elder_spirits'], c.id).toContain(c.unlock);
    expect(count((c) => !c.unlock)).toBeGreaterThanOrEqual(11);
  });

  it('commons stay simple: at most one keyword (besides Canopy) and one trigger', () => {
    for (const c of SET.filter((x) => x.rarity === 'common')) {
      expect((c.keywords ?? []).filter((k) => k !== 'canopy').length, c.id).toBeLessThanOrEqual(1);
      expect((c.abilities ?? []).length, c.id).toBeLessThanOrEqual(1);
      expect((c.effects ?? []).length, c.id).toBeLessThanOrEqual(2);
    }
  });

  it('names and flavor avoid other games’ terminology', () => {
    const banned =
      /\b(mana|tap|taps|tapped|untap|graveyard|creature|creatures|sorcery|instant|planeswalker|trample|flying|haste|deathtouch|lifelink|first strike|double strike|indestructible|unblockable|menace|prowess|hexproof|mox|lotus petal|library|exile|tutor|scry|sacrifice)\b/i;
    for (const c of SET) expect(banned.test(`${c.name} ${c.flavor ?? ''}`), c.id).toBe(false);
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
});

// ---------------------------------------------------------------------------
// Shade identity
// ---------------------------------------------------------------------------

describe('Echoes Shade identity', () => {
  const all = SET.flatMap((c) => effectsOf(c).map((x) => ({ ...x, card: c })));

  it('keeps its weaknesses: no healing besides drain, no direct damage, no bounce, no evasion besides Daunting', () => {
    for (const { effect, card: c } of all) {
      expect(['heal', 'damage', 'bounce', 'rampShrine'], c.id).not.toContain(effect.kind);
      if (effect.kind === 'grantKeyword') expect(['drift', 'phantom', 'lifebond'], c.id).not.toContain(effect.keyword);
    }
    for (const c of spirits) {
      for (const k of ['drift', 'phantom', 'lifebond', 'canopy'] as Keyword[]) expect(c.keywords ?? [], c.id).not.toContain(k);
    }
  });

  it('pays life for its card advantage (every draw or search card also loses life)', () => {
    for (const c of SET) {
      const fx = effectsOf(c).map((x) => x.effect.kind);
      if (fx.includes('draw') || fx.includes('search')) expect(fx, c.id).toContain('loseLife');
    }
  });

  it('has the genre staples: board wipe, clean removal, a removal spirit, discard, recursion, a search and a ritual', () => {
    expect(rites.some((c) => c.effects!.some((e) => e.kind === 'destroy' && e.to === 'allSpirits'))).toBe(true);
    expect(rites.some((c) => c.effects!.length === 1 && c.effects![0].kind === 'destroy' && c.effects![0].to === 'target')).toBe(true);
    expect(
      spirits.some((c) => c.abilities?.some((a) => a.kind === 'trigger' && a.on === 'arrive' && a.effects.some((e) => e.kind === 'destroy'))),
    ).toBe(true);
    expect(rites.some((c) => c.effects!.some((e) => e.kind === 'discard'))).toBe(true);
    expect(all.filter(({ effect }) => effect.kind === 'discard').length).toBeGreaterThanOrEqual(3);
    expect(all.filter(({ effect }) => effect.kind === 'recall').length).toBeGreaterThanOrEqual(2);
    expect(all.some(({ effect }) => effect.kind === 'search')).toBe(true);
    expect(all.some(({ effect }) => effect.kind === 'addEnergy' && effect.element === 'shade')).toBe(true);
    // a cheap shrink rite (-2/-2 for 1)
    expect(rites.some((c) => totalCost(c) === 1 && c.effects!.some((e) => e.kind === 'buff' && e.power <= -2 && e.toughness <= -2))).toBe(true);
  });

  it('uses the Echoes keywords that fit Shade: Daunting horrors, Perennial and Everlasting', () => {
    expect(keywordUses('dread')).toBeGreaterThanOrEqual(3);
    expect(keywordUses('perennial')).toBeGreaterThanOrEqual(1);
    expect(keywordUses('everlasting')).toBeGreaterThanOrEqual(1);
    expect(keywordUses('venom')).toBeGreaterThanOrEqual(1);
    expect(spirits.some((c) => c.abilities?.some((a) => a.kind === 'trigger' && a.on === 'allyFall'))).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Both Echoes files owned together (Shade + Ember)
// ---------------------------------------------------------------------------

describe('Echoes Shade + Ember', () => {
  const both = [...ECHOES_SHADE, ...ECHOES_EMBER];

  it('uses the Echoes keywords generously across the two files', () => {
    const uses = (k: Keyword) => keywordUses(k, both);
    for (const k of ['twinstrike', 'dread', 'kindle'] as Keyword[]) expect(uses(k), k).toBeGreaterThanOrEqual(3);
    for (const k of ['everlasting', 'perennial'] as Keyword[]) expect(uses(k), k).toBeGreaterThanOrEqual(1);
    expect(NEW_KEYWORDS.filter((k) => uses(k) > 0).length).toBeGreaterThanOrEqual(5);
  });

  it('ids and names are unique across the two files, with one mythic each', () => {
    expect(new Set(both.map((c) => c.id)).size).toBe(both.length);
    expect(new Set(both.map((c) => c.name)).size).toBe(both.length);
    expect(ECHOES_SHADE.filter((c) => c.rarity === 'mythic')).toHaveLength(1);
    expect(ECHOES_EMBER.filter((c) => c.rarity === 'mythic')).toHaveLength(1);
  });
});

// ---------------------------------------------------------------------------
// Engine: every card can be cast, and the signature cards do what they say
// ---------------------------------------------------------------------------

const SHRINES = (n = 7) => Array.from({ length: n }, () => 'shrine_shade');
const sp = (s: DuelState, p: PlayerId, defId: string, n = 0) => uidIn(s, p, 'spirits', defId, n);
const handIds = (s: DuelState, p: PlayerId) => s.players[p].hand.map((c) => c.defId);
const spiritIds = (s: DuelState, p: PlayerId) => s.players[p].spirits.map((c) => c.defId);

function duel(spec: BuildSpec): DuelState {
  return build({
    ...spec,
    player: { deck: ['shrine_shade', 'shrine_shade', 'shrine_shade'], shrines: SHRINES(), ...spec.player },
    enemy: { deck: ['shrine_bloom', 'shrine_bloom', 'shrine_bloom'], ...spec.enemy },
  });
}

describe('Echoes Shade cards in the engine', () => {
  it.each(SET.map((c) => [c.id, c] as const))('%s can be cast with a sensible board', (_id, c) => {
    let state = build({
      player: {
        hand: [c.id],
        deck: ['shrine_shade', 'gloomcap_mite', 'shrine_shade', 'sip_of_dusk', 'shrine_shade'],
        graveyard: ['gloomcap_mite'],
        shrines: SHRINES(),
        spirits: ['duskwing_bat'],
      },
      enemy: { spirits: ['fernback_elk', 'dewmoss_sprite'], deck: ['shrine_bloom', 'shrine_bloom'] },
    });
    const uid = uidIn(state, 'player', 'hand', c.id);
    const targets = getValidTargets(state, 'player', uid);
    if (needsTarget(c)) expect(targets.length, c.id).toBeGreaterThan(0);
    state = castAndUnfurl(state, c.id, needsTarget(c) ? targets[0] : undefined);
    const me = state.players.player;
    expect(me.hand.some((x) => x.uid === uid), c.id).toBe(false);
    if (c.type === 'rite') expect(me.graveyard.some((x) => x.uid === uid), c.id).toBe(true);
    if (c.type === 'spirit') expect(me.spirits.some((s) => s.defId === c.id), c.id).toBe(true);
    expect(state.winner, c.id).toBeNull();
    expect(state.events.some((e) => e.type === 'cast'), c.id).toBe(true);
  });

  it('The Lanternless Night clears the board; the Everlasting Countess stays, drains, and the Gravecat comes home', () => {
    let s = duel({
      player: {
        hand: ['ec_sh_the_lanternless_night'],
        spirits: ['ec_sh_countess_of_the_unlit_hall', 'ec_sh_ninelife_gravecat', 'ec_sh_hollowtongue_adder'],
      },
      enemy: { spirits: ['fernback_elk', 'dewmoss_sprite'] },
    });
    s = castAndUnfurl(s, 'ec_sh_the_lanternless_night');
    expect(spiritIds(s, 'player')).toEqual(['ec_sh_countess_of_the_unlit_hall']);
    expect(spiritIds(s, 'enemy')).toEqual([]);
    expect(handIds(s, 'player')).toContain('ec_sh_ninelife_gravecat');
    expect(s.players.player.graveyard.map((c) => c.defId)).toContain('ec_sh_hollowtongue_adder');
    // the Countess drains 1 for each of the two allies that fell
    expect(s.players.enemy.life).toBe(18);
    expect(s.players.player.life).toBe(22);
  });

  it('The Sand Runs Out only reaches spirits with power 4 or less', () => {
    const s = duel({
      player: { hand: ['ec_sh_the_sand_runs_out'] },
      enemy: { spirits: ['fernback_elk', 'sh_bogmaw_crocodile'] },
    });
    const targets = getValidTargets(s, 'player', uidIn(s, 'player', 'hand', 'ec_sh_the_sand_runs_out'));
    expect(targets).toEqual([spiritRef(sp(s, 'enemy', 'fernback_elk'))]);
    const after = castAndUnfurl(s, 'ec_sh_the_sand_runs_out', targets[0]);
    expect(spiritIds(after, 'enemy')).toEqual(['sh_bogmaw_crocodile']);
  });

  it('Gravemoor Troll eats a spirit on arrival, but not an Everlasting one', () => {
    let s = duel({ player: { hand: ['ec_sh_gravemoor_troll'] }, enemy: { spirits: ['fernback_elk'] } });
    s = castAndUnfurl(s, 'ec_sh_gravemoor_troll', spiritRef(sp(s, 'enemy', 'fernback_elk')));
    expect(spiritIds(s, 'enemy')).toEqual([]);
    let t = duel({ player: { hand: ['ec_sh_gravemoor_troll'] }, enemy: { spirits: ['ec_sh_countess_of_the_unlit_hall'] } });
    t = castAndUnfurl(t, 'ec_sh_gravemoor_troll', spiritRef(sp(t, 'enemy', 'ec_sh_countess_of_the_unlit_hall')));
    expect(spiritIds(t, 'enemy')).toEqual(['ec_sh_countess_of_the_unlit_hall']);
  });

  it('Libation of Night turns 1 energy and 2 life into 3 Shade energy', () => {
    let s = duel({ player: { hand: ['ec_sh_libation_of_night'], shrines: SHRINES(1) } });
    s = castAndUnfurl(s, 'ec_sh_libation_of_night');
    expect(s.players.player.pool).toEqual(['shade', 'shade', 'shade']);
    expect(s.players.player.life).toBe(18);
  });

  it('Moonless Errand finds a spirit and a rite for 3 life', () => {
    let s = duel({
      player: { hand: ['ec_sh_moonless_errand'], deck: ['shrine_shade', 'gloomcap_mite', 'sip_of_dusk', 'shrine_shade'] },
    });
    s = castAndUnfurl(s, 'ec_sh_moonless_errand');
    expect(handIds(s, 'player').sort()).toEqual(['gloomcap_mite', 'sip_of_dusk']);
    expect(s.players.player.deck.map((c) => c.defId)).toEqual(['shrine_shade', 'shrine_shade']);
    expect(s.players.player.life).toBe(17);
  });

  it('Barrowlight Necromancer recalls on arrival and whenever an ally falls', () => {
    let s = duel({
      player: { hand: ['ec_sh_barrowlight_necromancer', 'ec_sh_fen_fever'], graveyard: ['pactbound_shadow'], spirits: ['gloomcap_mite'] },
    });
    s = castAndUnfurl(s, 'ec_sh_barrowlight_necromancer');
    expect(handIds(s, 'player')).toContain('pactbound_shadow');
    // Fen Fever: the 1/1 mite falls, the necromancer brings it back
    s = castAndUnfurl(s, 'ec_sh_fen_fever');
    expect(spiritIds(s, 'player')).toEqual(['ec_sh_barrowlight_necromancer']);
    expect(handIds(s, 'player')).toContain('gloomcap_mite');
  });

  it('Blackpetal Kiss shrinks a spirit to death', () => {
    let s = duel({ player: { hand: ['ec_sh_blackpetal_kiss'] }, enemy: { spirits: ['dewmoss_sprite', 'fernback_elk'] } });
    s = castAndUnfurl(s, 'ec_sh_blackpetal_kiss', spiritRef(sp(s, 'enemy', 'dewmoss_sprite')));
    expect(spiritIds(s, 'enemy')).toEqual(['fernback_elk']);
  });

  it('Umbravore has Daunting, makes the opponent discard on arrival and draws at dawn for 1 life', () => {
    let s = duel({
      player: { hand: ['ec_sh_umbravore_the_lantern_eater'] },
      enemy: { hand: ['shrine_bloom', 'shrine_bloom'], spirits: ['dewmoss_sprite', 'sh_bogmaw_crocodile'] },
    });
    s = castAndUnfurl(s, 'ec_sh_umbravore_the_lantern_eater');
    expect(s.players.enemy.hand).toHaveLength(1);
    const demon = sp(s, 'player', 'ec_sh_umbravore_the_lantern_eater');
    expect(getSpiritView(s, demon).keywords).toContain('dread');
    expect(couldBlock(s, sp(s, 'enemy', 'dewmoss_sprite'), demon)).toBe(false);
    expect(couldBlock(s, sp(s, 'enemy', 'sh_bogmaw_crocodile'), demon)).toBe(true);
    // pass the turn back: at the player's dawn, draw 1 extra and lose 1 life
    const handBefore = s.players.player.hand.length;
    s = passAll(applyAction(s, { type: 'endTurn', player: 'player' }));
    s = passAll(applyAction(s, { type: 'endTurn', player: 'enemy' }));
    expect(s.active).toBe('player');
    expect(s.players.player.life).toBe(19);
    expect(s.players.player.hand.length).toBe(handBefore + 2);
  });
});
