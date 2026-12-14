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
  type Selector,
  type TriggerKind,
} from '../../engine/types';
import { getValidTargets, needsTarget } from '../../engine';
import { build, castAndUnfurl, uidIn } from '../../engine/testkit';
import { CARDS, GAME_DB, describeCard, initGameDb } from '../index';
import { ECHOES_BLOOM } from './echoes_bloom';

/*
 * Content checks for the Echoes set, Bloom part (src/data/sets/echoes_bloom.ts).
 * The generic checks mirror echoes_tide.test.ts.
 */

const SET: CardDef[] = ECHOES_BLOOM;
const PREFIX = 'ec_';
const ELEMENT: Element = 'bloom';
const SEEDS = 'bloom_seeds';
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

// Rough value model (the one in the expansion set tests, plus the Echoes keywords).
const KW_VALUE: Record<Keyword, number> = {
  swift: 1, drift: 1.5, canopy: 0.5, rooted: -2, overgrow: 0.5, venom: 1.5, lifebond: 1, vigil: 0.5,
  quickstrike: 1, ward: 1,
  twinstrike: 2, everlasting: 2, phantom: 2, dread: 1, thorns: 1, kindle: 1, perennial: 1.5, windsown: 0.5,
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
const keywordUses = (k: Keyword): number => spirits.filter((c) => c.keywords?.includes(k)).length;

// ---------------------------------------------------------------------------
// generic set checks
// ---------------------------------------------------------------------------

describe(`Echoes ${ELEMENT} set`, () => {
  it('has 17 cards with the planned type and rarity mix', () => {
    expect(SET).toHaveLength(17);
    expect(spirits.length).toBeGreaterThanOrEqual(9);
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
      expect(c.id.startsWith(PREFIX), c.id).toBe(true);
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
        if (on === 'allyFall') expect(['sacrifice', 'destroy'], c.id).not.toContain(effect.kind);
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

  it('rites stay within a rough value budget', () => {
    const report: string[] = [];
    for (const c of rites) {
      const value = c.effects!.reduce((s, e) => s + effectValue(e), 0);
      const cap = 1.5 * totalCost(c) + 1;
      if (value > cap) report.push(`${c.id}: value ${value.toFixed(2)} > ${cap}`);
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

  it('uses the Echoes keywords', () => {
    // Three, not four: Daunting is evasion, which Bloom never gets (DESIGN section 3).
    const used = NEW_KEYWORDS.filter((k) => keywordUses(k) > 0);
    expect(used.length).toBeGreaterThanOrEqual(3);
  });

  it('names and flavor avoid other games’ terminology', () => {
    const banned =
      /\b(mana|tap|taps|tapped|untap|graveyard|creature|creatures|sorcery|instant|planeswalker|trample|flying|haste|deathtouch|lifelink|first strike|double strike|indestructible|unblockable|menace|prowess|hexproof|mox|lotus petal|library|exile|tutor|scry)\b/i;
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
      for (const line of lines) expect(line, c.id).not.toMatch(/undefined|NaN/);
    }
  });
});

// ---------------------------------------------------------------------------
// Bloom identity
// ---------------------------------------------------------------------------

describe('Echoes Bloom identity', () => {
  const all = SET.flatMap((c) => effectsOf(c).map((x) => ({ ...x, card: c })));

  it('keeps its weaknesses: no removal, card draw or evasion (Drift, Phantom, Daunting)', () => {
    for (const { effect, card } of all) {
      expect(['destroy', 'damage', 'drain', 'bounce', 'exhaust', 'draw', 'discard', 'sacrifice'], card.id).not.toContain(
        effect.kind,
      );
      if (effect.kind === 'grantKeyword') expect(['drift', 'phantom', 'dread'], card.id).not.toContain(effect.keyword);
    }
    for (const c of spirits) {
      expect(c.keywords ?? [], c.id).not.toContain('drift');
      expect(c.keywords ?? [], c.id).not.toContain('phantom');
      expect(c.keywords ?? [], c.id).not.toContain('dread');
    }
  });

  it('is fairly costed: no spirit with a keyword or ability reaches the full vanilla stat budget', () => {
    for (const c of spirits) {
      const extras = (c.keywords?.length ?? 0) + (c.abilities?.length ?? 0);
      if (extras > 0) expect(c.power! + c.toughness!, c.id).toBeLessThanOrEqual(2 * totalCost(c));
    }
  });

  it('has the genre staples: a one-cost dawn energy spirit, a pump rite, a team overrun, a spirit tutor', () => {
    const dawnEnergy = spirits.filter(
      (c) =>
        totalCost(c) === 1 &&
        c.abilities?.some((a) => a.kind === 'trigger' && a.on === 'dawn' && a.effects.some((e) => e.kind === 'addEnergy')),
    );
    expect(dawnEnergy.length).toBeGreaterThanOrEqual(1);
    expect(rites.some((c) => c.effects!.some((e) => e.kind === 'buff' && e.to === 'target' && e.duration === 'turn'))).toBe(
      true,
    );
    expect(
      rites.some(
        (c) =>
          c.effects!.some((e) => e.kind === 'buff' && e.to === 'allFriendlySpirits') &&
          c.effects!.some((e) => e.kind === 'grantKeyword' && e.keyword === 'overgrow'),
      ),
    ).toBe(true);
    expect(all.some(({ effect }) => effect.kind === 'search' && effect.cardType === 'spirit')).toBe(true);
  });

  it('leans on synergy: tokens, ramp, Canopy, Thorns and Perennial', () => {
    expect(all.filter(({ effect }) => effect.kind === 'summon').length).toBeGreaterThanOrEqual(3);
    expect(all.filter(({ effect }) => effect.kind === 'rampShrine' || effect.kind === 'addEnergy').length).toBeGreaterThanOrEqual(
      3,
    );
    expect(keywordUses('canopy')).toBeGreaterThanOrEqual(3);
    expect(keywordUses('thorns')).toBeGreaterThanOrEqual(2);
    expect(keywordUses('perennial')).toBeGreaterThanOrEqual(2);
  });
});

// ---------------------------------------------------------------------------
// Engine smoke test: every card can be cast and resolves cleanly
// ---------------------------------------------------------------------------

/** Cast a card from hand onto a fixed test board (7 ready shrines, one friendly and two enemy spirits). */
function cast(id: string): DuelState {
  const c = GAME_DB.cards[id]!;
  const state = build({
    player: {
      hand: [id],
      deck: ['shrine_bloom', 'shrine_bloom', 'fernback_elk', 'shrine_bloom'],
      graveyard: ['fernback_elk'],
      shrines: Array.from({ length: 7 }, () => 'shrine_bloom'),
      spirits: ['fernback_elk'],
    },
    enemy: { spirits: ['ripple_mote', 'mistveil_swan'] },
  });
  const uid = uidIn(state, 'player', 'hand', id);
  const targets = getValidTargets(state, 'player', uid);
  if (needsTarget(c)) expect(targets.length, id).toBeGreaterThan(0);
  // Rites aimed at enemies take the first enemy spirit; friendly ones take my spirit.
  // The cast answers any choice it opens and unfurls (testkit castAndUnfurl).
  return castAndUnfurl(state, id, needsTarget(c) ? targets[0] : undefined);
}

describe('Echoes Bloom cards in the engine', () => {
  it.each(SET.map((c) => [c.id, c] as const))('%s can be cast with a sensible board', (_id, c) => {
    const state = cast(c.id);
    const me = state.players.player;
    expect(me.hand.some((x) => x.defId === c.id), c.id).toBe(false);
    if (c.type === 'rite') expect(me.graveyard.some((x) => x.defId === c.id), c.id).toBe(true);
    if (c.type === 'spirit') expect(me.spirits.some((s) => s.defId === c.id), c.id).toBe(true);
    expect(state.winner, c.id).toBeNull();
    expect(state.events.some((e) => e.type === 'cast'), c.id).toBe(true);
  });

  it('spot checks: pump, tutor, double ramp, overrun and the mythic arrival', () => {
    const elk = (s: DuelState) => s.players.player.spirits.find((x) => x.defId === 'fernback_elk')!;

    const bamboo = cast('ec_bl_overnight_bamboo');
    expect(elk(bamboo).tempPower).toBe(3);
    expect(elk(bamboo).tempToughness).toBe(3);

    const call = cast('ec_bl_trailfinders_call');
    expect(call.players.player.hand.map((x) => x.defId)).toEqual(['fernback_elk']);

    const season = cast('ec_bl_rootswell_season');
    expect(season.players.player.shrines).toHaveLength(9);
    expect(season.players.player.shrines.filter((x) => x.exhausted).length).toBeGreaterThanOrEqual(2);

    const horn = cast('ec_bl_hornblast_of_the_wild');
    expect(elk(horn).tempPower).toBe(3);
    expect(elk(horn).tempKeywords).toContain('overgrow');

    const grandmother = cast('ec_bl_grandmother_neverfell');
    expect(elk(grandmother).tempPower).toBe(1);
    expect(elk(grandmother).tempKeywords).toContain('overgrow');
    const self = grandmother.players.player.spirits.find((x) => x.defId === 'ec_bl_grandmother_neverfell')!;
    expect(self.tempPower).toBe(0);

    const maple = cast('ec_bl_thousand_autumn_maple');
    expect(maple.players.player.spirits.filter((x) => x.defId === 'token_sprout')).toHaveLength(3);

    const bison = cast('ec_bl_mossmother_bison');
    expect(bison.players.player.life).toBe(22);
  });
});
