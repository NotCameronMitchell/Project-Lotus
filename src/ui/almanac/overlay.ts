/**
 * What the duel board and the note layer tell each other (5.11 with FC-11).
 *
 * - The note layer says when a note card is up. The board counts it, and the Almanac sheet,
 *   as an open sheet: the auto-end ring stops and the enemy waits, so nothing happens unseen
 *   behind the card (P10-ALM-01).
 * - The board says when a hand card was refused in its preview (a tap shows the reason inline
 *   and no toast), so the Handsown note fires on the tap path too (5.11 item 3, P10-ALM-02).
 * - The board marks which duel state its `data-settled` is about (`boardMark`), so the note
 *   layer never takes the last state's "settled" for the new one (PLAY-01).
 *
 * Tiny, and free of the duel and Almanac code, so both chunks can import it.
 */
import { useEffect, useState } from 'preact/hooks';
import { useAlmanacTarget } from './nav';

const marks = new WeakMap<object, string>();
let nextMark = 1;

/**
 * A short id for one duel state object (the same object always gets the same id). The board
 * writes it as `data-settled-for` beside `data-settled`; the note layer compares it with the
 * store's duel. Renders run in a task of their own (PF-01), so right after a store change the
 * DOM still shows the last state, settled: without the mark a note opened before the cast,
 * its unfurl and its arrivals had played, and covered them (PLAY-01).
 */
export function boardMark(state: object): string {
  let m = marks.get(state);
  if (!m) {
    m = String(nextMark++);
    marks.set(state, m);
  }
  return m;
}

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
