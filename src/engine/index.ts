/**
 * Public rules-engine API. AI, run logic and UI import ONLY from here (plus
 * ./types, ./rng, ./db). The engine is pure: functions never mutate their
 * input state; applyAction returns a new state.
 *
 * Implementation may be split across files in src/engine/ but every export
 * below must keep its exact name and signature.
 */
import type {
  Action,
  CardDef,
  Cost,
  DuelConfig,
  DuelState,
  Element,
  Keyword,
  PlayerId,
  SpiritInPlay,
  TargetRef,
} from './types';

export * from './types';
export { getCardDef, tryGetCardDef, getRelicDef, getOpponentDef, setGameDb, getGameDb } from './db';

export class IllegalActionError extends Error {}

/** Computed (current) view of a spirit on the battlefield, including anthems, relics and buffs. */
export interface SpiritView {
  uid: string;
  defId: string;
  def: CardDef;
  owner: PlayerId;
  power: number;
  toughness: number;
  damage: number;
  keywords: Keyword[];
  exhausted: boolean;
  arrivedThisTurn: boolean;
  isToken: boolean;
}

/** Untapped energy available to a player: count of ready shrines per element (dual shrines counted in `flexible`). */
export interface EnergySummary {
  byElement: Record<Element, number>;
  /** Ready shrines producing more than one element (counted once here, not in byElement). */
  flexible: number;
  total: number;
}

const NI = (): never => {
  throw new Error('not implemented');
};

/** Build a new duel: shuffle, hand smoothing, opening hands, relic setup. Phase is 'mulligan'. */
export function createDuel(_config: DuelConfig): DuelState {
  return NI();
}

/** Returns null if legal, else a short human-readable reason. */
export function validateAction(_state: DuelState, _action: Action): string | null {
  return NI();
}

/** Apply a legal action and return the new state (throws IllegalActionError otherwise). Sets state.events. */
export function applyAction(_state: DuelState, _action: Action): DuelState {
  return NI();
}

/**
 * Who is expected to act now: the active player in mulligan/main/declareAttackers,
 * the defending player in declareBlockers, null when the duel has ended.
 * (In 'mulligan', the player acts; the enemy never mulligans.)
 */
export function whoMustAct(_state: DuelState): PlayerId | null {
  return NI();
}

/**
 * Enumerate legal actions for `player` right now. Includes one `cast` action per
 * legal target for targeted cards. For declareAttackers/declareBlockers it returns
 * only the "empty" declaration (attack with nothing / block nothing); use
 * canAttack/canBlock to build subsets.
 */
export function getLegalActions(_state: DuelState, _player: PlayerId): Action[] {
  return NI();
}

export function findSpirit(_state: DuelState, _uid: string): SpiritInPlay | undefined {
  return NI();
}

export function getSpiritView(_state: DuelState, _uid: string): SpiritView {
  return NI();
}

/** All spirits a player controls, as views, in battlefield order. */
export function getSpiritViews(_state: DuelState, _player: PlayerId): SpiritView[] {
  return NI();
}

/** Can this spirit be declared as an attacker right now (ignores phase)? */
export function canAttack(_state: DuelState, _uid: string): boolean {
  return NI();
}

/** Can `blockerUid` legally block `attackerUid` (ignores phase / other assignments)? */
export function canBlock(_state: DuelState, _blockerUid: string, _attackerUid: string): boolean {
  return NI();
}

export function getEnergy(_state: DuelState, _player: PlayerId): EnergySummary {
  return NI();
}

/** Whether `player` can pay `cost` with ready shrines. */
export function canPayCost(_state: DuelState, _player: PlayerId, _cost: Cost): boolean {
  return NI();
}

/** Hand card uids `player` could cast now (phase, cost, and for rites a legal target). Excludes shrines. */
export function getCastableCards(_state: DuelState, _player: PlayerId): string[] {
  return NI();
}

/** Hand shrine uids `player` could play now. */
export function getPlayableShrines(_state: DuelState, _player: PlayerId): string[] {
  return NI();
}

/** Legal targets for a hand card (empty if the card takes no target). */
export function getValidTargets(_state: DuelState, _player: PlayerId, _cardUid: string): TargetRef[] {
  return NI();
}

/** True if casting this card requires choosing a target. */
export function needsTarget(_def: CardDef): boolean {
  return NI();
}
