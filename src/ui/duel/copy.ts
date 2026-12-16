/**
 * The duel copy module (plan 5.9): every player-facing duel string lives here, so one
 * test (copy.test.ts) checks them all against 0b's banned list and its length limits.
 *
 * - Titles, hints and button labels of the phase bar (5.2) and the stop controls (5.8).
 * - Banners, reason glyph labels and the drag hint (5.3, 5.5).
 * - The static reminder lines of the Bud sheet and card details (5.4, 5.4a; Drop 1).
 * - Round 2's strings (order sheet, re-aim, stake prompt and logs, trigger-only hints,
 *   short trigger labels), which WP-08 shows; they are here so the copy test covers them.
 *
 * The engine's `validateAction` reasons stay in the engine (REASONS in bud.ts), worded
 * exactly as 5.9's table; `REASON_TEXT` repeats them so the test checks them too.
 *
 * Words follow 0b: the Bud, budding, slip in, unfurl, nip, stake, drop, Windsown,
 * Handsown, Spur, ability; never another game's terms (bare "tap" is allowed here as the
 * touch gesture). Sleep words describe the player only.
 */
import type { ResumeStep, TriggerKind } from '../../engine';

// ---------------------------------------------------------------------------
// Buttons and chips (0b.5: at most three words and 12 characters)
// ---------------------------------------------------------------------------

/** Button and chip labels. Two v0.2-era labels are allow-listed (`ALLOWED_LONG_LABELS`). */
export const BUTTON = {
  unfurl: 'Unfurl',
  toArms: 'To arms',
  toBlows: 'To blows',
  toDawn: 'To dawn',
  endTurn: 'End turn',
  /** FC-09: the first tap arms End turn; the second confirms. */
  endTurnArmed: 'End turn?',
  attack: 'Attack',
  confirmBlocks: 'Confirm blocks',
  noBlocks: 'No blocks',
  skip: 'Skip',
  slipIn: 'Slip in',
  tillDawn: 'Till dawn',
  enemyTurn: 'Enemy turn…',
  /** The disabled primary during a decision beat (5.2). */
  wait: '…',
  cancel: 'Cancel',
  keepHand: 'Keep hand',
  continue: 'Continue',
  spur: 'Spur',
  rake: 'Rake',
  letThemBud: 'Let them bud',
  dontStake: "Don't stake",
  split: 'Split',
  play: 'Play',
  playShrine: 'Play shrine',
  close: 'Close',
  /** The held-energy chip (0b). */
  tailwind: 'Tailwind',
  /** The Rake sheet (5.6): restore `defaultRake`, and send the split. */
  auto: 'Auto',
  confirm: 'Confirm',
} as const;

/** `Attack ×N` (5.2): N planned attackers. */
export const attackN = (n: number): string => `Attack ×${n}`;
/** `Stake 2` (5.4d). */
export const stakeN = (n: number): string => `Stake ${n}`;
/** `Bud ×2`: the chip's accessible label counts every item (0b). */
export const budCount = (n: number): string => `Bud ×${n}`;

/** 0b.5: the two allow-listed labels longer than 12 characters. */
export const ALLOWED_LONG_LABELS: readonly string[] = ['When attacking', 'Confirm blocks'];

// ---------------------------------------------------------------------------
// Phase bar titles and hints (5.2)
// ---------------------------------------------------------------------------

export const TITLE = {
  yourTurn: 'Your turn',
  yourTurnAfterCombat: 'Your turn · after combat',
  openingHand: 'Opening hand',
  attack: 'Attack',
  block: 'Block',
  incoming: 'Incoming attack',
  victory: 'Victory!',
  defeat: 'Defeat',
  chooseTarget: 'Choose a target',
  rustle: 'Rustle',
  rustleTheirs: "Rustle · they're about to attack",
  brinkYours: 'Brink · blocks are set',
  brinkTheirs: 'Brink · blows are coming',
  dusk: 'Dusk',
  duskTheirs: 'Dusk · last chance this turn',
  /** Round 2 (WP-08): the order sheet's title. */
  whichFirst: 'Which unfurls first?',
  cantPlay: "Can't play",
  pickTarget: 'Pick a target',
  useSpur: 'Use a Spur',
} as const;

