import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { actions, useStore } from '../store';
import { applyUpdate, dismissUpdate, onUpdateChange, updateState } from '../screens/parts/appUpdate';
import { toastSpot } from './toastSpot';
import type { Box } from './toastSpot';

/** The update toast's copy (FC-08). */
export const UPDATE_COPY = {
  text: 'A new version of Lotus is ready.',
  refresh: 'Refresh',
  later: 'Not now',
} as const;

/**
 * FC-08: a new version waits (or this tab is stale). Refresh activates it and
 * reloads; the run and any duel are saved, so play resumes where it was.
 */
function UpdateToast() {
  const [s, setS] = useState(updateState);
  useEffect(() => {
    setS(updateState());
    return onUpdateChange(() => setS(updateState()));
  }, []);
  if (!s.ready) return null;
  return (
    <div class="toast-update" data-testid="update-toast">
      <span class="toast-update-text">{UPDATE_COPY.text}</span>
      <button
        type="button"
        class="btn btn-primary btn-sm toast-update-refresh"
        disabled={s.refreshing}
        onClick={() => applyUpdate()}
        data-testid="update-refresh"
      >
        <span class="btn-label">{UPDATE_COPY.refresh}</span>
      </button>
      <button
        type="button"
        class="icon-btn toast-update-close"
        aria-label={UPDATE_COPY.later}
        title={UPDATE_COPY.later}
        onClick={() => dismissUpdate()}
        data-testid="update-later"
      >
        ✕
      </button>
    </div>
  );
}

/** The toast's layout box at the wrapper's spot (not its entrance animation, which moves only the toast). */
function layoutBox(el: HTMLElement, wrap: HTMLElement): Box {
  const w = wrap.getBoundingClientRect();
  const left = w.left + el.offsetLeft;
  const top = w.top + el.offsetTop;
  return { left, top, right: left + el.offsetWidth, bottom: top + el.offsetHeight };
}

const boxOf = (el: Element): Box => {
  const r = el.getBoundingClientRect();
  return { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
};

/**
 * Global toasts, mounted once by App: the store's message (tap to dismiss; in a duel taps go
 * through it) and the update toast. In a duel, a toast that would cover a spirit in its usual
 * spot under the top bar goes over the hand area, or, when that has no room, over the enemy bar
 * (Close V4; toastSpot.ts). Measured before paint, from the wrapper's layout box.
 */
export function Toast() {
  const toast = useStore((s) => s.toast);
  const wrap = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = wrap.current;
    if (!el) return;
    el.classList.remove('is-over-bar', 'is-over-hand');
    el.style.removeProperty('--toast-top');
    const msg = el.querySelector<HTMLElement>('.toast');
    const duel = document.querySelector('.screen-host:not([inert]) .duel-screen');
    if (!msg || !duel) return;
    const keepClear = [...duel.querySelectorAll('[data-testid="spirit"], .pair-badge, [data-testid="hand-preview"], [data-testid="hand-peek"]')]
      .map(boxOf)
      .filter((b) => b.right > b.left);
    const hand = duel.querySelector('[data-testid="hand"]');
    const spot = toastSpot(layoutBox(msg, el), hand ? boxOf(hand) : null, keepClear);
    if (spot.at === 'hand') {
      el.style.setProperty('--toast-top', `${spot.top - msg.offsetTop}px`);
      el.classList.add('is-over-hand');
    } else if (spot.at === 'bar') el.classList.add('is-over-bar');
  }, [toast]);
  return (
    <div class="toast-wrap" role="status" aria-live="polite" ref={wrap}>
      {toast && (
        <button type="button" class="toast" key={toast} onClick={() => actions.clearToast()}>
          {toast}
        </button>
      )}
      <UpdateToast />
    </div>
  );
}
