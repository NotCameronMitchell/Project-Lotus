/**
 * Persistence: localStorage with an in-memory fallback (private browsing,
 * quota errors, tests/Node without localStorage). Loads are defensive:
 * missing, corrupt or old-version data yields a fresh meta / no run.
 */
import { GAME_DB } from '../data';
import { ELEMENTS, KEYWORDS, UNLOCK_IDS } from '../engine/types';
import type {
  CardType,
  DraftState,
  DuelState,
  Element,
  GauntletSlot,
  MetaState,
  RewardState,
  RunState,
  UnlockId,
} from '../engine/types';
import { MAX_THORN, newMeta, normalizeMeta } from './meta';

export const META_KEY = 'lotus.meta.v1';
export const RUN_KEY = 'lotus.run.v1';

const memory = new Map<string, string>();

function storage(): Storage | null {
  try {
    const s = (globalThis as { localStorage?: Storage }).localStorage;
    return s && typeof s.getItem === 'function' ? s : null;
  } catch {
    return null;
  }
}

function readKey(key: string): string | null {
  const s = storage();
  if (s) {
    try {
      const v = s.getItem(key);
      if (v !== null) return v;
    } catch {
      /* fall through to memory */
    }
  }
  return memory.get(key) ?? null;
}

function writeKey(key: string, value: string): void {
  const s = storage();
  if (s) {
    try {
      s.setItem(key, value);
      memory.delete(key);
      return;
    } catch {
      // Quota / security error: make sure a stale stored value can't shadow the memory copy.
      try {
        s.removeItem(key);
      } catch {
        /* ignore */
      }
    }
  }
  memory.set(key, value);
}

function removeKey(key: string): void {
  memory.delete(key);
  const s = storage();
  if (s) {
    try {
      s.removeItem(key);
    } catch {
      /* ignore */
    }
  }
}

function readJson(key: string): unknown {
  const raw = readKey(key);
  if (raw === null) return undefined;
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    return undefined;
  }
}

/**
 * The raw saved text under a key (null if none). The UI compares it with what
 * it last read or wrote to notice saves made by another tab or window.
 */
export function savedText(key: string): string | null {
  return readKey(key);
}

// ---------------------------------------------------------------------------
// Meta
// ---------------------------------------------------------------------------

export function loadMeta(): MetaState {
  return normalizeMeta(readJson(META_KEY)) ?? newMeta();
}

export function saveMeta(meta: MetaState): void {
  try {
    writeKey(META_KEY, JSON.stringify(meta));
  } catch {
    /* never let saving crash the game */
  }
}

// ---------------------------------------------------------------------------
// Run
// ---------------------------------------------------------------------------

const STAGES = ['draft', 'ladder', 'duel', 'reward', 'victory', 'defeat'] as const;
const TIERS = ['normal', 'elite', 'boss'] as const;

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isCount = (v: unknown): v is number => isNum(v) && v >= 0 && Math.floor(v) === v;
const isCardId = (v: unknown): v is string => typeof v === 'string' && GAME_DB.cards[v] !== undefined;
const isDraftable = (v: unknown): boolean => isCardId(v) && !GAME_DB.cards[v].token && !GAME_DB.cards[v].basic;
const isRelicId = (v: unknown): v is string => typeof v === 'string' && GAME_DB.relics[v] !== undefined;
const listOf = (v: unknown, ok: (x: unknown) => boolean): v is string[] => Array.isArray(v) && v.every(ok);

function validSlot(v: unknown): v is GauntletSlot {
  return (
    isObj(v) &&
    typeof v.opponentId === 'string' &&
    GAME_DB.opponents[v.opponentId] !== undefined &&
    (TIERS as readonly unknown[]).includes(v.tier) &&
    typeof v.defeated === 'boolean'
  );
}

function validDraft(v: unknown): v is DraftState {
  return isObj(v) && isCount(v.picksLeft) && isCount(v.totalPicks) && listOf(v.offer, isDraftable);
}

function validReward(v: unknown): v is RewardState {
  return (
    isObj(v) &&
    (v.cardOffer === null || listOf(v.cardOffer, isDraftable)) &&
    (v.relicOffer === null || listOf(v.relicOffer, isRelicId)) &&
    typeof v.canPrune === 'boolean' &&
    isNum(v.petals)
  );
}

/** Petal amounts from a save: never negative or fractional. */
const petalCount = (n: number): number => Math.max(0, Math.floor(n));

