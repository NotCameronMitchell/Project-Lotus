/**
 * Public rules-engine API. AI, run logic and UI import ONLY from here (plus
 * ./types, ./rng, ./db). The engine is pure: functions never mutate their
 * input state; applyAction returns a new state.
 *
 * Implementation is split across files in src/engine/ (duel, combat, resolve,
 * payment, views, clone); every export below keeps its exact name and signature.
 */
import type {
  ApplyOptions,
  CardDef,
  Cost,
  DuelConfig,
  DuelState,
  Element,
  PlayerId,
  PlayerState,
  ShrineInPlay,
  SpiritInPlay,
  TalismanInPlay,
  TargetRef,
  Action,
} from './types';
import * as bud from './bud';
import { getCardDef } from './db';
import * as duel from './duel';
import * as combat from './combat';
import * as payment from './payment';
import * as views from './views';
import type { EnergySummary, SpiritView } from './views';

export * from './types';
export { getCardDef, tryGetCardDef, getRelicDef, getOpponentDef, setGameDb, getGameDb } from './db';
export { EngineError, IllegalActionError } from './errors';
export type { SpiritView, EnergySummary, BudRow, ChoiceView } from './views';
export type { SpurOption } from './bud';

// The Bud (plan 2.2; WP-03): timing, options, stop filters, targets, choices and views.
export {
  assumedAnswer,
  blockStepWakes,
  canCastNow,
  couldAct,
  hasOptions,
  isSick,
  isWindsown,
  REASONS,
  shouldWake,
  spurOptions,
  spurUsable,
  targetLegal,
} from './bud';
export { budView, choiceView, hasSay } from './views';

// Abilities on the Bud (plan 2.2; WP-05): ordering, the skip rule, harm tests and copy keys.
export { aiPassesAtOnce, copyKey, defaultTriggerOrder, harmsLife, harmsSide, orderFree } from './triggers';
// Thickets, the Rake and the Glimpse (plan 1.13, 2.2; WP-05).
export { currentBlockers, defaultRake, glimpseCombat, lethalFor, rakeMatters, rakeOpen, validRake } from './rake';
export type { GlimpseResult } from './rake';
export { blockReason } from './combat';

/** Build a new duel: shuffle, hand smoothing, opening hands, relic setup. Phase is 'mulligan'. */
export function createDuel(config: DuelConfig): DuelState {
  return duel.createDuel(config);
}

/** Returns null if legal, else a short human-readable reason. */
export function validateAction(state: DuelState, action: Action): string | null {
  return duel.validateAction(state, action);
}

/**
 * Apply a legal action and return the new state (throws IllegalActionError otherwise). Sets state.events.
 * `opts` carries the human's stop settings and the assumed passes of AI simulations (plan 2.1, R-A1, R-A5);
 * the engine reads it from WP-03 on.
 */
export function applyAction(state: DuelState, action: Action, opts?: ApplyOptions): DuelState {
  return duel.applyAction(state, action, opts);
}

/**
 * Who is expected to act now (plan R-P1): the player in 'mulligan' (the enemy never
 * mulligans); null when the duel has ended; otherwise the player of the open choice,
 * else the player holding the say (`priority`), else the phase actor: the active player
 * in main/declareAttackers, the defending player in declareBlockers.
 */
export function whoMustAct(state: DuelState): PlayerId | null {
  return duel.whoMustAct(state);
}

/**
 * Enumerate legal actions for `player` right now. Includes one `cast` action per
 * legal target for targeted cards. For declareAttackers/declareBlockers it returns
 * only the "empty" declaration (attack with nothing / block nothing); use
 * canAttack/canBlock to build subsets.
 */
export function getLegalActions(state: DuelState, player: PlayerId): Action[] {
  return duel.getLegalActions(state, player);
}

export function findSpirit(state: DuelState, uid: string): SpiritInPlay | undefined {
  return views.findSpirit(state, uid);
}

export function getSpiritView(state: DuelState, uid: string): SpiritView {
  return views.getSpiritView(state, uid);
}

/** All spirits a player controls, as views, in battlefield order. */
export function getSpiritViews(state: DuelState, player: PlayerId): SpiritView[] {
  return views.getSpiritViews(state, player);
}

/** Can this spirit be declared as an attacker right now (ignores phase)? */
export function canAttack(state: DuelState, uid: string): boolean {
  return combat.canAttack(state, uid);
}

/**
 * Can `blockerUid` legally block `attackerUid` (ignores phase / other assignments)?
 * Phantom attackers can't be blocked; Looming attackers only by spirits whose current
 * power is at least theirs; Drift attackers only by Drift or Canopy spirits.
 */
