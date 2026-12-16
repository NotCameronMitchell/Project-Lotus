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
  'windsown',
] as const;
/** Keyword ids are internal and saved in duel state: renames touch KEYWORD_INFO only (plan 0b). */
export type Keyword = (typeof KEYWORDS)[number];

/**
 * Player-facing keyword names and rules. The ids (keys) are internal and saved in
 * duel state; the names are what players read. Names must stay original: no
 * keyword, mechanic or card name of another card game (see data.test.ts).
 */
export const KEYWORD_INFO: Record<Keyword, { name: string; glyph: string; text: string }> = {
  swift: { name: 'Swift', glyph: '⚡', text: 'Can attack and Spur the turn it arrives.' },
  drift: { name: 'Drift', glyph: '🪶', text: 'Can only be blocked by spirits with Drift or Canopy.' },
  canopy: { name: 'Canopy', glyph: '🌳', text: 'Can block spirits with Drift.' },
  rooted: { name: 'Rooted', glyph: '⚓', text: "Can't attack." },
  overgrow: { name: 'Overgrow', glyph: '🌿', text: 'Excess combat damage to its blockers hits the defending player.' },
  venom: { name: 'Blightsting', glyph: '☠️', text: 'Any damage it deals to a spirit destroys that spirit.' },
  lifebond: { name: 'Heartsap', glyph: '💗', text: 'Damage it deals also heals its controller by that much.' },
  vigil: { name: 'Unbowed', glyph: '👁️', text: "Attacking doesn't exhaust it." },
  quickstrike: {
    name: 'Whipcrack',
    glyph: '🗡️',
    text: 'Deals combat damage before spirits without Whipcrack.',
  },
  ward: { name: 'Veiled', glyph: '🛡️', text: "Can't be the target of your opponent's rites, Spurs or abilities." },
  twinstrike: {
    name: 'Shears',
    glyph: '⚔️',
    text: 'Deals combat damage twice: first alongside Whipcrack spirits, then again at the normal time.',
  },
  everlasting: {
    name: 'Everlasting',
    glyph: '♾️',
    text: "Can't be destroyed by damage, Blightsting or destroy effects.",
  },
  phantom: { name: 'Phantom', glyph: '👻', text: "Can't be blocked." },
  dread: { name: 'Looming', glyph: '😱', text: "Can't be blocked by spirits with less power." },
  thorns: {
    name: 'Nettle',
    glyph: '🌵',
    text: 'Whenever a spirit deals combat damage to this, this deals 1 damage to that spirit.',
  },
  kindle: { name: 'Riteflare', glyph: '🕯️', text: 'After each rite you cast unfurls, this gets +1/+1 this turn.' },
  perennial: { name: 'Perennial', glyph: '🔁', text: "When this falls, return it to its owner's hand." },
  windsown: { name: 'Windsown', glyph: '🌬️', text: 'You may cast this spirit whenever you could cast a Windsown rite.' },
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
  /** What may be targeted ('bud': an item in the Bud, for Nips; plan R-N1). */
  kinds: Array<'spirit' | 'player' | 'bud'>;
  /** Spirit targets only: current power must be <= this. */
  maxPower?: number;
  /** Spirit targets only: must currently be exhausted. */
  exhaustedOnly?: boolean;
  /**
   * Bud targets only: what kind of budding item may be targeted. 'trigger' = an
   * ability (player text: "ability"; plan R-N6). Omitted = any card (rite, spirit, talisman).
   */
  budTypes?: Array<'rite' | 'spirit' | 'talisman' | 'spur' | 'trigger'>;
  /** Bud targets only: the budding card's total cost must be <= this (Spurs and abilities never match). */
  maxCost?: number;
  /** Bud targets only: the item targets a spirit you control (spirit targets only, never a player). */
  budAimedAtYours?: boolean;
}

/** A chosen target: a player, a spirit on the battlefield, or an item in the Bud (by its id). */
export type TargetRef =
  | { kind: 'player'; player: PlayerId }
  | { kind: 'spirit'; uid: string }
  | { kind: 'bud'; id: string };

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
  /**
   * You lose life (a cost-like drawback, not damage). With `to: 'opponent'` your opponent
   * loses it instead, also not damage (plan 3.2, Silt Settles Over It: "Its caster loses 2 life.").
   */
  | { kind: 'loseLife'; amount: number; to?: 'opponent' }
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
  | { kind: 'search'; cardType: CardType }
  /**
   * Nip the targeted Bud item: it leaves the Bud without effect (plan R-N1, R-N2).
   * With `stake`, its controller may pay that much generic energy to keep it budding (R-N3).
   */
  | { kind: 'nip'; to: 'target'; stake?: number };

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
  | { kind: 'anthem'; element?: Element; power: number; toughness: number }
  /**
   * Spur (activated ability; plan R-S5): using it always exhausts its card, plus
   * `cost` energy and/or `life` life. Its effects bud, and unfurl even if the card left.
   */
  | { kind: 'spur'; cost: Cost; life?: number; target?: TargetSpec; effects: Effect[] };

