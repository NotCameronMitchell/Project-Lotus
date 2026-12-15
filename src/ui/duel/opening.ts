/**
 * LR-16: the opening hand at a glance: how many shrines it holds and its cost curve (the
 * spirits, rites and talismans by cost), shown above the swipeable row of cards.
 */
import { getCardDef } from '../../engine';

/** Cost columns of the curve: 1 (or less), 2, 3, 4, 5+. */
export const CURVE_LABELS = ['1', '2', '3', '4', '5+'] as const;

export interface OpeningSummary {
  shrines: number;
  /** The other cards by cost, one count per `CURVE_LABELS` column. */
  curve: number[];
  /** The other cards (spirits, rites and talismans). */
  others: number;
}

/** The total cost of a card (its generic energy plus its element pips). */
export function cardCost(defId: string): number {
  const def = getCardDef(defId);
  return def.cost.generic + def.cost.pips.length;
}

export function openingSummary(defIds: readonly string[]): OpeningSummary {
  const curve = CURVE_LABELS.map(() => 0);
  let shrines = 0;
  for (const id of defIds) {
    if (getCardDef(id).type === 'shrine') {
      shrines++;
      continue;
    }
    curve[Math.min(CURVE_LABELS.length - 1, Math.max(0, cardCost(id) - 1))]++;
  }
  return { shrines, curve, others: defIds.length - shrines };
}