/** "Old Ruo's turn". */
export const theirTurn = (enemy: string): string => `${enemy}'s turn`;
/** "Old Ruo slips in!" (5.2, 5.3 banner). */
export const slipsIn = (enemy: string): string => `${enemy} slips in!`;
/** "Old Ruo blocks" (the enemy defends). */
export const enemyBlocks = (enemy: string): string => `${enemy} blocks`;
/** "Budding · Cinder Arrow" or "Budding · Cinder Arrow → their Elk in the Bracken" (0b). */
export const buddingTitle = (name: string, target?: string): string => (target ? `Budding · ${name} → ${target}` : `Budding · ${name}`);
/** "Lost Among the Reeds → your Cinder Arrow" (the slip-in hint). */
export const aimLine = (name: string, target?: string): string => (target ? `${name} → ${target}` : name);
/** "Target: their Moss Bear" while a dragged card is over a target. */
export const targetTitle = (what: string, alarm: boolean): string => `${alarm ? '⚠ ' : ''}Target: ${what}`;

export const HINT = {
  attackOrEnd: 'Attack or end turn',
  attackOrEndYours: 'Attack or end your turn',
  nothingLeft: 'Nothing left to play',
  playShrineAndCast: 'Play a shrine and cast',
  canPlayShrine: 'You can play a shrine',
  rustle: 'Last chance before attackers',
  brink: 'Last chance before blows land',
  dusk: 'Last chance this turn',
  duskTheirs: 'Your Spurs ready again at Dawn',
  /** The Budding reminder (0b): it hasn't happened yet. */
  budding: 'Slip in, or Unfurl to let it happen',
  /** The same under a two-line title, where the whole one would be cut (WP14-PHONE-03). */
  buddingShort: 'Slip in or Unfurl',
  choosingAttackers: 'Choosing attackers…',
  casting: 'Casting…',
  /** Slip in pressed (5.8). */
  slipInSet: "You'll get the next chance to act.",
  /** Slip in offered and not pressed (K25, 0b's Slip in reminder, in place). */
  slipInOffer: 'Tap Slip in to pause at your next chance',
  /** Till dawn on, through the enemy's turn (5.8; WP14-PHONE-01/02). */
  tillDawnSet: 'Till dawn: no pauses until your Dawn',
  tapReady: 'Tap ready spirits',
  noAttacker: 'No spirit can attack',
  /** The block hint (5.2, LR-22): two lines where needed, never cut. */
  blockHow: 'Tap a blocker, then an attacker. Tap again to add a Thicket.',
  blockNow: 'Now tap an attacker to block',
  blockPick: 'Now tap your spirit to block it',
  allBlocked: 'All damage blocked',
  keepOrReplant: 'Keep it or replant',
  duelLost: 'The duel is lost',
  dropOnTarget: 'Drop it on a glowing target',
  /** Re-aim (5.4c): under the title while the banner says why. */
  reaimHow: 'Tap a glowing target',
  releaseThenTap: 'Release, then tap a target',
  dragUp: 'Drag it up onto the board',
  tapTarget: 'Tap a glowing target',
  /** Auto-end (FC-11): the ring on End turn; any tap stops it. */
  autoEnd: 'Ending the turn… tap to stay',
  /** End turn armed (FC-09). */
  endTurnArmed: 'Tap again to end your turn',
  /** Attack pre-selection (FC-05): in main1 with attackers planned. */
  attackPlanned: 'Attack, or tap more spirits',
  /** Your ability budding (5.2 round 2): whose it is. */
  yourAbility: 'Your ability',
} as const;

/** "Old Ruo's ability" (5.2 round 2: an enemy ability budding, you woken). */
export const theirAbility = (enemy: string): string => `${enemy}'s ability`;

/** "Old Ruo considers…" (the decision beat, 5.3). */
export const considers = (enemy: string): string => `${enemy} considers…`;
/** "Old Ruo considers blocks…" (the 450 ms block beat, 5.3). */
export const considersBlocks = (enemy: string): string => `${enemy} considers blocks…`;
/** "2 cards playable". */
export const playableHint = (n: number): string => `${n} card${n === 1 ? '' : 's'} playable`;
/** "2 cards ready to cast". */
export const readyHint = (n: number): string => `${n} card${n === 1 ? '' : 's'} ready to cast`;
/** "Old Ruo is beaten". */
export const beatenHint = (enemy: string): string => `${enemy} is beaten`;

