/**
 * Public rules-engine API. AI, run logic and UI import ONLY from here (plus
 * ./types, ./rng, ./db). The engine is pure: functions never mutate their
 * input state; applyAction returns a new state.
 *
 * Implementation is split across files in src/engine/ (duel, combat, resolve,
 * payment, views, clone); every export below keeps its exact name and signature.
 */
import type { CardDef, Cost, DuelConfig, DuelState, PlayerId, SpiritInPlay, TargetRef, Action } from './types';
import * as duel from './duel';
import * as combat from './combat';
import * as payment from './payment';
import * as views from './views';
import type { EnergySummary, SpiritView } from './views';

export * from './types';
export { getCardDef, tryGetCardDef, getRelicDef, getOpponentDef, setGameDb, getGameDb } from './db';
export { IllegalActionError } from './errors';
export type { SpiritView, EnergySummary } from './views';

/** Build a new duel: shuffle, hand smoothing, opening hands, relic setup. Phase is 'mulligan'. */
export function createDuel(config: DuelConfig): DuelState {
  return duel.createDuel(config);
}

/** Returns null if legal, else a short human-readable reason. */
export function validateAction(state: DuelState, action: Action): string | null {
  return duel.validateAction(state, action);
}

/** Apply a legal action and return the new state (throws IllegalActionError otherwise). Sets state.events. */
export function applyAction(state: DuelState, action: Action): DuelState {
  return duel.applyAction(state, action);
}

/**
 * Who is expected to act now: the active player in mulligan/main/declareAttackers,
 * the defending player in declareBlockers, null when the duel has ended.
 * (In 'mulligan', the player acts; the enemy never mulligans.)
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

/** Can `blockerUid` legally block `attackerUid` (ignores phase / other assignments)? */
export function canBlock(state: DuelState, blockerUid: string, attackerUid: string): boolean {
  return combat.canBlock(state, blockerUid, attackerUid);
}

/**
 * Extra (not in the original stub): could `blockerUid` block `attackerUid` if that
 * spirit were attacking? Same rules as canBlock (opposing sides, blocker ready,
 * Drift/Canopy) but does not require an ongoing combat. For AI attack planning.
 */
export function couldBlock(state: DuelState, blockerUid: string, attackerUid: string): boolean {
  return combat.couldBlock(state, blockerUid, attackerUid);
}

export function getEnergy(state: DuelState, player: PlayerId): EnergySummary {
  return payment.getEnergy(state, player);
}

/** Whether `player` can pay `cost` with ready shrines. */
export function canPayCost(state: DuelState, player: PlayerId, cost: Cost): boolean {
  return payment.canPayCost(state, player, cost);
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
