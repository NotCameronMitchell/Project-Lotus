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
import { applyAction, getSpiritView, getValidTargets, needsTarget, opponentOf } from '../../engine';
import { build, castAndUnfurl, passAll, uidIn, type BuildSpec } from '../../engine/testkit';
import { CARDS, GAME_DB, describeCard, initGameDb } from '../index';
import { ECHOES_STONE } from './echoes_stone';
import { ECHOES_MULTI } from './echoes_multi';

/*
 * Content checks for the Echoes set, Stone part (src/data/sets/echoes_stone.ts):
 * structure, budget, Stone's identity and an engine smoke test of every card.
 */

const SET: CardDef[] = ECHOES_STONE;
const PREFIX = 'ec_st_';
const ELEMENT: Element = 'stone';
const SEEDS = 'stone_seeds';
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
        check(KEYWORDS.includes(e.keyword) && sel(e.to) && (e.duration === 'turn' || e.duration === 'permanent'), 'grant fields')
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

/*
 * Rough value model: for every item the stricter of the two models already in
 * the repo (data.test.ts and the Echoes Bloom/Tide tests), so these cards pass
 * both. Healing your opponent counts as a drawback.
 */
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
    case 'heal': return e.amount * (e.to === 'opponent' ? -0.4 : 0.4);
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
    case 'addEnergy': return e.amount;
    case 'extraTurn': return 6;
    case 'wheel': return 4;
    case 'sacrifice': return -1.5 * e.count;
    case 'search': return 1.5;
    case 'nip': return 0; // compile-only (WP-01): no v0.2 card nips
  }
}
/** Elder rares and mythics get a little extra room, as in data.test.ts. */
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
const count = (pred: (c: CardDef) => boolean): number => SET.filter(pred).length;
const keywordUses = (k: Keyword): number => spirits.filter((c) => c.keywords?.includes(k)).length;
const grants = (k: Keyword): number =>
  SET.filter((c) => effectsOf(c).some(({ effect }) => effect.kind === 'grantKeyword' && effect.keyword === k)).length;

// ---------------------------------------------------------------------------
// generic set checks
// ---------------------------------------------------------------------------

