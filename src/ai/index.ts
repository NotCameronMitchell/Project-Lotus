/**
 * Opponent AI public API. Uses only the engine API (src/engine/index.ts).
 *
 * One action per call:
 *  - mulligan: keep the hand;
 *  - main phases: play the best shrine, then the best cast (simulated and
 *    scored), then go to combat in main 1 if an attack is worth it, else end
 *    the turn;
 *  - declareAttackers: the best simulated attacker subset;
 *  - declareBlockers: the best simulated block assignment.
 * v0.2: talismans are valued as permanents (energy talismans as energy sources),
 * floating energy is only cast with the follow-up it enables (look-ahead), extra
 * turns and wheels are scored by simulation plus the evaluation (turns don't always
 * alternate), and the combat model knows Whipcrack, Shears, Nettle,
 * Everlasting, Phantom, Looming and Perennial (Veiled and block legality come from the engine).
 * v0.3 (WP-03 priority shim): with the say (`priority`) it always passes, in windows and on
 * the Bud; every choice of its own takes the engine's assumed answer (`assumedAnswer`: the
 * pre-filled order, the first legal target, a Stake paid iff affordable). Windsown cards are
 * still cast only in its own main phase, by decideMain. WP-07 replaces this with the response
 * policy and `decideChoice` (plan 4.1, 4.2).
 * Deterministic (no Math.random). Never throws; always returns a legal action.
 */
import { assumedAnswer, getLegalActions, validateAction } from '../engine';
import type { Action, AiStyle, DuelState, PlayerId } from '../engine';
import { chooseBlocks, hasPotentialAttacker, planAttack, planAttackFromMain } from './combat';
import { makeCtx, type EvalCtx } from './eval';
import { chooseCast, chooseShrine } from './main';
import { limitsFor, type Limits } from './limits';
import { Budget } from './sim';

export { evaluate, STYLE_WEIGHTS } from './eval';

/**
 * Choose the next single action for `player`, who must be whoMustAct(state).
 * Always returns a legal action (validateAction === null). Deterministic for a
 * given state (any randomness must come from a seed derived from the state).
 * Handles every phase: mulligan (keepHand), main phases, attacks, blocks.
 */
export function chooseAiAction(state: DuelState, player: PlayerId, style: AiStyle): Action {
  let action: Action | null = null;
  try {
    action = decide(planningView(state), player, style);
  } catch {
    action = null;
  }
  if (action && validateAction(state, action) === null) return action;
  return fallback(state, player);
}

/**
 * The state the AI plans on: identical, except that its RNG is re-seeded from
 * public information (turn and uid counter), never from the real RNG state.
 * Simulations therefore can't peek at hidden random outcomes (random targets,
 * random discards, recalls): the AI plays by the same information as the player.
 * The seed is stable across goToCombat → declareAttackers, so plans stay consistent.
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

function decide(state: DuelState, me: PlayerId, style: AiStyle): Action | null {
  // A choice of mine (R-P10): the assumed answer until WP-07's `decideChoice`.
  const choice = state.choices[0];
  if (choice) return choice.player === me ? assumedAnswer(state, choice) : null;
  // The say: pass (WP-07 adds the response policy, 4.2).
  if (state.priority === me) return { type: 'pass', player: me };
  switch (state.phase) {
    case 'mulligan':
      return { type: 'keepHand', player: me };
    case 'main1':
    case 'main2':
      return decideMain(state, me, makeCtx(state, me, style), limitsFor(state));
    case 'declareAttackers': {
      const ctx = makeCtx(state, me, style);
      const lim = limitsFor(state);
      const plan = planAttack(state, ctx, new Budget(lim.attackBudget), lim.attackEvals, lim.verify, lim.crack);
      return { type: 'declareAttackers', player: me, attackers: plan.attackers };
    }
    case 'declareBlockers': {
      const ctx = makeCtx(state, me, style);
      return { type: 'declareBlockers', player: me, blocks: chooseBlocks(state, me, ctx, new Budget(limitsFor(state).blockBudget)) };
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
    const plan = planAttackFromMain(state, ctx, new Budget(lim.attackBudget), lim.attackEvals, lim.verify, lim.crack);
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