const PHASES = ['mulligan', 'main1', 'declareAttackers', 'declareBlockers', 'main2', 'ended'] as const;
const PLAYER_IDS = ['player', 'enemy'] as const;
const isPlayerId = (v: unknown): boolean => (PLAYER_IDS as readonly unknown[]).includes(v);
const isBool = (v: unknown): v is boolean => typeof v === 'boolean';
const isKeyword = (v: unknown): boolean => (KEYWORDS as readonly unknown[]).includes(v);
const isCardType = (v: unknown, type: CardType): boolean => isCardId(v) && GAME_DB.cards[v].type === type;
const isPoolEntry = (v: unknown): boolean => v === 'any' || (ELEMENTS as readonly unknown[]).includes(v);

function validCardInstance(v: unknown): boolean {
  return isObj(v) && typeof v.uid === 'string' && isCardId(v.defId) && isPlayerId(v.owner);
}

function validShrineInPlay(v: unknown): boolean {
  return isObj(v) && typeof v.uid === 'string' && isCardType(v.defId, 'shrine') && isPlayerId(v.owner) && isBool(v.exhausted);
}

function validTalismanInPlay(v: unknown): boolean {
  return isObj(v) && typeof v.uid === 'string' && isCardType(v.defId, 'talisman') && isPlayerId(v.owner) && isBool(v.exhausted);
}

function validSpiritInPlay(v: unknown): boolean {
  return (
    isObj(v) &&
    typeof v.uid === 'string' &&
    isCardType(v.defId, 'spirit') &&
    isPlayerId(v.owner) &&
    isBool(v.exhausted) &&
    isBool(v.arrivedThisTurn) &&
    isNum(v.damage) &&
    isBool(v.venomed) &&
    isNum(v.permPower) &&
    isNum(v.permToughness) &&
    isNum(v.tempPower) &&
    isNum(v.tempToughness) &&
    listOf(v.permKeywords, isKeyword) &&
    listOf(v.tempKeywords, isKeyword) &&
    isBool(v.isToken)
  );
}

function validPlayerState(v: unknown, id: string): boolean {
  return (
    isObj(v) &&
    v.id === id &&
    isNum(v.life) &&
    isNum(v.maxLife) &&
    Array.isArray(v.deck) &&
    v.deck.every(validCardInstance) &&
    Array.isArray(v.hand) &&
    v.hand.every(validCardInstance) &&
    Array.isArray(v.graveyard) &&
    v.graveyard.every(validCardInstance) &&
    Array.isArray(v.shrines) &&
    v.shrines.every(validShrineInPlay) &&
    Array.isArray(v.spirits) &&
    v.spirits.every(validSpiritInPlay) &&
    Array.isArray(v.talismans) &&
    v.talismans.every(validTalismanInPlay) &&
    Array.isArray(v.pool) &&
    v.pool.every(isPoolEntry) &&
    isCount(v.extraTurns) &&
    isBool(v.shrinePlayedThisTurn) &&
    isCount(v.wiltCount) &&
    isCount(v.turnsTaken) &&
    listOf(v.relics, isRelicId) &&
    isBool(v.hasCastSpirit) &&
    isCount(v.mulligans) &&
    isCount(v.freeMulligans)
  );
}

function validCombat(v: unknown): boolean {
  if (v === null) return true;
  if (!isObj(v) || !listOf(v.attackers, (x) => typeof x === 'string') || !isObj(v.blocks)) return false;
  return Object.values(v.blocks).every((x) => typeof x === 'string');
}

/**
 * Save migration for duels saved by v0.1, whose players have no `talismans`,
 * `pool` or `extraTurns`: fill in the defaults (none, empty, 0). Only missing
 * fields are filled; anything present is left for validDuel to check. Returns
 * the input unchanged when it isn't shaped like a duel at all.
 */
export function migrateDuel(v: unknown): unknown {
  if (!isObj(v) || !isObj(v.players)) return v;
  const players: Record<string, unknown> = { ...v.players };
  let changed = false;
  for (const id of PLAYER_IDS) {
    const p = v.players[id];
    if (!isObj(p)) continue;
    if (p.talismans !== undefined && p.pool !== undefined && p.extraTurns !== undefined) continue;
    players[id] = {
      ...p,
      talismans: p.talismans === undefined ? [] : p.talismans,
      pool: p.pool === undefined ? [] : p.pool,
      extraTurns: p.extraTurns === undefined ? 0 : p.extraTurns,
    };
    changed = true;
  }
  return changed ? { ...v, players } : v;
}

/**
 * Deep check of a saved duel: every zone has the right shape, every card id
 * still exists (content can change between versions), and the phase, players
 * and combat are consistent. A duel that fails is not resumed.
 */
