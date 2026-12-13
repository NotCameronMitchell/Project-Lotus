/**
 * Shared contract for Project Lotus. Every module (engine, data, ai, run, ui)
 * builds against these types. See docs/DESIGN.md for the rules they encode.
 *
 * Change this file only deliberately: other modules depend on every name here.
 */

// ---------------------------------------------------------------------------
// Elements & basics
// ---------------------------------------------------------------------------

export const ELEMENTS = ['bloom', 'tide', 'shade', 'ember', 'stone'] as const;
export type Element = (typeof ELEMENTS)[number];

/** Allied (neighbouring) element pairs on the wheel Bloom→Tide→Shade→Ember→Stone→Bloom. */
export const ALLIED_PAIRS: ReadonlyArray<readonly [Element, Element]> = [
  ['bloom', 'tide'],
  ['tide', 'shade'],
  ['shade', 'ember'],
  ['ember', 'stone'],
  ['stone', 'bloom'],
];

export const ELEMENT_INFO: Record<Element, { name: string; glyph: string; colors: [string, string] }> = {
  bloom: { name: 'Bloom', glyph: '🌸', colors: ['#f48fb1', '#66bb6a'] },
  tide: { name: 'Tide', glyph: '🌊', colors: ['#4dd0e1', '#1e88e5'] },
  shade: { name: 'Shade', glyph: '🌑', colors: ['#9575cd', '#311b4f'] },
  ember: { name: 'Ember', glyph: '🔥', colors: ['#ffb74d', '#e53935'] },
  stone: { name: 'Stone', glyph: '🪨', colors: ['#d7ccc8', '#607d8b'] },
};

export type PlayerId = 'player' | 'enemy';
export const opponentOf = (p: PlayerId): PlayerId => (p === 'player' ? 'enemy' : 'player');

/** 'mythic' is the top tier: game-warping cards, very rare in offers, at most 1 copy per deck. */
export type Rarity = 'common' | 'uncommon' | 'rare' | 'mythic';

export const KEYWORDS = [
  'swift',
  'drift',
  'canopy',
  'rooted',
  'overgrow',
  'venom',
  'lifebond',
  'vigil',
  'quickstrike',
  'ward',
  'twinstrike',
  'everlasting',
  'phantom',
  'dread',
  'thorns',
  'kindle',
  'perennial',
] as const;
export type Keyword = (typeof KEYWORDS)[number];

/**
 * Player-facing keyword names and rules. The ids (keys) are internal and saved in
 * duel state; the names are what players read. Names must stay original: no
 * keyword, mechanic or card name of another card game (see data.test.ts).
 */
export const KEYWORD_INFO: Record<Keyword, { name: string; glyph: string; text: string }> = {
  swift: { name: 'Swift', glyph: '⚡', text: 'Can attack the turn it arrives.' },
  drift: { name: 'Drift', glyph: '🪶', text: 'Can only be blocked by spirits with Drift or Canopy.' },
  canopy: { name: 'Canopy', glyph: '🌳', text: 'Can block spirits with Drift.' },
  rooted: { name: 'Rooted', glyph: '⚓', text: "Can't attack." },
  overgrow: { name: 'Overgrow', glyph: '🌿', text: 'Excess combat damage to its blocker hits the defending player.' },
  venom: { name: 'Blightsting', glyph: '☠️', text: 'Any damage it deals to a spirit destroys that spirit.' },
  lifebond: { name: 'Lifebond', glyph: '💗', text: 'Damage it deals also heals its controller by that much.' },
  vigil: { name: 'Vigil', glyph: '👁️', text: "Attacking doesn't exhaust it." },
  quickstrike: {
    name: 'Quickstrike',
    glyph: '🗡️',
    text: 'Deals combat damage before spirits without Quickstrike.',
  },
  ward: { name: 'Veiled', glyph: '🛡️', text: "Can't be the target of your opponent's rites or abilities." },
  twinstrike: {
    name: 'Twofold',
    glyph: '⚔️',
    text: 'Deals combat damage twice: first with Quickstrike spirits, then again at the normal time.',
  },
  everlasting: {
    name: 'Everlasting',
    glyph: '♾️',
    text: "Can't be destroyed by damage, Blightsting or destroy effects.",
  },
  phantom: { name: 'Phantom', glyph: '👻', text: "Can't be blocked." },
  dread: { name: 'Daunting', glyph: '😱', text: "Can't be blocked by spirits with less power." },
  thorns: {
    name: 'Thorns',
    glyph: '🌵',
    text: 'Whenever a spirit deals combat damage to this, this deals 1 damage to that spirit.',
  },
  kindle: { name: 'Riteflare', glyph: '🕯️', text: 'After each rite you cast resolves, this gets +1/+1 this turn.' },
  perennial: { name: 'Perennial', glyph: '🔁', text: "When this falls, return it to its owner's hand." },
};

