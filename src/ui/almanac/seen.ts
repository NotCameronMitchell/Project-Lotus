/**
 * Which one-time notes and welcome pages the player has seen (`meta.seenNotes`, plan 5.11),
 * and whether notes show at all (`settings.tips`). Small on purpose: Home and the App shell
 * import it, so it sits in the main chunk; the Almanac and the note layer load lazily.
 */
import { actions, getState } from '../store';
import { hasSeenNote, markNotesSeen } from '../../run/meta';

/**
 * Smoke builds keep notes and the welcome page off until a scene turns them on
 * (`window.__lotusNotes`, smokeHooks.ts), so the other scenes and the perf traces see the
 * game as before.
 */
let onInThisBuild = import.meta.env.MODE !== 'smoke';

/** Smoke scenes only: turn notes and the welcome page on or off. */
export function setNotesInBuild(on: boolean): void {
  onInThisBuild = on;
  for (const fn of listeners) fn();
}

/** Seen this session, so a note never shows twice even before the save lands. */
const session = new Set<string>();
const listeners = new Set<() => void>();

/** Called when the seen list or the build switch changes (the Almanac's "new" marks). */
export function onSeenChange(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** Whether one-time notes may show now: the Tips setting (5.10, 5.11). */
export function notesOn(): boolean {
  return onInThisBuild && getState().meta.settings.tips;
}

/** Whether the welcome page may show (first launch; it ignores Tips, like a title page). */
export function welcomeOn(): boolean {
  return onInThisBuild;
}

export function seenNote(id: string): boolean {
  return session.has(id) || hasSeenNote(getState().meta, id);
}

type WithMark = typeof actions & {
  markNotesSeen?: (ids: readonly string[]) => void;
};

/** Remembers notes as seen, in the save. */
export function rememberSeen(ids: readonly string[]): void {
  const fresh = ids.filter((id) => !seenNote(id));
  if (fresh.length === 0) return;
  for (const id of fresh) session.add(id);
  const store = actions as WithMark;
  if (typeof store.markNotesSeen === 'function') {
    store.markNotesSeen(fresh);
  } else {
    // Until the store has its own action (notes/wp-18-gate-store.patch): add the ids to the
    // current meta's list, then save it through setSettings, which writes the whole meta.
    const meta = getState().meta;
    const next = markNotesSeen(meta, fresh);
    if (next !== meta) {
      meta.seenNotes.splice(0, meta.seenNotes.length, ...next.seenNotes);
      actions.setSettings({});
    }
  }
  for (const fn of listeners) fn();
}

/** The notes shown this session, in order (read by the smoke scenes; tiny). */
export const noteStats: { shown: string[] } = { shown: [] };

/** Smoke scenes only: forget this session's seen ids (the save keeps its own). */
export function forgetSessionSeen(): void {
  session.clear();
}
