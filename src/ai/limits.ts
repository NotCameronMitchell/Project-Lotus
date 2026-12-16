/**
 * Search limits per decision, scaled down on crowded boards (every simulated
 * action costs more when there are many spirits) so decisions stay fast.
 * Deterministic: depends only on the state, never on the clock.
 *
 * v0.3 (plan 4.2, 4.2b): the response and choice budgets are fixed sim caps, so a decision
 * at a decision beat costs the same however long the human took and however busy the
 * machine is (no clock is read). The margins are in value points of `evaluate`, by style.
 * WP-09 tunes the margins, the hold bias and the held-option weight (listed in its hand-off).
 */
import type { AiStyle, DuelState } from '../engine';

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
  /** Simulated actions for one block decision (the one-to-one search, then Thicket join moves). */
  blockBudget: number;
  /** Main 1: cast candidates re-scored by the attack they enable. */
  rescore: number;
  /** Attacker subsets per attack-gain estimate while choosing casts. */
  gainEvals: number;
  /** Simulated actions for one response with the say (plan 4.2): at most 6 candidates and their outcomes. */
  responseBudget: number;
  /** Simulated actions for an `order` choice: every order of at most 4 distinct rows (4! = 24, R-G8). */
  orderBudget: number;
  /** Simulated actions for a `stake` choice: pay and decline (R-N3). */
  stakeBudget: number;
  /** Simulated actions for an `aim` choice: the best-ranked remaining targets (R-G9). */
  aimBudget: number;
}

/** Every order of 2–4 distinct rows: at most 4! = 24 (plan 4.2b). */
export const ORDER_BUDGET = 24;
/** Pay and decline (plan 4.2b). */
export const STAKE_BUDGET = 2;
/** The best-ranked remaining targets of a re-aim (plan 4.2b). */
export const AIM_BUDGET = 6;
/** At most this many candidates at a response moment, pass included (plan 4.2). */
export const MAX_RESPONSE_CANDIDATES = 6;

export function limitsFor(state: DuelState): Limits {
  const n = state.players.player.spirits.length + state.players.enemy.spirits.length;
  const f = Math.min(1, 14 / Math.max(1, n));
  // WP-09: past 48 spirits (token floods in long stalls) the floors shrink too, as every
  // simulated action costs more there; one decision stays under 8.4's 250 ms.
  const crowd = Math.min(1, 48 / Math.max(1, n));
  const floor = (x: number): number => Math.round(x * crowd);
  return {
    mainBudget: Math.max(floor(80), Math.round(260 * f)),
    attackEvals: Math.max(8, Math.round(36 * f)),
    attackBudget: Math.max(floor(150), Math.round(600 * f)),
    verify: n > 24 ? 2 : 4,
    crack: n > 24 ? 1 : n > 16 ? 2 : 3,
    blockBudget: Math.max(floor(35), Math.round(80 * f)),
    rescore: Math.max(2, Math.round(8 * f)),
    gainEvals: Math.max(5, Math.round(10 * f)),
    responseBudget: Math.max(floor(30), Math.round(90 * f)),
    orderBudget: ORDER_BUDGET,
    stakeBudget: STAKE_BUDGET,
    aimBudget: AIM_BUDGET,
  };
}

/**
 * Response margins (plan 4.2), in value points: an answer is used only if it beats passing
 * by at least this much. Control answers often; aggro spends on its own turn.
 */
export const RESPONSE_MARGIN: Readonly<Record<AiStyle, number>> = { control: 0.5, midrange: 1.0, aggro: 1.5 };

/** Stake margins (plan 4.2b): pay iff paying beats declining by at least this much. */
export const STAKE_MARGIN: Readonly<Record<AiStyle, number>> = { control: 0.2, midrange: 0.3, aggro: 0.4 };

/** An `order` search keeps the default unless another order beats it by at least this much (4.2b). */
export const ORDER_MARGIN = 0.25;

/**
 * A Nip is used only if its swing is at least this many value points, or the item would kill
 * the AI, or it targets the AI's best spirit (plan 4.2).
 */
export const NIP_SWING = 3;

/** Own main phase: a Windsown card is cast only if it beats holding it by this share of its value (4.2's hold bias). */
export const HOLD_BIAS = 0.15;

/** Held options (plan 4.3): this share of a castable Windsown card's value while it is the opponent's turn. */
export const HELD_OPTION = 0.3;
/** Aggro weights held options at half (plan 4.3). */
export const AGGRO_HELD_FACTOR = 0.5;

/** planAttack's caution (plan 4.4): each ready opponent energy is this much value risk per attacker in a close trade. */
export const TRICK_RISK = 0.2;