export function validDuel(v: unknown): v is DuelState {
  if (!isObj(v) || v.version !== 1 || !isObj(v.players)) return false;
  if (!validPlayerState(v.players.player, 'player') || !validPlayerState(v.players.enemy, 'enemy')) return false;
  if (!isCount(v.turn) || !isPlayerId(v.active) || !isPlayerId(v.first)) return false;
  if (!(PHASES as readonly unknown[]).includes(v.phase)) return false;
  if (!isNum(v.rng) || !isCount(v.nextUid)) return false;
  if (!validCombat(v.combat)) return false;
  if ((v.phase === 'declareAttackers' || v.phase === 'declareBlockers') && v.combat === null) return false;
  if (v.winner !== null && !isPlayerId(v.winner)) return false;
  if ((v.phase === 'ended') !== (v.winner !== null)) return false;
  return true;
}

function sanitizeDuel(d: DuelState): DuelState {
  const log = Array.isArray(d.log) ? d.log.filter((l) => isObj(l) && isNum(l.turn) && typeof l.text === 'string') : [];
  const events = Array.isArray(d.events) ? d.events.filter((e) => isObj(e) && typeof e.type === 'string') : [];
  return { ...d, events, log };
}

/**
 * Validate parsed save data as a RunState. Returns null when anything essential
 * is missing or refers to content that no longer exists.
 */
export function normalizeRun(raw: unknown): RunState | null {
  if (!isObj(raw) || raw.version !== 1) return null;
  if (!isNum(raw.seed) || !isNum(raw.rng)) return null;
  if (!(STAGES as readonly unknown[]).includes(raw.stage)) return null;
  if (!isCount(raw.difficulty) || raw.difficulty > MAX_THORN) return null;
  if (!listOf(raw.deck, isDraftable)) return null;
  if (!isObj(raw.shrines)) return null;
  const shrines = {} as Record<Element, number>;
  for (const e of ELEMENTS) {
    const n = raw.shrines[e] ?? 0;
    if (!isCount(n)) return null;
    shrines[e] = n;
  }
  if (raw.attunement !== 'auto' && raw.attunement !== 'manual') return null;
  if (!listOf(raw.relics, isRelicId)) return null;
  if (!isCount(raw.rebirths) || !isCount(raw.rerolls)) return null;
  if (!Array.isArray(raw.gauntlet) || raw.gauntlet.length !== 8 || !raw.gauntlet.every(validSlot)) return null;
  if (!isCount(raw.position) || raw.position >= raw.gauntlet.length) return null;
  if (raw.draft !== null && raw.draft !== undefined && !validDraft(raw.draft)) return null;
  if (raw.reward !== null && raw.reward !== undefined && !validReward(raw.reward)) return null;
  if (!isNum(raw.petalsEarned) || !isCount(raw.duelsWon)) return null;

  const draft = (raw.draft ?? null) as DraftState | null;
  const rawReward = (raw.reward ?? null) as RewardState | null;
  const reward = rawReward ? { ...rawReward, petals: petalCount(rawReward.petals) } : null;
  let stage = raw.stage as RunState['stage'];
  const savedDuel = migrateDuel(raw.duel);
  let duel = validDuel(savedDuel) ? sanitizeDuel(savedDuel) : null;
  if (stage === 'draft' && (!draft || draft.offer.length === 0)) return null;
  if (stage === 'reward' && !reward) return null;
  // A duel that can't be resumed is restarted from the ladder (same opponent).
  if (stage === 'duel' && !duel) stage = 'ladder';
  if (stage !== 'duel') duel = null;

  const newUnlocks: UnlockId[] = [];
  if (Array.isArray(raw.newUnlocks)) {
    for (const u of raw.newUnlocks) {
      if ((UNLOCK_IDS as readonly unknown[]).includes(u) && !newUnlocks.includes(u as UnlockId)) newUnlocks.push(u as UnlockId);
    }
  }

  return {
    version: 1,
    seed: raw.seed >>> 0,
    rng: raw.rng >>> 0,
    stage,
    difficulty: raw.difficulty,
    deck: [...raw.deck],
    shrines,
    attunement: raw.attunement,
    relics: [...raw.relics],
    rebirths: raw.rebirths,
    rerolls: raw.rerolls,
    gauntlet: (raw.gauntlet as GauntletSlot[]).map((s) => ({ opponentId: s.opponentId, tier: s.tier, defeated: s.defeated })),
    position: raw.position,
    draft,
    reward,
    duel,
    petalsEarned: petalCount(raw.petalsEarned),
    duelsWon: raw.duelsWon,
    newUnlocks,
  };
}

export function loadRun(): RunState | null {
  return normalizeRun(readJson(RUN_KEY));
}

/** Pass null to clear the saved run. */
export function saveRun(run: RunState | null): void {
  try {
    if (run === null) removeKey(RUN_KEY);
    else writeKey(RUN_KEY, JSON.stringify(run));
  } catch {
    /* never let saving crash the game */
  }
}
