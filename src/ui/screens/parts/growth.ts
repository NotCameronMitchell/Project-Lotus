/**
 * The Lotus Tree's "can grow" count (plan FC-17): upgrades the banked petals can buy
 * now. Pure, for the Home badge and the run end's "Grow the Lotus Tree".
 */
import { UPGRADES, upgradeCost } from '../../../run';
import type { MetaState } from '../../../engine';

export function canGrowCount(meta: MetaState): number {
  return UPGRADES.filter((u) => {
    const cost = upgradeCost(meta, u.id);
    return cost !== null && meta.petals >= cost;
  }).length;
}

/** The count once a run's petals are banked (the run end, before Return home). */
export function canGrowAfterBanking(meta: MetaState, petalsEarned: number): number {
  return canGrowCount({ ...meta, petals: meta.petals + Math.max(0, Math.floor(petalsEarned) || 0) });
}
