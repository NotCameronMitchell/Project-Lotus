import type { CardDef, Effect, RiteSpeed, Selector } from '../engine/types';

/*
 * Rite speed (plan R-S2): whether a rite is Windsown (cast whenever you have a say)
 * or Handsown (only in your own main phase, while nothing is budding).
 *
 * Pure and data-only: the `rite()` builder calls `riteSpeed` to fill `CardDef.speed`,
 * so the engine reads `def.speed` and never imports this module (plan 2.2).
 */

/** Selectors that hit a group of spirits (a sweeper or a team effect). */
export const GROUP_SELECTORS: ReadonlySet<Selector> = new Set<Selector>([
  'allFriendlySpirits',
  'otherFriendlySpirits',
  'allEnemySpirits',
  'allSpirits',
]);

/** Selectors that pick one spirit: a chosen target or a random enemy. */
const SINGLE_SELECTORS: ReadonlySet<Selector> = new Set<Selector>(['target', 'randomEnemySpirit']);

/** Effect kinds that make a rite Handsown on their own (rule 1: ramp, extra turns, wheels, discard). */
export const HANDSOWN_EFFECT_KINDS: ReadonlySet<Effect['kind']> = new Set<Effect['kind']>([
  'extraTurn',
  'wheel',
  'rampShrine',
  'addEnergy',
  'discard',
]);

const selectorOf = (e: Effect): Selector | undefined => ('to' in e && e.to !== undefined ? (e.to as Selector) : undefined);

/** A harmful effect (rule 4): damage, destroy, bounce, exhaust, or a buff with negative power or toughness. */
export function isHarmful(e: Effect): boolean {
  return (
    e.kind === 'damage' ||
    e.kind === 'destroy' ||
    e.kind === 'bounce' ||
    e.kind === 'exhaust' ||
    (e.kind === 'buff' && (e.power < 0 || e.toughness < 0))
  );
}

/** Whether an effect uses a group selector. */
export function usesGroup(e: Effect): boolean {
  const sel = selectorOf(e);
  return sel !== undefined && GROUP_SELECTORS.has(sel);
}

/**
 * The speed a list of effects gets from rules 1 and 4–8 of R-S2 (the effect rules,
 * without the card's rarity and cost). Spur effects must classify as Windsown (R-S12).
 */
export function effectsSpeed(effects: readonly Effect[]): RiteSpeed {
  // 1. Ramp, extra turns, wheels, energy and discard.
  if (effects.some((e) => HANDSOWN_EFFECT_KINDS.has(e.kind))) return 'handsown';
  // 4. Sweepers: a harmful effect on a group.
  if (effects.some((e) => isHarmful(e) && usesGroup(e))) return 'handsown';
  // 5. Single removal beats a token rider.
  if (effects.some((e) => isHarmful(e) && SINGLE_SELECTORS.has(selectorOf(e) as Selector))) return 'windsown';
  // 6. Tokens.
  if (effects.some((e) => e.kind === 'summon')) return 'handsown';
  // 7. Team pumps keep their v0.2 power.
  if (effects.some((e) => (e.kind === 'buff' || e.kind === 'grantKeyword') && usesGroup(e))) return 'handsown';
  // 8. Single-target tricks, draw, search, recall, drain, heal, life loss, damage to a player, offerings, Nips.
  return 'windsown';
}

/**
 * Plan R-S2: the first matching rule wins.
 * 1. Handsown: any effect is extraTurn, wheel, rampShrine, addEnergy or discard.
 * 2. Handsown: mythic.
 * 3. Handsown: total cost 5 or more.
 * 4.–8. `effectsSpeed`.
 */
export function riteSpeed(def: Pick<CardDef, 'effects' | 'rarity' | 'cost'>): RiteSpeed {
  const effects = def.effects ?? [];
  if (effects.some((e) => HANDSOWN_EFFECT_KINDS.has(e.kind))) return 'handsown';
  if (def.rarity === 'mythic') return 'handsown';
  if (def.cost.generic + def.cost.pips.length >= 5) return 'handsown';
  return effectsSpeed(effects);
}

/** Whether a card can be cast with Windsown timing: a Windsown rite or a spirit with the Windsown keyword. */
export function isWindsownCard(def: CardDef): boolean {
  if (def.type === 'rite') return def.speed === 'windsown';
  return def.type === 'spirit' && (def.keywords ?? []).includes('windsown');
}