// ---------------------------------------------------------------------------
// Costs, targets, effects
// ---------------------------------------------------------------------------

/** generic energy of any element + one pip per required element energy. */
export interface Cost {
  generic: number;
  pips: Element[];
}

export interface TargetSpec {
  /** Whose things may be targeted, relative to the card's controller. */
  side: 'enemy' | 'friendly' | 'any';
  /** What may be targeted. */
  kinds: Array<'spirit' | 'player'>;
  /** Spirit targets only: current power must be <= this. */
  maxPower?: number;
  /** Spirit targets only: must currently be exhausted. */
  exhaustedOnly?: boolean;
}

export type TargetRef = { kind: 'player'; player: PlayerId } | { kind: 'spirit'; uid: string };

/**
 * Who an effect applies to. Relative to the effect's controller ("you").
 * - target: the card's chosen target (requires the card to have a `target` spec)
 * - self: the spirit that owns the ability (triggers/statics only)
 * - you / opponent: players
 * - the rest: groups of spirits on the battlefield at resolution time
 */
export type Selector =
  | 'target'
  | 'self'
  | 'you'
  | 'opponent'
  | 'allFriendlySpirits'
  | 'otherFriendlySpirits'
  | 'allEnemySpirits'
  | 'allSpirits'
  | 'randomEnemySpirit';

export type Duration = 'turn' | 'permanent';

export type Effect =
  /** Damage to players or spirits. */
  | { kind: 'damage'; amount: number; to: Selector }
  /** Players gain life; spirits have that much damage removed. */
  | { kind: 'heal'; amount: number; to: Selector }
  /** You draw cards. */
  | { kind: 'draw'; amount: number }
  /** Your opponent discards cards at random. */
  | { kind: 'discard'; amount: number }
  /** +power/+toughness (negative allowed). */
  | { kind: 'buff'; power: number; toughness: number; to: Selector; duration: Duration }
  | { kind: 'grantKeyword'; keyword: Keyword; to: Selector; duration: Duration }
  | { kind: 'destroy'; to: Selector }
  /** Return spirit(s) to their owner's hand (tokens vanish). */
  | { kind: 'bounce'; to: Selector }
  | { kind: 'exhaust'; to: Selector }
  /** Create `count` copies of a token spirit (card def id with token: true) under your control. */
  | { kind: 'summon'; token: string; count: number }
  /** Opponent loses `amount` life and you gain `amount`. */
  | { kind: 'drain'; amount: number }
  /** You lose life (a cost-like drawback, not damage). */
  | { kind: 'loseLife'; amount: number }
  /** Put a shrine card from your deck onto the battlefield (exhausted unless stated). */
  | { kind: 'rampShrine'; exhausted: boolean }
  /** Return a random spirit card from your Fallen pile (graveyard) to your hand. */
  | { kind: 'recall' }
  /**
   * Add `amount` energy to your pool. It lasts until the end of the turn and is
   * normally spent before shrines (auto-pay keeps it when that keeps another hand
   * card castable). Omit `element` for energy of any element (pays any pip).
   */
  | { kind: 'addEnergy'; amount: number; element?: Element }
  /** You take an extra turn after this one. */
  | { kind: 'extraTurn' }
  /** Each player shuffles their hand and Fallen pile into their deck, then draws `draw` cards. */
  | { kind: 'wheel'; draw: number }
  /**
   * You sacrifice `count` of your own spirits (they fall; chosen automatically:
   * tokens first, then the lowest power + toughness, never the spirit whose ability this is).
   */
  | { kind: 'sacrifice'; count: number }
  /** Put a random card of `cardType` from your deck into your hand. */
  | { kind: 'search'; cardType: CardType };