/** Rite speed (plan R-S1, R-S2): Windsown rites can be cast whenever you have a say; Handsown ones only in your own quiet main phase. */
export type RiteSpeed = 'windsown' | 'handsown';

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
  /** Rites only; set by the builder from riteSpeed() (plan R-S2). A rite without it counts as Handsown. */
  speed?: RiteSpeed;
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
  /** Window before attackers are declared (the non-active player has the first say). */
  | 'rustle'
  /** Active player chooses attackers. */
  | 'declareAttackers'
  /** Defending (non-active) player chooses blockers. */
  | 'declareBlockers'
  /** Window after blocks, before damage (the active player has the first say). */
  | 'brink'
  | 'main2'
  /** Window after endTurn, before cleanup (the non-active player has the first say). */
  | 'dusk'
  | 'ended';

/** The phases that are windows (plan 1.2): play leaves them only by two passes in a row. */
export const WINDOW_PHASES = ['rustle', 'brink', 'dusk'] as const;
export type WindowPhase = (typeof WINDOW_PHASES)[number];

// ---------------------------------------------------------------------------
// The Bud (stack), choices and stops (plan 2.1)
// ---------------------------------------------------------------------------

/** Most cards and Spurs the Bud can hold (abilities don't count; plan R-P9). */
export const MAX_BUD = 12;
/** Guard on engine auto-passes within one applyAction (plan R-C3); hitting it is an engine bug. */
export const MAX_AUTO_PASSES = 1000;
/** Abilities that may bud in one turn; from the 201st on they fade (plan R-G12). */
export const MAX_TRIGGERS_PER_TURN = 200;
/** At the cleanup of this turn the duel ends: the enemy wins (plan R-T2 step 5). */
export const TURN_CAP = 80;

/** What is budding. */
export type BudSource =
  /** A rite, spirit or talisman being cast (the hand instance). */
  | { kind: 'card'; card: CardInstance }
  /** A Spur use: `uid` = the source permanent, `index` = the ability index on its card. */
  | { kind: 'spur'; uid: string; defId: string; index: number }
  /**
   * An ability (plan R-G5): `uid` = its source (for fall and Perennial, the fallen card's uid).
   * Builtins: kindle = Riteflare (on 'riteCast'), perennial = Perennial (on 'fall'),
   * thorns = Nettle's prick (on 'prick'), whose `prick` record names the spirit it hits and the
   * Nettle spirit's Blightsting and Heartsap at the blow (R-K4, R-G10).
   */
  | {
      kind: 'trigger';
      on: TriggerKind | 'prick';
      uid: string;
      defId: string;
      builtin?: 'kindle' | 'perennial' | 'thorns';
      prick?: { hit: string; venom: boolean; heartsap: boolean };
    };

export interface BudItem {
  /** `b${nextUid++}` (the same counter as card uids; never reused). */
  id: string;
  /** The id of the first item put on the Bud by the same flush (R-G5); a card or Spur: its own id. */
  batch: string;
  controller: PlayerId;
  source: BudSource;
  /** Abilities: set when it buds (R-G9); absent while an `aim` choice for it is open. */
  target?: TargetRef;
  /** Spirit uids offered at cast (R-B3); the unfurl skips `sacrifice` effects when set. */
  offeringPaid?: string[];
}

/** A decision that holds play until answered (plan R-P10). The head of `DuelState.choices` is current. */
export type Choice =
  /** R-G8: a contiguous run of `player`'s ability items, in unfurl order (first = unfurls first). */
  | { kind: 'order'; player: PlayerId; ids: string[] }
  /** R-G9: an unaimed ability item and its legal targets (targetsForSpec order). */
  | { kind: 'aim'; player: PlayerId; id: string; targets: TargetRef[] }
  /**
   * R-N3: the item facing the Stake; `by` = the Nip's controller, whose unfurl finishes after
   * the answer; nipUid/nipDefId = the Nip card, already in `by`'s Fallen pile.
   */
  | { kind: 'stake'; player: PlayerId; id: string; amount: number; by: PlayerId; nipUid: string; nipDefId: string };