/** AF-09: the petals a win earns, on the result card: 🪷 is petals (0b); 🌸 is Bloom. */
export const resultPetals = (n: number): string => `+${n} 🪷`;
/** "Cinder Arrow: tap a target". */
export const tapATarget = (name: string): string => `${name}: tap a target`;
/** "Release to cast Cinder Arrow". */
export const releaseToCast = (name: string): string => `Release to cast ${name}`;
/** "3 power". */
export const powerHint = (n: number): string => `${n} power`;
/** Block hints with incoming damage. */
export const incomingHint = (n: number, lethal: boolean): string => (lethal ? `Lethal! ${n} incoming` : `${n} damage incoming`);
export const lethalHowTo = 'Lethal! Tap your spirit, then an attacker';
/** "2 blocks · take 3" under Confirm blocks. */
export const blocksSub = (n: number, take: number): string => `${n} block${n === 1 ? '' : 's'} · take ${take}`;

/** Drop labels on the board while a card is held. */
export const DROP_LABEL: Record<string, string> = {
  spirit: 'Release to summon',
  talisman: 'Release to place',
  shrine: 'Release to play the shrine',
  rite: 'Release to cast',
};

/** Phase-bar hints of the trigger-only says (R-P11; round 2, WP-08). */
export const RESUME_HINT: Record<ResumeStep, string> = {
  draw: 'Dawn · before the draw',
  blocks: 'Before blocks',
  damage2: 'Between blows',
  main2: 'After blows',
  cleanup: 'After Dusk',
};

/** The day track (FC-13): six dots, Dawn · main · Rustle · Brink · main · Dusk. */
export const DAY_TRACK = ['Dawn', 'Main', 'Rustle', 'Brink', 'Main', 'Dusk'] as const;

// ---------------------------------------------------------------------------
// The Bud (5.4) and static reminder lines (Drop 1; 0b.5: at most 120 characters)
// ---------------------------------------------------------------------------

export const STATIC = {
  /** The Bud sheet's header line (0b's Bud reminder). */
  budReminder: 'Cast cards, Spurs and abilities wait in the Bud. When both players let it be, the newest unfurls first.',
  /** Under the header when any ability row is present (5.4a; shown by WP-08). */
  abilityReminder: 'An ability that happens on its own (On arrival, At dawn, Whenever…) buds like a card, so either player can slip in.',
  /** When a batch bracket holds both owners' abilities (5.4a; shown by WP-08). */
  apnapTip: "Both sides' abilities at once? Those of the player whose turn it isn't unfurl first.",
  /** In the card details of every offering rite (3.3 item 6; shown by WP-08). */
  offeringDetail: 'Offered as you cast: a nipped rite still costs them.',
  /** The Bud sheet's empty state. */
  budEmpty: 'Nothing is budding.',
  /** The Spur reminder (0b), in the Spur popover. */
  spurReminder: 'Exhausts this card. The effect buds, can be nipped, and still happens if this card leaves.',
  /** The Slip in reminder (0b): the phase bar's hint while Slip in is offered (`HINT.slipInOffer`, K25). */
  slipInReminder: 'On their turn, tap Slip in to pause at your next chance.',
  /** The Till dawn reminder (0b): a long press on the pill shows it (K25, WP14-PHONE-02). */
  tillDawnReminder: 'No pauses until your next Dawn. You still choose blocks, and anything only you can decide.',
  /** The Tailwind reminder (0b), shown when the Tailwind chip is tapped (K25, WP14-PHONE-02). */
  tailwindReminder: "Ready energy you're holding that can carry a Windsown card or Spur in.",
} as const;

/** Bud sheet title and row labels. */
export const BUD = {
  title: 'The Bud',
  /** The chip's word before its count ("Bud ×2", 0b); 360×640 shows the glyph and count only (5.12). */
  chipWord: 'Bud',
  yours: 'Yours',
  theirs: 'Theirs',
  ability: 'ability',
  unfurlsNext: 'unfurls next',
  /** The cost column of a Spur with a life cost: "Spur · 2 life". */
  spurLife: (n: number): string => `${n} life`,
  /** "+2" on the Bud fan when more than three items bud. */
  more: (n: number): string => `+${n}`,
  /** Accessible label of the chip: "The Bud: 2 budding, theirs on top". */
  chipLabel: (n: number, top: 'yours' | 'theirs'): string => `The Bud: ${n} budding, ${top} on top`,
} as const;

