import { riteSpeed } from './speed';
import type {
  Ability,
  CardDef,
  CardType,
  Cost,
  Duration,
  Effect,
  Element,
  Keyword,
  Rarity,
  Selector,
  TargetSpec,
  TriggerKind,
  UnlockId,
} from '../engine/types';

/*
 * Shared builders for card definitions (used by cards.ts and every file in ./sets/).
 * Every behaviour is plain data (Effect / Ability from engine/types), so the
 * engine, the AI and the rules text (./text.ts) all read the same definition.
 */

// ---------------------------------------------------------------------------
// Builders (keep the card lists readable)
// ---------------------------------------------------------------------------

export const BL: Element = 'bloom';
export const TI: Element = 'tide';
export const SH: Element = 'shade';
export const EM: Element = 'ember';
export const ST: Element = 'stone';

export const cost = (generic: number, ...pips: Element[]): Cost => ({ generic, pips });
export const free = (): Cost => ({ generic: 0, pips: [] });

/** Unique pip elements in order of first appearance. */
export const pipElements = (c: Cost): Element[] => [...new Set(c.pips)];

export const fx = {
  damage: (amount: number, to: Selector): Effect => ({ kind: 'damage', amount, to }),
  heal: (amount: number, to: Selector): Effect => ({ kind: 'heal', amount, to }),
  draw: (amount: number): Effect => ({ kind: 'draw', amount }),
  discard: (amount: number): Effect => ({ kind: 'discard', amount }),
  buff: (power: number, toughness: number, to: Selector, duration: Duration): Effect => ({
    kind: 'buff',
    power,
    toughness,
    to,
    duration,
  }),
  grant: (keyword: Keyword, to: Selector, duration: Duration): Effect => ({ kind: 'grantKeyword', keyword, to, duration }),
  destroy: (to: Selector): Effect => ({ kind: 'destroy', to }),
  bounce: (to: Selector): Effect => ({ kind: 'bounce', to }),
  exhaust: (to: Selector): Effect => ({ kind: 'exhaust', to }),
  summon: (tokenId: string, count: number): Effect => ({ kind: 'summon', token: tokenId, count }),
  drain: (amount: number): Effect => ({ kind: 'drain', amount }),
  /** You lose life; `'opponent'`: your opponent loses it (not damage). */
  loseLife: (amount: number, to?: 'opponent'): Effect => (to ? { kind: 'loseLife', amount, to } : { kind: 'loseLife', amount }),
  ramp: (exhausted: boolean): Effect => ({ kind: 'rampShrine', exhausted }),
  recall: (): Effect => ({ kind: 'recall' }),
  /** Omit element for energy of any element. */
  addEnergy: (amount: number, element?: Element): Effect =>
    element ? { kind: 'addEnergy', amount, element } : { kind: 'addEnergy', amount },
  extraTurn: (): Effect => ({ kind: 'extraTurn' }),
  wheel: (draw: number): Effect => ({ kind: 'wheel', draw }),
  sacrifice: (count: number): Effect => ({ kind: 'sacrifice', count }),
  search: (cardType: CardType): Effect => ({ kind: 'search', cardType }),
};

export const on = (trigger: TriggerKind, ...effects: Effect[]): Ability => ({ kind: 'trigger', on: trigger, effects });

/**
 * A Spur (plan R-S5): using it always exhausts its card, plus `cost` energy and/or
 * `life` life. Text: "Spur 1🔥: …", "Spur, lose 2 life: …", "Spur: …" (R-S8).
 */
export const spur = (spec: { cost?: Cost; life?: number; target?: TargetSpec }, ...effects: Effect[]): Ability => {
  const ab: Extract<Ability, { kind: 'spur' }> = { kind: 'spur', cost: spec.cost ?? { generic: 0, pips: [] }, effects };
  if (spec.life !== undefined) ab.life = spec.life;
  if (spec.target) ab.target = spec.target;
  return ab;
};

/** A Nip (plan R-N1): nip the targeted budding item; with `stake`, unless its caster stakes that much. */
export const nip = (stake?: number): Effect => (stake === undefined ? { kind: 'nip', to: 'target' } : { kind: 'nip', to: 'target', stake });
export const anthem = (power: number, toughness: number, element?: Element): Ability =>
  element ? { kind: 'anthem', element, power, toughness } : { kind: 'anthem', power, toughness };

