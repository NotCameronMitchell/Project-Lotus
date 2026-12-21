/**
 * What the Ladder builds ahead of the duel (P9-PROD-01): the run's deck, most copies first
 * (the shrines and the repeated cards are the likeliest in the opening hand), then the next
 * foe's cards. Each card once.
 */
import { tryGetCardDef } from '../../../engine/db';
import type { CardDef, OpponentDef, RunState } from '../../../engine';
import { fullDeck } from '../../../run';

export function prewarmOrder(run: RunState, foe?: Pick<OpponentDef, 'deck'>): CardDef[] {
  const count = new Map<string, number>();
  for (const id of fullDeck(run)) count.set(id, (count.get(id) ?? 0) + 1);
  const mine = [...count.entries()].sort((a, b) => b[1] - a[1]).map(([id]) => id);
  const seen = new Set<string>();
  const out: CardDef[] = [];
  for (const id of [...mine, ...(foe?.deck ?? [])]) {
    if (seen.has(id)) continue;
    seen.add(id);
    const def = tryGetCardDef(id);
    if (def) out.push(def);
  }
  return out;
}