export function canBlock(state: DuelState, blockerUid: string, attackerUid: string): boolean {
  return combat.canBlock(state, blockerUid, attackerUid);
}

/**
 * Extra (not in the original stub): could `blockerUid` block `attackerUid` if that
 * spirit were attacking? Same rules as canBlock (opposing sides, blocker ready,
 * Drift/Canopy, Phantom, Looming by current power) but does not require an ongoing
 * combat. For AI attack planning.
 */
export function couldBlock(state: DuelState, blockerUid: string, attackerUid: string): boolean {
  return combat.couldBlock(state, blockerUid, attackerUid);
}

/** Energy available now: ready shrines, ready energy talismans and the floating pool (see EnergySummary). */
export function getEnergy(state: DuelState, player: PlayerId): EnergySummary {
  return payment.getEnergy(state, player);
}

/** Whether `player` can pay `cost` (floating pool, ready shrines and energy talismans). */
export function canPayCost(state: DuelState, player: PlayerId, cost: Cost): boolean {
  return payment.canPayCost(state, player, cost);
}

/**
 * How `player` would pay `cost` right now, without changing anything: the pool indexes
 * spent and the shrines/talismans that would be exhausted. Pass the uid of the hand card
 * being cast as `castingUid`. It plans exactly as casting does (plan R-B8): on `player`'s
 * own turn it keeps the rest of the hand castable; on the opponent's turn only the
 * Windsown cards in hand and `player`'s ready Spurs. Null if unpayable.
 */
export function planCostPayment(
  state: DuelState,
  player: PlayerId,
  cost: Cost,
  castingUid?: string,
): { pool: number[]; sources: Array<ShrineInPlay | TalismanInPlay> } | null {
  return payment.planPlayerPayment(state.players[player], cost, bud.lookahead(state, player, castingUid));
}

/**
 * How `player` would pay the energy of the Spur at `index` of the permanent `uid` (plan 2.2),
 * exactly as using it does (R-B8; the Spur itself is left out of the look-ahead). Null if
 * there is no such Spur or it can't be paid.
 */
export function planSpurPayment(
  state: DuelState,
  player: PlayerId,
  uid: string,
  index: number,
): { pool: number[]; sources: Array<ShrineInPlay | TalismanInPlay> } | null {
  const perm = views.findSpirit(state, uid) ?? views.findTalisman(state, uid);
  if (!perm) return null;
  const ab = getCardDef(perm.defId).abilities?.[index];
  if (!ab || ab.kind !== 'spur') return null;
  return payment.planPlayerPayment(state.players[player], ab.cost, bud.lookahead(state, player, undefined, { uid, index }));
}

/**
 * How `player` would pay a Stake of `amount` (plan R-N3 step 5): pool first, then the
 * planner with the R-B8 look-ahead, exactly as `stake{pay: true}` does. Null if unpayable.
 */
export function planStakePayment(
  state: DuelState,
  player: PlayerId,
  amount: number,
): { pool: number[]; sources: Array<ShrineInPlay | TalismanInPlay> } | null {
  return payment.planPoolFirst(state.players[player], amount, bud.lookahead(state, player));
}

/** Extra (v0.2): a player's energy sources (shrines, then energy talismans), ready or not. */
export function getEnergySources(ps: PlayerState): Array<ShrineInPlay | TalismanInPlay> {
  return payment.energySources(ps);
}

/** Extra (v0.2): elements an energy source card produces (shrine elements / talisman `produces`; empty if none). */
export function sourceElements(def: CardDef): readonly Element[] {
  return views.sourceElements(def);
}

/** Extra (v0.2): a talisman on the battlefield by uid. */
export function findTalisman(state: DuelState, uid: string): TalismanInPlay | undefined {
  return views.findTalisman(state, uid);
}

/** Hand card uids `player` could cast now (phase, cost, and for rites a legal target). Excludes shrines. */
export function getCastableCards(state: DuelState, player: PlayerId): string[] {
  return duel.getCastableCards(state, player);
}

/** Hand shrine uids `player` could play now. */
export function getPlayableShrines(state: DuelState, player: PlayerId): string[] {
  return duel.getPlayableShrines(state, player);
}

/** Legal targets for a hand card (empty if the card takes no target). */
export function getValidTargets(state: DuelState, player: PlayerId, cardUid: string): TargetRef[] {
  return duel.getValidTargets(state, player, cardUid);
}

/** True if casting this card requires choosing a target. */
export function needsTarget(def: CardDef): boolean {
  return duel.needsTarget(def);
}
