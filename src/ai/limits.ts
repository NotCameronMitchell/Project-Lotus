/**
 * Search limits per decision, scaled down on crowded boards (every simulated
 * action costs more when there are many spirits) so decisions stay fast.
 * Deterministic: depends only on the state, never on the clock.
 */
import type { DuelState } from '../engine';

export interface Limits {
  /** Simulated actions for choosing a cast (incl. look-ahead). */
  mainBudget: number;
  /** Attacker subsets evaluated against the modelled defence. */
  attackEvals: number;
  /** Simulated actions for one attack decision (incl. verification and the crack-back check). */
  attackBudget: number;
  /** Top attack plans re-checked against a searched defence. */
  verify: number;
  /** Attack finalists re-checked against the opponent's swing back. */
  crack: number;
  /** Simulated actions for one block decision. */
  blockBudget: number;
  /** Main 1: cast candidates re-scored by the attack they enable. */
  rescore: number;
  /** Attacker subsets per attack-gain estimate while choosing casts. */
  gainEvals: number;
}

export function limitsFor(state: DuelState): Limits {
  const n = state.players.player.spirits.length + state.players.enemy.spirits.length;
  const f = Math.min(1, 14 / Math.max(1, n));
  return {
    mainBudget: Math.max(80, Math.round(260 * f)),
    attackEvals: Math.max(8, Math.round(36 * f)),
    attackBudget: Math.max(150, Math.round(600 * f)),
    verify: n > 24 ? 2 : 4,
    crack: n > 24 ? 1 : n > 16 ? 2 : 3,
    blockBudget: Math.max(25, Math.round(70 * f)),
    rescore: Math.max(2, Math.round(8 * f)),
    gainEvals: Math.max(5, Math.round(10 * f)),
  };
}