/**
 * arrive / fall / strike / attack / dawn: about this spirit (dawn: its controller's dawn).
 * riteCast: whenever you cast a rite. allyArrive: whenever another spirit arrives under
 * your control (tokens included). allyFall: whenever another spirit you control falls.
 * Talismans may use dawn, arrive, riteCast, allyArrive and allyFall.
 */
export type TriggerKind = 'arrive' | 'fall' | 'strike' | 'attack' | 'dawn' | 'riteCast' | 'allyArrive' | 'allyFall';

export type Ability =
  | { kind: 'trigger'; on: TriggerKind; effects: Effect[] }
  /**
   * Static: other spirits you control (optionally only of `element`) get +power/+toughness.
   * On a talisman it applies to all spirits you control (there is no "other").
   */
  | { kind: 'anthem'; element?: Element; power: number; toughness: number };

// ---------------------------------------------------------------------------
// Card definitions (static data)
// ---------------------------------------------------------------------------

/**
 * talisman: a permanent object (not a spirit). It can't attack, block or be damaged.
 * If it has `produces`, it is an energy source like a shrine (exhaust for 1 energy)
 * but casting it does not use your shrine drop. It may have abilities (anthems, triggers).
 */
export type CardType = 'shrine' | 'spirit' | 'rite' | 'talisman';

/** Unlock ids. Cards/relics with an `unlock` are only in the draft pool once that unlock is owned. */
export const UNLOCK_IDS = [
  'bloom_seeds',
  'tide_seeds',
  'shade_seeds',
  'ember_seeds',
  'stone_seeds',
  'elder_spirits',
  'ancient_relics',
  'thorn_1',
  'thorn_2',
  'thorn_3',
  'thorn_4',
  'thorn_5',
] as const;
export type UnlockId = (typeof UNLOCK_IDS)[number];

export interface CardDef {
  /** Stable snake_case id, unique across all cards & tokens. */
  id: string;
  name: string;
  type: CardType;
  /**
   * Element identity. Spirits/rites: the elements of their pips (empty = colorless).
   * Shrines: the element(s) of energy they can produce (1 = basic, 2 = dual).
   * Talismans: the elements of their pips, else of `produces` (empty = colorless).
   */
  elements: Element[];
  /** Talismans only: exhaust for 1 energy of one of these elements (all five = any). */
  produces?: Element[];
  /** Shrines: { generic: 0, pips: [] }. */
  cost: Cost;
  rarity: Rarity;
  /** Spirits only. */
  power?: number;
  toughness?: number;
  keywords?: Keyword[];
  /** Spirits only: triggers and statics. */
  abilities?: Ability[];
  /** Rites only: effects resolved in order on cast. */
  effects?: Effect[];
  /** Rites, and spirits with an arrival trigger that uses 'target'. */
  target?: TargetSpec;
  /** Big emoji used as the card's art. */
  glyph: string;
  flavor?: string;
  /** Tokens are created by effects only; never drafted, never in decks. */
  token?: boolean;
  /** Basic shrines are never drafted (they are attuned automatically). */
  basic?: boolean;
  /** Dual shrines (and any shrine with this flag) enter exhausted. */
  entersExhausted?: boolean;
  /** If set, the card is only in the draft pool once this unlock is owned. */
  unlock?: UnlockId;
}

// ---------------------------------------------------------------------------
// Relics
// ---------------------------------------------------------------------------