/** Short trigger labels for Bud rows (5.4a; at most 12 characters, "When attacking" allow-listed). */
export const TRIGGER_LABEL: Record<TriggerKind | 'kindle' | 'perennial' | 'prick', string> = {
  arrive: 'On arrival',
  fall: 'On fall',
  strike: 'On strike',
  attack: 'When attacking',
  dawn: 'At dawn',
  riteCast: 'After a rite',
  allyArrive: 'Spirit joins',
  allyFall: 'Spirit falls',
  kindle: 'Riteflare',
  perennial: 'Perennial',
  prick: 'Nettle',
};

// ---------------------------------------------------------------------------
// Banners (5.3: 900 ms each, one at a time)
// ---------------------------------------------------------------------------

export const BANNER = {
  slipsIn,
  blownIn: 'Blown in!',
  /** "Cinder Arrow drops" / "The Gleaner's ability drops". */
  drops: (name: string): string => `${name} drops`,
  /** "You nip Cinder Arrow" / "Old Ruo nips Cinder Arrow". */
  nips: (who: string, name: string): string => (who === 'You' ? `You nip ${name}` : `${who} nips ${name}`),
  /** Round 2: "Old Ruo stakes 2!" with the hint "Cinder Arrow keeps budding." */
  stakes: (enemy: string, n: number): string => `${enemy} stakes ${n}!`,
  keepsBudding: (name: string): string => `${name} keeps budding.`,
} as const;

// ---------------------------------------------------------------------------
// Reasons (5.5 glyphs, 5.9 table)
// ---------------------------------------------------------------------------

/** The engine's validateAction reasons, worded as 5.9 (the engine keeps its own copy in REASONS). */
export const REASON_TEXT = {
  handsown: 'Handsown rites wait for your main phase, with nothing budding.',
  mainOnly: 'This waits for your main phase, with nothing budding.',
  sick: 'It just arrived: it can Spur after your next Dawn.',
  exhausted: "It's exhausted: it readies at your Dawn.",
  budFull: 'The Bud can hold no more.',
  budFirst: 'Let everything budding unfurl first.',
  notYourSay: 'Not now — tap Slip in to answer at your next chance.',
  life: 'Not enough life to pay for this Spur.',
  thicketDrift: 'Needs Drift or Canopy to block it.',
  thicketLooming: 'Too small to block a Looming spirit.',
  thicketPhantom: "Phantoms can't be blocked.",
  chooseFirst: 'Choose first.',
} as const;

/** Reason glyphs on dim hand cards (FC-06; 🌬️ always means Windsown, never a reason). */
export type ReasonGlyph = 'energy' | 'main' | 'say' | 'target' | 'budFull';
export const REASON_GLYPH: Record<Exclude<ReasonGlyph, 'budFull'>, string> = {
  energy: '💧',
  main: '☀',
  say: '✋',
  target: '🎯',
};
/** Short labels of the reason glyphs (tooltips and accessible names). */
export const REASON_LABEL: Record<ReasonGlyph, string> = {
  energy: 'Not enough energy',
  main: 'Main phase only',
  say: 'Not your say: tap Slip in',
  target: 'No target',
  budFull: 'The Bud is full',
};

/** Other short reasons shown when a card snaps back or a tap can't act. */
export const SHORT = {
  notInHand: 'Not in your hand',
  duelOver: 'The duel is over.',
  keepFirst: 'Keep your hand first.',
  waitTurn: 'Wait for your turn.',
  mainOnly: 'Only in your main phase',
  oneShrine: 'One shrine per turn',
  noTarget: 'No valid target',
  invalidTarget: 'Not a valid target: tap a glowing one, or Cancel.',
  ownAttackers: 'Tap your own spirits to choose attackers.',
  spurNoTarget: 'No target for this Spur right now.',
  /** A dragged card snaps back outside your say (5.5), in a few words. */
  notNowSlipIn: 'Not now: tap Slip in',
  notNow: 'Not now',
  budFull: 'The Bud is full',
  chooseFirst: 'Choose first',
  cantBlock: "It can't block that attacker.",
  notAttacking: 'That spirit is not attacking.',
  /** Re-aim (5.4c): a tap away from the glowing targets. */
  pickGlowing: 'Tap a glowing target.',
  /** The hand preview's Play sub-line when the card needs a target (0b.5: a sub, not a long label). */
  chooseTarget: 'choose target',
} as const;

// ---------------------------------------------------------------------------
// Combat (5.6): Thickets, the Glimpse and the Rake sheet
// ---------------------------------------------------------------------------