/** What a trigger-only say continues with once the Bud is empty (plan R-P11). */
export type ResumeStep = 'draw' | 'blocks' | 'damage2' | 'main2' | 'cleanup';

/** The phase each `resume` value is paired with (plan R-P11's table). */
export const RESUME_PHASE: Record<ResumeStep, Phase> = {
  draw: 'main1',
  blocks: 'declareAttackers',
  damage2: 'brink',
  main2: 'brink',
  cleanup: 'dusk',
};

/** A manual Rake (damage split) for one attacker (plan R-K8). */
export interface RakeSplit {
  blockers: Record<string, number>;
  toPlayer: number;
}

export interface CombatState {
  attackers: string[];
  /** blocker uid -> attacker uid (many blockers may share an attacker: a Thicket) */
  blocks: Record<string, string>;
  /** Attackers that had >= 1 blocker at declaration; never shrinks (R-K3). */
  blocked: string[];
  /** Manual Rake splits by attacker uid (R-K8). */
  rake: Record<string, RakeSplit>;
  /** Uids that deal damage in step 2, fixed when two-step damage begins; null otherwise (R-K5). */
  second: string[] | null;
}

/** The human's stop settings, passed with every applyAction (plan R-A6). */
export interface StopPolicy {
  /** Light sleep or Wide awake. */
  wake: 'light' | 'wide';
  /** One-shot stop (Slip in). */
  slipIn: boolean;
  /** No pauses until the human's next Dawn (Till dawn); a stop setting, never engine state. */
  tillDawn: boolean;
}

export interface ApplyOptions {
  stops?: StopPolicy;
  /** Players who pass (and take every choice's assumed answer) without being asked (R-A5). */
  assumePass?: PlayerId | 'both';
  /** Test hook: called whenever the engine evaluates hasOptions or blockStepWakes inside applyAction (2.2). */
  onOptionsCheck?: (player: PlayerId) => void;
  /**
   * UI hook (5.3, K4): called at every say inside `applyAction` where a player who is not
   * assumed holds the say, before the engine decides whether to stop there (R-A1).
   * `state.priority` is that player and `state.events.length` is the index the `passed`
   * event takes if the engine passes for them. The state is the engine's working copy:
   * read it synchronously, never change it, and clone what you keep. It decides nothing:
   * outcomes and stops are the same with or without it (2.3).
   */
  onSay?: (state: Readonly<DuelState>) => void;
}