export type RelicEffect =
  | { kind: 'startingLife'; amount: number }
  /** Extra cards in the opening hand (drawn after mulligans/smoothing). */
  | { kind: 'openingHand'; amount: number }
  /** Start each duel with one extra basic shrine in play (the element most needed by the deck). */
  | { kind: 'startingShrine' }
  /** Your spirits of `element` (or all, if omitted) get +power/+toughness. */
  | { kind: 'elementAnthem'; element?: Element; power: number; toughness: number }
  /** Heal `amount` at each of your dawns. */
  | { kind: 'dawnHeal'; amount: number }
  /** The first spirit you cast each duel gets a permanent +power/+toughness. */
  | { kind: 'firstSpiritBuff'; power: number; toughness: number }
  /** Your effects that deal damage (rites & abilities, not combat) deal +amount. */
  | { kind: 'effectDamageBonus'; amount: number }
  /** Start each duel with `count` tokens of `token` in play. */
  | { kind: 'startToken'; token: string; count: number }
  /** Your opponent starts each duel with `amount` less life. */
  | { kind: 'opponentStartDamage'; amount: number }
  /** Draw an extra card at your dawn on turns that are multiples of `every` (your turn count). */
  | { kind: 'extraDraw'; every: number };

export interface RelicDef {
  id: string;
  name: string;
  glyph: string;
  /** Player-facing description (hand-written; must match `effects`). */
  text: string;
  effects: RelicEffect[];
  rarity: Rarity;
  /** Boss-only passives are never offered to the player. */
  bossOnly?: boolean;
  unlock?: UnlockId;
}

// ---------------------------------------------------------------------------
// Opponents
// ---------------------------------------------------------------------------

export type OpponentTier = 'normal' | 'elite' | 'boss';
export type AiStyle = 'aggro' | 'midrange' | 'control';

export interface OpponentDef {
  id: string;
  name: string;
  title: string;
  glyph: string;
  tier: OpponentTier;
  elements: Element[];
  /** Full deck list including shrines (card def ids, repeats allowed). ~22–28 cards. */
  deck: string[];
  life: number;
  aiStyle: AiStyle;
  /** Relic ids that act as this opponent's passives. */
  relics?: string[];
  /** Gauntlet slots (0-based, 0..7) this opponent may appear in. */
  slots: number[];
  /** Whether this opponent takes the first turn. Default false (player goes first). */
  goesFirst?: boolean;
  taunt?: string;
}

// ---------------------------------------------------------------------------
// Game database (registered once at startup; see engine/db.ts)
// ---------------------------------------------------------------------------

export interface GameDb {
  cards: Record<string, CardDef>;
  relics: Record<string, RelicDef>;
  opponents: Record<string, OpponentDef>;
}

// ---------------------------------------------------------------------------
// Duel state (dynamic)
// ---------------------------------------------------------------------------

/** A card instance in a deck, hand or graveyard. */
export interface CardInstance {
  uid: string;
  defId: string;
  owner: PlayerId;
}

export interface ShrineInPlay {
  uid: string;
  defId: string;
  owner: PlayerId;
  exhausted: boolean;
}

export interface TalismanInPlay {
  uid: string;
  defId: string;
  owner: PlayerId;
  exhausted: boolean;
}

export interface SpiritInPlay {
  uid: string;
  defId: string;
  owner: PlayerId;
  /** Controller == owner in v0.1 (no control-change effects). */
  exhausted: boolean;
  /** True during the turn it entered the battlefield. */
  arrivedThisTurn: boolean;
  /** Damage marked this turn. */
  damage: number;
  /** Set when damaged by a Blightsting source this step; destroyed at the next check. */
  venomed: boolean;
  /** Permanent stat modifiers (counters). */
  permPower: number;
  permToughness: number;
  /** Until-end-of-turn modifiers. */
  tempPower: number;
  tempToughness: number;
  permKeywords: Keyword[];
  tempKeywords: Keyword[];
  isToken: boolean;
}

