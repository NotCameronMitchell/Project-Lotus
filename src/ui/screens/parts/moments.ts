/**
 * The meta screens' moments (plan SH-05, 6.10, 6.11): one table of every place a
 * meta cue belongs, so the screens name a moment and WP-16 tunes the sound in one
 * spot. Each moment plays its cue once; the ones with a haptic (6.11: a draft take
 * is `medium`, an unlock `success`; AF-16: a Lotus Tree growth `success`) buzz too, and are called from the tap's own
 * handler where there is a tap (iOS only ticks inside a gesture).
 */
import { buzzFor, cue } from '../../feel';
import type { CueId, HapticMoment } from '../../feel';

export interface MetaMomentSpec {
  cue: CueId;
  haptic?: HapticMoment;
  /** Where the moment happens (the hand-off to WP-16 reads this table). */
  where: string;
}

export const META_MOMENTS = {
  /** A Sowing offer is dealt face-up: the first one, after each take and after a Reseed. */
  'sowing.deal': { cue: 'draft.deal', where: 'Sowing: an offer is dealt (the deal glint)' },
  /** A card is taken in the Sowing (tap the selected card again, or Take). */
  'sowing.take': { cue: 'draft.take', haptic: 'draft.take', where: 'Sowing: the taken card flies into the deck strip' },
  /** Reseed tapped (Sowing or Harvest). */
  reseed: { cue: 'reseed', where: 'Sowing and Harvest: Reseed replaces the offer' },
  /** The Harvest's cards are dealt face-down (the reveal), or face-up when it doesn't play. */
  'harvest.deal': { cue: 'draft.deal', where: 'Harvest: the card offer is dealt' },
  /** A Harvest card flips face-up: rare. */
  'flip.rare': { cue: 'reveal.rare', where: 'Harvest reveal: a rare card flips (gold glint)' },
  /** A Harvest card flips face-up: mythic. */
  'flip.mythic': { cue: 'reveal.mythic', where: 'Harvest reveal: a mythic card flips (iridescent burst)' },
  /** The Harvest's petals count up. */
  'petals.count': { cue: 'petals.count', where: 'Harvest reveal: the petals count up; Run end: the petals bank' },
  /** A Harvest card is taken (its Undo window opens). */
  'harvest.take': { cue: 'draft.take', haptic: 'draft.take', where: 'Harvest: Take (or tap the selected card again)' },
  /** A relic is taken (Harvest, after elites). */
  'relic.take': { cue: 'relic.take', where: 'Harvest: Take a relic (it rises from its box)' },
  /** The Keepsake rises on the "garden planted" interstitial. */
  'keepsake.reveal': { cue: 'relic.take', where: 'Garden planted: the Keepsake relic is revealed' },
  /** A card is pruned. */
  prune: { cue: 'prune', where: 'Harvest: Remove (prune) a card' },
  /** A gift from the garden: new unlocks revealed. */
  unlock: { cue: 'unlock', haptic: 'unlock', where: 'Harvest: the gift from the garden; Run end: new unlocks' },
  /** A Lotus Tree upgrade grows. */
  'tree.grow': { cue: 'tree.grow', haptic: 'tree.grow', where: 'Lotus Tree: an upgrade is bought (AF-16: petals stream to the branch)' },
  /** A Thorn (difficulty) is picked for a new run. */
  'thorn.pick': { cue: 'thorn.pick', where: 'Home: a Thorn level is picked in the new-run sheet' },
} as const satisfies Record<string, MetaMomentSpec>;

export type MetaMoment = keyof typeof META_MOMENTS;

/** Play a meta moment: its cue, and its haptic if it has one. */
export function metaMoment(moment: MetaMoment): void {
  const spec: MetaMomentSpec = META_MOMENTS[moment];
  cue(spec.cue);
  if (spec.haptic) buzzFor(spec.haptic);
}

/** Moments already played for a key in this page's life (`metaMomentOnce`). */
const played = new Set<string>();

/**
 * Play a moment that belongs to a screen's arrival once per `key` (SH-05: every meta cue
 * fires once on its screen), so a re-mount of the same screen for the same moment (Home
 * and back, a deck overlay) stays quiet. Returns whether it played.
 */
export function metaMomentOnce(moment: MetaMoment, key: string): boolean {
  const k = `${moment}@${key}`;
  if (played.has(k)) return false;
  played.add(k);
  metaMoment(moment);
  return true;
}

/** Forget the once-keys (tests). */
export function resetMetaMomentsOnce(): void {
  played.clear();
}
