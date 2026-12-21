/**
 * Which welcome page a save gets on the first launch of v0.3.1 (FC-01, 5.11): the 3-panel
 * welcome for a new player, "What's new in the Bud" for anyone who played v0.2 or v0.3.0.
 * Main chunk (Home decides before the welcome's own chunk loads), so it stays tiny.
 */
import type { MetaState, RunState } from '../../engine';

export type WelcomeKind = 'welcome' | 'whatsNew';

/** The seen ids of the two pages (in `meta.seenNotes`). Either one marks both. */
export const WELCOME_IDS: readonly string[] = ['welcome', 'whatsNew'];

/** Whether this save has played before. */
export function playedBefore(meta: MetaState, run: RunState | null): boolean {
  return (
    !!run ||
    meta.stats.runsStarted > 0 ||
    meta.petals > 0 ||
    meta.unlocks.length > 0 ||
    Object.values(meta.upgrades ?? {}).some((n) => typeof n === 'number' && n > 0)
  );
}

export function welcomeKind(meta: MetaState, run: RunState | null): WelcomeKind {
  return playedBefore(meta, run) ? 'whatsNew' : 'welcome';
}