export interface PlayerState {
  id: PlayerId;
  life: number;
  maxLife: number;
  deck: CardInstance[];
  hand: CardInstance[];
  graveyard: CardInstance[];
  shrines: ShrineInPlay[];
  spirits: SpiritInPlay[];
  talismans: TalismanInPlay[];
  /** Floating energy from addEnergy effects; emptied at end of turn. 'any' pays any pip. */
  pool: Array<Element | 'any'>;
  /** Extra turns queued for this player (extraTurn effect). */
  extraTurns: number;
  shrinePlayedThisTurn: boolean;
  /** Number of times this player has drawn from an empty deck (Wilting). */
  wiltCount: number;
  /** Turns this player has started (for relic `extraDraw`). */
  turnsTaken: number;
  /** Relic ids active for this player in this duel. */
  relics: string[];
  /** Used by `firstSpiritBuff`. */
  hasCastSpirit: boolean;
  mulligans: number;
  freeMulligans: number;
}

export type Phase =
  /** Player may keep or mulligan; only the player acts. */
  | 'mulligan'
  | 'main1'
  /** Active player chooses attackers. */
  | 'declareAttackers'
  /** Defending (non-active) player chooses blockers. */
  | 'declareBlockers'
  | 'main2'
  | 'ended';

export interface CombatState {
  attackers: string[];
  /** blocker uid -> attacker uid */
  blocks: Record<string, string>;
}

/** Events emitted by applyAction, for UI animation & the log. Cleared at the start of each applyAction. */
export type GameEvent =
  | { type: 'turnStart'; player: PlayerId; turn: number }
  | { type: 'draw'; player: PlayerId; count: number }
  | { type: 'wilt'; player: PlayerId; amount: number }
  | { type: 'shrinePlayed'; player: PlayerId; uid: string; defId: string }
  | { type: 'cast'; player: PlayerId; uid: string; defId: string; target?: TargetRef }
  | { type: 'spiritArrived'; player: PlayerId; uid: string; defId: string }
  | { type: 'attack'; player: PlayerId; attackers: string[] }
  | { type: 'block'; player: PlayerId; blocks: Record<string, string> }
  | { type: 'damage'; target: TargetRef; amount: number; source?: string }
  | { type: 'heal'; target: TargetRef; amount: number }
  | { type: 'lifeLoss'; player: PlayerId; amount: number }
  | { type: 'buff'; uid: string; power: number; toughness: number }
  | { type: 'spiritFell'; uid: string; defId: string; owner: PlayerId }
  | { type: 'bounced'; uid: string; defId: string; owner: PlayerId }
  | { type: 'discard'; player: PlayerId; defId: string }
  | { type: 'recall'; player: PlayerId; defId: string }
  | { type: 'talismanArrived'; player: PlayerId; uid: string; defId: string }
  | { type: 'energyAdded'; player: PlayerId; amount: number; element?: Element }
  | { type: 'extraTurn'; player: PlayerId }
  | { type: 'wheel'; draw: number }
  | { type: 'search'; player: PlayerId; defId: string }
  | { type: 'gameOver'; winner: PlayerId };

export interface LogEntry {
  turn: number;
  text: string;
}

export interface DuelState {
  version: 1;
  players: Record<PlayerId, PlayerState>;
  /** Starts at 1; increments every time a player's turn begins. */
  turn: number;
  active: PlayerId;
  first: PlayerId;
  phase: Phase;
  combat: CombatState | null;
  winner: PlayerId | null;
  /** Seeded RNG state (see engine/rng.ts). */
  rng: number;
  nextUid: number;
  /** Events produced by the most recent applyAction. */
  events: GameEvent[];
  /** Human-readable log, newest last, capped at ~200 entries. */
  log: LogEntry[];
}

export interface DuelConfig {
  seed: number;
  playerDeck: string[];
  enemyDeck: string[];
  playerLife: number;
  enemyLife: number;
  playerRelics: string[];
  enemyRelics: string[];
  first: PlayerId;
  freeMulligans: number;
}

