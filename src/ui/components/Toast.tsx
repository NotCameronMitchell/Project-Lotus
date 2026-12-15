import { useEffect, useState } from 'preact/hooks';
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

/** Global toasts, mounted once by App: the store's message (tap to dismiss) and the update toast. */
export function Toast() {
  const toast = useStore((s) => s.toast);
  return (
    <div class="toast-wrap" role="status" aria-live="polite">
      {toast && (
        <button type="button" class="toast" key={toast} onClick={() => actions.clearToast()}>
          {toast}
        </button>
      )}
      <UpdateToast />
    </div>
  );
}