export const GLIMPSE = {
  /** The Thicket chip: `Thicket ×2 · 5 vs 4` (attacker power vs total blocker toughness). */
  thicket: (n: number, power: number, toughness: number): string => `Thicket ×${n} · ${power} vs ${toughness}`,
  /** "Elk in the Bracken falls 🥀" in the Brink hint. */
  falls: (name: string): string => `${name} falls 🥀`,
  manyFall: (n: number): string => `${n} spirits fall 🥀`,
  /** One faller whose name is too long for the hint (its tile shows 🥀). */
  oneFalls: 'A spirit falls 🥀',
  you: 'You',
  nothing: 'No one is hurt',
  fallMark: '🥀',
  /** A random pick decides it (2.2 `uncertain`). */
  unsure: '?',
  /** "Elk falls 🥀 · Old Ruo −4 · if nothing changes" (5.6: if nobody adds anything more). */
  hint: (summary: string): string => `${summary} · if nothing changes`,
  ifNothingChanges: 'if nothing changes',
  /** The red chip on your life badge (LR-22). */
  lethal: 'Lethal!',
  /** The "+2 ›" chip of a crowded row (LR-03). */
  more: (n: number): string => `+${n} ›`,
  /** Accessible name of a Glimpse marker. */
  markLabel: (name: string, what: string): string => `${name}: ${what} if nothing changes`,
  /** What a marker says, read aloud: 🥀 and `?`. */
  fallsSpoken: 'falls',
  unsureSpoken: 'a random pick decides',
} as const;

export const RAKE = {
  title: 'Rake',
  /** "How Elk in the Bracken's damage is split". */
  how: 'Tap a row to add 1 damage; press and hold to clear it.',
  /** "Moss Bear · needs 3". */
  needs: (n: number): string => `needs ${n}`,
  /** The Nettle warning on a blocker's row. */
  nettle: '🌵 Nettle: it pricks back',
  /** The Overgrow row: `→ Old Ruo`. */
  toPlayer: (enemy: string): string => `→ ${enemy}`,
  /** Under the Overgrow row until it is enabled. */
  playerLocked: 'Every blocker needs lethal first',
  /** "2 left to split" / "All split". */
  left: (n: number): string => (n > 0 ? `${n} left to split` : n === 0 ? 'All split' : `${-n} too many`),
  /** The attacker line: "Fernback Elk · 5 damage". */
  power: (name: string, n: number): string => `${name} · ${n} damage`,
} as const;

/** The order sheet (5.4b) and the stake prompt (5.4d), beyond ROUND2's strings. */
export const CHOICE = {
  /** The sheet's handle collapses it to a peek of the board, and back. */
  peek: 'Peek at the board',
  restore: 'Show the order',
  /** The payment preview's label in the stake prompt. */
  pays: 'You pay',
  /** Bracket labels of a batch in the Bud sheet (5.4a). */
  bracketYours: 'Yours',
  bracketTheirs: (enemy: string): string => `${enemy}'s`,
  /** A collapsed row of copies: "×3", expanded on tap. */
  copies: (n: number): string => `×${n}`,
} as const;

/** The duel menu sheet and the log (the turn number moved here from the phase bar, 5.2). */
export const MENU = {
  /** The sheet's title; the turn number is the line under it, once (P3-PROD-06). */
  title: 'Duel menu',
  turn: (n: number): string => `Turn ${n}`,
  settings: 'Settings',
  feel: 'Feel',
  duel: 'Duel',
  /** The wake setting's one label, on the Settings screen and in the duel menu (P3-PROD-06). */
  wake: 'Wake me',
  autoEnd: 'Auto-end turn',
  autoEndHint: 'Ends your turn after a short ring when nothing is left to play. Any tap stops it.',
  sound: 'Sound',
  haptics: 'Haptics',
  calm: 'Calm motion',
  fast: 'Fast animations',
  logTitle: (n: number): string => `Duel log · Turn ${n}`,
} as const;

// ---------------------------------------------------------------------------
// The enemy turn and the recap (5.3, FC-18)
// ---------------------------------------------------------------------------

export interface SleptRecap {
  casts: string[];
  attackers: number;
  lifeLost: number;
}

/**
 * "While you slept: Old Ruo cast Receding Wave, attacked with 2, you lost 3." (5.3, FC-18).
 * Null when nothing happened worth telling.
 */
