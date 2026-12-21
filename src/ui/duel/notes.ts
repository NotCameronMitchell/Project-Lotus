/**
 * When the one-time Almanac notes fire (plan 5.11, Drop 2). Pure functions over duel states:
 * the note layer (`src/ui/almanac/NotesLayer.tsx`) calls `notesFor` on every new duel state,
 * queues what it returns, and shows one note at a quiet moment.
 *
 * Two kinds of note:
 * - `now` notes explain the moment in front of the player (a choice, a chip, a step). They
 *   show only while `holds` is still true; a moment that passed unseen fires again later.
 * - `info` notes explain something that happened (a Nip, a drop, the first budding card).
 *   They wait in the queue for the next quiet moment.
 *
 * Detection reads only what the player can see: their own hand, the board, the Bud and the
 * events of the last action.
 */
import { canBlock, getCardDef, getEnergy, hasSay, isSick, isWindsown, whoMustAct } from '../../engine';
import type { BudItem, DuelState, GameEvent } from '../../engine';
import { NOTE_IDS, REASON_TEXT } from './copy';
import type { NoteId } from './copy';
import { tailwindOf } from './energyMeters';
import { readyAttackers, spurGems } from './logic';
import { rakeAttackers } from './thicket';

export type NoteKind = 'now' | 'info';

/** Which notes need their moment to still hold when they show. */
export const NOTE_KIND: Record<NoteId, NoteKind> = {
  energy: 'now',
  attack: 'now',
  block: 'now',
  fallen: 'info',
  bud: 'info',
  windsown: 'now',
  handsown: 'info',
  spur: 'now',
  arrived: 'now',
  tailwind: 'now',
  nip: 'info',
  drop: 'info',
  offering: 'info',
  thicket: 'now',
  rake: 'now',
  brink: 'now',
  tillDawn: 'info',
  ability: 'info',
  order: 'now',
  both: 'info',
  stake: 'now',
  resumeSay: 'now',
};

/**
 * Which note goes first when several wait at one moment: the decision in front of the player
 * first (a choice, then combat), then what just happened, then the general basics.
 */
export const NOTE_RANK: readonly NoteId[] = [
  'order',
  'stake',
  'resumeSay',
  'block',
  'thicket',
  'rake',
  'brink',
  'nip',
  'drop',
  'offering',
  'both',
  'ability',
  'bud',
  'handsown',
  'energy',
  'attack',
  'arrived',
  'spur',
  'windsown',
  'tailwind',
  'fallen',
  'tillDawn',
];

/** The reasons a card is refused outside a main phase (5.11 item 3): a toast or the hand preview's line. */
const REFUSED_TOASTS: readonly string[] = [REASON_TEXT.handsown, REASON_TEXT.mainOnly];

/** Extra input besides the duel states. */
export interface NoteCtx {
  /** The toast the last action raised (a drag dropped outside your main phase), if any. */
  toast?: string | null;
  /** The reason a tapped hand card's preview shows (Play disabled, no toast), if any (P10-ALM-02). */
  refused?: string | null;
}

const isMainPhase = (s: DuelState): boolean => s.phase === 'main1' || s.phase === 'main2';
const playerActs = (s: DuelState): boolean => !s.winner && s.phase !== 'mulligan' && s.phase !== 'ended' && whoMustAct(s) === 'player';

/** Your own main phase with nothing budding: the moment the basics are about. */
function ownMain(s: DuelState): boolean {
  return playerActs(s) && s.active === 'player' && isMainPhase(s) && s.bud.length === 0 && s.choices.length === 0;
}

/** You are choosing blocks. */
function blocking(s: DuelState): boolean {
  return playerActs(s) && s.phase === 'declareBlockers' && s.active === 'enemy' && s.choices.length === 0 && !!s.combat;
}

/** Some attacker can be blocked by two or more of your spirits: a Thicket you can make (5.11 item 4). */
export function canMakeThicket(s: DuelState): boolean {
  if (!blocking(s) || !s.combat) return false;
  const mine = s.players.player.spirits;
  return s.combat.attackers.some((a) => mine.filter((b) => canBlock(s, b.uid, a)).length >= 2);
}

/** Some batch among these Bud items holds abilities of both sides. */
function twoSided(items: readonly BudItem[]): boolean {
  const owners = new Map<string, Set<string>>();
  for (const item of items) {
    if (item.source.kind !== 'trigger') continue;
    const set = owners.get(item.batch) ?? new Set<string>();
    set.add(item.controller);
    owners.set(item.batch, set);
  }
  return [...owners.values()].some((set) => set.size > 1);
}

/** A batch in the Bud holds abilities of both sides (5.11 item 16, the APNAP tip). */
export function bothSidesBatch(s: DuelState): boolean {
  return twoSided(s.bud);
}

