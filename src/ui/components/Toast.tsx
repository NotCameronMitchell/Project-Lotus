import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { actions, useStore } from '../store';
import { applyUpdate, dismissUpdate, onUpdateChange, updateState } from '../screens/parts/appUpdate';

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

/** Does the toast `el` (its layout box, not its entrance animation) cover a spirit on the duel board? */
function coversSpirit(el: HTMLElement, wrap: HTMLElement): boolean {
  const w = wrap.getBoundingClientRect();
  const r = { left: w.left + el.offsetLeft, top: w.top + el.offsetTop, right: 0, bottom: 0 };
  r.right = r.left + el.offsetWidth;
  r.bottom = r.top + el.offsetHeight;
  for (const s of document.querySelectorAll('.duel-screen [data-testid="spirit"], .duel-screen .pair-badge')) {
    const b = s.getBoundingClientRect();
    if (b.width > 0 && r.left < b.right && r.right > b.left && r.top < b.bottom && r.bottom > b.top) return true;
  }
  return false;
}

/**
 * Global toasts, mounted once by App: the store's message (tap to dismiss; in a duel taps go
 * through it) and the update toast. In a duel, a toast that would cover a spirit in its usual
 * spot under the top bar goes over the enemy bar instead (Close V4). Measured before paint, from
 * the wrapper's layout box (the toast's own entrance animation moves only the toast).
 */
export function Toast() {
  const toast = useStore((s) => s.toast);
  const wrap = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = wrap.current;
    if (!el) return;
    el.classList.remove('is-over-bar');
    const msg = el.querySelector<HTMLElement>('.toast');
    if (msg && document.querySelector('.screen-host:not([inert]) .duel-screen') && coversSpirit(msg, el)) el.classList.add('is-over-bar');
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
