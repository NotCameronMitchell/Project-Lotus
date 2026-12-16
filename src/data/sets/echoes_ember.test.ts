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
import { applyAction, canAttack, couldBlock, getSpiritView, getValidTargets, needsTarget } from '../../engine';
import { build, castAndUnfurl, passAll, spiritRef, uidIn } from '../../engine/testkit';
import type { BuildSpec } from '../../engine/testkit';
import { CARDS, GAME_DB, describeCard, initGameDb } from '../index';
import { ECHOES_EMBER } from './echoes_ember';

/*
 * Content checks for the Echoes set, Ember part (src/data/sets/echoes_ember.ts).
 * The generic checks mirror echoes_shade.test.ts; the last sections check the
 * Ember identity and play a few of the cards in the real engine.
 */

const SET: CardDef[] = ECHOES_EMBER;
const PREFIX = 'ec_';
const ELEMENT: Element = 'ember';
const SEEDS = 'ember_seeds';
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
      expect(c.id.startsWith(`${PREFIX}em_`), c.id).toBe(true);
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

  it('commons stay simple: at most one keyword (besides Canopy and Windsown) and one trigger', () => {
    for (const c of SET.filter((x) => x.rarity === 'common')) {
      // Windsown (plan R-W4: Sting Before the Buzz) only changes when the spirit can be cast.
      expect((c.keywords ?? []).filter((k) => k !== 'canopy' && k !== 'windsown').length, c.id).toBeLessThanOrEqual(1);
      // A Spur (plan R-S13 retrofit on Lanternfair Juggler) is not a trigger.
      expect((c.abilities ?? []).filter((a) => a.kind !== 'spur').length, c.id).toBeLessThanOrEqual(1);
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
// Ember identity
// ---------------------------------------------------------------------------

describe('Echoes Ember identity', () => {
  const all = SET.flatMap((c) => effectsOf(c).map((x) => ({ ...x, card: c })));

  it('keeps its weaknesses: fragile bodies, no card draw, healing, destruction, bounce or drain', () => {
    for (const c of spirits) expect(c.toughness!, c.id).toBeLessThanOrEqual(4);
    for (const { effect, card: c } of all) {
      expect(['draw', 'heal', 'destroy', 'bounce', 'drain', 'rampShrine', 'exhaust'], c.id).not.toContain(effect.kind);
      if (effect.kind === 'grantKeyword') expect(['lifebond', 'everlasting', 'ward'], c.id).not.toContain(effect.keyword);
    }
    for (const c of spirits) {
      for (const k of ['lifebond', 'everlasting', 'ward', 'canopy', 'vigil'] as Keyword[]) expect(c.keywords ?? [], c.id).not.toContain(k);
    }
  });

  it('has the genre staples: cheap burn, a sweeper, Shears fighters, Riteflare monks, a rite engine and a big Drift dragon', () => {
    // the one-energy burn rite that can also hit the player
    expect(
      rites.some(
        (c) => totalCost(c) === 1 && c.target?.kinds.includes('player') && c.effects!.some((e) => e.kind === 'damage' && e.to === 'target'),
      ),
    ).toBe(true);
    // a one-sided sweeper: Ember's own spirits are small, so a symmetric one would burn its own board
    expect(rites.some((c) => c.effects!.some((e) => e.kind === 'damage' && e.to === 'allEnemySpirits'))).toBe(true);
    expect(rites.some((c) => c.effects!.some((e) => e.kind === 'damage' && e.to === 'allSpirits'))).toBe(false);
    expect(keywordUses('twinstrike')).toBeGreaterThanOrEqual(3);
    expect(all.some(({ effect }) => effect.kind === 'grantKeyword' && effect.keyword === 'twinstrike')).toBe(true);
    expect(keywordUses('kindle')).toBeGreaterThanOrEqual(3);
    expect(spirits.filter((c) => c.abilities?.some((a) => a.kind === 'trigger' && a.on === 'riteCast')).length).toBeGreaterThanOrEqual(2);
    expect(spirits.some((c) => c.keywords?.includes('drift') && c.power! >= 5 && totalCost(c) >= 6)).toBe(true);
    expect(keywordUses('perennial')).toBeGreaterThanOrEqual(1);
    expect(keywordUses('dread')).toBeGreaterThanOrEqual(1);
    expect(all.some(({ effect }) => effect.kind === 'search' && effect.cardType === 'rite')).toBe(true);
    // Swift for the team
    expect(all.some(({ effect }) => effect.kind === 'grantKeyword' && effect.keyword === 'swift' && effect.to === 'allFriendlySpirits')).toBe(true);
  });

  it('uses at least four of the Echoes keywords', () => {
    expect(NEW_KEYWORDS.filter((k) => keywordUses(k) > 0).length).toBeGreaterThanOrEqual(4);
  });
});

// ---------------------------------------------------------------------------
// Engine: every card can be cast, and the signature cards do what they say
// ---------------------------------------------------------------------------

const SHRINES = (n = 7) => Array.from({ length: n }, () => 'shrine_ember');
const sp = (s: DuelState, p: PlayerId, defId: string, n = 0) => uidIn(s, p, 'spirits', defId, n);
const handIds = (s: DuelState, p: PlayerId) => s.players[p].hand.map((c) => c.defId);
const spiritIds = (s: DuelState, p: PlayerId) => s.players[p].spirits.map((c) => c.defId);

function duel(spec: BuildSpec): DuelState {
  return build({
    ...spec,
    player: { deck: ['shrine_ember', 'shrine_ember', 'shrine_ember'], shrines: SHRINES(), ...spec.player },
    enemy: { deck: ['shrine_bloom', 'shrine_bloom', 'shrine_bloom'], ...spec.enemy },
  });
}

/**
 * The player attacks with `attackers` (defIds); the enemy declares no blocks. Every
 * window and choice on the way passes with its assumed answer (testkit passAll).
 */
function attack(s: DuelState, attackers: string[]): DuelState {
  s = passAll(applyAction(s, { type: 'goToCombat', player: 'player' }));
  s = passAll(applyAction(s, { type: 'declareAttackers', player: 'player', attackers: attackers.map((a) => sp(s, 'player', a)) }));
  if (s.phase === 'declareBlockers') s = passAll(applyAction(s, { type: 'declareBlockers', player: 'enemy', blocks: {} }));
  return s;
}

describe('Echoes Ember cards in the engine', () => {
  it.each(SET.map((c) => [c.id, c] as const))('%s can be cast with a sensible board', (_id, c) => {
    let state = build({
      player: {
        hand: [c.id],
        deck: ['shrine_ember', 'kindle_newt', 'shrine_ember', 'cinder_arrow', 'shrine_ember'],
        graveyard: ['kindle_newt'],
        shrines: SHRINES(),
        spirits: ['ashtail_fox'],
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

  it('Bonfire-Hearted Oni throws 2 + 2 damage at enemy spirits on arrival', () => {
    let s = duel({ player: { hand: ['ec_em_bonfire_hearted_oni'] }, enemy: { spirits: ['fernback_elk'] } });
    s = castAndUnfurl(s, 'ec_em_bonfire_hearted_oni');
    // the only enemy spirit (3/4) takes both hits and falls
    expect(spiritIds(s, 'enemy')).toEqual([]);
    expect(s.events.filter((e) => e.type === 'damage' && e.amount === 2)).toHaveLength(2);
    expect(getSpiritView(s, sp(s, 'player', 'ec_em_bonfire_hearted_oni')).keywords).toContain('twinstrike');
  });

  it('Two Claws, No Patience (Twinpincer Lobster) hits twice when unblocked', () => {
    let s = duel({ player: { spirits: ['ec_em_twinpincer_lobster'] } });
    s = attack(s, ['ec_em_twinpincer_lobster']);
    expect(s.players.enemy.life).toBe(18);
  });

  it('Coalknuckle Brawler kindles when a rite is cast; Festival Dart can hit the player', () => {
    let s = duel({ player: { hand: ['ec_em_festival_dart'], spirits: ['ec_em_coalknuckle_brawler'] } });
    const dart = uidIn(s, 'player', 'hand', 'ec_em_festival_dart');
    expect(getValidTargets(s, 'player', dart)).toContainEqual({ kind: 'player', player: 'enemy' });
    s = castAndUnfurl(s, 'ec_em_festival_dart', { kind: 'player', player: 'enemy' });
    expect(s.players.enemy.life).toBe(18);
    const view = getSpiritView(s, sp(s, 'player', 'ec_em_coalknuckle_brawler'));
    expect([view.power, view.toughness]).toEqual([3, 3]);
  });

  it('Hearthbrood Salamander makes a Cinder for each rite; Afterimage of Flame grants Shears', () => {
    let s = duel({ player: { hand: ['ec_em_afterimage_of_flame'], spirits: ['ec_em_hearthbrood_salamander'] } });
    const sal = sp(s, 'player', 'ec_em_hearthbrood_salamander');
    s = castAndUnfurl(s, 'ec_em_afterimage_of_flame', spiritRef(sal));
    expect(spiritIds(s, 'player')).toEqual(['ec_em_hearthbrood_salamander', 'token_cinder']);
    const view = getSpiritView(s, sal);
    expect(view.keywords).toContain('twinstrike');
    expect(view.power).toBe(4); // 3 printed (WP-09) + 1
  });

  it('Wildfire Season burns every enemy spirit for 3 and spares yours; a Perennial Sunhawk returns to hand', () => {
    let s = duel({
      player: { hand: ['ec_em_wildfire_season'], spirits: ['ec_em_twice_born_sunhawk'] },
      enemy: { spirits: ['fernback_elk', 'dewmoss_sprite', 'ec_em_twice_born_sunhawk'] },
    });
    s = castAndUnfurl(s, 'ec_em_wildfire_season');
    expect(spiritIds(s, 'enemy')).toEqual(['fernback_elk']);
    expect(spiritIds(s, 'player')).toEqual(['ec_em_twice_born_sunhawk']);
    expect(handIds(s, 'enemy')).toContain('ec_em_twice_born_sunhawk');
  });

  it('Wickmouse Scout fetches a rite from the deck', () => {
    let s = duel({ player: { hand: ['ec_em_wickmouse_scout'], deck: ['shrine_ember', 'kindle_newt', 'cinder_arrow'] } });
    s = castAndUnfurl(s, 'ec_em_wickmouse_scout');
    expect(handIds(s, 'player')).toEqual(['cinder_arrow']);
  });

  it('Right of Way (Ashglare Tigress) has Looming; Sunrise Charge lets fresh spirits attack', () => {
    let s = duel({
      player: { hand: ['ec_em_sunrise_charge'], spirits: [{ defId: 'ec_em_ashglare_tigress', arrivedThisTurn: true }] },
      enemy: { spirits: ['dewmoss_sprite', 'barkclad_ox'] },
    });
    const tigress = sp(s, 'player', 'ec_em_ashglare_tigress');
    expect(couldBlock(s, sp(s, 'enemy', 'dewmoss_sprite'), tigress)).toBe(false);
    expect(couldBlock(s, sp(s, 'enemy', 'barkclad_ox'), tigress)).toBe(true);
    expect(canAttack(s, tigress)).toBe(false);
    s = castAndUnfurl(s, 'ec_em_sunrise_charge');
    expect(canAttack(s, tigress)).toBe(true);
    expect(getSpiritView(s, tigress).power).toBe(4);
  });

  it('Skyscorch Dragon scorches a spirit when it attacks', () => {
    let s = duel({ player: { spirits: ['ec_em_skyscorch_dragon'] }, enemy: { spirits: ['dewmoss_sprite'] } });
    s = attack(s, ['ec_em_skyscorch_dragon']);
    expect(spiritIds(s, 'enemy')).toEqual([]);
    expect(s.players.enemy.life).toBe(15);
  });
});