/** Everything a player can do. `player` is who is acting. */
export type Action =
  | { type: 'keepHand'; player: PlayerId }
  | { type: 'mulligan'; player: PlayerId }
  | { type: 'playShrine'; player: PlayerId; uid: string }
  | { type: 'cast'; player: PlayerId; uid: string; target?: TargetRef }
  /** main1 -> declareAttackers */
  | { type: 'goToCombat'; player: PlayerId }
  /** Empty list = skip combat (goes to main2). */
  | { type: 'declareAttackers'; player: PlayerId; attackers: string[] }
  /** Sent by the defending player. blocker uid -> attacker uid. */
  | { type: 'declareBlockers'; player: PlayerId; blocks: Record<string, string> }
  /** From main1 or main2: ends the turn (skipping combat if from main1). */
  | { type: 'endTurn'; player: PlayerId };

// ---------------------------------------------------------------------------
// Run & meta (persistent) state
// ---------------------------------------------------------------------------

export type RunStage =
  | 'draft'
  /** On the gauntlet ladder, about to start the duel at `position`. */
  | 'ladder'
  | 'duel'
  | 'reward'
  | 'victory'
  | 'defeat';

export interface GauntletSlot {
  opponentId: string;
  tier: OpponentTier;
  defeated: boolean;
}

export interface DraftState {
  /** Picks remaining in the opening draft, including the current offer. */
  picksLeft: number;
  totalPicks: number;
  offer: string[];
}

export interface RewardState {
  /** Card choices; null once picked/skipped. */
  cardOffer: string[] | null;
  /** Relic choices; null if none or once picked. */
  relicOffer: string[] | null;
  /** Whether a prune (remove one card) is available and unused. */
  canPrune: boolean;
  /** Petals earned for the duel just won (already added to run.petalsEarned). */
  petals: number;
}

export interface RunState {
  version: 1;
  seed: number;
  /** RNG state for run-level randomness (drafts, rewards). */
  rng: number;
  stage: RunStage;
  difficulty: number;
  /** Non-basic cards in the deck (spirits, rites, dual shrines), by def id. */
  deck: string[];
  /** Basic shrine counts by element. */
  shrines: Record<Element, number>;
  attunement: 'auto' | 'manual';
  relics: string[];
  rebirths: number;
  rerolls: number;
  gauntlet: GauntletSlot[];
  /** Index (0..7) of the current/next duel. */
  position: number;
  draft: DraftState | null;
  reward: RewardState | null;
  /** The in-progress duel (stage 'duel'), saved for resume. */
  duel: DuelState | null;
  petalsEarned: number;
  duelsWon: number;
  /** Unlocks earned during this run (granted to meta when earned). */
  newUnlocks: UnlockId[];
}

export interface MetaState {
  version: 1;
  petals: number;
  /** Upgrade id -> level owned. */
  upgrades: Record<string, number>;
  unlocks: UnlockId[];
  /** Highest Thorn level whose run was won (−1 = none). */
  highestThornWon: number;
  stats: {
    runsStarted: number;
    runsWon: number;
    duelsWon: number;
    elitesBeaten: number;
    bossesBeaten: number;
    /** Elements (top-2 of the final deck) of each won run. */
    winsByElement: Record<Element, number>;
  };
  /** Player settings (plan 5.10). The v0.2 `sound` flag migrates to `sfxVolume`. */
  settings: {
    fastAnimations: boolean;
    /** Sound-effect volume, 0..1 (default 0.7). */
    sfxVolume: number;
    /** Music on/off (default false). */
    music: boolean;
    /** Haptics on/off (default true). */
    haptics: boolean;
    /** Calm motion: follow the system's reduced-motion setting, or force it on/off (default 'system'). */
    calmMotion: 'system' | 'on' | 'off';
    /** Stop setting: Light sleep or Wide awake (default 'light'). */
    wake: 'light' | 'wide';
    /** One-time tips on/off (default true; the toggle is shown from Drop 2). */
    tips: boolean;
    /** End the turn on its own when nothing is left to do (default true, FC-11). */
    autoEnd: boolean;
  };
  /** Ids of the Almanac notes already shown. */
  seenNotes: string[];
}
