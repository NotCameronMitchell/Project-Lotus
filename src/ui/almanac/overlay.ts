/**
 * What the duel board and the note layer tell each other (5.11 with FC-11).
 *
 * - The note layer says when a note card is up. The board counts it, and the Almanac sheet,
 *   as an open sheet: the auto-end ring stops and the enemy waits, so nothing happens unseen
 *   behind the card (P10-ALM-01).
 * - The board says when a hand card was refused in its preview (a tap shows the reason inline
 *   and no toast), so the Handsown note fires on the tap path too (5.11 item 3, P10-ALM-02).
 *
 * Tiny, and free of the duel and Almanac code, so both chunks can import it.
 */
import { useEffect, useState } from 'preact/hooks';
import { useAlmanacTarget } from './nav';

let noteUp = false;
const noteListeners = new Set<(on: boolean) => void>();

/** The note layer: a note card is up (true) or closed (false). */
export function setNoteUp(on: boolean): void {
  if (noteUp === on) return;
  noteUp = on;
  for (const fn of noteListeners) fn(on);
}

export function isNoteUp(): boolean {
  return noteUp;
}

/** True while a note card or the Almanac sheet covers the screen. */
export function useOverlayUp(): boolean {
  const [note, setNote] = useState(noteUp);
  useEffect(() => {
    noteListeners.add(setNote);
    setNote(noteUp);
    return () => {
      noteListeners.delete(setNote);
    };
  }, []);
  // Both hooks run on every render (no short-circuit), so the hook order never changes.
  const almanac = useAlmanacTarget();
  return note || almanac !== null;
}

const refusedListeners = new Set<(reason: string) => void>();

/** The board: a hand card's preview shows this refusal reason (no toast is raised). */
export function noteRefusal(reason: string): void {
  for (const fn of refusedListeners) fn(reason);
}

/** The note layer listens for refusals shown in the hand preview. */
export function onRefusal(fn: (reason: string) => void): () => void {
  refusedListeners.add(fn);
  return () => {
    refusedListeners.delete(fn);
  };
}