describe(`Echoes ${ELEMENT} set`, () => {
  it('has 17 cards with the planned type and rarity mix', () => {
    expect(SET).toHaveLength(17);
    expect(spirits.length).toBeGreaterThanOrEqual(11);
    expect(rites.length).toBeGreaterThanOrEqual(4);
    expect(spirits.length + rites.length).toBe(SET.length);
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
      expect(c.id.startsWith(PREFIX), c.id).toBe(true);
      expect(CARDS.filter((x) => x.id === c.id), c.id).toHaveLength(1);
    }
    expect(new Set(SET.map((c) => c.id)).size).toBe(SET.length);
  });

  it('names are unique within the set and against every other card', () => {
    expect(new Set(SET.map((c) => c.name)).size).toBe(SET.length);
    for (const c of SET) expect(CARDS.filter((x) => x.name === c.name).map((x) => x.id), c.name).toEqual([c.id]);
    // and not merely a different capitalisation of another card's name
    for (const c of SET) {
      expect(CARDS.filter((x) => x.name.toLowerCase() === c.name.toLowerCase()), c.name).toHaveLength(1);
    }
  });

  it('every card is registered in the game database', () => {
    for (const c of SET) expect(GAME_DB.cards[c.id], c.id).toBe(c);
  });

  it('every card is mono-Stone with matching pips, costs 1..7, and has one glyph and a flavor line', () => {
    for (const c of SET) {
      expect(c.elements, c.id).toEqual([ELEMENT]);
      expect(c.cost.pips.length, c.id).toBeGreaterThan(0);
      expect(c.cost.pips.length, c.id).toBeLessThanOrEqual(2);
      expect(sameSet(c.cost.pips, c.elements), c.id).toBe(true);
      expect(c.cost.generic, c.id).toBeGreaterThanOrEqual(0);
      expect(totalCost(c), c.id).toBeGreaterThanOrEqual(1);
      expect(totalCost(c), c.id).toBeLessThanOrEqual(7);
      // cheap cards take one pip
      if (totalCost(c) <= 3 && c.rarity === 'common') expect(c.cost.pips.length, c.id).toBe(1);
      if (totalCost(c) <= 2) expect(c.cost.pips.length, c.id).toBe(1);
      expect(graphemes(c.glyph), `${c.id} glyph ${c.glyph}`).toBe(1);
      expect(c.flavor?.trim().length ?? 0, c.id).toBeGreaterThan(0);
      expect(c.token, c.id).toBeFalsy();
      expect(c.basic, c.id).toBeFalsy();
      expect(c.entersExhausted, c.id).toBeFalsy();
    }
  });

  it('card fields fit their type and keywords never cancel each other out', () => {
    for (const c of spirits) {
      expect(Number.isInteger(c.power) && c.power! >= 0, c.id).toBe(true);
      expect(Number.isInteger(c.toughness) && c.toughness! >= 1, c.id).toBe(true);
      expect(c.effects, c.id).toBeUndefined();
      expect(c.produces, c.id).toBeUndefined();
      const kws = c.keywords ?? [];
      expect(new Set(kws).size, c.id).toBe(kws.length);
      for (const k of kws) expect(KEYWORDS, c.id).toContain(k);
      const has = (k: Keyword) => kws.includes(k);
      if (has('phantom')) expect(has('drift') || has('dread'), c.id).toBe(false);
      if (has('twinstrike')) expect(has('quickstrike'), c.id).toBe(false);
      if (has('rooted')) expect(has('phantom') || has('dread') || has('vigil') || has('swift'), c.id).toBe(false);
      if (has('dread')) expect(c.power!, c.id).toBeGreaterThan(0);
    }
    for (const c of rites) {
      expect(c.effects?.length ?? 0, c.id).toBeGreaterThan(0);
      expect(c.abilities, c.id).toBeUndefined();
      expect(c.keywords, c.id).toBeUndefined();
      expect(c.power, c.id).toBeUndefined();
      expect(c.toughness, c.id).toBeUndefined();
      expect(c.produces, c.id).toBeUndefined();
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

  it("'target' is used iff the card has a target spec, only in rites and arrival triggers; no 'self' in rites", () => {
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
        if (on === 'allyFall') expect(['sacrifice', 'destroy'], c.id).not.toContain(effect.kind);
        expect(['extraTurn', 'wheel'], c.id).not.toContain(effect.kind);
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

  it('rites stay within a rough value budget', () => {
    const report: string[] = [];
    for (const c of rites) {
      const value = c.effects!.reduce((s, e) => s + effectValue(e), 0);
      const cap = 1.5 * totalCost(c) + 1;
      if (value > cap) report.push(`${c.id}: value ${value.toFixed(2)} > ${cap}`);
    }
    expect(report).toEqual([]);
  });

  it('gates about three cards behind the seeds unlock and one elder rare', () => {
    const seeds = SET.filter((c) => c.unlock === SEEDS);
    const elders = SET.filter((c) => c.unlock === 'elder_spirits');
    expect(seeds.length).toBeGreaterThanOrEqual(2);
    expect(seeds.length).toBeLessThanOrEqual(4);
    expect(elders.length).toBeGreaterThanOrEqual(1);
    expect(elders.length).toBeLessThanOrEqual(2);
    for (const c of elders) {
      expect(c.rarity, c.id).toBe('rare');
      expect(c.type, c.id).toBe('spirit');
    }
    for (const c of SET) if (c.unlock) expect([SEEDS, 'elder_spirits'], c.id).toContain(c.unlock);
    expect(SET.find((c) => c.rarity === 'mythic')?.unlock).toBeUndefined();
    expect(count((c) => !c.unlock)).toBeGreaterThanOrEqual(11);
  });

  it('commons stay simple: at most one keyword (besides Canopy and Rooted) and one trigger', () => {
    for (const c of SET.filter((x) => x.rarity === 'common')) {
      expect((c.keywords ?? []).filter((k) => k !== 'canopy' && k !== 'rooted').length, c.id).toBeLessThanOrEqual(1);
      expect((c.abilities ?? []).length, c.id).toBeLessThanOrEqual(1);
      expect((c.effects ?? []).length, c.id).toBeLessThanOrEqual(2);
    }
  });

  it('names and flavor avoid other games’ terminology', () => {
    const banned =
      /\b(mana|tap|taps|tapped|untap|graveyard|creature|creatures|sorcery|instant|planeswalker|trample|flying|haste|deathtouch|lifelink|first strike|double strike|indestructible|unblockable|menace|prowess|hexproof|mox|lotus petal|library|exile|tutor|scry|sacrifice|angel|knight)\b/i;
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
// Stone identity
// ---------------------------------------------------------------------------

describe('Echoes Stone identity', () => {
  const all = SET.flatMap((c) => effectsOf(c).map((x) => ({ ...x, card: c })));

  it('keeps its weaknesses: no burn, drain, card draw, bounce, discard, ramp or evasion', () => {
    for (const { effect, card } of all) {
      expect(['damage', 'drain', 'draw', 'bounce', 'discard', 'rampShrine', 'addEnergy', 'recall', 'exhaust'], card.id).not.toContain(
        effect.kind,
      );
      if (effect.kind === 'grantKeyword') expect(['drift', 'phantom', 'dread', 'swift', 'overgrow', 'venom'], card.id).not.toContain(effect.keyword);
    }
    for (const c of spirits) {
      for (const k of ['drift', 'phantom', 'dread', 'swift', 'overgrow', 'venom'] as Keyword[]) {
        expect(c.keywords ?? [], c.id).not.toContain(k);
      }
    }
  });

  it('only destroys exhausted spirits (spirits that attacked) or everything at once', () => {
    for (const { effect, card } of all) {
      if (effect.kind !== 'destroy') continue;
      if (effect.to === 'target') expect(card.target?.exhaustedOnly, card.id).toBe(true);
      else expect(effect.to, card.id).toBe('allSpirits');
    }
    // the clean answer to attackers comes with a price: the opponent heals
    const answer = rites.find((c) => c.target?.exhaustedOnly && c.effects!.some((e) => e.kind === 'destroy'))!;
    expect(answer).toBeDefined();
    expect(answer.effects!.some((e) => e.kind === 'heal' && e.to === 'opponent')).toBe(true);
  });

  it('has the genre staples: a board wipe, a team "nothing breaks" rite, twice-strikers, an unfellable titan, a spiked wall', () => {
    expect(rites.some((c) => c.effects!.some((e) => e.kind === 'destroy' && e.to === 'allSpirits'))).toBe(true);
    expect(
      rites.some((c) => c.effects!.some((e) => e.kind === 'grantKeyword' && e.keyword === 'everlasting' && e.to === 'allFriendlySpirits')),
    ).toBe(true);
    expect(keywordUses('twinstrike')).toBeGreaterThanOrEqual(2);
    expect(spirits.some((c) => c.keywords?.includes('everlasting') && totalCost(c) >= 6)).toBe(true);
    expect(spirits.some((c) => c.keywords?.includes('thorns') && c.keywords.includes('rooted'))).toBe(true);
    // the one-energy keeper who heals as each newcomer arrives
    expect(
      spirits.some(
        (c) => totalCost(c) === 1 && c.abilities?.some((a) => a.kind === 'trigger' && a.on === 'allyArrive' && a.effects.some((e) => e.kind === 'heal')),
      ),
    ).toBe(true);
  });

  it('uses the Echoes keywords generously', () => {
    expect(NEW_KEYWORDS.filter((k) => keywordUses(k) + grants(k) > 0).length).toBeGreaterThanOrEqual(5);
    expect(keywordUses('kindle')).toBeGreaterThanOrEqual(2);
    expect(keywordUses('perennial')).toBeGreaterThanOrEqual(1);
    expect(grants('everlasting') + keywordUses('everlasting')).toBeGreaterThanOrEqual(3);
  });

  it('ids and names are unique across both of the Stone and multi Echoes files', () => {
    const both = [...ECHOES_STONE, ...ECHOES_MULTI];
    expect(new Set(both.map((c) => c.id)).size).toBe(both.length);
    expect(new Set(both.map((c) => c.name)).size).toBe(both.length);
  });
});

// ---------------------------------------------------------------------------
// Engine: every card can be cast; spot checks of what they do
// ---------------------------------------------------------------------------

const STONE_SHRINES = (n: number): string[] => Array.from({ length: n }, () => 'shrine_stone');
const sp = (s: DuelState, p: PlayerId, defId: string, n = 0) => uidIn(s, p, 'spirits', defId, n);
const defIds = (list: Array<{ defId: string }>) => list.map((c) => c.defId);

/** A fixed test board: 8 ready Stone shrines, one friendly spirit, two enemy spirits (one exhausted). */
function board(extra: BuildSpec = {}): DuelState {
  return build({
    ...extra,
    player: {
      deck: ['shrine_stone', 'stonehide_buffalo', 'shrine_stone', 'shrine_stone'],
      graveyard: ['stonehide_buffalo'],
      shrines: STONE_SHRINES(8),
      spirits: ['stonehide_buffalo'],
      ...extra.player,
    },
    enemy: {
      deck: ['shrine_bloom', 'shrine_bloom', 'shrine_bloom'],
      spirits: [{ defId: 'fernback_elk', exhausted: true }, 'dewmoss_sprite'],
      ...extra.enemy,
    },
  });
}

/** Cast the n-th hand card with this def id (at the given target, else the first legal one). */
function castFrom(state: DuelState, id: string, pick?: (s: DuelState) => string): DuelState {
  const c = GAME_DB.cards[id]!;
  const uid = uidIn(state, 'player', 'hand', id);
  const targets = getValidTargets(state, 'player', uid);
  let target = targets[0];
  if (pick) target = { kind: 'spirit', uid: pick(state) };
  return castAndUnfurl(state, id, needsTarget(c) && target ? target : undefined);
}
const cast = (id: string, extra: BuildSpec = {}) =>
  castFrom(board({ ...extra, player: { hand: [id], ...extra.player } }), id);

/** The active player attacks with `attackers`; the defender blocks with [blocker, attacker] pairs (uids). */
function combat(s: DuelState, attackers: string[], blocks: Array<[string, string]> = []): DuelState {
  const atk = s.active;
  s = passAll(applyAction(s, { type: 'goToCombat', player: atk }));
  s = passAll(applyAction(s, { type: 'declareAttackers', player: atk, attackers }));
  if (s.phase === 'declareBlockers') {
    s = passAll(applyAction(s, { type: 'declareBlockers', player: opponentOf(atk), blocks: Object.fromEntries(blocks) }));
  }
  return s;
}

describe('Echoes Stone cards in the engine', () => {
  it.each(SET.map((c) => [c.id, c] as const))('%s can be cast with a sensible board', (_id, c) => {
    const state = cast(c.id);
    const me = state.players.player;
    expect(me.hand.some((x) => x.defId === c.id), c.id).toBe(false);
    if (c.type === 'rite') expect(me.graveyard.some((x) => x.defId === c.id), c.id).toBe(true);
    if (c.type === 'spirit') expect(me.spirits.some((s) => s.defId === c.id), c.id).toBe(true);
    expect(state.winner, c.id).toBeNull();
    expect(state.events.some((e) => e.type === 'cast'), c.id).toBe(true);
  });

  it('Sent Home in Peace only answers an exhausted spirit, and the opponent heals', () => {
    const start = board({ player: { hand: ['ec_st_sent_home_in_peace'] } });
    const uid = uidIn(start, 'player', 'hand', 'ec_st_sent_home_in_peace');
    expect(getValidTargets(start, 'player', uid)).toEqual([{ kind: 'spirit', uid: sp(start, 'enemy', 'fernback_elk') }]);
    const s = castFrom(start, 'ec_st_sent_home_in_peace');
    expect(defIds(s.players.enemy.spirits)).toEqual(['dewmoss_sprite']);
    expect(s.players.enemy.life).toBe(23);
  });

  it('Avalanche Vespers clears the board but leaves two Pebbles; Everlasting and Perennial survive it their own way', () => {
    const s = cast('ec_st_avalanche_vespers', {
      player: { spirits: ['stonehide_buffalo', 'ec_st_ten_thousand_year_tortoise', 'ec_st_twice_raised_lantern'] },
    });
    expect(s.players.enemy.spirits).toHaveLength(0);
    expect(defIds(s.players.player.spirits).sort()).toEqual(
      ['ec_st_ten_thousand_year_tortoise', 'token_pebble', 'token_pebble'].sort(),
    );
    // Perennial: the lantern went back to hand, the buffalo to the Fallen pile
    expect(defIds(s.players.player.hand)).toContain('ec_st_twice_raised_lantern');
    expect(defIds(s.players.player.graveyard)).toContain('stonehide_buffalo');
  });

  it('Chant of Unbroken Stone then Avalanche Vespers: my side stands, theirs falls', () => {
    let s = board({ player: { hand: ['ec_st_chant_of_unbroken_stone', 'ec_st_avalanche_vespers'] } });
    s = castFrom(s, 'ec_st_chant_of_unbroken_stone');
    const buffalo = s.players.player.spirits[0]!;
    expect(getSpiritView(s, buffalo.uid).keywords).toContain('everlasting');
    s = castFrom(s, 'ec_st_avalanche_vespers');
    expect(s.players.enemy.spirits).toHaveLength(0);
    expect(defIds(s.players.player.spirits)).toContain('stonehide_buffalo');
  });

  it('Gold-Seam Mending protects one spirit from the avalanche', () => {
    let s = board({
      player: { hand: ['ec_st_gold_seam_mending', 'ec_st_avalanche_vespers'], spirits: ['stonehide_buffalo', 'st_hillshrine_bear'] },
    });
    s = castFrom(s, 'ec_st_gold_seam_mending', (st) => sp(st, 'player', 'stonehide_buffalo'));
    const v = getSpiritView(s, sp(s, 'player', 'stonehide_buffalo'));
    expect([v.power, v.toughness]).toEqual([4, 6]);
    s = castFrom(s, 'ec_st_avalanche_vespers');
    expect(defIds(s.players.player.spirits).filter((d) => d !== 'token_pebble')).toEqual(['stonehide_buffalo']);
  });

  it('Lion-Dog Banneret lifts every other spirit permanently; Whetclaw Badger teaches Twofold', () => {
    const s = cast('ec_st_lion_dog_banneret');
    const buffalo = s.players.player.spirits.find((x) => x.defId === 'stonehide_buffalo')!;
    const banneret = s.players.player.spirits.find((x) => x.defId === 'ec_st_lion_dog_banneret')!;
    expect([buffalo.permPower, buffalo.permToughness]).toEqual([1, 1]);
    expect([banneret.permPower, banneret.permToughness]).toEqual([0, 0]);

    const t = cast('ec_st_whetclaw_badger');
    expect(t.players.player.spirits.find((x) => x.defId === 'stonehide_buffalo')!.permKeywords).toContain('twinstrike');
  });

  it('Bellringer Sparrow and Fleecewarm Ewe heal; Gatehouse Kitten grows with each arrival', () => {
    let s = board({ player: { hand: ['ec_st_fleecewarm_ewe'], spirits: ['ec_st_bellringer_sparrow', 'ec_st_gatehouse_kitten'] } });
    s = castFrom(s, 'ec_st_fleecewarm_ewe');
    expect(s.players.player.life).toBe(25);
    const kitten = s.players.player.spirits.find((x) => x.defId === 'ec_st_gatehouse_kitten')!;
    expect([kitten.permPower, kitten.permToughness]).toEqual([1, 1]);
  });

  it('Quarry-Carver Sage turns each rite into a Pebble and Kindles; the Novice Kindles too', () => {
    let s = board({
      player: { hand: ['ec_st_gold_seam_mending'], spirits: ['ec_st_quarry_carver_sage', 'ec_st_beadcounting_novice', 'stonehide_buffalo'] },
    });
    s = castFrom(s, 'ec_st_gold_seam_mending', (st) => sp(st, 'player', 'stonehide_buffalo'));
    expect(defIds(s.players.player.spirits)).toContain('token_pebble');
    expect(getSpiritView(s, sp(s, 'player', 'ec_st_quarry_carver_sage')).power).toBe(3);
    expect(getSpiritView(s, sp(s, 'player', 'ec_st_beadcounting_novice')).power).toBe(2);
  });

  it('Thousand-Year Crane strikes twice and bonds the life of both strikes', () => {
    let s = board({ player: { spirits: ['ec_st_thousand_year_crane'] }, enemy: { spirits: [] } });
    s = combat(s, [sp(s, 'player', 'ec_st_thousand_year_crane')]);
    // Twofold: two strikes of the Crane's power, both bonded by Lifebond.
    const cranePower = ECHOES_STONE.find((c) => c.id === 'ec_st_thousand_year_crane')!.power!;
    expect(s.players.enemy.life).toBe(20 - 2 * cranePower);
    expect(s.players.player.life).toBe(20 + 2 * cranePower);
    // Vigil: still ready
    expect(s.players.player.spirits[0]!.exhausted).toBe(false);
  });

  it('Pincushion (Ironquill Hedgehog) pricks whatever it blocks; Twin-Palm Hare strikes twice', () => {
    let s = board({
      active: 'enemy',
      player: { spirits: ['ec_st_ironquill_hedgehog'] },
      enemy: { spirits: ['fernback_elk'] },
    });
    const elk = sp(s, 'enemy', 'fernback_elk');
    s = combat(s, [elk], [[sp(s, 'player', 'ec_st_ironquill_hedgehog'), elk]]);
    expect(s.players.enemy.spirits.find((x) => x.uid === elk)!.damage).toBe(1);
    expect(defIds(s.players.player.spirits)).toEqual(['ec_st_ironquill_hedgehog']);

    let t = board({ player: { spirits: ['ec_st_twin_palm_hare'] }, enemy: { spirits: [] } });
    t = combat(t, [sp(t, 'player', 'ec_st_twin_palm_hare')]);
    expect(t.players.enemy.life).toBe(20 - 2 * ECHOES_STONE.find((c) => c.id === 'ec_st_twin_palm_hare')!.power!);
  });
});
