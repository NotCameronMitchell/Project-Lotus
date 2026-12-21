/**
 * The duel's sound cues and haptics (SH-02, plan 6.10 and 6.11).
 *
 * Every duel cue goes through `duelCue`, which also counts it, so smoke can check that
 * each cue of 6.10 fires in its scripted duel (WP-10's acceptance; the smoke build's dev
 * hooks in devHooks.ts read `cueStats`). Counting is of requests: a cue the audio engine
 * drops (sound off, not unlocked yet, rate-limited) still counts, since the duel asked for
 * it at the right moment.
 *
 * Haptics follow 6.11: moments of your own gesture buzz inside the tap (so they tick on
 * iPhone); moments without one (a hit on their turn, a fall, a wake) buzz only where the
 * Vibration API exists (Android), through `duelBuzz`.
 */
import { buzz, cue, ELEMENT_FAMILIES, haptics } from '../feel';
import type { CueBase, CueHandle, CueId, ElementVariant, HapticPattern, PlayOptions } from '../feel';

/**
 * The duel cue set of 6.10 (SH-02): the UI, card, Bud, combat, turn-flow and duel-end cues.
 * `lethal.loop` is left out: AF-14 plays it through `duelLoop` while your life is low (louder
 * when lethal is on the board). The meta cues are WP-12's and WP-16's (SH-05).
 */
export const DUEL_CUES = [
  'ui.tap',
  'ui.back',
  'ui.invalid',
  'ui.toggle',
  'card.lift',
  'card.flick',
  'card.land',
  'card.cast',
  'shrine.play',
  'energy.gain',
  'bud.close',
  'bud.slipin',
  'bud.unfurl',
  'bud.nip',
  'bud.drop',
  'bud.stake',
  'budding.alert',
  'spur.use',
  'bud.ability',
  'choice.open',
  'combat.attack',
  'combat.block',
  'combat.thicket',
  'combat.hit.spirit',
  'combat.hit.player',
  'spirit.fall',
  'heal',
  'buff',
  'debuff',
  'turn.mine',
  'turn.theirs',
  'window.rustle',
  'window.dusk',
  'duel.win',
  'duel.lose',
  'extraTurn',
  'wheel',
  'wilt',
] as const satisfies readonly CueBase[];

export type DuelCueBase = (typeof DUEL_CUES)[number];

/** A cue at a moment of the effects timeline (ms after the batch starts). */
export interface TimedCue {
  id: CueId;
  at: number;
  opts?: PlayOptions;
}

/** The base id of a cue (`card.land.ember` → `card.land`). */
export function cueBase(id: string): string {
  for (const fam of ELEMENT_FAMILIES) if (id.startsWith(`${fam}.`)) return fam;
  return id;
}

/** How many times each duel cue base was asked for (and `bud.ability` once per batch). */
export const cueStats: Record<string, number> = {};

/** Batches of `bud.ability` already counted (a batch of copies plays once, 6.10). */
const countedBatches = new Set<string>();

export function resetCueStats(): void {
  for (const k of Object.keys(cueStats)) delete cueStats[k];
  countedBatches.clear();
}

/** Play a duel cue (and count it). */
export function duelCue(id: CueId, opts?: PlayOptions): void {
  const base = cueBase(id);
  const batchKey = opts?.batch !== undefined ? `${base}:${opts.batch}` : null;
  if (!batchKey || !countedBatches.has(batchKey)) {
    cueStats[base] = (cueStats[base] ?? 0) + 1;
    if (batchKey) countedBatches.add(batchKey);
  }
  try {
    cue(id, opts);
  } catch (err) {
    console.error('[lotus] cue failed', err);
  }
}

/**
 * Play a looping duel cue and return its handle (stop it to end the loop). `count` false
 * leaves the count alone, for a retry of a loop the engine dropped.
 */
export function duelLoop(id: CueId, opts?: PlayOptions, count = true): CueHandle | null {
  if (count) cueStats[cueBase(id)] = (cueStats[cueBase(id)] ?? 0) + 1;
  try {
    return cue(id, opts);
  } catch (err) {
    console.error('[lotus] cue failed', err);
    return null;
  }
}

/** The element timbre of a card (its first element; colorless cards use the neutral one). */
export function elOf(elements: readonly string[] | undefined): ElementVariant {
  return ((elements && elements[0]) || 'none') as ElementVariant;
}

/** A haptic at a moment with no gesture of yours: only where the Vibration API exists (6.11). */
export function duelBuzz(name: HapticPattern): void {
  if (haptics.path() === 'vibrate') buzz(name);
}