/** Whether the moment of a `now` note holds in this state. `info` notes always hold. */
export function holds(id: NoteId, s: DuelState): boolean {
  if (NOTE_KIND[id] === 'info') return true;
  switch (id) {
    case 'energy':
      return ownMain(s);
    case 'attack':
      return ownMain(s) && s.phase === 'main1' && readyAttackers(s).length > 0;
    case 'block':
      return blocking(s);
    case 'thicket':
      return canMakeThicket(s);
    case 'rake':
      return playerActs(s) && rakeAttackers(s).length > 0;
    case 'brink':
      return s.phase === 'brink' && s.resume === null && s.bud.length === 0 && hasSay(s, 'player') && s.priority === 'player';
    case 'spur':
      return playerActs(s) && [...spurGems(s).values()].some((g) => g.state === 'ready');
    case 'arrived':
      return ownMain(s) && s.players.player.spirits.some((sp) => isSick(s, sp.uid));
    case 'windsown':
      return playerActs(s) && s.players.player.hand.some((c) => isWindsown(getCardDef(c.defId)));
    case 'tailwind':
      return playerActs(s) && tailwindOf(s, getEnergy(s, 'player').total) !== null;
    case 'order':
      return !s.winner && s.choices[0]?.kind === 'order' && s.choices[0].player === 'player';
    case 'stake':
      return !s.winner && s.choices[0]?.kind === 'stake' && s.choices[0].player === 'player';
    case 'resumeSay':
      return s.resume !== null && hasSay(s, 'player');
    default:
      return false;
  }
}

const has = (events: readonly GameEvent[], pred: (e: GameEvent) => boolean): boolean => events.some(pred);

/**
 * The `info` notes the step from `prev` to `next` brings: what the last action did (its
 * events), what is budding, and a refused card's toast. `prev` is null for the first state
 * the layer sees (its events are still read: they are the action that led to it).
 */
export function eventNotes(prev: DuelState | null, next: DuelState, ctx: NoteCtx = {}): NoteId[] {
  if (next.phase === 'mulligan') return [];
  const out = new Set<NoteId>();
  if (prev !== next) {
    const ev = next.events;
    if (has(ev, (e) => e.type === 'budAdded') || next.bud.length > 0) out.add('bud');
    if (has(ev, (e) => e.type === 'budAdded' && e.item.source.kind === 'trigger') || next.bud.some((b) => b.source.kind === 'trigger'))
      out.add('ability');
    // Also when the batch budded and unfurled inside one action (nobody held a play).
    const added = ev.flatMap((e) => (e.type === 'budAdded' ? [e.item] : []));
    if (bothSidesBatch(next) || twoSided(added)) out.add('both');
    if (has(ev, (e) => e.type === 'dropped')) out.add('drop');
    if (has(ev, (e) => e.type === 'nipped')) out.add('nip');
    if (has(ev, (e) => e.type === 'offered')) out.add('offering');
    if (prev && fallenGrew(prev, next)) out.add('fallen');
    if (!next.winner && next.active === 'enemy') out.add('tillDawn');
  }
  if ([ctx.toast, ctx.refused].some((r) => !!r && REFUSED_TOASTS.includes(r))) out.add('handsown');
  return NOTE_IDS.filter((id) => out.has(id));
}

/** The `now` notes whose moment holds in `s`, skipping those `want` turns down (seen ones). */
export function momentNotes(s: DuelState, want: (id: NoteId) => boolean = () => true): NoteId[] {
  if (s.phase === 'mulligan' || s.winner) return [];
  return NOTE_IDS.filter((id) => NOTE_KIND[id] === 'now' && want(id) && holds(id, s));
}

/** You are choosing attackers or blockers (the bar's attack or block step). */
function choosingCombat(s: DuelState): boolean {
  if (!playerActs(s) || s.priority !== null || s.choices.length > 0) return false;
  return (s.phase === 'declareAttackers' && s.active === 'player') || (s.phase === 'declareBlockers' && s.active === 'enemy');
}

/**
 * Whether note `id` may show in `s`. A `now` note needs its moment (`holds`). An `info` note
 * waits while you choose attackers or blockers: it is not about that choice. The Bud note
 * shows only while something buds or in your own main phase, where its lines fit; it waits
 * through the rest of the turn (PLAY-02).
 */
export function fits(id: NoteId, s: DuelState): boolean {
  if (NOTE_KIND[id] === 'now') return holds(id, s);
  if (choosingCombat(s)) return false;
  if (id === 'bud') return s.bud.length > 0 || ownMain(s);
  return true;
}

/**
 * The note to show at a quiet moment: of the waiting `info` notes and the moment's own `now`
 * notes, the first by `NOTE_RANK` that fits `s`. Null when none does (the rest keep waiting).
 */
export function pickNote(waiting: readonly NoteId[], s: DuelState, want: (id: NoteId) => boolean = () => true): NoteId | null {
  const now = momentNotes(s, want);
  return [...new Set<NoteId>([...waiting, ...now])].filter((id) => want(id) && fits(id, s)).sort(byRank)[0] ?? null;
}

/** Both kinds at once, in `NOTE_IDS` order (the tests read it this way). */
export function notesFor(prev: DuelState | null, next: DuelState, ctx: NoteCtx = {}): NoteId[] {
  const out = new Set<NoteId>([...eventNotes(prev, next, ctx), ...momentNotes(next)]);
  return NOTE_IDS.filter((id) => out.has(id));
}

/** A card went to either Fallen pile. */
function fallenGrew(prev: DuelState, next: DuelState): boolean {
  return (
    next.players.player.graveyard.length > prev.players.player.graveyard.length ||
    next.players.enemy.graveyard.length > prev.players.enemy.graveyard.length
  );
}

/** Sorts waiting notes by `NOTE_RANK`. */
export function byRank(a: NoteId, b: NoteId): number {
  return NOTE_RANK.indexOf(a) - NOTE_RANK.indexOf(b);
}
