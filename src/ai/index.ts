/**
 * Opponent AI public API. Uses only the engine API (src/engine/index.ts).
 *
 * One action per call (plan 4.1), checked in this order:
 *  - a choice of its own (R-P10) → `decideChoice` (respond.ts): `orderOwnTriggers`,
 *    `chooseAim` or `decideStake` by the choice's kind;
 *  - the say (`priority`) → `decideResponse` (respond.ts): the response policy of 4.2;
 *  - otherwise the phase's free step: mulligan (keep the hand); main phases (the best shrine,
 *    then the best cast or Spur, simulated and scored, Windsown cards with the hold bias, then
 *    combat in main 1 if an attack is worth it, else end the turn); declareAttackers (the best
 *    simulated attacker subset); declareBlockers (an ambush cast if one pays, then the best
 *    simulated block assignment, Thickets included).
 * Every simulation assumes both players pass (`sim()`, R-A5), lists legal actions only for the
 * AI's own seat and never evaluates the human's options. Budgets are deterministic sim caps
 * (limits.ts); no clock is read outside the self-play timing log.
 * v0.2: talismans are valued as permanents (energy talismans as energy sources),
 * floating energy is only cast with the follow-up it enables (look-ahead), extra
 * turns and wheels are scored by simulation plus the evaluation (turns don't always
 * alternate), and the combat model knows Whipcrack, Shears, Nettle,
 * Everlasting, Phantom, Looming and Perennial (Veiled and block legality come from the engine).
 * Deterministic (no Math.random). Never throws; always returns a legal action.
 */
import { getLegalActions, validateAction } from '../engine';
import type { Action, AiStyle, DuelState, PlayerId } from '../engine';
import { chooseBlocks, hasPotentialAttacker, planAttackFromMainMemo, planAttackMemo } from './combat';
import { makeCtx, type EvalCtx } from './eval';
import { chooseCast, chooseShrine } from './main';
import { limitsFor, type Limits } from './limits';
import { decideAmbush, decideChoice, decideResponse, type Decision, type Row } from './respond';
import { Budget, simMeter } from './sim';

export { evaluate, STYLE_WEIGHTS } from './eval';
export type { Decision, Row } from './respond';

/** One AI decision with its trace (plan 4.5): the rule that decided and the sims it used. */
export interface AiTrace {
  action: Action;
  /** The rule that decided (respond.ts's rows, or `fallback`). */
  row: Row;
  /** Simulated applyAction calls this decision made (0 for the pass-at-once rows). */
  sims: number;
  /** The decision threw, or chose an illegal action, and the fallback answered. */
  fault: boolean;
}

/**
 * Decisions that fell back because the AI threw or chose an illegal action (a bug counter for
 * tests and sims; it changes no decision). `last` keeps the latest error message.
 */
export const aiFaults = { count: 0, last: '' };

/**
 * Choose the next single action for `player`, who must be whoMustAct(state).
 * Always returns a legal action (validateAction === null). Deterministic for a
 * given state (any randomness must come from a seed derived from the state).
 * Handles every phase: mulligan (keepHand), main phases, attacks, blocks, the say and choices.
 */
export function chooseAiAction(state: DuelState, player: PlayerId, style: AiStyle): Action {
  return chooseAiActionTraced(state, player, style).action;
}

/** `chooseAiAction` with its decision trace (plan 4.5): the row that decided and its sim count. */
export function chooseAiActionTraced(state: DuelState, player: PlayerId, style: AiStyle): AiTrace {
  const before = simMeter.calls;
  let d: Decision | null = null;
  let fault = false;
  try {
    d = decide(planningView(state), player, style);
  } catch (e) {
    fault = true;
    aiFaults.last = e instanceof Error ? e.message : String(e);
  }
  const sims = simMeter.calls - before;
  if (d && validateAction(state, d.action) === null) return { action: d.action, row: d.row, sims, fault };
  if (d) {
    fault = true;
    aiFaults.last = `illegal ${d.action.type} (${d.row})`;
  }
  if (fault) aiFaults.count++;
  return { action: fallback(state, player), row: 'fallback', sims, fault };
}

/**
 * The state the AI plans on: identical, except that its RNG is re-seeded from
 * public information (turn and uid counter), never from the real RNG state.
 * Simulations therefore can't peek at hidden random outcomes (random targets,
 * random discards, recalls, unfurl-time random picks): the AI plays by the same
 * information as the player. The seed is stable across goToCombat → declareAttackers,
 * so plans stay consistent.
 */
