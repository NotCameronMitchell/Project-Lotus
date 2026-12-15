/**
 * Screens loaded on demand (the code split of plan 2.5's bundle budget): each
 * meta screen and the duel screen is its own chunk. The service worker
 * precaches every chunk from Vite's build manifest, so they load offline too.
 *
 * App preloads all of them at the first idle moment after start, and a
 * navigation waits (briefly) for its screen's chunk before it renders, so a
 * screen never flashes a placeholder in practice. A chunk that fails to load
 * shows a Try again panel and offers the update toast: online, a missing chunk
 * means a new version replaced this one (FC-08).
 */
import { h } from 'preact';
import type { ComponentType, JSX } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { chunkFailed } from './appUpdate';

export interface LazyScreen<P extends object> {
  (props: P): JSX.Element;
  /** Start loading the chunk (once); resolves when the screen can render. */
  preload(): Promise<void>;
  /** Whether the chunk is in (the screen renders at once). */
  loaded(): boolean;
}

/** The copy of the load-failure panel. */
export const LOAD_FAILED_COPY = {
  title: 'This part of the garden didn’t load',
  sub: 'Check your connection, then try again. Your progress is saved.',
  retry: 'Try again',
} as const;

/** A screen whose code comes from `load` (a dynamic import). */
export function lazyScreen<P extends object>(load: () => Promise<ComponentType<P>>): LazyScreen<P> {
  let comp: ComponentType<P> | null = null;
  let pending: Promise<void> | null = null;

  const preload = (): Promise<void> => {
    if (comp) return Promise.resolve();
    pending ??= load().then(
      (c) => {
        comp = c;
      },
      (err: unknown) => {
        pending = null;
        throw err;
      },
    );
    return pending;
  };

  function Screen(props: P): JSX.Element {
    const [attempt, setAttempt] = useState(0);
    const [failed, setFailed] = useState(false);
    const [, setLoaded] = useState(false);
    useEffect(() => {
      if (comp) return undefined;
      let live = true;
      preload().then(
        () => live && setLoaded(true),
        (err: unknown) => {
          chunkFailed(err);
          if (live) setFailed(true);
        },
      );
      return () => {
        live = false;
      };
    }, [attempt]);
    if (comp) return h(comp, props) as JSX.Element;
    if (failed)
      return (
        <div class="screen" data-testid="screen-load-failed">
          <div class="panel error-panel stack">
            <div class="h2">{LOAD_FAILED_COPY.title}</div>
            <p class="small muted">{LOAD_FAILED_COPY.sub}</p>
            <button
              type="button"
              class="btn btn-primary btn-md"
              onClick={() => {
                setFailed(false);
                setAttempt((n) => n + 1);
              }}
            >
              <span class="btn-label">{LOAD_FAILED_COPY.retry}</span>
            </button>
          </div>
        </div>
      );
    return <div class="screen screen-loading" aria-busy="true" />;
  }

  const lazy = Screen as LazyScreen<P>;
  lazy.preload = preload;
  lazy.loaded = () => comp !== null;
  return lazy;
}

/** Load each screen in turn at idle moments, so later navigations find their code in memory. */
export function preloadAtIdle(screens: ReadonlyArray<{ preload(): Promise<void> }>): void {
  const idle = (cb: () => void) => {
    const ric = (globalThis as { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number }).requestIdleCallback;
    if (ric) ric(cb, { timeout: 2000 });
    else setTimeout(cb, 200);
  };
  let i = 0;
  const next = () => {
    if (i >= screens.length) return;
    const s = screens[i++];
    s.preload().then(
      () => idle(next),
      // Offline before the worker cached anything: try again on the next visit.
      () => undefined,
    );
  };
  idle(next);
}
