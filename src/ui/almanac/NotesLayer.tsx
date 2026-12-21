/**
 * The one-time Almanac notes in play (plan 5.11). Mounted beside the duel board (it loads with
 * the board's chunk). It reads every new duel state from the store, queues the notes whose
 * moment came (`duel/notes.ts`), and shows one at a quiet moment: the board shows the store's
 * duel and has played its animations, no decision beat, opening hand or sheet is up, and the
 * game is waiting for you. At most one note per moment; the rest wait for a later one. With
 * Tips off, none shows.
 *
 * A note is saved as seen when it is closed (Got it, Read more, Back), so it never shows
 * twice; a card that goes away unread (the screen remounted under it) shows again later.
 * Every note stays readable in the Almanac.
 *
 * While a card is up the board counts it as an open sheet (`overlay.ts`): the auto-end ring
 * stops and the enemy waits, so the turn never ends behind a note (P10-ALM-01). A card refused
 * in the hand preview reaches this layer as a refusal, like a toast (P10-ALM-02).
 */
import { useEffect, useRef, useState } from 'preact/hooks';
import { whoMustAct } from '../../engine';
import type { DuelState } from '../../engine';
import { getState, subscribe } from '../store';
import { Icon } from '../components/icons';
import { Modal } from '../components/Sheet';
import { Button } from '../components/Button';
import { NOTE, NOTE_UI } from '../duel/copy';
import type { NoteId } from '../duel/copy';
import { eventNotes, pickNote } from '../duel/notes';
import { openAlmanac } from './nav';
import { NOTE_ICON } from './noteIcons';
import { boardMark, onRefusal, setNoteUp } from './overlay';
import { noteStats, notesOn, rememberSeen, seenNote } from './seen';
import './note.css';

/** How often the layer looks for a quiet moment while it has something to show. */
const POLL_MS = 250;

/**
 * The board is still: it shows `duel` (not the state before it: renders run in a task of their
 * own, PLAY-01) and has played its animations, and no decision beat, opening hand, Almanac,
 * note or other sheet (the duel menu, a card's details) is up.
 */
function boardQuiet(duel: DuelState): boolean {
  if (typeof document === 'undefined') return false;
  const el = document.querySelector('[data-testid="duel-screen"]');
  if (!el || el.getAttribute('data-settled') !== 'true' || el.hasAttribute('data-staged')) return false;
  if (el.getAttribute('data-settled-for') !== boardMark(duel)) return false;
  return !document.querySelector('[data-testid="opening-hand"], [data-testid="almanac-sheet"], [data-testid="note-card"], .overlay');
}

/** A quiet moment: the duel waits for you and the board is still. */
function quietMoment(duel: DuelState): boolean {
  return !duel.winner && duel.phase !== 'mulligan' && duel.phase !== 'ended' && whoMustAct(duel) === 'player' && boardQuiet(duel);
}

function currentDuel(): DuelState | null {
  const run = getState().run;
  return run?.stage === 'duel' ? (run.duel ?? null) : null;
}

export function NotesLayer() {
  const [shown, setShown] = useState<NoteId | null>(null);
  /** Lets this layer's loop look again once its card closes (per layer: an old one may still be leaving). */
  const dismissRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    /** `info` notes waiting for a quiet moment. */
    const queue: NoteId[] = [];
    let prev: DuelState | null = null;
    let lastToast: string | null = getState().toast;
    /** The duel state a note last showed at: one note per moment. */
    let shownAt: DuelState | null = null;
    /** The duel state already found to have nothing to show (skips the work until it changes). */
    let emptyAt: DuelState | null = null;
    let showing = false;

    const want = (id: NoteId) => !seenNote(id);

    const read = () => {
      const st = getState();
      const duel = currentDuel();
      const toast = st.toast && st.toast !== lastToast ? st.toast : null;
      lastToast = st.toast;
      if (!duel) return;
      if (!notesOn()) {
        queue.length = 0;
        prev = duel;
        return;
      }
      if (duel !== prev || toast) {
        for (const id of eventNotes(prev, duel, { toast })) if (want(id) && !queue.includes(id)) queue.push(id);
        if (toast) emptyAt = null;
        prev = duel;
      }
    };

    const tick = () => {
      if (showing || !notesOn()) return;
      const duel = currentDuel();
      if (!duel || duel === shownAt || duel === emptyAt) return;
      if (!quietMoment(duel)) return;
      for (let i = queue.length - 1; i >= 0; i--) if (!want(queue[i])) queue.splice(i, 1);
      const pick = pickNote(queue, duel, want);
      if (!pick) {
        emptyAt = duel;
        return;
      }
      const qi = queue.indexOf(pick);
      if (qi >= 0) queue.splice(qi, 1);
      showing = true;
      shownAt = duel;
      noteStats.shown.push(pick);
      // At once, before the card paints: the board stops its auto-end ring now.
      setNoteUp(true);
      setShown(pick);
    };

    const unsub = subscribe(() => {
      read();
      tick();
    });
    // A tapped hand card's preview shows its refusal inline, with no toast (5.11 item 3).
    const offRefusal = onRefusal((reason) => {
      const duel = currentDuel();
      if (!duel || !notesOn()) return;
      for (const id of eventNotes(duel, duel, { refused: reason })) if (want(id) && !queue.includes(id)) queue.push(id);
      emptyAt = null;
      tick();
    });
    read();
    const timer = window.setInterval(tick, POLL_MS);
    dismissRef.current = () => {
      showing = false;
    };
    return () => {
      unsub();
      offRefusal();
      window.clearInterval(timer);
      dismissRef.current = null;
      setNoteUp(false);
    };
  }, []);

  if (!shown) return null;
  const close = () => {
    rememberSeen([shown]);
    dismissRef.current?.();
    setNoteUp(false);
    setShown(null);
  };
  return (
    <NoteCard
      id={shown}
      onClose={close}
      onMore={() => {
        close();
        openAlmanac({ section: 'notes', note: shown });
      }}
    />
  );
}

/** A card-sized note: a tiny illustration, the title, the reminder line, and `Got it`. */
export function NoteCard({ id, onClose, onMore }: { id: NoteId; onClose: () => void; onMore: () => void }) {
  const note = NOTE[id];
  return (
    <Modal
      open
      onClose={onClose}
      hideClose
      class="note-card"
      footer={
        <div class="note-actions">
          <Button variant="ghost" onClick={onMore} data-testid="note-more">
            {NOTE_UI.readMore}
          </Button>
          <Button variant="primary" onClick={onClose} data-testid="note-got-it">
            {NOTE_UI.gotIt}
          </Button>
        </div>
      }
    >
      <div class="note-body" data-testid="note-card" data-note={id}>
        <div class="note-art" aria-hidden="true">
          <span class="note-ring note-ring-a" />
          <span class="note-ring note-ring-b" />
          <span class="note-medal">
            <Icon name={NOTE_ICON[id]} />
          </span>
        </div>
        <h2 class="note-title">{note.title}</h2>
        <p class="note-line">{note.line}</p>
        {note.more && <p class="note-more">{note.more}</p>}
      </div>
    </Modal>
  );
}