export function planningView(state: DuelState): DuelState {
  return { ...state, rng: hiddenSeed(state.turn, state.nextUid) };
}

function hiddenSeed(turn: number, nextUid: number): number {
  let h = (Math.imul(turn | 0, 0x9e3779b1) ^ Math.imul(nextUid | 0, 0x85ebca6b) ^ 0x2545f491) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d);
  h = Math.imul(h ^ (h >>> 15), 0x846ca68b);
  h ^= h >>> 16;
  return h >>> 0;
}

function decide(state: DuelState, me: PlayerId, style: AiStyle): Decision | null {
  // A choice of mine (R-P10, plan 4.2b). Another player's choice: nothing for me to do.
  const choice = state.choices[0];
  if (choice) return choice.player === me ? decideChoice(state, choice, makeCtx(state, me, style), limitsFor(state)) : null;
  // The say (plan 4.2).
  if (state.priority === me) return decideResponse(state, makeCtx(state, me, style), limitsFor(state));
  if (state.priority !== null) return null;
  switch (state.phase) {
    case 'mulligan':
      return { action: { type: 'keepHand', player: me }, row: 'mulligan' };
    case 'main1':
    case 'main2':
      return { action: decideMain(state, me, makeCtx(state, me, style), limitsFor(state)), row: 'main' };
    case 'declareAttackers': {
      const ctx = makeCtx(state, me, style);
      const lim = limitsFor(state);
      // The main-1 combat check usually planned this very attack already (the memo, combat.ts).
      const plan = planAttackMemo(state, ctx, lim.attackBudget, lim.attackEvals, lim.verify, lim.crack);
      return { action: { type: 'declareAttackers', player: me, attackers: plan.attackers }, row: 'attack' };
    }
    case 'declareBlockers': {
      const ctx = makeCtx(state, me, style);
      const lim = limitsFor(state);
      // A free step (plan 4.1): an ambush cast first if one pays, then the blocks.
      const ambush = decideAmbush(state, ctx, lim);
      if (ambush) return { action: ambush, row: 'ambush' };
      return { action: { type: 'declareBlockers', player: me, blocks: chooseBlocks(state, me, ctx, new Budget(lim.blockBudget)) }, row: 'block' };
    }
    case 'rustle':
    case 'brink':
    case 'dusk':
    case 'ended':
      return null;
  }
}

function decideMain(state: DuelState, me: PlayerId, ctx: EvalCtx, lim: Limits): Action {
  const shrine = chooseShrine(state, me);
  if (shrine) return { type: 'playShrine', player: me, uid: shrine };

  const cast = chooseCast(state, ctx, new Budget(lim.mainBudget), lim);
  if (cast) return cast;

  if (state.phase === 'main1' && hasPotentialAttacker(state, me)) {
    // Same limits as the declareAttackers decision that follows, so both agree.
    const plan = planAttackFromMainMemo(state, ctx, lim.attackBudget, lim.attackEvals, lim.verify, lim.crack);
    if (plan && plan.attackers.length > 0) return { type: 'goToCombat', player: me };
  }
  return { type: 'endTurn', player: me };
}

/**
 * A legal action when the chosen one is invalid (never throws): pass, keepHand, endTurn,
 * the empty declarations, then the last legal action (plan 4.1). The last legal action
 * means "do nothing new": `pass` with the say, and while a choice is open its "nothing
 * new" answer. Legal actions are computed only for the AI's own seat, never for another
 * actor (that would read the human's hand). With nothing legal for its seat it returns
 * `endTurn`, which the caller's validateAction rejects harmlessly.
 */
export function fallback(state: DuelState, player: PlayerId): Action {
  const simple: Action[] = [
    { type: 'pass', player },
    { type: 'keepHand', player },
    { type: 'endTurn', player },
    { type: 'declareAttackers', player, attackers: [] },
    { type: 'declareBlockers', player, blocks: {} },
  ];
  for (const a of simple) if (validateAction(state, a) === null) return a;
  try {
    const legal = getLegalActions(state, player);
    if (legal.length > 0) return legal[legal.length - 1];
  } catch {
    // fall through
  }
  return { type: 'endTurn', player };
}
