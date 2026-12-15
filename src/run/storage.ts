/**
 * Persistence: localStorage with an in-memory fallback (private browsing,
 * quota errors, tests/Node without localStorage). Loads are defensive:
 * missing, corrupt or old-version data yields a fresh meta / no run.
 */
import { GAME_DB } from '../data';
import { ELEMENTS, KEYWORD_INFO, KEYWORDS, MAX_BUD, MAX_TRIGGERS_PER_TURN, RESUME_PHASE, UNLOCK_IDS, WINDOW_PHASES } from '../engine/types';
import type {
  CardType,
  DraftState,
  DuelState,
  Element,
  GauntletSlot,
  Keyword,
  MetaState,
  Phase,
  PlayerId,
  ResumeStep,
  RewardState,
  RunState,
  TriggerKind,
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

const PHASES: readonly Phase[] = [
  'mulligan', 'main1', 'rustle', 'declareAttackers', 'declareBlockers', 'brink', 'main2', 'dusk', 'ended',
];
/** combat !== null exactly in these phases (plan R-T3). */
const COMBAT_PHASES: readonly Phase[] = ['rustle', 'declareAttackers', 'declareBlockers', 'brink'];
const TRIGGER_KIND_SET: Record<TriggerKind, true> = {
  arrive: true, fall: true, strike: true, attack: true, dawn: true, riteCast: true, allyArrive: true, allyFall: true,
};
const TRIGGER_KINDS = Object.keys(TRIGGER_KIND_SET) as TriggerKind[];
const isTriggerKind = (v: unknown): v is TriggerKind => (TRIGGER_KINDS as readonly unknown[]).includes(v);
/** The keyword abilities that bud (plan R-G5): builtin -> its trigger kind. */
const BUILTIN_ON = { kindle: 'riteCast', perennial: 'fall', thorns: 'prick' } as const;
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

const isStr = (v: unknown): v is string => typeof v === 'string';
const isInt = (v: unknown): v is number => isNum(v) && Math.floor(v) === v;

function validRakeSplit(v: unknown): boolean {
  return isObj(v) && isObj(v.blockers) && Object.values(v.blockers).every(isCount) && isCount(v.toPlayer);
}

function validCombat(v: unknown): boolean {
  if (v === null) return true;
  if (!isObj(v) || !listOf(v.attackers, isStr) || !isObj(v.blocks)) return false;
  if (!Object.values(v.blocks).every(isStr)) return false;
  // v0.3 (plan 2.1): blocked attackers, manual Rake splits and the two-step damage list.
  if (!listOf(v.blocked, isStr) || !isObj(v.rake) || !Object.values(v.rake).every(validRakeSplit)) return false;
  return v.second === null || listOf(v.second, isStr);
}

/**
 * Save migration for older duels. Returns the input unchanged when it isn't
 * shaped like a duel at all, and leaves version 2 duels alone.
 *
 * - v0.1 players have no `talismans`, `pool` or `extraTurns`: the defaults
 *   (none, empty, 0) are filled in. Only missing fields are filled; anything
 *   present is left for validDuel to check.
 * - v0.2 duels are version 1 (plan 2.4): they become version 2 with an empty
 *   Bud, nobody holding the say, no open choice, no trigger-only say and a
 *   fresh per-turn ability count; combat gains `blocked` (the attackers with
 *   any blocker), an empty `rake` and no two-step damage list. v0.2 had no
 *   windows and resolved every trigger inside the action that caused it, so a
 *   saved v1 duel is always quiet and the migrated state is valid. Its log
 *   lines take the renamed keywords' names (`v02LogText`), so a resumed duel
 *   shows no retired name ("gains Twofold" reads "gains Shears", a
 *   "(Thorns)." prick line becomes "(Nettle)." and keeps its log icon, and
 *   "You take a mulligan and draw 6 cards." reads "You replant and draw 6 cards.").
 */
export function migrateDuel(v: unknown): unknown {
  if (!isObj(v) || !isObj(v.players)) return v;
  let out: Record<string, unknown> = v;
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
  if (changed) out = { ...out, players };
  if (out.version === 1) {
    out = {
      ...out,
      version: 2,
      combat: migrateCombat(out.combat),
      log: migrateLog(out.log),
      bud: [],
      priority: null,
      passedBy: null,
      lastAdd: null,
      freshEnemyBud: false,
      lastUnfurled: null,
      choices: [],
      resume: null,
      turnTriggers: 0,
    };
  }
  return out;
}

/**
 * v0.2's display names of the six renamed keywords (plan 0b), by keyword id.
 * No v0.2 card name (log lines name spirits by card name) contains one of
 * these words, so only keyword mentions match.
 */
const V02_KEYWORD_NAMES: Record<string, Keyword> = {
  Twofold: 'twinstrike',
  Daunting: 'dread',
  Quickstrike: 'quickstrike',
  Vigil: 'vigil',
  Lifebond: 'lifebond',
  Thorns: 'thorns',
};
const V02_KEYWORD_RE = new RegExp(`\\b(${Object.keys(V02_KEYWORD_NAMES).join('|')})\\b`, 'g');

/** v0.2's opening-hand line; the meta label Mulligan is Replant in v0.3 (plan 0b). */
const V02_MULLIGAN_RE = /^You take a mulligan and draw (\d+) cards\.$/;

/** A v0.2 log line with each retired keyword name replaced by the keyword's current name. */
function v02LogText(text: string): string {
  return text.replace(V02_KEYWORD_RE, (old) => KEYWORD_INFO[V02_KEYWORD_NAMES[old]].name).replace(V02_MULLIGAN_RE, 'You replant and draw $1 cards.');
}

/** A v1 log with the renamed keywords' current names; anything malformed is left for validDuel. */
function migrateLog(log: unknown): unknown {
  if (!Array.isArray(log)) return log;
  return log.map((e) => (isObj(e) && isStr(e.text) ? { ...e, text: v02LogText(e.text) } : e));
}

/** A v1 combat gains the v2 fields; anything malformed is left for validDuel. */
function migrateCombat(c: unknown): unknown {
  if (!isObj(c) || !Array.isArray(c.attackers) || !isObj(c.blocks)) return c;
  const blockedAttackers = new Set(Object.values(c.blocks));
  return { ...c, blocked: c.attackers.filter((a) => blockedAttackers.has(a)), rake: {}, second: null };
}

const opponentId = (p: PlayerId): PlayerId => (p === 'player' ? 'enemy' : 'player');

function validTargetRef(v: unknown): boolean {
  if (!isObj(v)) return false;
  if (v.kind === 'player') return isPlayerId(v.player);
  if (v.kind === 'spirit') return isStr(v.uid);
  if (v.kind === 'bud') return isStr(v.id);
  return false;
}

/** The trigger abilities a card prints for `on`. */
function printedTriggers(defId: string, on: TriggerKind) {
  return (GAME_DB.cards[defId].abilities ?? []).filter((a) => a.kind === 'trigger' && a.on === on);
}

/** Does the spirit `uid` (in play) carry `kw`, printed or granted? */
function inPlayKeyword(players: Record<string, unknown>, uid: string, kw: Keyword): boolean {
  for (const id of PLAYER_IDS) {
    const p = players[id] as DuelState['players']['player'];
    const s = p.spirits.find((x) => x.uid === uid);
    if (s && (s.permKeywords.includes(kw) || s.tempKeywords.includes(kw))) return true;
  }
  return false;
}

/** Keywords some card can grant (a `grantKeyword` effect anywhere in the card table), cached per table. */
const grantableCache = new WeakMap<object, Set<Keyword>>();
function grantable(kw: Keyword): boolean {
  let set = grantableCache.get(GAME_DB.cards);
  if (!set) {
    set = new Set<Keyword>();
    for (const def of Object.values(GAME_DB.cards)) {
      const lists = [def.effects ?? [], ...(def.abilities ?? []).map((a) => ('effects' in a ? a.effects : []))];
      for (const list of lists) for (const e of list) if (e.kind === 'grantKeyword') set.add(e.keyword);
    }
    grantableCache.set(GAME_DB.cards, set);
  }
  return set.has(kw);
}

/**
 * One Bud item's shape (plan 2.1/2.4): every card id exists; a Spur names a
 * Spur its card prints; an ability names a known trigger kind (or a builtin)
 * that its source card has. A keyword ability (Riteflare, Perennial, a Nettle
 * prick) needs its keyword printed on the card, on the spirit in play, or
 * grantable by some card: a granted keyword is gone once its spirit fell
 * (Perennial) or left, while its ability still buds (R-G10).
 */
function validBudItem(v: unknown, players: Record<string, unknown>): boolean {
  if (!isObj(v) || !isStr(v.id) || !isStr(v.batch) || !isPlayerId(v.controller) || !isObj(v.source)) return false;
  if (v.target !== undefined && !validTargetRef(v.target)) return false;
  if (v.offeringPaid !== undefined && !listOf(v.offeringPaid, isStr)) return false;
  const src = v.source;
  if (src.kind === 'card') {
    return validCardInstance(src.card) && GAME_DB.cards[(src.card as { defId: string }).defId].type !== 'shrine';
  }
  if (src.kind === 'spur') {
    if (!isStr(src.uid) || !isCardId(src.defId) || !isCount(src.index)) return false;
    return GAME_DB.cards[src.defId].abilities?.[src.index]?.kind === 'spur';
  }
  if (src.kind !== 'trigger' || !isStr(src.uid) || !isCardId(src.defId)) return false;
  if (src.builtin === undefined) {
    if (src.prick !== undefined || !isTriggerKind(src.on)) return false;
    return printedTriggers(src.defId, src.on).length > 0;
  }
  if (src.builtin !== 'kindle' && src.builtin !== 'perennial' && src.builtin !== 'thorns') return false;
  if (src.on !== BUILTIN_ON[src.builtin]) return false;
  // A Nettle prick carries its prick record (R-K4, R-G10); nothing else does.
  if (src.builtin === 'thorns') {
    const pr = src.prick;
    if (!isObj(pr) || !isStr(pr.hit) || !isBool(pr.venom) || !isBool(pr.heartsap)) return false;
  } else if (src.prick !== undefined) return false;
  const kw: Keyword = src.builtin;
  return (GAME_DB.cards[src.defId].keywords ?? []).includes(kw) || inPlayKeyword(players, src.uid, kw) || grantable(kw);
}

/** An ability item whose printed ability aims (R-G9): it must carry a target unless its `aim` choice is open. */
function needsTarget(item: DuelState['bud'][number]): boolean {
  const src = item.source;
  if (src.kind !== 'trigger' || src.builtin !== undefined || src.on === 'prick') return false;
  return printedTriggers(src.defId, src.on).some(
    (a) => a.kind === 'trigger' && a.effects.some((e) => (e as { to?: unknown }).to === 'target'),
  );
}

/** One open choice (plan R-P10, 2.4), against the Bud and the Fallen piles. */
function validChoice(c: unknown, d: DuelState): boolean {
  if (!isObj(c) || !isPlayerId(c.player)) return false;
  const player = c.player as PlayerId;
  const indexOf = (id: unknown) => d.bud.findIndex((b) => b.id === id);
  if (c.kind === 'order') {
    // One contiguous run of the player's ability items, all of one batch.
    if (!listOf(c.ids, isStr) || c.ids.length === 0 || new Set(c.ids).size !== c.ids.length) return false;
    const idx = c.ids.map(indexOf);
    if (idx.some((i) => i < 0)) return false;
    const items = idx.map((i) => d.bud[i]);
    if (!items.every((b) => b.source.kind === 'trigger' && b.controller === player && b.batch === items[0].batch)) return false;
    const sorted = [...idx].sort((a, b) => a - b);
    return sorted.every((i, k) => i === sorted[0] + k);
  }
  if (c.kind === 'aim') {
    // An unaimed ability of its player, with its legal targets.
    const i = indexOf(c.id);
    if (i < 0 || !Array.isArray(c.targets) || c.targets.length === 0 || !c.targets.every(validTargetRef)) return false;
    const b = d.bud[i];
    return b.source.kind === 'trigger' && b.controller === player && b.target === undefined;
  }
  if (c.kind === 'stake') {
    // The staked item is the player's; the Nip card is already in `by`'s Fallen pile (R-N3).
    const i = indexOf(c.id);
    if (i < 0 || d.bud[i].controller !== player) return false;
    if (!isInt(c.amount) || c.amount < 1 || !isPlayerId(c.by) || !isStr(c.nipUid) || !isCardId(c.nipDefId)) return false;
    return d.players[c.by as PlayerId].graveyard.some((g) => g.uid === c.nipUid && g.defId === c.nipDefId);
  }
  return false;
}

/**
 * The v0.3 fields (plan 2.4): the Bud, who holds the say, open choices, the
 * trigger-only say and the per-turn ability count. Players are already checked.
 */
function validBudState(v: Record<string, unknown>): boolean {
  if (!Array.isArray(v.bud) || !Array.isArray(v.choices)) return false;
  if (!v.bud.every((b) => validBudItem(b, v.players as Record<string, unknown>))) return false;
  const d = v as unknown as DuelState;
  const bud = d.bud;
  if (new Set(bud.map((b) => b.id)).size !== bud.length) return false;
  if (bud.filter((b) => b.source.kind !== 'trigger').length > MAX_BUD) return false;
  // Items sharing a batch are contiguous (the batch's first item may already have unfurled).
  const seen = new Set<string>();
  for (let i = 0; i < bud.length; i++) {
    if (i > 0 && bud[i].batch === bud[i - 1].batch) continue;
    if (seen.has(bud[i].batch)) return false;
    seen.add(bud[i].batch);
  }
  if (!d.choices.every((c) => validChoice(c, d))) return false;
  const choiceOpen = d.choices.length > 0;
  // An ability that needs a target is unaimed only while its aim choice is open (R-G9).
  const aiming = new Set(d.choices.map((c) => (c.kind === 'aim' ? c.id : '')));
  if (bud.some((b) => b.target === undefined && needsTarget(b) && !aiming.has(b.id))) return false;

  for (const k of ['priority', 'passedBy', 'lastAdd'] as const) if (d[k] !== null && !isPlayerId(d[k])) return false;
  if (!isBool(v.freshEnemyBud) || (v.lastUnfurled !== null && !isStr(v.lastUnfurled))) return false;
  if (!isInt(v.turnTriggers) || v.turnTriggers < 0 || v.turnTriggers > MAX_TRIGGERS_PER_TURN) return false;

  const inWindow = (WINDOW_PHASES as readonly Phase[]).includes(d.phase);
  const busy = bud.length > 0 || choiceOpen;
  // Nothing buds before the mulligan is kept or after the duel ends (R-B7).
  if ((d.phase === 'mulligan' || d.phase === 'ended') && (busy || d.priority !== null || d.passedBy !== null)) return false;
  // The say is held only in windows, with a non-empty Bud, or while a choice is open (R-P1).
  if (d.priority !== null && !inWindow && !busy) return false;
  if (!choiceOpen) {
    // A window or a non-empty Bud always has someone holding the say; the last passer is the other player (R-P3, R-P4).
    if ((inWindow || bud.length > 0) && d.priority === null) return false;
    if (d.passedBy !== null && (d.priority === null || d.passedBy !== opponentId(d.priority))) return false;
  }
  // A trigger-only say needs something budding, in the phase R-P11 pairs it with.
  if (d.resume !== null) {
    if (!(Object.keys(RESUME_PHASE) as unknown[]).includes(d.resume) || !busy) return false;
    if (RESUME_PHASE[d.resume as ResumeStep] !== d.phase) return false;
  }
  return true;
}

/**
 * Deep check of a saved duel: every zone has the right shape, every card id
 * still exists (content can change between versions), and the phase, players,
 * combat, Bud, say and choices are consistent (plan 2.4). A duel that fails is
 * not resumed.
 */
export function validDuel(v: unknown): v is DuelState {
  if (!isObj(v) || v.version !== 2 || !isObj(v.players)) return false;
  if (!validPlayerState(v.players.player, 'player') || !validPlayerState(v.players.enemy, 'enemy')) return false;
  if (!isCount(v.turn) || !isPlayerId(v.active) || !isPlayerId(v.first)) return false;
  if (!PHASES.includes(v.phase as Phase)) return false;
  if (!isNum(v.rng) || !isCount(v.nextUid)) return false;
  if (!validCombat(v.combat)) return false;
  if (COMBAT_PHASES.includes(v.phase as Phase) !== (v.combat !== null)) return false;
  if (v.winner !== null && !isPlayerId(v.winner)) return false;
  if ((v.phase === 'ended') !== (v.winner !== null)) return false;
  return validBudState(v);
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
