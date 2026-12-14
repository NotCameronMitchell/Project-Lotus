/**
 * Game content: cards (incl. tokens & shrines), relics, opponents, and the
 * rules-text generator. Registers the database with the engine.
 */
import { setGameDb } from '../engine/db';
import type { GameDb } from '../engine/types';
import { CARDS } from './cards';
import { RELICS } from './relics';
import { OPPONENTS } from './opponents';

export {
  CARDS,
  BASIC_SHRINE_IDS,
  DUAL_SHRINE_IDS,
  TOKEN_IDS,
  CARD_SET_ORDER,
  CARD_SET_NAME,
  cardSetOf,
  type CardSetId,
} from './cards';
export { RELICS } from './relics';
export { OPPONENTS } from './opponents';
export {
  describeCard,
  describeEffect,
  formatCost,
  cardTypeLine,
  describeEffects,
  describeAbility,
  describeTarget,
  RARITY_LABEL,
  CARD_TYPE_LABEL,
  SPEED_LABEL,
  budNoun,
  spurLabel,
  cardTypeLabel,
  orderedKeywords,
  speedOf,
} from './text';
export { riteSpeed, effectsSpeed, isWindsownCard } from './speed';

const byId = <T extends { id: string }>(items: T[]): Record<string, T> =>
  Object.fromEntries(items.map((i) => [i.id, i]));

export const GAME_DB: GameDb = {
  cards: byId(CARDS),
  relics: byId(RELICS),
  opponents: byId(OPPONENTS),
};

/** Call once at startup (and in tests that use real content). */
export function initGameDb(): void {
  setGameDb(GAME_DB);
}