/** Events emitted by applyAction, for UI animation & the log. Cleared at the start of each applyAction. */
export type GameEvent =
  | { type: 'turnStart'; player: PlayerId; turn: number }
  | { type: 'draw'; player: PlayerId; count: number }
  | { type: 'wilt'; player: PlayerId; amount: number }
  | { type: 'shrinePlayed'; player: PlayerId; uid: string; defId: string }
  /** Fires when the item buds (plan R-B6). */
  | { type: 'cast'; player: PlayerId; uid: string; defId: string; target?: TargetRef }
  /** `fromUid`: the hand uid, when the spirit arrived with a fresh uid (R-B4). */
  /**
   * `offMain`: it arrived outside its owner's main phase, exactly R-W3's test
   * `!(phase ∈ {main1, main2} && resume === null && active === owner)`, so the owner's Dawn say
   * counts as outside (the UI's "Blown in!" banner, 5.3).
   */
  | { type: 'spiritArrived'; player: PlayerId; uid: string; defId: string; fromUid?: string; offMain?: boolean }
  | { type: 'attack'; player: PlayerId; attackers: string[] }
  | { type: 'block'; player: PlayerId; blocks: Record<string, string> }
  /**
   * A combat damage step begins (R-K4, R-K5); its hits follow as `damage` events. `step` 2 is
   * the second step of two-step damage (Whipcrack or Shears in combat); one-step damage is 1.
   */
  | { type: 'damageStep'; step: 1 | 2 }
  | { type: 'damage'; target: TargetRef; amount: number; source?: string }
  | { type: 'heal'; target: TargetRef; amount: number }
  | { type: 'lifeLoss'; player: PlayerId; amount: number }
  | { type: 'buff'; uid: string; power: number; toughness: number }
  | { type: 'spiritFell'; uid: string; defId: string; owner: PlayerId }
  | { type: 'bounced'; uid: string; defId: string; owner: PlayerId }
  | { type: 'discard'; player: PlayerId; defId: string }
  | { type: 'recall'; player: PlayerId; defId: string }
  | { type: 'talismanArrived'; player: PlayerId; uid: string; defId: string; fromUid?: string }
  | { type: 'energyAdded'; player: PlayerId; amount: number; element?: Element }
  | { type: 'extraTurn'; player: PlayerId }
  | { type: 'wheel'; draw: number }
  | { type: 'search'; player: PlayerId; defId: string }
  | { type: 'gameOver'; winner: PlayerId }
  // The Bud (plan 2.1). 'budAdded', 'unfurled', 'dropped' and 'nipped' also cover ability items (defId = the source card).
  | { type: 'budAdded'; item: BudItem; player: PlayerId }
  | { type: 'unfurled'; id: string; player: PlayerId; defId: string }
  | { type: 'dropped'; id: string; player: PlayerId; defId: string }
  | { type: 'nipped'; id: string; by: PlayerId; defId: string }
  | { type: 'staked'; id: string; player: PlayerId; amount: number }
  | { type: 'windowOpened'; phase: WindowPhase; player: PlayerId }
  /** No flag saying whether the engine or the AI passed: who decided must not reach the UI (K4). */
  | { type: 'passed'; player: PlayerId }
  /** A Nettle prick unfurled. */
  | { type: 'prick'; uid: string; amount: number }
  | { type: 'offered'; uid: string; defId: string; owner: PlayerId }
  /** Perennial returned a card to its owner's hand. */
  | { type: 'returned'; player: PlayerId; defId: string }
  // Round 2 (choices and the valve).
  /** A choice opened (R-P10). */
  | { type: 'choice'; choice: Choice }
  /** orderTriggers answered (R-G8). */
  | { type: 'reordered'; player: PlayerId; ids: string[] }
  /** aim answered or automatic (R-G9). */
  | { type: 'aimed'; id: string; target: TargetRef }
  /** An ability found no target and didn't bud (R-G9). */
  | { type: 'noTarget'; player: PlayerId; defId: string }
  /** R-N3: the Stake was declined, by choice or because it couldn't be paid. */
  | { type: 'stakeDeclined'; id: string; player: PlayerId; amount: number }
  /** R-G12: the per-turn valve stopped an ability from budding. */
  | { type: 'triggerFaded'; player: PlayerId; defId: string };

export interface LogEntry {
  turn: number;
  text: string;
}

export interface DuelState {
  /** Save format: 2 since v0.3 (v1 duels are migrated on load; see run/storage.ts). */
  version: 2;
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
  /** The Bud, bottom -> top (the top item unfurls first). */
  bud: BudItem[];
  /** Who has the say; null = nobody holds it and the phase actor acts freely (R-P1). */
  priority: PlayerId | null;
  /** The last player who passed or added, with nothing added since (R-P4). */
  passedBy: PlayerId | null;
  /** The player whose addition is the newest move; null after any pass or unfurl; abilities never set it (R-P3, R-A3). */
  lastAdd: PlayerId | null;
  /** An enemy ability budded and the human hasn't passed since (R-A3). */
  freshEnemyBud: boolean;
  /** Copy key of the ability that last unfurled (R-A3, Wide awake). */
  lastUnfurled: string | null;
  /** Open decisions; [] = none (R-P10). */
  choices: Choice[];
  /** Non-null only during a trigger-only say (R-P11). */
  resume: ResumeStep | null;
  /** Abilities budded this turn, reset at Dawn (R-G12). */
  turnTriggers: number;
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
  | { type: 'endTurn'; player: PlayerId }
  /** Let everything budding unfurl / let the window pass (Unfurl, To arms, To blows, To dawn). Only with the say. */
  | { type: 'pass'; player: PlayerId }
  /** Use the Spur at `index` of the permanent `uid`. */
  | { type: 'spur'; player: PlayerId; uid: string; index: number; target?: TargetRef }
  /** A manual Rake for an attacker at Brink (a free action: it doesn't pass the say; R-K8). */
  | { type: 'rake'; player: PlayerId; attacker: string; blockers: Record<string, number>; toPlayer: number }
  // The answers to choices (R-P10).
  /** A permutation of the order choice's ids, in unfurl order. */
  | { type: 'orderTriggers'; player: PlayerId; ids: string[] }
  | { type: 'aim'; player: PlayerId; id: string; target: TargetRef }
  | { type: 'stake'; player: PlayerId; pay: boolean };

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