export const tgt = {
  enemySpirit: (limits: Pick<TargetSpec, 'maxPower' | 'exhaustedOnly'> = {}): TargetSpec => ({
    side: 'enemy',
    kinds: ['spirit'],
    ...limits,
  }),
  friendlySpirit: (): TargetSpec => ({ side: 'friendly', kinds: ['spirit'] }),
  anySpirit: (): TargetSpec => ({ side: 'any', kinds: ['spirit'] }),
  /** Any spirit or player. */
  any: (): TargetSpec => ({ side: 'any', kinds: ['spirit', 'player'] }),
  /** An enemy spirit or the enemy player. */
  enemy: (): TargetSpec => ({ side: 'enemy', kinds: ['spirit', 'player'] }),
  /**
   * A budding enemy item, for Nips (plan R-N1, R-N6). `budTypes` names what it can hit:
   * card types (`rite`, `spirit`, `talisman`), `spur` and `trigger` (an ability).
   */
  budding: (
    budTypes: NonNullable<TargetSpec['budTypes']>,
    limits: Pick<TargetSpec, 'maxCost' | 'budAimedAtYours'> = {},
  ): TargetSpec => ({ side: 'enemy', kinds: ['bud'], budTypes: [...budTypes], ...limits }),
};

export interface CommonSpec {
  id: string;
  name: string;
  cost: Cost;
  rarity: Rarity;
  glyph: string;
  flavor: string;
  unlock?: UnlockId;
}

export interface SpiritSpec extends CommonSpec {
  power: number;
  toughness: number;
  keywords?: Keyword[];
  abilities?: Ability[];
  target?: TargetSpec;
}

export interface RiteSpec extends CommonSpec {
  effects: Effect[];
  target?: TargetSpec;
}

export function spirit(s: SpiritSpec): CardDef {
  const def: CardDef = {
    id: s.id,
    name: s.name,
    type: 'spirit',
    elements: pipElements(s.cost),
    cost: s.cost,
    rarity: s.rarity,
    power: s.power,
    toughness: s.toughness,
    glyph: s.glyph,
    flavor: s.flavor,
  };
  if (s.keywords?.length) def.keywords = s.keywords;
  if (s.abilities?.length) def.abilities = s.abilities;
  if (s.target) def.target = s.target;
  if (s.unlock) def.unlock = s.unlock;
  return def;
}

export function rite(r: RiteSpec): CardDef {
  const def: CardDef = {
    id: r.id,
    name: r.name,
    type: 'rite',
    elements: pipElements(r.cost),
    cost: r.cost,
    rarity: r.rarity,
    effects: r.effects,
    glyph: r.glyph,
    flavor: r.flavor,
  };
  if (r.target) def.target = r.target;
  if (r.unlock) def.unlock = r.unlock;
  // Plan R-S2: every rite's speed is derived from its data, with no overrides.
  def.speed = riteSpeed(def);
  return def;
}

export function basicShrine(element: Element, name: string, glyph: string, flavor: string): CardDef {
  return {
    id: `shrine_${element}`,
    name,
    type: 'shrine',
    elements: [element],
    cost: free(),
    rarity: 'common',
    glyph,
    flavor,
    basic: true,
  };
}

export function dualShrine(a: Element, b: Element, name: string, glyph: string, flavor: string): CardDef {
  return {
    id: `shrine_${a}_${b}`,
    name,
    type: 'shrine',
    elements: [a, b],
    cost: free(),
    rarity: 'uncommon',
    glyph,
    flavor,
    entersExhausted: true,
  };
}

export function token(
  id: string,
  name: string,
  element: Element,
  stats: [power: number, toughness: number],
  glyph: string,
  flavor: string,
  keywords?: Keyword[],
): CardDef {
  const def: CardDef = {
    id,
    name,
    type: 'spirit',
    elements: [element],
    cost: free(),
    rarity: 'common',
    power: stats[0],
    toughness: stats[1],
    glyph,
    flavor,
    token: true,
  };
  if (keywords?.length) def.keywords = keywords;
  return def;
}

export interface TalismanSpec extends CommonSpec {
  /** Energy elements it can produce when exhausted (all five = any element). */
  produces?: Element[];
  abilities?: Ability[];
  target?: TargetSpec;
}

/** A talisman: permanent object; energy source if `produces` is set. */
export function talisman(t: TalismanSpec): CardDef {
  const pipEls = pipElements(t.cost);
  const def: CardDef = {
    id: t.id,
    name: t.name,
    type: 'talisman',
    elements: pipEls.length ? pipEls : t.produces && t.produces.length < 5 ? [...t.produces] : [],
    cost: t.cost,
    rarity: t.rarity,
    glyph: t.glyph,
    flavor: t.flavor,
  };
  if (t.produces?.length) def.produces = t.produces;
  if (t.abilities?.length) def.abilities = t.abilities;
  if (t.target) def.target = t.target;
  if (t.unlock) def.unlock = t.unlock;
  return def;
}

/** All five elements (for talismans that produce energy of any element). */
export const ANY_ELEMENT: Element[] = ['bloom', 'tide', 'shade', 'ember', 'stone'];