export function whileYouSlept(enemy: string, r: SleptRecap): string | null {
  const parts: string[] = [];
  if (r.casts.length === 1) parts.push(`cast ${r.casts[0]}`);
  else if (r.casts.length === 2) parts.push(`cast ${r.casts[0]} and ${r.casts[1]}`);
  else if (r.casts.length > 2) parts.push(`cast ${r.casts.length} cards`);
  if (r.attackers > 0) parts.push(`attacked with ${r.attackers}`);
  if (parts.length === 0 && r.lifeLost <= 0) return null;
  const did = parts.length > 0 ? `${enemy} ${parts.join(', ')}` : `${enemy}'s turn passed`;
  return r.lifeLost > 0 ? `While you slept: ${did}, you lost ${r.lifeLost}.` : `While you slept: ${did}.`;
}

// ---------------------------------------------------------------------------
// Round 2 (WP-08 shows these; listed here so the copy test covers them)
// ---------------------------------------------------------------------------

export const ROUND2 = {
  orderInstruction: 'The top one unfurls first. Tap ↑ to move one up.',
  orderInstructionDrag: 'The top one unfurls first. Tap ↑ or drag ≡ to reorder.',
  /** "Move Someone Brought Matches up" (↑ aria-label). */
  moveUp: (card: string): string => `Move ${card} up`,
  /** "Move Someone Brought Matches" (grip aria-label, if drag ships). */
  move: (card: string): string => `Move ${card}`,
  /** The locked row of the enemy's same-moment abilities. */
  lockedRow: (enemy: string, n: number, before: boolean): string =>
    n === 1
      ? `${enemy}'s ability · unfurls ${before ? 'before' : 'after'} yours`
      : `${enemy}'s abilities ×${n} · unfurl ${before ? 'before' : 'after'} yours`,
  reaim: 'Its target is gone: choose another',
  stakeQuestion: (n: number, card: string): string => `Stake ${n} to keep ${card} budding?`,
  stakeSubline: (nip: string): string => `If you don't, ${nip} nips it.`,
  stakeLogYou: (n: number, card: string): string => `You stake ${n}: ${card} keeps budding.`,
  stakeLogYouDecline: (n: number, enemy: string, card: string): string => `You don't stake ${n}: ${enemy} nips ${card}.`,
  stakeLogYouCant: (n: number, enemy: string, card: string): string => `You can't stake ${n}: ${enemy} nips ${card}.`,
  stakeLogThem: (enemy: string, n: number, card: string): string => `${enemy} stakes ${n}: ${card} keeps budding.`,
  stakeLogThemDecline: (enemy: string, n: number, card: string): string => `${enemy} doesn't stake ${n}: you nip ${card}.`,
  /** Ability log lines (the engine writes them; the copy test checks the shapes). */
  abilityBuds: (card: string): string => `${card}'s ability buds.`,
  abilityUnfurls: (card: string): string => `${card}'s ability unfurls.`,
  abilityDrops: (card: string): string => `${card}'s ability drops: its target is gone.`,
  abilityNoTarget: (card: string): string => `${card}'s ability finds no target.`,
  abilityFades: (card: string): string => `The Bud can hold no more: ${card}'s ability fades.`,
  youNipAbility: (card: string): string => `You nip ${card}'s ability.`,
  /** "Someone Brought Matches · On arrival → your Elk in the Bracken" (Bud row). */
  abilityRow: (card: string, label: string, target?: string): string => (target ? `${card} · ${label} → ${target}` : `${card} · ${label}`),
} as const;

// ---------------------------------------------------------------------------
// Everything, for the copy test
// ---------------------------------------------------------------------------

const SAMPLE = { enemy: 'Old Ruo', card: 'Someone Brought Matches', long: 'March of the Hollow Pilgrims', target: 'your Elk in the Bracken', nip: 'What the Heron Asks' };

/** Every label that sits on a button or chip: 0b.5's three words and 12 characters apply. */
export function allLabels(): string[] {
  return [...Object.values(BUTTON), attackN(8), stakeN(2), budCount(12), ...Object.values(TRIGGER_LABEL), ...DAY_TRACK];
}

/** Every reminder line (0b.5: at most 120 characters). */
export function allReminders(): string[] {
  return [...Object.values(STATIC)];
}

/**
 * Every string of the module, templates filled with 5.9's longest samples, for the banned
 * list. Labels and reminders are included.
 */
