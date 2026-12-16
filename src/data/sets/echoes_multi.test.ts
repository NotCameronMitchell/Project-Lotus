import { beforeAll, describe, expect, it } from 'vitest';
import {
  ALLIED_PAIRS,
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
import { applyAction, canAttack, getSpiritView, getValidTargets, needsTarget } from '../../engine';
import { build, castAndUnfurl, passAll, uidIn, type BuildSpec } from '../../engine/testkit';
import { CARDS, GAME_DB, describeCard, initGameDb } from '../index';
import { ECHOES_MULTI } from './echoes_multi';
import { ECHOES_STONE } from './echoes_stone';

/*
 * Content checks for the Echoes set, two-element and colorless part
 * (src/data/sets/echoes_multi.ts): structure, budget, pair coverage, talisman
 * rules and an engine smoke test of every card.
 */

const SET: CardDef[] = ECHOES_MULTI;
const PREFIX = 'ec_mu_';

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
const pairKey = (els: Element[]): string => [...els].sort().join('+');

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

// ---------------------------------------------------------------------------
// generic set checks
// ---------------------------------------------------------------------------

describe('Echoes multi set (two-element and colorless)', () => {
  it('has 16 cards: 4 talismans, the rest spirits and rites, with the planned rarity mix', () => {
    expect(SET).toHaveLength(16);
    expect(talismans).toHaveLength(4);
    expect(spirits.length).toBeGreaterThanOrEqual(6);
    expect(rites.length).toBeGreaterThanOrEqual(3);
    expect(spirits.length + rites.length + talismans.length).toBe(SET.length);
    const rarity = (r: string) => count((c) => c.rarity === r);
    // about 45% common, 33% uncommon, 20% rare, at most one mythic
    expect(rarity('common')).toBeGreaterThanOrEqual(6);
    expect(rarity('common')).toBeLessThanOrEqual(8);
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
    for (const c of SET) {
      expect(CARDS.filter((x) => x.name.toLowerCase() === c.name.toLowerCase()).map((x) => x.id), c.name).toEqual([c.id]);
    }
  });

  it('every card is registered in the game database', () => {
    for (const c of SET) expect(GAME_DB.cards[c.id], c.id).toBe(c);
  });

  it('spirits and rites are two-element (one pip of each) or a colorless mythic', () => {
    for (const c of [...spirits, ...rites]) {
      expect(sameSet(c.cost.pips, c.elements), c.id).toBe(true);
      if (c.elements.length === 0) {
        expect(c.rarity, `${c.id}: colorless spells must be mythic`).toBe('mythic');
        expect(c.cost.pips, c.id).toEqual([]);
      } else {
        expect(c.elements, c.id).toHaveLength(2);
        expect(c.cost.pips, c.id).toHaveLength(2);
        expect(new Set(c.cost.pips).size, c.id).toBe(2);
      }
    }
  });

  it('every card costs 1..7 and has one glyph and a flavor line', () => {
    for (const c of SET) {
      expect(c.cost.generic, c.id).toBeGreaterThanOrEqual(0);
      expect(totalCost(c), c.id).toBeGreaterThanOrEqual(1);
      expect(totalCost(c), c.id).toBeLessThanOrEqual(7);
      expect(graphemes(c.glyph), `${c.id} glyph ${c.glyph}`).toBe(1);
      expect(c.flavor?.trim().length ?? 0, c.id).toBeGreaterThan(0);
      expect(c.token, c.id).toBeFalsy();
      expect(c.basic, c.id).toBeFalsy();
      expect(c.entersExhausted, c.id).toBeFalsy();
    }
  });

  it('covers all ten element pairs', () => {
    const pairs = new Set(SET.filter((c) => c.elements.length === 2).map((c) => pairKey(c.elements)));
    const all = new Set<string>();
    for (let i = 0; i < ELEMENTS.length; i++) for (let j = i + 1; j < ELEMENTS.length; j++) all.add(pairKey([ELEMENTS[i], ELEMENTS[j]]));
    expect(all.size).toBe(10);
    expect([...all].filter((p) => !pairs.has(p))).toEqual([]);
    // the allied pairs (shared dual shrines) and the non-allied ones both get spells, not just talismans
    const spellPairs = new Set([...spirits, ...rites].filter((c) => c.elements.length === 2).map((c) => pairKey(c.elements)));
    for (const [a, b] of ALLIED_PAIRS) expect(spellPairs.has(pairKey([a, b])), `${a}+${b}`).toBe(true);
    expect(spellPairs.size).toBe(10);
  });

  it('talismans follow the talisman rules', () => {
    for (const c of talismans) {
      expect(c.power, c.id).toBeUndefined();
      expect(c.toughness, c.id).toBeUndefined();
      expect(c.keywords, c.id).toBeUndefined();
      expect(c.effects, c.id).toBeUndefined();
      expect(Boolean(c.produces?.length) || Boolean(c.abilities?.length), c.id).toBe(true);
      const pips = [...new Set(c.cost.pips)];
      const expected = pips.length ? pips : c.produces && c.produces.length < 5 ? c.produces : [];
      expect(sameSet(c.elements, expected), c.id).toBe(true);
      expect(c.cost.pips, `${c.id}: Echoes talismans are colorless to cast`).toEqual([]);
      expect(totalCost(c), c.id).toBeGreaterThanOrEqual(2);
      for (const a of c.abilities ?? []) if (a.kind === 'trigger') expect(TALISMAN_TRIGGERS, c.id).toContain(a.on);
      for (const { effect } of effectsOf(c)) {
        expect(selectorOf(effect), c.id).not.toBe('self');
        expect(selectorOf(effect), c.id).not.toBe('otherFriendlySpirits');
      }
      // energy talismans do only that, at the usual price
      if (c.produces) {
        expect(c.abilities, c.id).toBeUndefined();
        expect(c.produces.length, c.id).toBe(2);
        expect(totalCost(c), c.id).toBe(2);
      }
    }
    expect(talismans.filter((c) => c.elements.length === 0).length).toBeGreaterThanOrEqual(2);
    expect(talismans.filter((c) => c.produces).length).toBeGreaterThanOrEqual(1);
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
      if (has('rooted')) expect(has('phantom') || has('dread'), c.id).toBe(false);
      if (has('dread')) expect(c.power!, c.id).toBeGreaterThan(0);
    }
    for (const c of rites) {
      expect(c.effects?.length ?? 0, c.id).toBeGreaterThan(0);
      expect(c.abilities, c.id).toBeUndefined();
      expect(c.keywords, c.id).toBeUndefined();
      expect(c.power, c.id).toBeUndefined();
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
        if (on === 'allyFall') expect(['sacrifice', 'destroy', 'summon'], c.id).not.toContain(effect.kind);
        expect(['extraTurn', 'wheel'], c.id).not.toContain(effect.kind);
        // energy a card makes matches its own elements
        if (effect.kind === 'addEnergy') {
          expect(effect.element, c.id).toBeDefined();
          expect(c.elements, c.id).toContain(effect.element);
        }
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

  it('gates a few cards behind one of their own elements’ seeds (and none behind elder spirits)', () => {
    const gated = SET.filter((c) => c.unlock);
    expect(gated.length).toBeGreaterThanOrEqual(2);
    expect(gated.length).toBeLessThanOrEqual(4);
    for (const c of gated) {
      const el = c.unlock!.replace('_seeds', '') as Element;
      expect(c.unlock, c.id).toMatch(/_seeds$/);
      expect(c.elements, c.id).toContain(el);
    }
    expect(SET.find((c) => c.rarity === 'mythic')?.unlock).toBeUndefined();
  });

  it('commons stay simple: at most one keyword and one trigger, at most two effects', () => {
    for (const c of SET.filter((x) => x.rarity === 'common')) {
      expect((c.keywords ?? []).length, c.id).toBeLessThanOrEqual(1);
      expect((c.abilities ?? []).length, c.id).toBeLessThanOrEqual(1);
      expect((c.effects ?? []).length, c.id).toBeLessThanOrEqual(2);
    }
  });

  it('names and flavor avoid other games’ terminology', () => {
    const banned =
      /\b(mana|tap|taps|tapped|untap|graveyard|creature|creatures|sorcery|instant|planeswalker|trample|flying|haste|deathtouch|lifelink|first strike|double strike|indestructible|unblockable|menace|prowess|hexproof|mox|lotus petal|library|exile|tutor|scry|sacrifice|artifact|signet|equipment|equip)\b/i;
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
// Engine: every card can be cast; spot checks of what they do
// ---------------------------------------------------------------------------

/** Two ready shrines of every element plus two more Stone (12 energy). */
const MIXED_SHRINES = [...ELEMENTS.flatMap((e) => [`shrine_${e}`, `shrine_${e}`]), 'shrine_stone', 'shrine_stone'];
const sp = (s: DuelState, p: PlayerId, defId: string, n = 0) => uidIn(s, p, 'spirits', defId, n);
const defIds = (list: Array<{ defId: string }>) => list.map((c) => c.defId);
const endTurn = (s: DuelState) => passAll(applyAction(s, { type: 'endTurn', player: s.active }));

/** A fixed test board: 12 ready shrines, one friendly spirit, three enemy spirits and an enemy hand. */
function board(extra: BuildSpec = {}): DuelState {
  return build({
    ...extra,
    player: {
      deck: ['shrine_tide', 'stonehide_buffalo', 'shrine_ember', 'shrine_stone', 'shrine_bloom'],
      graveyard: ['stonehide_buffalo'],
      shrines: MIXED_SHRINES,
      spirits: ['stonehide_buffalo'],
      ...extra.player,
    },
    enemy: {
      deck: ['shrine_bloom', 'shrine_bloom', 'shrine_bloom'],
      hand: ['shrine_bloom', 'fernback_elk'],
      spirits: ['dewmoss_sprite', 'fernback_elk', 'ancient_lilyback'],
      ...extra.enemy,
    },
  });
}

/** Cast a hand card (at the chosen target, else the first legal one); choices take their assumed answers and it unfurls. */
function castFrom(state: DuelState, id: string, pick?: (s: DuelState) => { kind: 'spirit'; uid: string } | { kind: 'player'; player: PlayerId }): DuelState {
  const c = GAME_DB.cards[id]!;
  const uid = uidIn(state, 'player', 'hand', id);
  const targets = getValidTargets(state, 'player', uid);
  const target = pick ? pick(state) : targets[0];
  return castAndUnfurl(state, id, needsTarget(c) && target ? target : undefined);
}
const cast = (id: string, extra: BuildSpec = {}) =>
  castFrom(board({ ...extra, player: { hand: [id], ...extra.player } }), id);

describe('Echoes multi cards in the engine', () => {
  it.each(SET.map((c) => [c.id, c] as const))('%s can be cast with a sensible board', (_id, c) => {
    const state = cast(c.id);
    const me = state.players.player;
    expect(me.hand.some((x) => x.defId === c.id), c.id).toBe(false);
    if (c.type === 'rite') expect(me.graveyard.some((x) => x.defId === c.id), c.id).toBe(true);
    if (c.type === 'spirit') expect(me.spirits.some((s) => s.defId === c.id), c.id).toBe(true);
    if (c.type === 'talisman') expect(me.talismans.some((s) => s.defId === c.id), c.id).toBe(true);
    expect(state.winner, c.id).toBeNull();
    expect(state.events.some((e) => e.type === 'cast'), c.id).toBe(true);
  });

  it('draw on arrival: Lilycoil Water Snake and One Soft Question (Gloomfeather Owlet)', () => {
    expect(cast('ec_mu_lilycoil_water_snake').players.player.hand).toHaveLength(1);
    const owl = cast('ec_mu_gloomfeather_owlet');
    expect(owl.players.player.hand).toHaveLength(1);
    expect(getSpiritView(owl, sp(owl, 'player', 'ec_mu_gloomfeather_owlet')).keywords).toEqual(['windsown', 'drift', 'venom']);
  });

  it('Heartsear Whisper burns the opponent and empties a card from their hand', () => {
    const s = cast('ec_mu_heartsear_whisper');
    expect(s.players.enemy.life).toBe(17);
    expect(s.players.enemy.hand).toHaveLength(1);
  });

  it('Lightning in Clay (Kilnstrike Blessing) hits any target and heals me', () => {
    const s = cast('ec_mu_kilnstrike_blessing', {}).players;
    expect(s.player.life).toBe(23);
    const face = castFrom(board({ player: { hand: ['ec_mu_kilnstrike_blessing'] } }), 'ec_mu_kilnstrike_blessing', () => ({
      kind: 'player',
      player: 'enemy',
    }));
    expect(face.players.enemy.life).toBe(17);
    expect(face.players.player.life).toBe(23);
  });

  it('Rot to Root only takes a spirit with power 3 or less and leaves a Greenling', () => {
    const start = board({ player: { hand: ['ec_mu_rot_to_root'] } });
    const uid = uidIn(start, 'player', 'hand', 'ec_mu_rot_to_root');
    const legal = getValidTargets(start, 'player', uid).map((t) => (t.kind === 'spirit' ? t.uid : ''));
    expect(legal).toContain(sp(start, 'enemy', 'fernback_elk'));
    expect(legal).not.toContain(sp(start, 'enemy', 'ancient_lilyback'));
    const s = castFrom(start, 'ec_mu_rot_to_root', (st) => ({ kind: 'spirit', uid: sp(st, 'enemy', 'fernback_elk') }));
    expect(defIds(s.players.enemy.spirits)).toEqual(['dewmoss_sprite', 'ancient_lilyback']);
    expect(defIds(s.players.player.spirits)).toContain('token_sprout');
  });

  it('Smoulderbark Pine pays itself back with one Ember and one Bloom energy', () => {
    const s = cast('ec_mu_smoulderbark_pine');
    expect([...s.players.player.pool].sort()).toEqual(['bloom', 'ember']);
  });

  it('March of the Hollow Pilgrims summons two Husks and heals', () => {
    const s = cast('ec_mu_march_of_the_hollow_pilgrims');
    expect(defIds(s.players.player.spirits).filter((d) => d === 'token_husk')).toHaveLength(2);
    expect(s.players.player.life).toBe(22);
  });

  it('Looking-Glass Warden sends an enemy spirit home', () => {
    const s = castFrom(board({ player: { hand: ['ec_mu_looking_glass_warden'] } }), 'ec_mu_looking_glass_warden', (st) => ({
      kind: 'spirit',
      uid: sp(st, 'enemy', 'ancient_lilyback'),
    }));
    expect(defIds(s.players.enemy.spirits)).toEqual(['dewmoss_sprite', 'fernback_elk']);
    expect(defIds(s.players.enemy.hand)).toContain('ancient_lilyback');
  });

  it('Plum-Thief Raccoon heals on arrival and comes back to hand when it falls', () => {
    let s = board({ player: { hand: ['ec_mu_plum_thief_raccoon', 'ec_st_avalanche_vespers'] } });
    s = castFrom(s, 'ec_mu_plum_thief_raccoon');
    expect(s.players.player.life).toBe(22);
    s = castFrom(s, 'ec_st_avalanche_vespers');
    expect(defIds(s.players.player.hand)).toContain('ec_mu_plum_thief_raccoon');
  });

  it('Sparkink Octopus turns each rite into a Cinder; Wind-Step Sandals make every newcomer Swift', () => {
    let s = board({ player: { hand: ['ec_mu_march_of_the_hollow_pilgrims'], spirits: ['ec_mu_sparkink_octopus'] } });
    s = castFrom(s, 'ec_mu_march_of_the_hollow_pilgrims');
    expect(defIds(s.players.player.spirits)).toContain('token_cinder');

    let t = board({ player: { hand: ['ec_mu_leering_pyre_hound'], talismans: ['ec_mu_wind_step_sandals'] } });
    t = castFrom(t, 'ec_mu_leering_pyre_hound');
    expect(canAttack(t, sp(t, 'player', 'ec_mu_leering_pyre_hound'))).toBe(true);
    const plain = cast('ec_mu_leering_pyre_hound');
    expect(canAttack(plain, sp(plain, 'player', 'ec_mu_leering_pyre_hound'))).toBe(false);
  });

  it('Bone Abacus draws (at a price) for every friendly spirit that falls', () => {
    let s = board({
      player: { hand: ['ec_st_avalanche_vespers'], spirits: ['stonehide_buffalo', 'st_hillshrine_bear'], talismans: ['ec_mu_bone_abacus'] },
    });
    s = castFrom(s, 'ec_st_avalanche_vespers');
    expect(s.players.player.hand).toHaveLength(2);
    expect(s.players.player.life).toBe(18);
  });

  it('The Hungering Standard lifts every spirit, and each dawn claims the weakest (tokens first)', () => {
    let s = board({
      player: { spirits: ['stonehide_buffalo', { defId: 'token_pebble', isToken: true }], talismans: ['ec_mu_the_hungering_standard'] },
    });
    const v = getSpiritView(s, sp(s, 'player', 'stonehide_buffalo'));
    expect([v.power, v.toughness]).toEqual([3, 5]);
    s = endTurn(s);
    expect(s.active).toBe('enemy');
    s = endTurn(s);
    expect(s.active).toBe('player');
    expect(defIds(s.players.player.spirits)).toEqual(['stonehide_buffalo']);
  });

  it('Lacquered Nesting Guardian opens into a Husk and a Pebble when it falls', () => {
    const s = cast('ec_st_avalanche_vespers', { player: { spirits: ['ec_mu_lacquered_nesting_guardian'] } });
    expect(defIds(s.players.player.spirits).sort()).toEqual(['token_husk', 'token_pebble', 'token_pebble', 'token_pebble'].sort());
  });

  it('Seafire Pearl pays Tide or Ember', () => {
    let s = build({
      player: { hand: ['ec_mu_heartsear_whisper'], shrines: ['shrine_shade', 'shrine_shade'], talismans: ['ec_mu_seafire_pearl'] },
      enemy: { hand: ['shrine_bloom'] },
    });
    s = castFrom(s, 'ec_mu_heartsear_whisper');
    expect(s.players.enemy.life).toBe(17);
    expect(s.players.player.talismans[0]!.exhausted).toBe(true);
  });
});

describe('Echoes Stone + multi', () => {
  it('ids and names are unique across the two files', () => {
    const both = [...ECHOES_STONE, ...ECHOES_MULTI];
    expect(new Set(both.map((c) => c.id)).size).toBe(both.length);
    expect(new Set(both.map((c) => c.name)).size).toBe(both.length);
  });
});
