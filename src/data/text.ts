import type { CardDef, Cost, Effect } from '../engine/types';

/** Rules-text lines for a card, generated from its keywords/abilities/effects. */
export function describeCard(_def: CardDef): string[] {
  return [];
}
/** One effect as text, e.g. "Deal 2 damage to target spirit." */
export function describeEffect(_effect: Effect, _def?: CardDef): string {
  return '';
}
/** Compact cost text, e.g. "2🔥🔥". */
export function formatCost(_cost: Cost): string {
  return '';
}
/** e.g. "Spirit — Ember", "Rite — Tide/Shade", "Shrine — Bloom". */
export function cardTypeLine(_def: CardDef): string {
  return '';
}
