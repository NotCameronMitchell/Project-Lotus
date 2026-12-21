/**
 * The duel screen. The board itself (`duel/DuelBoard.tsx`, every duel module and duel.css) is
 * its own chunk, loaded on demand and fetched at idle soon after start, so the main bundle
 * stays inside its budget (2.5). Until it has loaded, the screen shows the duel's backdrop.
 * The Almanac notes of 5.11 (`almanac/NotesLayer.tsx`) load and mount beside the board.
 */
import { useEffect, useState } from 'preact/hooks';
import type { FunctionComponent } from 'preact';
import { chunkFailed } from './parts/appUpdate';
import { LOAD_FAILED_COPY, LoadFailedPanel } from './parts/lazyScreen';

type BoardModule = { DuelBoardScreen: FunctionComponent; NotesLayer: FunctionComponent };

let loading: Promise<BoardModule> | null = null;
let loaded: BoardModule | null = null;

/** Load the duel board's chunk (once; a failed load can be tried again). */
export function loadDuelBoard(): Promise<BoardModule> {
  if (!loading) {
    loading = Promise.all([import('../duel/DuelBoard'), import('../almanac/NotesLayer')]).then(
      ([board, notes]) => (loaded = { DuelBoardScreen: board.DuelBoardScreen, NotesLayer: notes.NotesLayer }),
      (err: unknown) => {
        loading = null;
        throw err;
      },
    );
  }
  return loading;
}

// Fetch the board while the player is still on Home, the Sowing or the ladder.
if (typeof window !== 'undefined') {
  const idle = (window as { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => void }).requestIdleCallback;
  const start = () => void loadDuelBoard().catch(() => undefined);
  if (idle) idle(start, { timeout: 2500 });
  else setTimeout(start, 1200);
}

export function DuelScreen() {
  const [mod, setMod] = useState<BoardModule | null>(loaded);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (mod) return undefined;
    let live = true;
    loadDuelBoard().then(
      (m) => live && setMod(m),
      (err: unknown) => {
        // Online, a missing board chunk means a new version replaced this one: offer Refresh
        // (FC-08, P6-PROD-02), as a lazy screen's failure does.
        chunkFailed(err);
        if (live) setFailed(true);
      },
    );
    return () => {
      live = false;
    };
  }, [mod, failed]);
  if (mod)
    return (
      <>
        <mod.DuelBoardScreen />
        <mod.NotesLayer />
      </>
    );
  return (
    <div class="screen screen-fixed duel-loading" data-testid="duel-loading" aria-busy={failed ? undefined : 'true'}>
      {failed && (
        <LoadFailedPanel
          title="The duel didn’t load"
          sub={LOAD_FAILED_COPY.sub}
          testId="duel-load-failed"
          onRetry={() => setFailed(false)}
        />
      )}
    </div>
  );
}