export function allCopy(): string[] {
  const { enemy, card, long, target, nip } = SAMPLE;
  const out: string[] = [
    ...allLabels(),
    ...allReminders(),
    ...Object.values(TITLE),
    ...Object.values(HINT),
    ...Object.values(DROP_LABEL),
    ...Object.values(RESUME_HINT),
    ...Object.values(REASON_TEXT),
    ...Object.values(REASON_GLYPH),
    ...Object.values(REASON_LABEL),
    ...Object.values(SHORT),
    theirAbility(enemy),
    GLIMPSE.thicket(2, 5, 4),
    GLIMPSE.falls(target),
    GLIMPSE.manyFall(3),
    GLIMPSE.oneFalls,
    GLIMPSE.you,
    GLIMPSE.nothing,
    GLIMPSE.hint(`${GLIMPSE.falls(card)} · ${enemy} −4`),
    GLIMPSE.lethal,
    GLIMPSE.more(2),
    GLIMPSE.markLabel(card, '−2'),
    RAKE.title,
    RAKE.how,
    RAKE.needs(3),
    RAKE.nettle,
    RAKE.toPlayer(enemy),
    RAKE.playerLocked,
    RAKE.left(2),
    RAKE.left(0),
    RAKE.left(-1),
    RAKE.power(card, 5),
    CHOICE.peek,
    CHOICE.restore,
    CHOICE.pays,
    CHOICE.bracketYours,
    CHOICE.bracketTheirs(enemy),
    CHOICE.copies(3),
    MENU.turn(12),
    MENU.settings,
    MENU.feel,
    MENU.duel,
    MENU.wake,
    MENU.autoEnd,
    MENU.autoEndHint,
    MENU.sound,
    MENU.haptics,
    MENU.calm,
    MENU.fast,
    MENU.logTitle(12),
    BUD.title,
    BUD.yours,
    BUD.theirs,
    BUD.ability,
    BUD.unfurlsNext,
    BUD.spurLife(2),
    BUD.more(2),
    BUD.chipLabel(3, 'theirs'),
    theirTurn(enemy),
    slipsIn(enemy),
    enemyBlocks(enemy),
    buddingTitle(card, target),
    buddingTitle(`${card}'s ability`, target),
    aimLine(long, target),
    targetTitle(target, true),
    considers(enemy),
    considersBlocks(enemy),
    playableHint(2),
    readyHint(1),
    beatenHint(enemy),
    tapATarget(card),
    releaseToCast(card),
    powerHint(5),
    incomingHint(4, true),
    incomingHint(4, false),
    lethalHowTo,
    blocksSub(2, 3),
    BANNER.blownIn,
    BANNER.drops(card),
    BANNER.drops(`${card}'s ability`),
    BANNER.nips('You', card),
    BANNER.nips(enemy, card),
    BANNER.stakes(enemy, 2),
    BANNER.keepsBudding(card),
    whileYouSlept(enemy, { casts: ['Receding Wave'], attackers: 2, lifeLost: 3 }) ?? '',
    whileYouSlept(enemy, { casts: ['Receding Wave', card], attackers: 0, lifeLost: 0 }) ?? '',
    whileYouSlept(enemy, { casts: [], attackers: 0, lifeLost: 2 }) ?? '',
    ROUND2.orderInstruction,
    ROUND2.orderInstructionDrag,
    ROUND2.moveUp(card),
    ROUND2.move(card),
    ROUND2.lockedRow(enemy, 2, true),
    ROUND2.lockedRow(enemy, 1, false),
    ROUND2.reaim,
    ROUND2.stakeQuestion(2, long),
    ROUND2.stakeSubline(nip),
    ROUND2.stakeLogYou(2, card),
    ROUND2.stakeLogYouDecline(2, enemy, card),
    ROUND2.stakeLogYouCant(2, enemy, card),
    ROUND2.stakeLogThem(enemy, 2, card),
    ROUND2.stakeLogThemDecline(enemy, 2, card),
    ROUND2.abilityBuds(card),
    ROUND2.abilityUnfurls(card),
    ROUND2.abilityDrops(card),
    ROUND2.abilityNoTarget(card),
    ROUND2.abilityFades(card),
    ROUND2.youNipAbility(card),
    ROUND2.abilityRow(card, TRIGGER_LABEL.arrive, target),
  ];
  return out.filter((s) => s.length > 0);
}
