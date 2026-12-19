/**
 * Smoke builds only (`vite build --mode smoke`, loaded from main.tsx): `window.__lotusNotes`,
 * the notes tour's switch and probes (WP-18). Notes and the welcome page are off in smoke
 * builds until a scene turns them on here, so the other scenes see the game as before.
 * Production builds never import this module.
 */
import { NOTE_IDS } from '../duel/copy';
import { actions, getState } from '../store';
import { openAlmanac } from './nav';
import type { AlmanacTarget } from './nav';
import { forgetSessionSeen, noteStats, rememberSeen, seenNote, setNotesInBuild } from './seen';

export interface NotesHooks {
  /** Turn notes (and the welcome page) on or off for this page. */
  enable(on: boolean): void;
  /** Every note id, in the Almanac's order. */
  ids: readonly string[];
  /** The notes shown so far, in order. */
  shown(): string[];
  /** The ids in the save's `seenNotes`. */
  saved(): string[];
  /** Whether a note counts as seen (save or session). */
  seen(id: string): boolean;
  /** Mark notes as seen (to isolate one note in a scene). */
  markSeen(ids: readonly string[]): void;
  /** Forget this session's seen ids and the shown log (the save keeps its own). */
  resetSession(): void;
  /**
   * Leave exactly these ids seen (in the save and this session), the shown log cleared:
   * `setSeen([...others])` isolates one note for a scene, `setSeen(['welcome', 'whatsNew'])`
   * makes every note new again.
   */
  setSeen(ids: readonly string[]): void;
  /** Open the Almanac at a section, entry or note (as a link in the app would). */
  open(target: AlmanacTarget): void;
}

declare global {
  interface Window {
    __lotusNotes?: NotesHooks;
  }
}

export function installNotesHooks(): void {
  window.__lotusNotes = {
    enable: setNotesInBuild,
    ids: NOTE_IDS,
    shown: () => [...noteStats.shown],
    saved: () => [...getState().meta.seenNotes],
    seen: seenNote,
    markSeen: rememberSeen,
    resetSession: () => {
      forgetSessionSeen();
      noteStats.shown.length = 0;
    },
    setSeen: (ids) => {
      forgetSessionSeen();
      noteStats.shown.length = 0;
      const meta = getState().meta;
      meta.seenNotes.splice(0, meta.seenNotes.length, ...ids);
      // Saves the whole meta (seenNotes included).
      actions.setSettings({});
    },
    open: openAlmanac,
  };
}
