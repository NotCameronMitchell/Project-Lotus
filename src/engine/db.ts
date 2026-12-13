import type { CardDef, GameDb, OpponentDef, RelicDef } from './types';

/**
 * The game database (cards, relics, opponents) is registered once at startup
 * (see src/data/index.ts `initGameDb`). Engine tests register their own fixtures.
 */
let db: GameDb | null = null;
/** db.cards, cached: getCardDef is the hottest function in the engine (AI look-ahead). */
let cards: Record<string, CardDef> | null = null;

export function setGameDb(next: GameDb): void {
  db = next;
  cards = next.cards;
}

export function getGameDb(): GameDb {
  if (!db) throw new Error('Game database not registered: call setGameDb()/initGameDb() first');
  return db;
}

export function getCardDef(id: string): CardDef {
  const def = cards !== null ? cards[id] : getGameDb().cards[id];
  if (!def) throw new Error(`Unknown card id: ${id}`);
  return def;
}

export function tryGetCardDef(id: string): CardDef | undefined {
  return getGameDb().cards[id];
}

export function getRelicDef(id: string): RelicDef {
  const def = getGameDb().relics[id];
  if (!def) throw new Error(`Unknown relic id: ${id}`);
  return def;
}

export function getOpponentDef(id: string): OpponentDef {
  const def = getGameDb().opponents[id];
  if (!def) throw new Error(`Unknown opponent id: ${id}`);
  return def;
}
